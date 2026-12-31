import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertNativeApiAuthenticationReady } from "./api";

function file(path:string):string {
  return readFileSync(resolve(process.cwd(),path),"utf8");
}

describe("native OAuth callback bridge remains offline and fail-closed",()=>{
  const validator=file("native/android/AxeNativeCallbackGuard.java");
  const harness=file("native/android/testing/AxeNativeCallbackGuardHarness.java");
  const installer=file("scripts/android/install-location-lab.mjs");
  const verify=file("scripts/android/verify-generated.mjs");
  const workflow=file(".github/workflows/android-debug.yml");
  const policy=file("native/android/AxeNativeAuthPolicy.java");
  const lab=file("native/android/AxeNativeAuthLabPlugin.java");
  const webApi=file("src/lib/api.ts");

  it("preserves running Android integration homologation across pushes",()=>{
    expect(workflow).toMatch(/^  cancel-in-progress: false$/m);
  });
  it("ignores only development-documentation pushes, retaining code and manual Android triggers",()=>{
    const push=workflow.match(/^  push:\n([\s\S]*?)(?=^  \w+:)/m)?.[1];
    expect(push).toBeDefined();
    expect(push).toMatch(/^    branches: \[main, "integration\/master-30-frentes", "release\/lote1-mobile-candidate", "release\/mobile-48-57-58-candidate"\]$/m);
    const active=push!.split("\n").filter(line=>line.trim()&&!line.trimStart().startsWith("#"));
    expect(active).toEqual([
      '    branches: [main, "integration/master-30-frentes", "release/lote1-mobile-candidate", "release/mobile-48-57-58-candidate"]',
      "    paths-ignore:",
      "      - 'docs/development/**'",
    ]);
    expect(workflow).toMatch(/^  workflow_dispatch:$/m);
    expect(workflow).toMatch(/^  pull_request:$/m);
  });
  it("never unlocks authenticated Android API methods",()=>{
    expect(()=>assertNativeApiAuthenticationReady(true)).toThrow();
    expect(policy).toMatch(/OPERATIONAL_LOGIN_ENABLED\s*=\s*false\s*;/);
  });
  it("allows no exported Activity deep-link handler or unverified App Link",()=>{
    const activity=file("native/android/templates/MainActivity.java");
    expect(installer).toContain("native/android/templates/MainActivity.java");
    expect(activity).not.toMatch(/onNewIntent|ACTION_VIEW|handleAuthorizationCode|startActivity/);
    expect(installer).not.toContain("android:autoVerify");
    expect(verify).toContain("android:autoVerify");
    expect(verify).toContain("App Link");
    expect(lab).not.toMatch(/onNewIntent|startActivity|ACTION_VIEW|requestPermissions/);
  });
  it("includes the actual pure Java callback guard in the Android package",()=>{
    expect(installer).toContain('"AxeNativeCallbackGuard.java"');
    expect(verify).toContain('AxeNativeCallbackGuard.java');
    expect(validator).toContain("static String validateAndConsume(");
    expect(validator).not.toContain("@PluginMethod");
    expect(validator).not.toContain("public class");
  });
  it("strictly validates issuer and state and burns state before any callback check",()=>{
    expect(validator).toContain('String state = pending.consume(now)');
    expect(validator).toContain('!"https".equals(callback.getScheme())');
    expect(validator).toContain('callback.getRawFragment() != null');
    expect(validator).toContain('callback.getPort() != -1');
    expect(validator).toContain('!constantTimeAsciiEquals(state, callbackState)');
    expect(validator).toContain('!constantTimeAsciiEquals(registeredIssuer, issuer)');
  });
  it("rejects unknown or duplicate callback parameters and overly long URLs",()=>{
    expect(validator).toContain("MAX_CALLBACK_CHARS = 4096");
    expect(validator).toContain("if (pairs.length != 3)");
    expect(validator).toContain('params.putIfAbsent(name, decoded)');
    expect(validator).toContain('rawValue.indexOf(\'+\') >= 0');
    expect(validator).toContain("MAX_ATTEMPT_LIFETIME_MS = 5 * 60_000L");
  });
  it("tests Java code in JDK 21, including 32-thread replay contention",()=>{
    expect(workflow).toContain("node scripts/android/test-native-callback.mjs");
    expect(harness).toContain("final int workers=32");
    expect(harness).toContain("CountDownLatch");
    expect(harness).toContain("accepted.get()==1");
    expect(harness).toContain("denied.get()==workers-1");
  });
  it("packages native-only one-shot PKCE exchange handoff without a WebView plugin",()=>{
    const attempt=file("native/android/AxeNativePkceAttempt.java");
    expect(installer).toContain('"AxeNativePkceAttempt.java"');
    expect(verify).toContain("AxeNativePkceAttempt.java");
    expect(attempt).toContain("consumeForExchange(");
    expect(attempt).toContain("Arrays.fill(secret,(byte)0)");
    expect(attempt).not.toMatch(/@PluginMethod|JSObject|HttpURLConnection|OkHttpClient/);
    expect(harness).toContain("32-way PKCE exchange handoff is single-use");
  });
  it("packages a non-exportable AndroidKeyStore proof and isolated debug test",()=>{
    const key=file("native/android/AxeNativeDeviceKey.java");
    const wire=file("native/android/AxeNativeDeviceProof.java");
    expect(installer).toContain('"AxeNativeDeviceKey.java"');
    expect(verify).toContain("AxeNativeDeviceKey.java");
    expect(key).toContain('KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC,PROVIDER)');
    expect(key).toContain('new ECGenParameterSpec("secp256r1")');
    expect(key).toContain('getPrivateKey().getEncoded()!=null');
    expect(key).toContain("ApplicationInfo.FLAG_DEBUGGABLE");
    expect(key).toContain("store().deleteEntry(alias)");
    expect(key).not.toMatch(/@PluginMethod|JSObject|PluginCall|HttpURLConnection|OkHttpClient/);
    expect(wire).toContain("AXE-DISPATCH-DEVICE-PROOF-V1");
    expect(file("scripts/android/emulator-smoke.sh")).toContain("AXE_DEVICE_PROOF_SELFTEST_PASS");
  });
  it("uses only native vault and signed server challenge for an isolated session probe",()=>{
    const native=file("native/android/AxeNativeBoundSession.java");
    expect(installer).toContain('"AxeNativeBoundSession.java"');
    expect(verify).toContain("AxeNativeBoundSession.java");
    expect(native).toContain("ApplicationInfo.FLAG_DEBUGGABLE");
    expect(native).toContain("AxeNativeSessionVault.currentWriteGeneration()");
    expect(native).toContain("AxeNativeSessionVault.storeIfGeneration(context,generation,material)");
    expect(native).not.toContain("AxeNativeSessionVault.storeTrustedNativeOnly");
    expect(native).toContain("authorized && generation==AxeNativeSessionVault.currentWriteGeneration()");
    expect(native).toContain("AxeNativeSessionVault.readIfGeneration(context,generation)");
    expect(native).not.toContain("AxeNativeSessionVault.readTrustedNativeOnly");
    const vault=file("native/android/AxeNativeSessionVault.java");
    expect(vault).toContain("if(expected!=writeGeneration)throw new IllegalStateException");
    expect(vault).toContain("return readTrustedNativeOnly(context)");
    expect(native).toContain("AxeNativeDeviceKey.signSessionProbe");
    expect(native).toContain("Arrays.fill(material,(byte)0)");
    expect(native).not.toMatch(/@PluginMethod|JSObject|PluginCall|HttpURLConnection|OkHttpClient/);
  });
  it("keeps native verifier and authorization code out of WebView responses",()=>{
    expect(lab).not.toMatch(/response\.put\(\s*"(?:code|verifier|codeVerifier|token|handle|refreshToken)"/i);
    expect(validator).not.toContain("JSObject");
    expect(validator).not.toContain("PluginCall");
    expect(webApi).toContain("NATIVE_AUTH_PENDING");
  });
  it("marks encrypted native session data as excluded from APK backup",()=>{
    expect(installer).toContain('android:allowBackup="false"');
    expect(verify).toContain("allowBackup");
  });
});
