#!/bin/bash
# Run after npm run build. Build a self-contained .app for this Mac's CPU.
set -euo pipefail
cd "$(dirname "$0")/.."
out=output/mac
name="Obscura Layman.app"
if [[ ! -f dist/index.html || ! -f dist/strike.html || ! -f dist/NOTICES.txt ]]; then
  echo "Missing the web build in dist. Run npm ci and npm run build first." >&2
  exit 1
fi
mkdir -p "$out"
temp=$(mktemp -d "$out/.build-XXXXXX")
trap 'rm -rf "$temp"' EXIT
bundle="$temp/$name"
contents="$bundle/Contents"
web="$contents/Resources/Web"

mkdir -p "$contents/MacOS" "$web/recordings"
cp macos/Info.plist "$contents/"
cp macos/icon/ObscuraLayman.icns "$contents/Resources/"
cp dist/index.html dist/strike.html dist/NOTICES.txt "$web/"
cp macos/START-HERE.txt "$web/START-HERE.txt"
missing=()
for film in Asteria-Matched-Views Asteria-Range-04 Helios-07-Satellite Skylark-04-Drone Skylark-04-External; do
  if [[ ! -f "dist/recordings/$film.mp4" ]]; then
    missing+=("$film.mp4")
    continue
  fi
  # Clone on APFS to keep the originals independent and save disk space.
  cp -c "dist/recordings/$film.mp4" "$web/recordings/" 2>/dev/null ||
    cp "dist/recordings/$film.mp4" "$web/recordings/"
done
if (( ${#missing[@]} )); then
  cat >&2 <<EOF
Warning: building without ${#missing[@]} of 5 recordings: ${missing[*]}
The app still works, but those clips show a message instead of playing.
The recordings are not in the Git repository. To include them, copy the
recordings folder from Obscura-Layman-Desktop.zip on the GitHub Releases page
into the project root, or run npm run render. Then run npm run build and this
script again.
EOF
fi
plutil -lint "$contents/Info.plist"
xcrun swiftc -parse-as-library -swift-version 6 -target "$(uname -m)-apple-macosx14.0" \
  -warnings-as-errors -O -whole-module-optimization -module-name Breakwater \
  macos/Sources/*.swift -o "$contents/MacOS/ObscuraLayman"
codesign --force --sign - --options runtime --timestamp=none "$bundle"
codesign --verify --strict --verbose=2 "$bundle"
# Only replace an older generated build here. Installation is separate.
if [[ -d "$out/$name" ]]; then mv "$out/$name" "$temp/previous.app"; fi
mv "$bundle" "$out/$name"
printf 'Built %s/%s\n' "$PWD" "$out/$name"
