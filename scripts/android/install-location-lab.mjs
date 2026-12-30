import { existsSync, mkdirSync, readFileSync, copyFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const SERVICE_DECLARATION = `    <service android:name=".AxeLocationLabService"
        android:exported="false"
        android:stopWithTask="false"
        android:foregroundServiceType="location" />`;

// Fixed XML declarations, not interpolated markup. Only these known permissions
// may be introduced by the laboratory installer.
const REQUIRED_PERMISSIONS = [
  ["android.permission.ACCESS_FINE_LOCATION", '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />'],
  ["android.permission.ACCESS_COARSE_LOCATION", '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />'],
  ["android.permission.FOREGROUND_SERVICE", '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />'],
  ["android.permission.FOREGROUND_SERVICE_LOCATION", '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />'],
];

// Narrow validation for generated AndroidManifest XML. Do not infer the GPS
// service's policy from attributes of an unrelated Activity or FileProvider.
const GPS_SERVICE_NAMES = new Set([
  ".AxeLocationLabService",
  "com.axesistemas.axedespacho.AxeLocationLabService",
  "AxeLocationLabService",
]);
function locationLabService(manifest) {
  const xml = manifest.replace(/<[!]--[\s\S]*?--[>]/g, "");
  if (xml.includes("<!") || xml.includes("-->")) throw new Error("XML divergente; revisar serviço GPS.");
  const app = /<application(?=[\s>])(?:[^<>"']|"[^"]*"|'[^']*')*>/.exec(xml);
  const end = xml.indexOf("</application>", app?.index ?? 0);
  if (!app || end < 0) throw new Error("Application ausente; revisar serviço GPS.");
  const services = [];
  for (const match of xml.matchAll(/<service(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>/g)) {
    if (match.index < app.index + app[0].length || match.index >= end) {
      throw new Error("Declaração fora da application; revisar serviço GPS.");
    }
    const body = match[0].slice("<service".length, -1).replace(/\/\s*$/, "");
    const attributes = new Map();
    const attribute = /^\s+([A-Za-z_][\w:.-]*)\s*=\s*(["'])([\s\S]*?)\2/;
    let offset = 0;
    while (body.slice(offset).trim()) {
      const parsed = attribute.exec(body.slice(offset));
      if (!parsed || attributes.has(parsed[1])) {
        throw new Error("Atributos ambíguos; revisar serviço GPS.");
      }
      attributes.set(parsed[1], parsed[3]);
      offset += parsed[0].length;
    }
    const name = attributes.get("android:name") ?? "";
    if (!/^[A-Za-z_.][A-Za-z0-9_.$]*$/.test(name) || attributes.has("xmlns:android")) {
      throw new Error("Nome ou namespace inesperado; revisar serviço GPS.");
    }
    if (GPS_SERVICE_NAMES.has(name)) services.push(attributes);
  }
  if (services.length > 1) throw new Error("Declaração duplicada do serviço GPS.");
  const service = services[0];
  if (service && (service.get("android:exported") !== "false" ||
      service.get("android:foregroundServiceType") !== "location" ||
      service.get("android:stopWithTask") !== "false")) {
    throw new Error("Política insegura do serviço GPS; revisão manual obrigatória.");
  }
  return service;
}
export function assertLocationLabService(manifest) {
  if (!locationLabService(manifest)) throw new Error("Declaração real do serviço GPS ausente.");
}

export function injectLocationLabManifest(manifest) {
  if (!manifest.includes("<manifest") || !manifest.includes("<application") || !manifest.includes("</application>")) {
    throw new Error("AndroidManifest não reconhecido; recusar modificação automática.");
  }
  if (manifest.includes("ACCESS_BACKGROUND_LOCATION")) {
    throw new Error("Não adicionar permissão GPS background sem homologação.");
  }
  if (!manifest.includes('xmlns:android="http://schemas.android.com/apk/res/android"')) {
    throw new Error("Namespace Android ausente.");
  }
  // Refuse to include the future encrypted native vault or incident summaries
  // in Android cloud backup. Keystore keys are device-bound and un-restorable.
  // We only modify the <application> start tag, never arbitrary XML text.
  let output = manifest.replace(/<application\b([^>]*)>/, (startTag) => {
    if (/android:allowBackup\s*=/.test(startTag)) {
      return startTag.replace(/android:allowBackup\s*=\s*["'][^"']*["']/, 'android:allowBackup="false"');
    }
    return startTag.replace(/<application\b/, '<application android:allowBackup="false"');
  });
  const xmlWithoutComments = output.replace(/<[!]--[\s\S]*?--[>]/g, "");
  const present = new Set([...xmlWithoutComments.matchAll(
    /<uses-permission\b[^<>]*\bandroid:name\s*=\s*(["'])([^"']+)\1[^<>]*>/g
  )].map(match => match[2]));
  for (const [permission, declaration] of REQUIRED_PERMISSIONS) {
    if (!present.has(permission)) {
      output = output.replace(/<application\b/, declaration + "\n    <application");
    }
  }
  if (!locationLabService(output)) {
    output = output.replace("</application>", `${SERVICE_DECLARATION}\n    </application>`);
  }
  assertLocationLabService(output);
  return output;
}

export function generatedMainActivity() {
  return `package com.axesistemas.axedespacho;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AxeLocationLabPlugin.class);
        registerPlugin(AxeNativeAuthLabPlugin.class);
        super.onCreate(savedInstanceState);
        AxeNativeDeviceKey.runDebugSelfTest(this);
    }
}
`;
}

export function installLocationLab(root = process.cwd()) {
  const javaDir = resolve(root, "android/app/src/main/java/com/axesistemas/axedespacho");
  const manifestPath = resolve(root, "android/app/src/main/AndroidManifest.xml");
  const mainPath = resolve(javaDir, "MainActivity.java");
  if (!existsSync(mainPath) || !existsSync(manifestPath)) {
    throw new Error("Execute npx cap add android antes de instalar o laboratório GPS.");
  }
  const main = readFileSync(mainPath, "utf8");
  if (!main.includes("package com.axesistemas.axedespacho;") || !main.includes("extends BridgeActivity")) {
    throw new Error("MainActivity divergente. Revisão manual obrigatória.");
  }
  const manifest = readFileSync(manifestPath, "utf8");
  // Validate all generated changes before writing anything.
  const updatedManifest = injectLocationLabManifest(manifest);
  const updatedMain = generatedMainActivity();
  mkdirSync(javaDir, {recursive:true});
  for (const source of ["AxeLocationLabPlugin.java","AxeLocationLabService.java",
    "AxeNativeAuthPolicy.java", "AxeNativeSessionVault.java", "AxeNativeAuthLabPlugin.java",
    "AxeNativeCallbackGuard.java", "AxeNativePkceAttempt.java",
    "AxeNativeDeviceProof.java", "AxeNativeDeviceKey.java", "AxeNativeBoundSession.java", "AxeNativeLabTransport.java"]) {
    const from = resolve(root,"native/android",source);
    if (!existsSync(from)) throw new Error("Arquivo Java do laboratório ausente: "+source);
    copyFileSync(from,resolve(javaDir,source));
  }
  writeFileSync(mainPath,updatedMain);
  mkdirSync(dirname(manifestPath),{recursive:true});
  writeFileSync(manifestPath,updatedManifest);
  console.log("Plugins Android GPS e PKCE LAB instalados; sem login nativo, rede ou tokens expostos à WebView.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  installLocationLab();
}
