#!/usr/bin/env bash
# Only GitHub-hosted ephemeral integration runners. No external endpoint.
set -Eeuo pipefail
[[ "${CI:-}" == true && "${GITHUB_ACTIONS:-}" == true ]]
case "${GITHUB_REF:-}" in
  refs/heads/integration/master-30-frentes|refs/heads/release/lote1-mobile-candidate|refs/heads/release/mobile-48-57-58-candidate) ;;
  *) exit 1 ;;
esac
[[ "${DATABASE_URL:-}" == mysql://mobile_auth_ci:ci-only-mobile-auth@127.0.0.1:3306/dispatch_mobile_auth_ci ]]
# Fail closed with a fixed diagnostic before any emulator or DB operation.
# The reviewed SHA is supplied by the same job env used for checkout and
# evidence verification; no separately maintained literal may drift.
[[ "${EXPECTED_CENTRAL_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "ANDROID_CENTRAL_PIN_INVALID"; exit 1; }
central_head="$(git -C .ci-central rev-parse HEAD 2>/dev/null)" || { echo "ANDROID_CENTRAL_CHECKOUT_MISSING"; exit 1; }
[[ "$central_head" == "$EXPECTED_CENTRAL_SHA" ]] || { echo "ANDROID_CENTRAL_PIN_MISMATCH"; exit 1; }
# Do not label runtime evidence with an unverified workflow SHA.
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || { echo "ANDROID_MOBILE_PIN_INVALID"; exit 1; }
mobile_head="$(git rev-parse HEAD 2>/dev/null)" || { echo "ANDROID_MOBILE_CHECKOUT_MISSING"; exit 1; }
[[ "$mobile_head" == "$GITHUB_SHA" ]] || { echo "ANDROID_MOBILE_PIN_MISMATCH"; exit 1; }
API="$(adb shell getprop ro.build.version.sdk | tr -d '\r[:space:]')"
case "$API" in 34|35|36) ;; *) exit 1 ;; esac
export AXE_ANDROID_E2E=1
export AXE_ANDROID_E2E_CAPABILITY="$(openssl rand -hex 32)"
echo "::add-mask::$AXE_ANDROID_E2E_CAPABILITY"
fixture_log="$(mktemp)"
instrument_log="$(mktemp)"
fixture_pid=""
tls_pid=""
tls_dir="$(mktemp -d)"
cleanup() {
  adb reverse --remove tcp:18766 >/dev/null 2>&1 || true
  if [[ -n "$tls_pid" ]]; then kill "$tls_pid" >/dev/null 2>&1 || true; fi
  if [[ -n "$fixture_pid" ]]; then kill -- "-$fixture_pid" >/dev/null 2>&1 || true; fi
  rm -f "$fixture_log" "$instrument_log"
  rm -rf -- "$tls_dir"
}
trap cleanup EXIT
setsid bash -c 'cd .ci-central && exec corepack pnpm exec tsx scripts/security/android-central-loopback-fixture.ts' >"$fixture_log" 2>&1 &
fixture_pid=$!
ready=false
for _ in $(seq 1 60); do
  if curl --silent --fail --max-time 2 -H "X-Axe-Android-Lab: $AXE_ANDROID_E2E_CAPABILITY" http://127.0.0.1:18765/fixture/health >/dev/null; then ready=true; break; fi
  kill -0 "$fixture_pid" 2>/dev/null || break
  sleep 1
done
[[ "$ready" == true ]] || { echo "ANDROID_CENTRAL_FIXTURE_NOT_READY"; grep -E '^ANDROID_CENTRAL_FIXTURE_(START_FAIL|LISTEN_FAIL)$' "$fixture_log" || true; exit 1; }
# The same server must refuse callers without the ephemeral capability.
[[ "$(curl --silent -o /dev/null -w '%{http_code}' http://127.0.0.1:18765/fixture/health)" == 404 ]]
# Terminate HTTPS on an isolated, runner-only relay without altering the pinned
# fixture. Generate a new CA and IP-SAN leaf for this job; the private keys
# never leave the runner, and only the public CA is supplied to instrumentation.
umask 077
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1 \
  -subj "/CN=AXE disposable Android CI CA" \
  -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
  -addext "keyUsage=critical,keyCertSign,cRLSign" \
  -keyout "$tls_dir/ca.key" -out "$tls_dir/ca.pem" >/dev/null 2>&1
openssl req -new -newkey rsa:2048 -nodes -sha256 -subj "/CN=AXE Android loopback" \
  -keyout "$tls_dir/server.key" -out "$tls_dir/server.csr" >/dev/null 2>&1
printf '%s\n' 'basicConstraints=critical,CA:FALSE' 'keyUsage=critical,digitalSignature,keyEncipherment' \
  'extendedKeyUsage=serverAuth' 'subjectAltName=IP:127.0.0.1' >"$tls_dir/extensions"
openssl x509 -req -in "$tls_dir/server.csr" -CA "$tls_dir/ca.pem" -CAkey "$tls_dir/ca.key" \
  -CAcreateserial -days 1 -sha256 -extfile "$tls_dir/extensions" -out "$tls_dir/server.pem" >/dev/null 2>&1
openssl verify -CAfile "$tls_dir/ca.pem" -verify_ip 127.0.0.1 "$tls_dir/server.pem" >/dev/null
lab_ca_der="$(openssl x509 -in "$tls_dir/ca.pem" -outform DER | base64 -w0)"
node scripts/android/tls-loopback-relay.mjs "$tls_dir/server.key" "$tls_dir/server.pem" >/dev/null 2>&1 &
tls_pid=$!
tls_ready=false
for _ in $(seq 1 15); do
  if curl --silent --fail --max-time 2 --cacert "$tls_dir/ca.pem" \
    -H 'Host: 127.0.0.1:18765' -H "X-Axe-Android-Lab: $AXE_ANDROID_E2E_CAPABILITY" \
    https://127.0.0.1:18766/fixture/health >/dev/null; then tls_ready=true; break; fi
  kill -0 "$tls_pid" 2>/dev/null || break
  sleep 1
done
[[ "$tls_ready" == true ]] || { echo ANDROID_TLS_RELAY_NOT_READY; exit 1; }
# An untrusted certificate, wrong host, or missing capability must fail.
if curl --silent --fail --max-time 2 -H 'Host: 127.0.0.1:18765' \
    -H "X-Axe-Android-Lab: $AXE_ANDROID_E2E_CAPABILITY" https://127.0.0.1:18766/fixture/health >/dev/null; then
  echo ANDROID_TLS_UNTRUSTED_ACCEPTED; exit 1
fi
if curl --silent --fail --max-time 2 --cacert "$tls_dir/ca.pem" -H 'Host: 127.0.0.1:18765' \
    -H "X-Axe-Android-Lab: $AXE_ANDROID_E2E_CAPABILITY" https://localhost:18766/fixture/health >/dev/null; then
  echo ANDROID_TLS_WRONG_HOST_ACCEPTED; exit 1
fi
[[ "$(curl --silent --cacert "$tls_dir/ca.pem" -H 'Host: 127.0.0.1:18765' -o /dev/null -w '%{http_code}' https://127.0.0.1:18766/fixture/health)" == 404 ]]
# Central issues an exact 15-minute lifetime; native intentionally refuses
# a response that appears longer than that. An emulator wall clock behind
# its runner made the real exchange return HTTP 200 but fail closed.
# Align only this disposable Google APIs emulator, never relax native TTL.
[[ "${GITHUB_ACTIONS:-}" == true ]]
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r[:space:]')" == 1 ]]
clock_offset() {
  local remote local_now
  remote="$(adb shell date -u +%s | tr -d '\r[:space:]')"
  local_now="$(date -u +%s)"
  [[ "$remote" =~ ^[0-9]+$ && "$local_now" =~ ^[0-9]+$ ]]
  printf '%s' "$((remote-local_now))"
}
# adbd intentionally disconnects while changing privilege. The command may
# return "closed" even though the daemon restarted with the requested UID.
# Retry only on this verified disposable emulator and prove the resulting UID.
# Do not normalize inner whitespace: only an exact UID, optionally followed
# by the transport's CR, is evidence of the daemon's privilege state.
adbd_uid_confirmed() {
  local expected="$1" observed
  [[ "$expected" == 0 || "$expected" == 2000 ]] || return 1
  observed="$(timeout 5 adb shell id -u 2>/dev/null)" || return 1
  [[ "${observed%$'\r'}" == "$expected" ]]
}
adbd_uid_stable() {
  adbd_uid_confirmed "$1" || return 1
  sleep 1
  adbd_uid_confirmed "$1"
}
switch_adbd_uid() {
  local expected="$1" action="$2" attempt
  case "$expected:$action" in 0:root|2000:unroot) ;; *) return 1 ;; esac
  for attempt in 1 2 3 4 5; do
    if timeout 5 adb wait-for-device >/dev/null 2>&1; then
      if adbd_uid_stable "$expected"; then
        return 0
      fi
      # The socket can close during restart; only subsequent stable reads
      # of the exact UID are evidence of success.
      timeout 5 adb "$action" >/dev/null 2>&1 || true
    fi
    sleep 1
  done
  timeout 5 adb wait-for-device >/dev/null 2>&1 && adbd_uid_stable "$expected"
}
offset="$(clock_offset)"
echo "ANDROID_CENTRAL_CLOCK_OFFSET_BEFORE_SECONDS: $offset"
if (( offset < 1 || offset > 12 )); then
  # Google APIs emulator is userdebug; adbd briefly needs root to set time.
  # Return adbd to the normal shell UID before installing/running tests.
  case "$(adb shell getprop ro.build.type | tr -d '\r[:space:]')" in
    userdebug|eng) ;;
    *) echo "ANDROID_CENTRAL_CLOCK_UNSUPPORTED_DEVICE"; exit 1 ;;
  esac
  switch_adbd_uid 0 root || { echo "ANDROID_CENTRAL_ADBD_ROOT_NOT_CONFIRMED"; exit 1; }
  adb shell settings put global auto_time 0 >/dev/null
  target="$(( $(date -u +%s) + 7 ))"
  if ! adb shell date -u "@$target" >/dev/null 2>&1; then
    # POSIX-format fallback for Android toybox builds without @epoch input.
    adb shell date -u "$(date -u -d "@$target" +%m%d%H%M%Y.%S)" >/dev/null
  fi
