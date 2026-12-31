import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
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
  it("runs full instrumentation on exactly the integration and reviewed candidate refs",()=>{
    const integration="refs/heads/integration/master-30-frentes";
    const candidate="refs/heads/release/lote1-mobile-candidate";
    const reconciled="refs/heads/release/mobile-48-57-58-candidate";
    const condition="if: github.ref == '"+integration+"' || github.ref == '"+candidate+"' || github.ref == '"+reconciled+"'";
    const guardedSteps=["Install standalone Android instrumentation source (trusted CI refs)",
      "Upload separate integration instrumentation APK","Download isolated instrumentation APK",
      "Checkout exact Central fixture commit","Prepare Node 24 for Central",
      "Install Central pinned dependencies and migrate isolated MySQL 8.4",
      "Require actual Central E2E evidence (no silent skip)"];
    expect(workflow).toContain('branches: [main, "integration/master-30-frentes", "release/lote1-mobile-candidate", "release/mobile-48-57-58-candidate"]');
    for(const step of guardedSteps){
      expect(workflow).toContain("- name: "+step+"\n        "+condition);
    }
    expect(workflow).toContain('if [[ "$GITHUB_REF" == '+integration+' || "$GITHUB_REF" == '+candidate+' || "$GITHUB_REF" == '+reconciled+' ]]; then tasks+=(:app:assembleDebugAndroidTest); fi');
    expect(workflow).toContain('if [ "$GITHUB_REF" = '+integration+' ] || [ "$GITHUB_REF" = '+candidate+' ] || [ "$GITHUB_REF" = '+reconciled+' ]; then bash scripts/android/central-e2e.sh; fi');
    expect(workflow).not.toContain("pull_request_target:");
  });
  it("admits only the exact trusted CI refs before any DB, emulator or TLS operation",()=>{
    const central=fileURLToPath(new URL("../../scripts/android/central-e2e.sh",import.meta.url));
    const relay=fileURLToPath(new URL("../../scripts/android/tls-loopback-relay.mjs",import.meta.url));
    const db=shell.match(/DATABASE_URL:-\}" == ([^ ]+) \]\]/)?.[1];
    expect(db).toBeTruthy();
    const missing="/nonexistent-axe-lab-cert-for-ref-test.pem";
    for(const [ref,allowed] of [
      ["refs/heads/integration/master-30-frentes",true],
      ["refs/heads/release/lote1-mobile-candidate",true],
      ["refs/heads/release/mobile-48-57-58-candidate",true],
      ["refs/heads/release/mobile-48-57-58-candidate-other",false],
      ["refs/heads/main",false],
      ["refs/pull/60/merge",false],
      ["refs/heads/release/lote1-mobile-candidate-other",false],
      ["refs/heads/other",false],
    ] as const){
      const env={...process.env,CI:"true",GITHUB_ACTIONS:"true",GITHUB_REF:ref,
        AXE_ANDROID_E2E:"1",DATABASE_URL:db!,EXPECTED_CENTRAL_SHA:"invalid"};
      // The allowed branches get only as far as the invalid candidate SHA.
      const bash=spawnSync("bash",[central],{env,encoding:"utf8",timeout:3000});
      expect(bash.status).not.toBe(0);
      expect(bash.stdout.includes("ANDROID_CENTRAL_PIN_INVALID")).toBe(allowed);
      // Valid refs reach the nonexistent certificate read, never a TLS listener.
      const node=spawnSync(process.execPath,[relay,missing,missing],{env,encoding:"utf8",timeout:3000});
      expect(node.status).not.toBe(0);
      expect(node.stderr.includes("Disposable Android TLS fixture required")).toBe(!allowed);
      expect(node.stderr.includes("ENOENT")).toBe(allowed);
    }
  });

});
