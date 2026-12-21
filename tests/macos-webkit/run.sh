#!/bin/bash
# Compile and run the WKWebView check in a temporary folder.
# Usage: tests/macos-webkit/run.sh [path/to/index.html]   (default: dist/index.html)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
page=${1:-"$here/../../dist/index.html"}
if [[ ! -f "$page" ]] || ! ls "$(dirname "$page")"/recordings/*.mp4 >/dev/null 2>&1; then
  echo "This check needs a build with its recordings. Copy the recordings folder from" >&2
  echo "Obscura-Layman-Desktop.zip on the GitHub Releases page into the project root" >&2
  echo "or run npm run render, then run npm run build." >&2
  exit 1
fi
name="asteria-webkit-check-$$"
work=$(mktemp -d "${TMPDIR:-/tmp}/$name.XXXXXX")
child=
clean() {
  if [[ -n $child ]]; then
    kill "$child" 2>/dev/null || true
    wait "$child" 2>/dev/null || true
    # An interrupted swiftc leaves its frontend running, and that would recreate
    # the folder. Only processes given this run's unique folder can match.
    while pkill -f "/$name\\."; do sleep 0.2; done
  fi
  rm -rf "$work"
}
trap clean EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
# Background children plus `wait` let an interrupt stop either step at once.
run() {
  "$@" &
  child=$!
  local status=0
  wait "$child" || status=$?
  child=
  return "$status"
}
mkdir "$work/tmp"
run env TMPDIR="$work/tmp" swiftc -swift-version 5 -target "$(uname -m)-apple-macos14.0" -module-cache-path "$work/modules" \
  "$here/WebKitCheck.swift" -o "$work/$name"
run "$work/$name" "$page"
