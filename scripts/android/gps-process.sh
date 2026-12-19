#!/usr/bin/env bash
# Check one process identity without collapsing a list of PIDs into a number.
gps_pid() {
  local value
  value="$(adb shell pidof "$pkg")" || return 1
  value="${value%$'\r'}"
  [[ "$value" =~ ^[1-9][0-9]*$ ]] || return 1
  printf '%s\n' "$value"
}
gps_relaunched() {
  local before="$1" current attempt
  for attempt in {1..10}; do
    if current="$(gps_pid)" && [[ "$current" != "$before" ]]; then
      sleep 3
      [[ "$(gps_pid)" == "$current" ]] || { echo GPS_RELAUNCH_UNSTABLE; return 1; }
      return 0
    fi
    sleep 1
  done
  echo GPS_RELAUNCH_NOT_CONFIRMED
  return 1
}

# am force-stop and the instrumentation client can return before Android
# finishes removing the old process. Require two clean process lists before
# starting the new activity. A failed adb command is never evidence of exit.
gps_wait_stopped() {
  local attempt listing clean=0
  for attempt in {1..12}; do
    listing="$(adb shell ps -A -o PID,NAME)" || { echo GPS_PROCESS_LIST_FAILED; return 1; }
    listing="${listing//$'\r'/}"
    if ! awk 'NR==1 && $1=="PID" && $2=="NAME" {header=1}
              NR>1 && $1 ~ /^[0-9]+$/ && NF>=2 {rows++}
              END {exit !(header && rows)}' <<<"$listing"; then
      echo GPS_PROCESS_LIST_INVALID
      return 1
    fi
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
