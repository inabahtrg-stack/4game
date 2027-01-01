#!/bin/bash
# Builds 4game.apk with free tools from Ubuntu:
#   apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 default-jdk
# Usage: KEYSTORE=/path/4game.keystore KEYSTORE_PASS=... ./build.sh OUTPUT.apk
# Raise both version numbers for each release. Always sign with the same key,
# or phones refuse the update. Never commit the key.
set -euo pipefail
VERSION_CODE=2
VERSION_NAME=1.1
cd "$(dirname "$0")"
out=$(realpath -m "$1")
sdk=/usr/lib/android-sdk/platforms/android-23/android.jar
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/classes" "$work/gen"
aapt package -f -m -J "$work/gen" -M AndroidManifest.xml -S res -I "$sdk" -F "$work/app.apk" \
  --min-sdk-version 23 --target-sdk-version 34 --version-code $VERSION_CODE --version-name $VERSION_NAME
javac -nowarn -source 8 -target 8 -bootclasspath "$sdk" -d "$work/classes" src/my/anq/fourgame/*.java "$work"/gen/my/anq/fourgame/*.java
dalvik-exchange --dex --min-sdk-version=23 --output="$work/classes.dex" "$work/classes"
(cd "$work" && aapt add app.apk classes.dex)
zipalign -f 4 "$work/app.apk" "$work/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASS --out "$out" "$work/aligned.apk"
rm -f "$out.idsig"
apksigner verify --verbose "$out"
