#!/usr/bin/env bash
set -euo pipefail

# Align, sign, and verify an AXE Despacho Mobile ARM64 release APK.
# Institutional signing material must NEVER be committed to Git or logged.
#
# Required arguments:
#   $1: input unsigned release APK (e.g. android/app/build/outputs/apk/release/app-release-unsigned.apk)
#   $2: output signed release APK path
#
# Required environment variables (supplied out-of-band in an authorized workstation):
#   ANDROID_KEYSTORE_PATH
#   ANDROID_KEY_ALIAS
#   ANDROID_KEYSTORE_PASSWORD
#   ANDROID_KEY_PASSWORD (optional; defaults to ANDROID_KEYSTORE_PASSWORD)

if [ "$#" -ne 2 ]; then
  echo "Uso: $0 <apk-release-unsigned> <apk-release-signed-saida>" >&2
  exit 2
fi

INPUT_APK="$1"
OUTPUT_APK="$2"

if [ ! -f "$INPUT_APK" ]; then
  echo "APK de entrada não encontrado: $INPUT_APK" >&2
  exit 1
fi

: "${ANDROID_KEYSTORE_PATH:?Defina ANDROID_KEYSTORE_PATH com o caminho do keystore institucional}"
: "${ANDROID_KEY_ALIAS:?Defina ANDROID_KEY_ALIAS com o alias da chave de assinatura}"
: "${ANDROID_KEYSTORE_PASSWORD:?Defina ANDROID_KEYSTORE_PASSWORD fora do Git e dos logs}"
export ANDROID_KEYSTORE_PASSWORD
export ANDROID_KEY_PASSWORD="${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}"

if [ ! -f "$ANDROID_KEYSTORE_PATH" ]; then
  echo "Keystore não encontrado em ANDROID_KEYSTORE_PATH" >&2
  exit 1
fi

SDK_ROOT="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
BUILD_TOOLS_DIR="$(find "$SDK_ROOT/build-tools" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort -V | tail -n 1 || true)"
if [ -z "$BUILD_TOOLS_DIR" ] || [ ! -x "$BUILD_TOOLS_DIR/zipalign" ] || [ ! -x "$BUILD_TOOLS_DIR/apksigner" ]; then
  echo "Android Build Tools (zipalign/apksigner) não encontrados em $SDK_ROOT/build-tools" >&2
  exit 1
fi

ZIPALIGN="$BUILD_TOOLS_DIR/zipalign"
APKSIGNER="$BUILD_TOOLS_DIR/apksigner"

ALIGNED_APK="$(mktemp --suffix=.aligned.apk)"
trap 'rm -f "$ALIGNED_APK"' EXIT

mkdir -p "$(dirname "$OUTPUT_APK")"

"$ZIPALIGN" -P 16 -f 4 "$INPUT_APK" "$ALIGNED_APK"
"$ZIPALIGN" -c -P 16 4 "$ALIGNED_APK"

"$APKSIGNER" sign \
  --ks "$ANDROID_KEYSTORE_PATH" \
  --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD \
  --key-pass env:ANDROID_KEY_PASSWORD \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUTPUT_APK" \
  "$ALIGNED_APK"

"$APKSIGNER" verify --verbose --print-certs "$OUTPUT_APK"
"$ZIPALIGN" -c -P 16 4 "$OUTPUT_APK"
sha256sum "$OUTPUT_APK"
