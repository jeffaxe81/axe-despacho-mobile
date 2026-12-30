#!/usr/bin/env bash
# Check one process identity without collapsing a list of PIDs into a number.
gps_pid() {
  local value
  value="$(adb shell pidof "$pkg")" || return 1
  value="${value%$'\r'}"
  [[ "$value" =~ ^[1-9][0-9]*$ ]] || return 1
  printf '%s\n' "$value"
}
# Validate an actual process-table response. An empty/failed ADB response
# must never be treated as proof that an application has died.
gps_process_list() {
  local listing
  listing="$(adb shell ps -A -o PID,NAME)" || { echo GPS_PROCESS_LIST_FAILED >&2; return 1; }
  listing="${listing//$'\r'/}"
  if ! awk 'NR==1 && $1=="PID" && $2=="NAME" {header=1}
            NR>1 && NF {if($1 ~ /^[1-9][0-9]*$/ && NF>=2)rows++; else invalid=1}
            END {exit !(header && rows && !invalid)}' <<<"$listing"; then
    echo GPS_PROCESS_LIST_INVALID >&2
    return 1
  fi
  printf '%s\n' "$listing"
}

# A valid empty result means the exact main process is absent. Multiple
# matching rows are ambiguous, not a viable process identity.
gps_main_pid() {
  local listing
  listing="$(gps_process_list)" || return 1
  awk -v app="$pkg" '$1 ~ /^[1-9][0-9]*$/ && $2==app {pid=$1; count++}
    END {if(count>1)exit 1; if(count==1)print pid}' <<<"$listing"
}

# am start can report a failed launch in its result text even when the ADB
# transport completed. Do not discard the structured status or print raw
# output (which may include instrumentation data).
gps_launch_activity() {
  local launch
  launch="$(adb shell am start -W -n "$pkg/.MainActivity" 2>&1)" || {
    echo GPS_RELAUNCH_COMMAND_FAILED; return 1;
  }
  launch="${launch//$'\r'/}"
  if grep -Eq 'Error:|Exception:|Permission Denial|does not exist' <<<"$launch" ||
      ! grep -Eq '^Status: ok[[:space:]]*$' <<<"$launch" ||
      grep -Eq '^Status: (timeout|error|failed)' <<<"$launch"; then
    echo GPS_RELAUNCH_ACTIVITY_FAILED
    return 1
  fi
}

gps_relaunched() {
  local before="$1" current sample attempt
  GPS_RELAUNCH_PID=""
  for attempt in {1..10}; do
    current="$(gps_main_pid)" || { echo GPS_RELAUNCH_OBSERVATION_FAILED; return 1; }
    if [[ -n "$current" && "$current" != "$before" ]]; then
      GPS_RELAUNCH_PID="$current"
      # Preserve the three-second criterion; observe every second rather
      # than one terminal pidof call. Never retry a confirmed process death.
      for sample in {1..3}; do
        sleep 1
        local seen
        seen="$(gps_main_pid)" || { echo GPS_RELAUNCH_OBSERVATION_FAILED; return 1; }
        if [[ "$seen" != "$current" ]]; then
          echo "GPS_RELAUNCH_PID_CHANGED expected=$current observed=${seen:-absent}" >&2
          echo GPS_RELAUNCH_UNSTABLE
          return 1
        fi
      done
      return 0
    fi
    sleep 1
  done
  echo GPS_RELAUNCH_NOT_CONFIRMED
  return 1
}

# Android exit-info is diagnostics only. Emit fixed numeric fields for the
# candidate PID, never the raw dumpsys output, descriptions or traces.
gps_exit_reason() {
  local pid="${1:-}" info summary attempt
  if [[ ! "$pid" =~ ^[1-9][0-9]*$ ]]; then
    echo GPS_EXIT_INFO_NO_CANDIDATE
    return 0
  fi
  # Exit records can arrive asynchronously and may span several lines.
  # Keep the PID and numeric reasons within a single record; no raw logs.
  for attempt in {1..5}; do
    info="$(adb shell dumpsys activity exit-info "$pkg" 2>/dev/null)" || {
      echo GPS_EXIT_INFO_UNAVAILABLE; return 0;
    }
    summary="$(awk -v target="$pid" '
      function flush(){
        if(!emitted && pid==target && reason!=""){
          printf "GPS_EXIT_INFO pid=%s reason=%s subreason=%s\n",pid,reason,(subreason==""?"unknown":subreason);
          emitted=1
        }
      }
      function reset(){pid="";reason="";subreason=""}
      /^[[:space:]]*ApplicationExitInfo[[:space:]]*#[0-9]+:/ {flush();reset();next}
      {
        nextpid="";
        for(i=1;i<=NF;i++)if($i ~ /^pid=[0-9]+$/){nextpid=$i; sub(/^pid=/,"",nextpid)}
        if(nextpid!=""){flush();reset();pid=nextpid}
        if(pid!="")for(i=1;i<=NF;i++){
          if($i ~ /^reason=[0-9]+$/){reason=$i; sub(/^reason=/,"",reason)}
          if($i ~ /^subreason=[0-9]+$/){subreason=$i; sub(/^subreason=/,"",subreason)}
        }
      }
      END {flush()}' <<<"$info")"
    if [[ -n "$summary" ]]; then printf '%s\n' "$summary"; return 0; fi
    if ((attempt<5)); then sleep 1; fi
  done
  echo GPS_EXIT_INFO_NO_MATCH
}

# am force-stop and the instrumentation client can return before Android
# finishes removing the old process. Require two clean process lists before
# starting the new activity. A failed adb command is never evidence of exit.
gps_wait_stopped() {
  local attempt listing clean=0
  for attempt in {1..12}; do
    listing="$(gps_process_list)" || return 1
    if awk -v app="$pkg" '$2==app || index($2, app ":")==1 {found=1} END{exit !found}' <<<"$listing"; then
      clean=0
    else
      clean=$((clean+1))
      if ((clean==2)); then return 0; fi
    fi
    sleep 1
  done
  echo GPS_PROCESS_STILL_RUNNING
  return 1
}

# A force-stop can return before all app processes are removed. In particular,
# a second instrumentation immediately after the first case's relaunch can
# race the old process teardown. Fence each new case before granting
# permissions or starting the next instrumentation; fail closed on ADB errors.
gps_force_stop_and_wait() {
  if ! adb shell am force-stop "$pkg" >/dev/null; then
    echo GPS_FORCE_STOP_FAILED
    return 1
  fi
  gps_wait_stopped
}

# Android 14 (API 34) can dispatch asynchronous REASON_PERMISSION_CHANGE (12)
# UID kills after pm revoke returns. Wait for system broadcast queues to drain
# and re-verify process absence before relaunching the activity. Never weaken
# relaunch stability or swallow ADB errors.
gps_wait_broadcast_idle() {
  local out
  out="$(adb shell am wait-for-broadcast-idle 2>&1)" || {
    echo GPS_BROADCAST_IDLE_FAILED
    return 1
  }
  out="${out//$'\r'/}"
  if grep -Eq 'Error:|Exception:|Permission Denial' <<<"$out" ||
      ! grep -Fq 'All broadcast queues are idle!' <<<"$out"; then
    echo GPS_BROADCAST_IDLE_FAILED
    return 1
  fi
  gps_wait_stopped
}
