import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function configureArm64ReleaseGradle(
  gradleSource,
  { versionCode = 10000, versionName = "1.0.0" } = {}
) {
  if (typeof gradleSource !== "string" || !gradleSource.includes('applicationId "com.axesistemas.axedespacho"')) {
    throw new Error("build.gradle inesperado: applicationId do AXE Despacho ausente.");
  }
  if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2100000000) {
    throw new Error("versionCode Android inválido.");
  }
  if (typeof versionName !== "string" || !SEMVER_RE.test(versionName)) {
    throw new Error("versionName Android inválido.");
  }
  if (!/\bversionCode\s+\d+/.test(gradleSource) || !/\bversionName\s+["'][^"']+["']/.test(gradleSource)) {
    throw new Error("build.gradle sem versionCode ou versionName.");
  }
  if (!/\bbuildTypes\s*\{[\s\S]*?\brelease\s*\{/.test(gradleSource)) {
    throw new Error("Bloco buildTypes.release ausente em build.gradle.");
  }

  let output = gradleSource
    .replace(/\bversionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/\bversionName\s+["'][^"']+["']/, `versionName "${versionName}"`);

  if (!/abiFilters\s+["']arm64-v8a["']/.test(output)) {
    output = output.replace(
      /(versionName\s+"[^"]+"\r?\n)/,
      '$1        ndk {\n            abiFilters "arm64-v8a"\n        }\n'
    );
  }

  if (!/release\s*\{[^}]*debuggable\s+false/.test(output)) {
    output = output.replace(
      /(buildTypes\s*\{[\s\S]*?release\s*\{\r?\n)/,
      "$1            debuggable false\n"
    );
  }

  if (
    !output.includes(`versionCode ${versionCode}`) ||
    !output.includes(`versionName "${versionName}"`) ||
    !output.includes('abiFilters "arm64-v8a"') ||
    !/release\s*\{[^}]*debuggable\s+false/.test(output)
  ) {
    throw new Error("Falha ao aplicar configuração ARM64 release em build.gradle.");
  }

  return output;
}

export function applyArm64ReleaseConfig(root = process.cwd(), options = {}) {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  const gradlePath = resolve(root, "android/app/build.gradle");
  if (!existsSync(gradlePath)) {
    throw new Error("Projeto Android não encontrado. Execute npx cap add android primeiro.");
  }
  const current = readFileSync(gradlePath, "utf8");
  const versionName = options.versionName ?? pkg.version;
  const versionCode = options.versionCode ?? 10000;
  const updated = configureArm64ReleaseGradle(current, { versionCode, versionName });
  writeFileSync(gradlePath, updated);
  console.log(`Android release ARM64 configurado: versionCode=${versionCode}, versionName=${versionName}, abi=arm64-v8a, debuggable=false.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  applyArm64ReleaseConfig();
}
