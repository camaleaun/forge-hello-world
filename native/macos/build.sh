#!/usr/bin/env bash
# Builds the hand-written native hello-forge into <out>/hello-forge.app (default: native/macos/build). Needs macOS and swiftc.
# Built like the forge version: for size, for this Mac's arm64, without dead code, with the same icon, signed ad-hoc.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Resolve the output folder before changing directory, so a relative path means "relative to where you ran this".
mkdir -p "${1:-$here/build}"
out="$(cd "${1:-$here/build}" && pwd)"
cd "$here"
app="$out/hello-forge.app"

rm -rf "$app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
# The deployment target is this system, as in the forge build.
swiftc -Osize -target "arm64-apple-macosx$(sw_vers -productVersion)" -Xlinker -dead_strip -o "$app/Contents/MacOS/hello-forge" main.swift
cp AppIcon.icns "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>hello-forge</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleIdentifier</key><string>local.native.hello-forge</string>
  <key>CFBundleName</key><string>hello-forge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>0.1.0</string>
  <key>NSPrincipalClass</key><string>NSApplication</string>
</dict>
</plist>
PLIST
codesign --force --deep -s - "$app"
echo "built $app"
