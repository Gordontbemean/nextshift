#!/bin/sh
# Installs nextshift on macOS and Linux (not tried on a real machine yet). It only checks Node.js, downloads the program
# from GitHub into a new temporary folder and runs its "install".
set -eu
url="${1:-https://github.com/Gordontbemean/nextshift/archive/refs/tags/v0.1.0.tar.gz}"
if ! command -v node >/dev/null 2>&1; then
  echo "nextshift needs Node.js 20 or newer, and it is not on this computer. Get it from https://nodejs.org and run this line again."
  exit 1
fi
place="$(mktemp -d)"
trap 'rm -rf "$place"' EXIT
if [ -f "$url" ]; then cp "$url" "$place/nextshift.tar.gz"; else curl -fsSL "$url" -o "$place/nextshift.tar.gz"; fi
mkdir "$place/app"
tar -xzf "$place/nextshift.tar.gz" -C "$place/app" --strip-components=1
node "$place/app/bin/nextshift.js" install
