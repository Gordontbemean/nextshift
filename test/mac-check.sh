#!/bin/sh
# Checks nextshift on a Mac. It needs only Node.js 20 or newer: the chat and the "Codex" in it are made up.
# Everything happens in a new temporary folder, which your Mac cleans up by itself. It changes nothing of your real Codex, Antigravity or Claude Code.
# 在 Mac 上检查 nextshift。只需要 Node.js，不会改动你真正的 Codex、Antigravity 或 Claude Code。
if ! command -v node >/dev/null 2>&1; then
  echo "请先从 https://nodejs.org 安装 Node.js，再开一个新的终端窗口。  Install Node.js first, then open a new window."
  exit 1
fi
repo="$(cd "$(dirname "$0")/.." && pwd -P)"
stop() { echo "$1"; echo "检查停止了，没有结果。 The check stopped, there is no result."; exit 1; }
place="$(mktemp -d)" && [ -n "$place" ] && place="$(cd "$place" && pwd -P)" && [ -n "$place" ] && [ "$place" != / ] || stop "no temporary folder"
result="$HOME/Desktop/nextshift-mac-result.txt"
[ -d "$HOME/Desktop" ] || result="$HOME/nextshift-mac-result.txt"
[ ! -L "$result" ] || { echo "$result is a link. Take it away first. 请先移走这个链接。"; exit 1; }
real="$HOME" temporary="${TMPDIR:-/tmp}"
note() { echo "$1"; echo "$1" >> "$place/result"; }
# Every name, what each file holds, and who may read it.
list() { (cd "$place/home" && find . | sort && find . -type f -exec cksum {} + | sort && find . -exec ls -ldn {} + | awk '{print $1, $NF}' | sort); }

note "system: $(uname -sm) $(sw_vers -productVersion 2>/dev/null)"
note "node: $(node --version)"

