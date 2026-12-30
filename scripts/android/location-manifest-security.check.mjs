import assert from "node:assert/strict";
import {test} from "node:test";
import {injectLocationLabManifest, assertLocationLabService} from "./install-location-lab.mjs";
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
const manifest = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:allowBackup="false">
    <provider android:name=".ExampleProvider" android:exported="false"/>
    SERVICE
  </application>
</manifest>`;
const gps = '<service android:name=".AxeLocationLabService" android:exported="false" android:stopWithTask="false" android:foregroundServiceType="location"/>';
test("rejects an exported GPS service even when provider is not exported", ()=> {
  assert.throws(()=>injectLocationLabManifest(manifest.replace("SERVICE",gps.replace('android:exported="false"','android:exported="true"'))),/serviço GPS/i);
});
test("rejects incomplete GPS service security even with safe unrelated component", ()=> {
  assert.throws(()=>injectLocationLabManifest(manifest.replace("SERVICE",gps.replace(' android:exported="false"',""))),/serviço GPS/i);
});
test("rejects ambiguous duplicate GPS declarations including full name", ()=> {
  assert.throws(()=>injectLocationLabManifest(manifest.replace("SERVICE",gps+gps.replace(".AxeLocationLabService","com.axesistemas.axedespacho.AxeLocationLabService"))),/serviço GPS/i);
});
test("inserts actual non-exported GPS service when a commented declaration exists",()=> {
  const input=manifest.replace("SERVICE","<!-- "+gps+" -->");
  const output=injectLocationLabManifest(input);
  const actual=output.replace(/<[!]--[\s\S]*?--[>]/g,"");
  assert.match(actual,/<service\s+android:name="\.AxeLocationLabService"/);
  assert.equal(injectLocationLabManifest(output),output);
});
test("rejects unsafe fully qualified service rather than appending duplicate",()=> {
  assert.throws(()=>injectLocationLabManifest(manifest.replace("SERVICE",gps.replace(".AxeLocationLabService","com.axesistemas.axedespacho.AxeLocationLabService").replace('android:exported="false"','android:exported="true"'))),/serviço GPS/i);
});
test("preserves safe existing declaration and idempotence",()=> {
  const output=injectLocationLabManifest(manifest.replace("SERVICE",gps));
  assert.equal((output.match(/<service\b/g)||[]).length,1);
  assert.equal(injectLocationLabManifest(output), output);
});

test("a label containing exported=false cannot satisfy the GPS service policy",()=> {
  const spoofed = gps.replace('android:exported="false"', `android:label='android:exported="false"'`);
  assert.throws(()=>assertLocationLabService(manifest.replace("SERVICE",spoofed)),/serviço GPS/i);
});
test("generated Android verification itself rejects the exported service",()=> {
  const root=mkdtempSync(join(tmpdir(),"axe-gps-manifest-"));
  try {
    writeFileSync(join(root,"capacitor.config.ts"), 'export default { appId: "com.axesistemas.axedespacho" };');
    mkdirSync(join(root,"android/app/src/main"),{recursive:true});
    const unsafe=manifest.replace("SERVICE",gps.replace('android:exported="false"','android:exported="true"'));
    writeFileSync(join(root,"android/app/src/main/AndroidManifest.xml"),unsafe);
    const result=spawnSync(process.execPath,[fileURLToPath(new URL("./verify-generated.mjs",import.meta.url))],{cwd:root,encoding:"utf8"});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Política insegura do serviço GPS/);
  } finally {rmSync(root,{recursive:true,force:true});}
});
