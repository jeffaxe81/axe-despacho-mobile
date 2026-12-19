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
