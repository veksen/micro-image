#!/usr/bin/env bash
# Builds the spike app into scratch/. Run from the repo root.
# Needs: Xcode, curl, unzip. Installs Flutter 3.50.1 into scratch/flutter if missing.
set -euo pipefail

here="docs/research/2026-12-04-flutter-proxy-spike"
scratch="$here/scratch"
flutter="$scratch/flutter/bin/flutter"
zip_url="https://storage.googleapis.com/flutter_infra_release/releases/stable/macos/flutter_macos_arm64_3.50.1-stable.zip"
zip_sha="872883d49965e0cc1d8e477d2d87f2f45930d13f94b34889e53783586f04c715"

mkdir -p "$scratch"
if [ ! -x "$flutter" ]; then
  curl -sSLo "$scratch/flutter.zip" "$zip_url"
  echo "$zip_sha  $scratch/flutter.zip" | shasum -a 256 -c
  unzip -q "$scratch/flutter.zip" -d "$scratch" && rm "$scratch/flutter.zip"
  "$flutter" --disable-analytics
fi

if [ ! -d "$scratch/app" ]; then
  (cd "$scratch" && ./flutter/bin/flutter create --platforms=macos --project-name spike --empty app)
fi

cp "$here/harness/main.dart" "$scratch/app/lib/main.dart"
cp "$here/harness/MainFlutterWindow.swift" "$scratch/app/macos/Runner/MainFlutterWindow.swift"

# Outbound HTTP needs the network-client entitlement; the sandbox is off so
# loopback needs nothing else.
for f in DebugProfile Release; do
  /usr/libexec/PlistBuddy -c "Set :com.apple.security.app-sandbox false" \
    "$scratch/app/macos/Runner/$f.entitlements"
  /usr/libexec/PlistBuddy -c "Add :com.apple.security.network.client bool true" \
    "$scratch/app/macos/Runner/$f.entitlements" 2>/dev/null || true
done

(cd "$scratch/app" && ../flutter/bin/flutter build macos --release)

# Tried against the stall where the app stopped producing frames. It did not fix
# it (main.dart stopped waiting on frames instead) and is harmless, so it stays as run.
defaults write com.example.spike NSAppSleepDisabled -bool YES

# Origin images: copies of the quality-match corpus photos.
mkdir -p "$scratch/origin"
for f in neom-landscape.jpg skin-portrait.jpg ice-sky.jpg; do
  [ -f "$scratch/origin/$f" ] || cp "${CORPUS:?set CORPUS to the photo folder}/$f" "$scratch/origin/"
done