fi
# Even if the wall clock needed no adjustment, never instrument as root.
# The device/runner guards above restrict this check to a disposable emulator.
switch_adbd_uid 2000 unroot || { echo "ANDROID_CENTRAL_ADBD_UNROOT_NOT_CONFIRMED"; exit 1; }
echo "ANDROID_CENTRAL_ADBD_SHELL_UID_CONFIRMED"
offset="$(clock_offset)"
echo "ANDROID_CENTRAL_CLOCK_OFFSET_AFTER_SECONDS: $offset"
# A small forward-only lead is conservative for expiry and within the
# Central's existing 30s synthetic GPS future-skew boundary.
(( offset >= 1 && offset <= 12 )) || { echo "ANDROID_CENTRAL_CLOCK_ALIGNMENT_FAILED"; exit 1; }
adb reverse tcp:18766 tcp:18766 >/dev/null
adb install -r -t artifacts/android-test/app-debug-androidTest.apk >/dev/null
adb shell am force-stop com.axesistemas.axedespacho
# Do not emit raw instrumentation output (which may contain sensitive
# request details on a regression); extract only fixed status markers.
if ! adb shell am instrument -w -r -e class com.axesistemas.axedespacho.AxeCentralLoopbackTest \
  -e labCapability "$AXE_ANDROID_E2E_CAPABILITY" -e labCaDer "$lab_ca_der" \
  com.axesistemas.axedespacho.test/androidx.test.runner.AndroidJUnitRunner >"$instrument_log" 2>&1; then
  echo "ANDROID_CENTRAL_INSTRUMENTATION_FAILED"; exit 1
