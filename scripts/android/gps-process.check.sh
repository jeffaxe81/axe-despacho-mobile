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
  n=$(<"$tmp/index")
  echo "$((n+1))" >"$tmp/index"
  [[ -f "$tmp/$n" ]] || return 1
  cat "$tmp/$n"
}
check() {
  local expected="$1" value n=0 actual
  shift
  rm -f "$tmp"/[0-9]*
  echo 0 >"$tmp/index"
  for value in "$@"; do
    printf '%s\n' "$value" >"$tmp/$n"
    n=$((n+1))
  done
  if actual="$(gps_relaunched 123)"; then actual=OK; fi
  [[ "$actual" == "$expected" ]] || { echo "Expected $expected, got $actual"; exit 1; }
}
check OK $'456\r' 456
check OK "" 123 456 456
check GPS_RELAUNCH_UNSTABLE 456 789
check GPS_RELAUNCH_UNSTABLE 456
check GPS_RELAUNCH_NOT_CONFIRMED "123 456" "123 456"
check GPS_RELAUNCH_NOT_CONFIRMED 123 123
check GPS_RELAUNCH_NOT_CONFIRMED 0
check GPS_RELAUNCH_NOT_CONFIRMED
echo GPS_PROCESS_CHECKS_PASS
