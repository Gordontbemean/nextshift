#!/bin/sh
# Installs nextshift on macOS and Linux (Linux is not tried yet). It only checks Node.js, downloads the program
# from GitHub into a new temporary folder and runs its "install". With NEXTSHIFT_LANGUAGE=zh it installs the Chinese version.
set -eu
url="${1:-https://github.com/Gordontbemean/nextshift/archive/refs/tags/v0.1.2.tar.gz}"
language=en
if [ "${NEXTSHIFT_LANGUAGE:-}" = zh ]; then language=zh; fi
if ! command -v node >/dev/null 2>&1; then
  if [ "$language" = zh ]; then echo "nextshift 需要 Node.js 20 或更新的版本，这台电脑上没有。请从 https://nodejs.org 安装，然后再运行这一行。"; else echo "nextshift needs Node.js 20 or newer, and it is not on this computer. Get it from https://nodejs.org and run this line again."; fi
  exit 1
fi
major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$major" -lt 20 ]; then
  if [ "$language" = zh ]; then echo "nextshift 需要 Node.js 20 或更新的版本，请从 https://nodejs.org 下载新版。"; else echo "nextshift needs Node.js 20 or newer. Get a newer one from https://nodejs.org"; fi
  exit 1
fi
place="$(mktemp -d)"
trap 'rm -rf "$place"' EXIT
if [ -f "$url" ]; then cp "$url" "$place/nextshift.tar.gz"
elif ! curl -fsSL "$url" -o "$place/nextshift.tar.gz"; then
  if [ "$language" = zh ]; then echo "下载失败，没有改动任何东西。请检查能不能打开 github.com，再运行这一行。"; else echo "nextshift could not be downloaded. Nothing was changed. Check if you can open github.com and run this line again."; fi
  exit 1
fi
mkdir "$place/app"
tar -xzf "$place/nextshift.tar.gz" -C "$place/app" --strip-components=1
node "$place/app/bin/nextshift.js" install --language "$language"