fi
if ! grep -Eq 'OK \(1 test\)' "$instrument_log" || ! grep -Eq 'INSTRUMENTATION_CODE: -1' "$instrument_log" ||
  grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_STATUS_CODE: -2' "$instrument_log"; then
  echo "ANDROID_CENTRAL_ASSERTION_FAILED"
  # Only fixed diagnostic categories; never print arbitrary exception text.
  grep -Eo 'AXE_E2E_DIAG stage=(NOT_DISPATCHED|DISPATCHED|HTTP_RESPONSE) http=[0-9]{1,3} expiry=(NONE|EXPIRED|EXCESSIVE|VALID|MALFORMED) vault=(PRESENT|EMPTY) exception=(ARGUMENT|STATE|IO|LINKAGE|ASSERTION|OTHER)' "$instrument_log" | head -n 3 || true
  # Only class/line, no exception messages, request bodies, handles or cookies.
  grep -E '^[[:space:]]*at com\.axesistemas\.axedespacho\.AxeCentralLoopbackTest\.' "$instrument_log" | head -n 6 || true
  exit 1
fi
# Check only the disposable CI database already validated above. Verify the
# actual map row and full history before emitting the evidence marker.
(
  cd .ci-central
  node --input-type=module <<'NODE'
import mysql from "mysql2/promise";
import assert from "node:assert/strict";
const db=await mysql.createConnection(process.env.DATABASE_URL);
try {
  const [versionRows]=await db.query("SELECT VERSION() AS version");
  assert.equal(versionRows.length,1);
  assert.match(String(versionRows[0].version),/^8\.4\.\d+(?:$|[-+][A-Za-z0-9._-]+$)/);
  console.log("ANDROID_MYSQL_8_4_CONFIRMED");
  const [rows]=await db.query(`
    SELECT MICROSECOND(l.captured_at) AS micros,
           l.captured_at = t.last_location_at AS current_fix,
           TIMESTAMPDIFF(MICROSECOND,l.captured_at,t.last_location_at) AS lag_us
    FROM team_locations l JOIN teams t ON t.id=l.team_id
    WHERE l.capture_id IS NOT NULL ORDER BY l.captured_at`);
  assert.deepEqual(rows.map(r=>Number(r.micros)),[320000,321000,322000]);
  assert.deepEqual(rows.map(r=>Number(r.current_fix)),[0,0,1]);
  assert.deepEqual(rows.map(r=>Number(r.lag_us)),[2000,1000,0]);
  console.log("ANDROID_GPS_MILLISECOND_ORDER_PASS");
} finally { await db.end(); }
NODE
)
# Synthetic location-service lifecycle, after Central tests. The app has
# no background permission. Restore denial even when instrumentation fails.
(
  pkg=com.axesistemas.axedespacho
  restore_lab() {
    adb shell settings put global low_power 0 >/dev/null || true
    adb shell dumpsys battery reset >/dev/null || true
    adb shell input keyevent KEYCODE_WAKEUP >/dev/null || true
    adb shell wm dismiss-keyguard >/dev/null || true
    adb shell cmd location set-location-enabled true >/dev/null || true
    adb shell am force-stop "$pkg" >/dev/null
    adb shell pm revoke "$pkg" android.permission.ACCESS_FINE_LOCATION
    adb shell pm revoke "$pkg" android.permission.ACCESS_COARSE_LOCATION
  }
  trap restore_lab EXIT
  adb shell am force-stop "$pkg"
  adb shell cmd location set-location-enabled true
  adb shell pm grant "$pkg" android.permission.ACCESS_COARSE_LOCATION
  adb shell pm grant "$pkg" android.permission.ACCESS_FINE_LOCATION
  : >"$instrument_log"
  if ! adb shell am instrument -w -r -e class "$pkg.AxeGpsLifecycleTest" -e disposableEmulator yes \
    "$pkg.test/androidx.test.runner.AndroidJUnitRunner" >"$instrument_log" 2>&1 ||
    ! grep -Eq 'OK \(1 test\)' "$instrument_log" || ! grep -Eq 'INSTRUMENTATION_CODE: -1' "$instrument_log" ||
    grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_STATUS_CODE: -2' "$instrument_log"; then
    echo "ANDROID_GPS_LIFECYCLE_FAILED"
    grep -Eo 'gps_stage=(PRECONDITIONS|LAUNCH|VISIBLE|START|SLEEP|WAKE|PROVIDER_LOSS|PROVIDER_RESTORE|VISIBLE_AGAIN|MANUAL_RESTART|BATTERY_UNPLUG|BATTERY_ENTER|BATTERY_EXIT|EXPLICIT_STOP)([^A-Z_]|$)' "$instrument_log" | tail -n 4 || true
    grep -Eo 'AxeGpsLifecycleTest.java:[0-9]+|ForegroundServiceStartNotAllowedException|SecurityException|INSTRUMENTATION_(STATUS_)?CODE: -?[0-9]+' "$instrument_log" | tail -n 12 || true
    exit 1
  fi
  echo "ANDROID_GPS_BATTERY_TRANSITION_PASS"

  # Never infer a successful interruption from a failed test startup.
  gps_dump() {
    adb shell dumpsys activity services "$pkg" | tr -d '\r'
  }
  assert_stopped() {
    local state
    state="$(gps_dump)"
    [[ "$state" == *"ACTIVITY MANAGER SERVICES"* ]] || { echo "GPS_SERVICE_STATE_UNKNOWN"; exit 1; }
    if grep -Eq 'ServiceRecord\{[^}]*AxeLocationLabService' <<<"$state"; then
      echo "GPS_UNEXPECTED_SERVICE"; exit 1
    fi
  }
  source scripts/android/gps-process.sh
  for scenario in force_stop permission_loss; do
    echo "GPS_ACTIVE_CASE $scenario"
    gps_force_stop_and_wait || exit 1
    assert_stopped
    adb shell pm grant "$pkg" android.permission.ACCESS_COARSE_LOCATION
    adb shell pm grant "$pkg" android.permission.ACCESS_FINE_LOCATION
    grants="$(adb shell dumpsys package "$pkg")"
    for grant in FINE COARSE; do
      grep -Fq "android.permission.ACCESS_${grant}_LOCATION: granted=true" <<<"$grants" ||
        { echo "GPS_GRANT_NOT_CONFIRMED"; exit 1; }
    done
    : >"$instrument_log"
    timeout 110 adb shell am instrument -w -r -e class "$pkg.AxeGpsLifecycleTest" \
      -e disposableEmulator yes -e holdActive yes \
      "$pkg.test/androidx.test.runner.AndroidJUnitRunner" >"$instrument_log" 2>&1 &
    runner=$!
    for _ in $(seq 1 40); do
      grep -q 'gps_lab=ACTIVE_READY' "$instrument_log" && break
      kill -0 "$runner" 2>/dev/null || break
      sleep 1
    done
    if ! grep -q 'gps_lab=ACTIVE_READY' "$instrument_log"; then
      echo "GPS_ACTIVE_START_FAILED"
      # Keep only fixed diagnostic signatures, never raw instrumentation data.
      grep -Eo 'AxeGpsLifecycleTest.java:[0-9]+|ForegroundServiceStartNotAllowedException|SecurityException|INSTRUMENTATION_(STATUS_)?CODE: -?[0-9]+' "$instrument_log" | head -n 12 || true
      exit 1
    fi
    state="$(gps_dump)"
    if ! grep -Eq 'ServiceRecord\{[^}]*AxeLocationLabService' <<<"$state"; then
      echo "GPS_NOT_ACTIVE"
      gps_exit_reason "$(gps_pid || true)"
      grep -Eo 'AxeGpsLifecycleTest.java:[0-9]+|ForegroundServiceStartNotAllowedException|SecurityException|INSTRUMENTATION_(STATUS_)?CODE: -?[0-9]+' "$instrument_log" | head -n 12 || true
      exit 1
    fi
    original="$(gps_pid)" || { echo GPS_INITIAL_PID_UNKNOWN; exit 1; }
    if [[ "$scenario" == force_stop ]]; then
      adb shell am force-stop "$pkg"
      gps_wait_stopped || exit 1
    else
      adb shell pm revoke "$pkg" android.permission.ACCESS_FINE_LOCATION
      adb shell pm revoke "$pkg" android.permission.ACCESS_COARSE_LOCATION
      grants="$(adb shell dumpsys package "$pkg")"
      for grant in FINE COARSE; do
        grep -Fq "android.permission.ACCESS_${grant}_LOCATION: granted=false" <<<"$grants" || { echo "GPS_REVOKE_NOT_CONFIRMED"; exit 1; }
      done
    fi
    for _ in $(seq 1 20); do
      state="$(gps_dump)"
      if ! grep -Eq 'ServiceRecord\{[^}]*AxeLocationLabService' <<<"$state"; then break; fi
      sleep 1
    done
    assert_stopped
    # The runner normally exits when its target is terminated. Only after
    # proving the service stopped independently may we clean up the runner.
    adb shell am force-stop "$pkg"
    wait "$runner" || true
    gps_wait_stopped || exit 1
    if [[ "$scenario" == permission_loss ]]; then
      gps_wait_broadcast_idle || exit 1
    fi
    assert_stopped
    gps_launch_activity || exit 1
    if ! gps_relaunched "$original"; then
      gps_exit_reason "${GPS_RELAUNCH_PID:-}"
      exit 1
    fi
    assert_stopped
    echo "ANDROID_GPS_INTERRUPTION_PASS $scenario"
  done
)
echo "ANDROID_GPS_LIFECYCLE_PASS"
# F284 is deliberately PWA-only. Check the real installed APK after the
# GPS lifecycle cleanup, without enabling the queue or injecting credentials.
adb shell am force-stop com.axesistemas.axedespacho
: >"$instrument_log"
if ! adb shell am instrument -w -r -e class com.axesistemas.axedespacho.AxeF284NativeIsolationTest -e disposableEmulator yes \
  com.axesistemas.axedespacho.test/androidx.test.runner.AndroidJUnitRunner >"$instrument_log" 2>&1 ||
  ! grep -Eq 'OK \(1 test\)' "$instrument_log" || ! grep -Eq 'INSTRUMENTATION_CODE: -1' "$instrument_log" ||
  grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|INSTRUMENTATION_STATUS_CODE: -2' "$instrument_log"; then
  echo "ANDROID_F284_NATIVE_ISOLATION_FAILED"
  grep -Eo 'AxeF284NativeIsolationTest.java:[0-9]+|INSTRUMENTATION_(STATUS_)?CODE: -?[0-9]+' "$instrument_log" | tail -n 12 || true
  exit 1
