#!/usr/bin/env bash
# Synthetic command transport tests; no adb, emulator, credentials or database.
set -euo pipefail
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
sed -n '/^adbd_uid_confirmed() {/,/^switch_adbd_uid() {/{p;}' central-e2e.sh | sed '$d' > "$tmp/helper.sh"
sed -n '/^switch_adbd_uid() {/,/^}/p' central-e2e.sh >> "$tmp/helper.sh"
test -s "$tmp/helper.sh"
source "$tmp/helper.sh"
sleep() { :; } # deterministic test; no real device delays
cat > "$tmp/adb" <<'MOCK'
#!/usr/bin/env bash
set -eu
case "$*" in
  wait-for-device)
    [[ "$SCENARIO" != unavailable ]] || exit 1
    if [[ "$SCENARIO" == delayed && ! -e "$STATE.waited" ]]; then
      touch "$STATE.waited"; exit 1
    fi ;;
  "shell id -u")
    case "$SCENARIO" in
      malformed) echo invalid; exit 0 ;;
      internal_space) echo "20 00"; exit 0 ;;
      multiline) printf '20\n00\n'; exit 0 ;;
      false_first)
        if [[ ! -e "$STATE.first" ]]; then touch "$STATE.first"; echo 2000; exit 0; fi
        echo 0; exit 0 ;;
      crlf) printf '2000\r\n'; exit 0 ;;
    esac
    cat "$STATE" ;;
  root|unroot)
    printf '%s\n' "$1" >> "$STATE.actions"
    if [[ "$SCENARIO" == nochange ]]; then exit 0; fi
    if [[ "$SCENARIO" == refused ]]; then exit 1; fi
    if [[ "$1" == root ]]; then echo 0 > "$STATE"; else echo 2000 > "$STATE"; fi
    [[ "$SCENARIO" != closed ]] || { echo 'adb: unable to connect for unroot: closed' >&2; exit 1; } ;;
  *) exit 99 ;;
esac
MOCK
chmod +x "$tmp/adb"
export PATH="$tmp:$PATH"
run_case() {
  local label="$1" scenario="$2" initial="$3" target="$4" action="$5" expected="$6"
  export SCENARIO="$scenario" STATE="$tmp/$label"
  printf '%s\n' "$initial" > "$STATE"
  local result=0
  switch_adbd_uid "$target" "$action" || result=$?
  if [[ "$expected" == pass ]]; then
    [[ "$result" == 0 && "$(cat "$STATE")" == "$target" ]] || { echo "FAIL $label"; return 1; }
  else
    [[ "$result" != 0 ]] || { echo "FAIL $label"; return 1; }
  fi
  printf 'PASS %s\n' "$label"
}
run_case already_unrooted normal 2000 2000 unroot pass
[[ ! -e "$tmp/already_unrooted.actions" ]]
run_case root_closed closed 2000 0 root pass
run_case unroot_closed closed 0 2000 unroot pass
run_case delayed_transport delayed 0 2000 unroot pass
run_case command_success_no_uid_change nochange 0 2000 unroot fail
run_case permanent_refusal refused 0 2000 unroot fail
run_case malformed_uid malformed 0 2000 unroot fail
run_case no_device unavailable 0 2000 unroot fail
run_case whitespace_uid internal_space 0 2000 unroot fail
run_case multiline_uid multiline 0 2000 unroot fail
run_case transient_first_uid false_first 0 2000 unroot fail
run_case valid_crlf crlf 2000 2000 unroot pass
if switch_adbd_uid 2000 root; then echo "FAIL mismatched action"; exit 1; fi
echo ANDROID_ADBD_UID_TRANSITION_CHECK_PASS
