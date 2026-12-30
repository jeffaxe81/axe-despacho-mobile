#!/usr/bin/env bash
# Synthetic adb output only. No device calls or timing delays.
set -euo pipefail
source scripts/android/gps-process.sh
pkg=lab
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
sleep() { :; }
adb() {
  local n
  printf "%s\n" "$*" >>"$tmp/commands"
  n=$(<"$tmp/index")
  echo "$((n+1))" >"$tmp/index"
  [[ -f "$tmp/$n" ]] || return 1
  cat "$tmp/$n"
}
prepare() {
  local value n=0
  rm -f "$tmp"/[0-9]*
  echo 0 >"$tmp/index"
  : >"$tmp/commands"
  for value in "$@"; do
    printf '%s\n' "$value" >"$tmp/$n"
    n=$((n+1))
  done
}
check() {
  local expected="$1" actual
  shift
  prepare "$@"
  if actual="$("${probe:-gps_relaunched}" 123 2>&1)"; then
    [[ "$expected" == OK ]] || { echo "Expected $expected, got success"; exit 1; }
  else
    [[ "$expected" != OK ]] && grep -Fxq "$expected" <<<"$actual" ||
      { echo "Expected $expected, got $actual"; exit 1; }
  fi
  [[ "$actual" != *SYNTHETIC_SECRET* ]] || { echo "Unsanitized output"; exit 1; }
}
clean=$' PID NAME\r\n 1 init\r\n 27 lab.other\r'
old=$' PID NAME\n 1 init\n 123 lab'
new=$' PID NAME\r\n 1 init\r\n 456 lab\r'
changed=$' PID NAME\n 1 init\n 789 lab'
child=$' PID NAME\n 1 init\n 89 lab:service'
duplicate=$' PID NAME\n 1 init\n 456 lab\n 789 lab'
check OK "$new" "$new" "$new" "$new"
check OK "$clean" "$old" "$new" "$new" "$new" "$new"
check GPS_RELAUNCH_UNSTABLE "$new" "$changed"
check GPS_RELAUNCH_UNSTABLE "$new" "$new" "$clean"
check GPS_RELAUNCH_OBSERVATION_FAILED "$new"
check GPS_RELAUNCH_OBSERVATION_FAILED "$new" "PID NAME"
check GPS_RELAUNCH_OBSERVATION_FAILED "$duplicate"
check GPS_RELAUNCH_OBSERVATION_FAILED $' PID NAME\n 1 init\n malformed lab'
check GPS_RELAUNCH_NOT_CONFIRMED "$old" "$old" "$old" "$old" "$old" "$old" "$old" "$old" "$old" "$old"
check GPS_RELAUNCH_NOT_CONFIRMED "$clean" "$clean" "$clean" "$clean" "$clean" "$clean" "$clean" "$clean" "$clean" "$clean"
probe=gps_launch_activity
check OK $'Starting: Intent\r\nStatus: ok\r\nComplete\r'
check GPS_RELAUNCH_ACTIVITY_FAILED $'Status: timeout\nComplete'
check GPS_RELAUNCH_ACTIVITY_FAILED $'Status: ok\nError: SYNTHETIC_SECRET'
check GPS_RELAUNCH_ACTIVITY_FAILED $'Warning: SYNTHETIC_SECRET\nComplete'
check GPS_RELAUNCH_COMMAND_FAILED
probe=gps_wait_stopped
check OK "$new" "$clean" "$child" "$clean" "$clean"
check GPS_PROCESS_LIST_FAILED "$clean"
check GPS_PROCESS_LIST_INVALID "PID NAME"
check GPS_PROCESS_LIST_INVALID ""
check GPS_PROCESS_STILL_RUNNING "$new" "$new" "$new" "$new" "$new" "$new" "$new" "$new" "$new" "$new" "$new" "$new"

# Preparation must force-stop once, then wait for two consecutive clean
# process observations before permission grants/new instrumentation are allowed.
probe=gps_force_stop_and_wait
check OK "" "$old" "$clean" "$child" "$clean" "$clean"
[[ "$(head -n 1 "$tmp/commands")" == "shell am force-stop lab" ]]
[[ "$(grep -cFx "shell ps -A -o PID,NAME" "$tmp/commands")" == 5 ]]
check GPS_FORCE_STOP_FAILED
check GPS_PROCESS_LIST_FAILED ""
check GPS_PROCESS_LIST_INVALID "" "PID NAME"

# Exit reasons are numeric only, scoped to the failed candidate; descriptions
# and all other process records must not leak into workflow logs.
prepare 'pid=456 reason=4 subreason=0 description=SYNTHETIC_SECRET' 
[[ "$(gps_exit_reason 456)" == 'GPS_EXIT_INFO pid=456 reason=4 subreason=0' ]]
other_exit='pid=789 reason=4 subreason=0 description=SYNTHETIC_SECRET'
prepare "$other_exit" "$other_exit" "$other_exit" "$other_exit" "$other_exit"
[[ "$(gps_exit_reason 456)" == GPS_EXIT_INFO_NO_MATCH ]]
# Reason may be in a later line, or the record may appear after the first poll.
prepare "$other_exit" $'ApplicationExitInfo #0:\n pid=456 realUid=10000\n reason=8 (PERMISSION CHANGE) subreason=0 description=SYNTHETIC_SECRET'
[[ "$(gps_exit_reason 456)" == 'GPS_EXIT_INFO pid=456 reason=8 subreason=0' ]]
# Never attribute a different exit record to a target PID.
ambiguous=$'ApplicationExitInfo #0:\n pid=456\nApplicationExitInfo #1:\n pid=789\n reason=4 subreason=0 description=SYNTHETIC_SECRET'
prepare "$ambiguous" "$ambiguous" "$ambiguous" "$ambiguous" "$ambiguous"
[[ "$(gps_exit_reason 456)" == GPS_EXIT_INFO_NO_MATCH ]]
prepare
[[ "$(gps_exit_reason 456)" == GPS_EXIT_INFO_UNAVAILABLE ]]
[[ "$(gps_exit_reason "")" == GPS_EXIT_INFO_NO_CANDIDATE ]]

# Permission revocation on Android 14 can queue async UID kills; drain
# broadcast queues and re-verify no residual app process before relaunch.
probe=gps_wait_broadcast_idle
check OK $'Waiting for broadcast queues...\r\nAll broadcast queues are idle!\r' "$clean" "$clean"
[[ "$(head -n 1 "$tmp/commands")" == "shell am wait-for-broadcast-idle" ]]
check GPS_BROADCAST_IDLE_FAILED
check GPS_BROADCAST_IDLE_FAILED $'All broadcast queues are idle!\nError: SYNTHETIC_SECRET'
check GPS_BROADCAST_IDLE_FAILED $'Timeout waiting for queues'
check GPS_PROCESS_LIST_FAILED $'All broadcast queues are idle!'
echo GPS_PROCESS_CHECKS_PASS