fi
echo "ANDROID_F284_NATIVE_ISOLATION_PASS"
[[ "$(git rev-parse HEAD)" == "$mobile_head" && "$(git -C .ci-central rev-parse HEAD)" == "$central_head" ]] || { echo "ANDROID_CANDIDATE_CHANGED"; exit 1; }
mkdir -p artifacts/android-emulator-smoke
printf '{"result":"PASS","api_level":%s,"central_sha":"%s","mobile_sha":"%s","mysql":"8.4","checks":["adb_shell_uid","native_tls_trusted_ca","native_tls_untrusted_rejected","native_tls_wrong_host_rejected","native_pkce","cancelled_exchange_revocation","keystore_enrollment","nonce_replay","nonce_single_outstanding","rotation","rbac_withdrawal","concurrent_device_revocation","native_family_revocation","rotation_ack_recovery","digest_logout_recovery","connectivity_recovery_generation_fence","gps_lost_ack_cookie_trpc","gps_idempotency","mysql_version_confirmed","gps_millisecond_order","gps_lab_screen_provider_recovery","gps_active_permission_loss","gps_active_force_stop","gps_battery_transition","f284_native_isolation","tenant_denial","logout"],"production_approved":false}\n' \
  "$API" "$central_head" "$mobile_head" > artifacts/android-emulator-smoke/central-e2e.json
echo "ANDROID_CENTRAL_E2E_PASS: API $API; Central $central_head; MySQL 8.4; native auth HTTPS (runner relay) + cookie GPS lab"