echo "1/3 测试，大约半分钟  tests, about half a minute"
if (cd "$repo" && node --test --test-reporter=spec test/*.test.js) > "$place/tests" 2>&1; then note "tests: OK"; else note "tests: FAILED"; fi
grep -E '^(ℹ|#) (tests|pass|fail|skipped)' "$place/tests" > "$place/counts"
cat "$place/counts"
cat "$place/counts" >> "$place/result"

echo "2/3 安装和卸载  install and uninstall"
mkdir -p "$place/home/.codex" "$place/home/.claude/projects/demo" "$place/home/it's a demo" "$place/bin"
printf 'my own rules\n' > "$place/home/.codex/AGENTS.md"
# A made-up chat, and a made-up "codex" that only fetches the notes.
DEMO="$place/home/it's a demo" node -e '
const row = (type, message, more) => JSON.stringify({ type, message, cwd: process.env.DEMO, isSidechain: false, sessionId: "demo", timestamp: new Date(Date.now() - 600000).toISOString(), ...more })
console.log(row("user", { role: "user", content: "写一个小函数，不要 commit。 Write a small function, do not commit." }, { origin: { kind: "human" } }))
console.log(row("assistant", { role: "assistant", content: [{ type: "text", text: "OK." }] }))' > "$place/home/.claude/projects/demo/demo.jsonl"
cat > "$place/bin/codex" <<END
#!/bin/sh
export HOME="$place/home"
pwd > "$place/window"
id="\$(printf '%s' "\$*" | grep -oE '[0-9a-f]{16}' | head -1)"
"$(command -v node)" "$place/home/.nextshift/app/bin/nextshift.js" notes "\$id" > "$place/notes" 2>&1
echo "这个窗口可以关掉了。 You can close this window."
END
chmod +x "$place/bin/codex"
# Never the real one.
[ "$(PATH="$place/bin:$PATH" command -v codex)" = "$place/bin/codex" ] || stop "the made-up codex could not be made"
[ -s "$place/home/.claude/projects/demo/demo.jsonl" ] || stop "the made-up chat could not be made"
list > "$place/before"
tar -czf "$place/nextshift.tar.gz" -C "$repo" bin src skill package.json LICENSE
# install.sh expects one folder around everything, as GitHub makes it.
mkdir "$place/pack" "$place/pack/nextshift"
tar -xzf "$place/nextshift.tar.gz" -C "$place/pack/nextshift"
tar -czf "$place/release.tar.gz" -C "$place/pack" nextshift
export HOME="$place/home" PATH="$place/bin:$PATH"
unset CODEX_HOME CLAUDE_CONFIG_DIR
[ "$(node -p 'os.homedir()')" = "$HOME" ] || stop "the made-up user folder is not in use, so nothing was installed"
app="$HOME/.nextshift/app/bin/nextshift.js"
# The words that end an install show which version it is.
try_install() {
  NEXTSHIFT_LANGUAGE=$1 sh "$repo/install.sh" "$place/release.tar.gz" > "$place/installed" 2>&1 && cat "$place/installed" >> "$place/log" && [ "$(tail -1 "$place/installed")" = "$2" ] && node "$app" doctor >> "$place/log" 2>&1
}
take_out() {
  out=no
  if [ -f "$app" ] && node "$app" uninstall >> "$place/log" 2>&1; then out=yes; fi
  list > "$place/after"
  if [ $out = yes ] && cmp -s "$place/before" "$place/after"; then note "$1: OK"; else note "$1: FAILED"; diff "$place/before" "$place/after" >> "$place/log"; fi
}
if try_install en INSTALLED; then note "install, English: OK"; else note "install, English: FAILED"; cat "$place/installed" >> "$place/log"; fi
take_out "uninstall, English"
if try_install zh 安装完成; then note "install, Chinese: OK"; else note "install, Chinese: FAILED"; cat "$place/installed" >> "$place/log"; fi

if [ "${1:-}" != --no-window ]; then
  echo "3/3 浏览器会打开一个页面，请点「同意，交给 Codex」。之后会弹出一个终端窗口；如果 Mac 问能不能控制「终端」，请选允许。"
  echo "    Press the right button on the page that opens. If your Mac asks about controlling Terminal, allow it."
  node "$app" start --to codex --project "it's a demo"
  # The window writes its last lines a moment after the state.
  for i in 1 2 3 4 5 6 7 8 9 10; do if grep -q READY "$place/notes" 2>/dev/null; then break; fi; sleep 1; done
  if grep -q '"opened"' "$HOME"/.nextshift/state/*.json 2>/dev/null && grep -q READY "$place/notes" 2>/dev/null; then note "takeover: OK"; elif grep -q '"cancelled"' "$HOME"/.nextshift/state/*.json 2>/dev/null; then note "takeover: FAILED (you pressed Cancel 你点了取消)"; else
    note "takeover: FAILED (or your Mac did not allow to control Terminal 或者 Mac 没有允许控制「终端」)"
    cat "$HOME"/.nextshift/state/*.json >> "$place/log" 2>&1
  fi
  if [ ! -f "$place/window" ]; then note "window: did not open"; elif [ "$(cat "$place/window")" = "$HOME/it's a demo" ]; then note "window in the right folder: OK"; else note "window in the right folder: FAILED"; fi
fi

take_out "uninstall, Chinese"

# The result holds the lines above and, if something failed, the errors. The names of your folders are taken out of it.
REPO="$repo" PLACE="$place" REAL="$real" TEMPORARY="$temporary" node -e '
const fs = require("fs"), { pathToFileURL } = require("url"), e = process.env, read = f => { try { return fs.readFileSync(e.PLACE + "/" + f, "utf8") } catch { return "" } }
let text = read("result")
if (/FAILED|did not open/.test(text)) text += "\n--- log\n" + read("log") + "\n--- tests\n" + (read("tests").split("failing tests").slice(1).join("") || read("tests").slice(-3000))
const all = [[e.PLACE, "PLACE"], [e.REPO, "REPO"], [e.TEMPORARY, "TEMP"], [e.REAL, "HOME"]]
for (const [f, name] of [...all]) try { all.push([fs.realpathSync(f), name]) } catch {}
for (const [f, name] of [...all]) all.push([encodeURI(f), name], [pathToFileURL(f).pathname, name], [f.toLowerCase(), name])
for (const [f, name] of all.map(([f, n]) => [f.replace(/\/+$/, ""), n]).filter(x => x[0].length > 3).sort((a, b) => b[0].length - a[0].length)) text = text.split(f).join(name)
fs.writeFileSync(process.argv[1], text)' "$result" || stop "the result could not be written"
echo
echo "结果在这里 The result is in: $result"
if grep -qE 'FAILED|did not open' "$place/result"; then echo "有的项没通过。请打开这个文件看一眼，没有私人内容的话发给我。"; exit 1; fi
if [ "${1:-}" = --no-window ]; then echo "通过，但没有测试窗口。 Passed, without the window."; else echo "全部通过。 Everything passed."; fi
