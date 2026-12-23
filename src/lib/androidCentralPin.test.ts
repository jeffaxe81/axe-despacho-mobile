import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";

const workflow=readFileSync(new URL("../../.github/workflows/android-debug.yml",import.meta.url),"utf8");
const shell=readFileSync(new URL("../../scripts/android/central-e2e.sh",import.meta.url),"utf8");

describe("Android Central E2E candidate identity",()=>{
  it("defines one reviewed immutable Central SHA and reuses it for checkout and evidence",()=>{
    const pins=workflow.match(/^\s*EXPECTED_CENTRAL_SHA:\s*[a-f0-9]{40}\s*$/gm);
    expect(pins).toHaveLength(1);
    expect(workflow).toContain('ref: ${{ env.EXPECTED_CENTRAL_SHA }}');
    expect(workflow).toContain('assert.equal(e.central_sha,process.env.EXPECTED_CENTRAL_SHA)');
    expect(workflow).toContain('e.checks.includes("cancelled_exchange_revocation")');
    expect(shell).toContain('"cancelled_exchange_revocation"');
    expect(workflow).toContain('e.checks.includes("nonce_single_outstanding")');
    expect(workflow).toContain('e.checks.includes("native_family_revocation")');
    expect(workflow).toContain('e.checks.includes("rotation_ack_recovery")');
    expect(workflow).toContain('e.checks.includes("digest_logout_recovery")');
    expect(workflow).toContain('e.checks.includes("connectivity_recovery_generation_fence")');
  });
  it("requires MySQL chronology evidence before reporting GPS success",()=>{
    expect(workflow).toContain('e.checks.includes("gps_millisecond_order")');
    expect(workflow).toContain('e.checks.includes("mysql_version_confirmed")');
    expect(shell).toContain('SELECT VERSION() AS version');
    expect(shell).toContain('ANDROID_MYSQL_8_4_CONFIRMED');
    expect(shell.indexOf('ANDROID_MYSQL_8_4_CONFIRMED')).toBeLessThan(shell.indexOf('ANDROID_GPS_MILLISECOND_ORDER_PASS'));
    expect(shell).toContain('"mysql_version_confirmed"');
    const proof=shell.indexOf("ANDROID_GPS_MILLISECOND_ORDER_PASS");
    expect(proof).toBeGreaterThan(0);
    expect(shell.indexOf('"gps_millisecond_order"')).toBeGreaterThan(proof);
  });
  it("requires evidence from active tracking before testing interruption",()=>{
    for(const check of ["gps_active_permission_loss","gps_active_force_stop","gps_battery_transition"]){
      expect(workflow).toContain('e.checks.includes("'+check+'")');
      expect(shell).toContain('"'+check+'"');
    }
    const start=shell.indexOf("GPS_ACTIVE_START_FAILED");
    const interrupt=shell.indexOf('if [[ "$scenario" == force_stop ]]');
    expect(start).toBeGreaterThan(0);
    expect(interrupt).toBeGreaterThan(start);
    expect(shell.indexOf("assert_stopped",interrupt)).toBeGreaterThan(interrupt);
    expect(shell.indexOf("assert_stopped",interrupt)).toBeLessThan(shell.indexOf("ANDROID_GPS_INTERRUPTION_PASS"));
  });
  it("requires an exact checked-out SHA before starting lab operations",()=>{
    expect(shell).not.toMatch(/\b[a-f0-9]{40}\b/);
    expect(shell).toContain('[[ "${EXPECTED_CENTRAL_SHA:-}" =~ ^[0-9a-f]{40}$ ]]');
    expect(shell).toContain('[[ "$central_head" == "$EXPECTED_CENTRAL_SHA" ]]');
    expect(shell.indexOf("ANDROID_CENTRAL_PIN_MISMATCH")).toBeLessThan(shell.indexOf("adb shell getprop"));
    expect(shell).toContain('"$API" "$central_head" "$mobile_head"');
    expect(shell).toContain('[[ "$mobile_head" == "$GITHUB_SHA" ]]');
    expect(shell.indexOf("ANDROID_MOBILE_PIN_MISMATCH")).toBeLessThan(shell.indexOf("adb shell getprop"));
    expect(shell).toContain("ANDROID_CANDIDATE_CHANGED");
    expect(shell).toContain('"nonce_single_outstanding"');
    expect(shell).toContain('"native_family_revocation"');
    expect(shell).toContain('"rotation_ack_recovery"');
    expect(shell).toContain('"digest_logout_recovery"');
    expect(shell).toContain('"connectivity_recovery_generation_fence"');
  });
});
