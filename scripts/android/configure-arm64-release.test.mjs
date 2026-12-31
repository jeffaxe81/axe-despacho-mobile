import { describe, expect, it } from "vitest";
import { configureArm64ReleaseGradle } from "./configure-arm64-release.mjs";

const SAMPLE_GRADLE = [
  "apply plugin: 'com.android.application'",
  "",
  "android {",
  '    namespace = "com.axesistemas.axedespacho"',
  "    defaultConfig {",
  '        applicationId "com.axesistemas.axedespacho"',
  "        minSdkVersion rootProject.ext.minSdkVersion",
  "        targetSdkVersion rootProject.ext.targetSdkVersion",
  "        versionCode 1",
  '        versionName "1.0"',
  "    }",
  "    buildTypes {",
  "        release {",
  "            minifyEnabled false",
  "            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'",
  "        }",
  "    }",
  "}",
  "",
].join("\n");

describe("configuração ARM64 release Android", () => {
  it("aplica abiFilters arm64-v8a, debuggable false e versão V1.0 de forma idempotente", () => {
    const updated = configureArm64ReleaseGradle(SAMPLE_GRADLE, {
      versionCode: 10000,
      versionName: "1.0.0",
    });
    expect(updated).toContain("versionCode 10000");
    expect(updated).toContain('versionName "1.0.0"');
    expect(updated).toContain('abiFilters "arm64-v8a"');
    expect(updated).toContain("debuggable false");
    expect(
      configureArm64ReleaseGradle(updated, {
        versionCode: 10000,
        versionName: "1.0.0",
      })
    ).toBe(updated);
  });

  it("rejeita build.gradle divergente ou versão inválida", () => {
    expect(() => configureArm64ReleaseGradle("android {}")).toThrow();
    expect(() =>
      configureArm64ReleaseGradle(SAMPLE_GRADLE, { versionCode: 0, versionName: "1.0.0" })
    ).toThrow();
    expect(() =>
      configureArm64ReleaseGradle(SAMPLE_GRADLE, { versionCode: 10000, versionName: "invalid" })
    ).toThrow();
  });
});
