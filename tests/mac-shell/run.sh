#!/bin/bash
# An isolated test of the production AppKit controller with temporary panel destinations.
set -euo pipefail
cd "$(dirname "$0")/../.."
page=${1:-"output/mac/Obscura Layman.app/Contents/Resources/Web/index.html"}
if [[ ! -f "$page" ]] || ! ls "$(dirname "$page")"/recordings/*.mp4 >/dev/null 2>&1; then
  echo "This check needs a Mac app built with its recordings. Run macos/build.sh and follow its messages." >&2
  exit 1
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/BreakwaterNative.XXXXXX")
store=$(uuidgen)
app="$work/NativeChecks.app/Contents"
mkdir -p "$app/MacOS"
cp macos/Info.plist "$app/Info.plist"
plutil -replace CFBundleIdentifier -string local.obscura.layman.tests "$app/Info.plist"
plutil -replace CFBundleName -string "Obscura Layman Native QA" "$app/Info.plist"
runner="$app/MacOS/ObscuraLayman"
clean() {
  if [[ -x "$runner" ]]; then
    "$runner" "$page" "$work" "$store" clean || echo "Could not clean temporary data store $store" >&2
  fi
  rm -rf "$work"
}
trap clean EXIT
xcrun swiftc -parse-as-library -swift-version 6 -target "$(uname -m)-apple-macosx14.0" \
  macos/Sources/Application.swift macos/Sources/Menus.swift macos/Sources/Documents.swift \
  tests/mac-shell/Checks.swift -o "$runner"
if [[ -n "${CLEAN_TEST_ID:-}" ]]; then "$runner" "$page" "$work" "$CLEAN_TEST_ID" clean; fi
# Name parts after the page to run only those: first second game flight
if (( $# > 1 )); then parts=("${@:2}"); else parts=(first second game flight); fi
for part in "${parts[@]}"; do "$runner" "$page" "$work" "$store" "$part"; done
