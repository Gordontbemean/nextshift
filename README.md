# nextshift

**[中文版：说明、按钮和提示都是中文，点这里](README.zh-CN.md)**

**Claude Code stopped halfway through a task?** Say `take over` in Codex or Antigravity. nextshift finds the chat that Claude Code saved on your computer. You can review and edit the handover before sharing it, including instructions such as “only change the login page” or “do not commit”.

## Windows

This version is maintained and tested on Windows only. You need [Node.js](https://nodejs.org) 20 or later, a Claude Code chat saved on this computer and either Codex or Antigravity. All the JavaScript is included. You don’t need to run `npm install`.

1. Extract the source ZIP. Open PowerShell in the folder containing `package.json` and `bin`.
2. Run the following command to install the English version from that folder.

```powershell
node ./bin/nextshift.js install --language en
```

3. When you see `INSTALLED`, open a new chat in Codex or Antigravity and send `take over`. To choose a project, send `take over my-project`.

If another tool already uses `take over`, send `nextshift` in a new chat instead.

To upgrade without changing your language setting, run `node ./bin/nextshift.js install` in the new source folder. If you run `install.ps1` from that folder, it installs the local copy too. The [latest Windows release](https://github.com/Gordontbemean/nextshift/releases/latest) may be older.

### Check your installation

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" --version
node "$HOME/.nextshift/app/bin/nextshift.js" doctor
```

`OK` means the checks passed. If `doctor` reports a missing `codex` or `agy` command, open a chat in the project folder first. nextshift needs that command to start a new window.

The installer copies the app to `~/.nextshift`. It adds a `nextshift` skill and a marked block of three lines for each tool it finds.

| Tool | Skill directory | Instruction file |
| --- | --- | --- |
| Codex | `~/.agents/skills/nextshift` | `~/.codex/AGENTS.md` |
| Antigravity | `~/.gemini/config/skills/nextshift` | `~/.gemini/GEMINI.md` |

If you set `CODEX_HOME`, nextshift looks for Codex instructions there. A non-empty `AGENTS.override.md` takes precedence over `AGENTS.md`. The installer leaves trust, sandbox and approval settings alone.

## What happens

1. The preview opens in your browser on this computer. Check the project folder, the receiving AI and the text. Edit or remove anything you want to keep private. The AI also needs the project path.
2. Choose **Share with Codex** or **Share with Antigravity** to send the edited notes. Choose **Cancel** to end the handover without sharing. The page expires after 30 minutes.
3. nextshift asks the receiving AI to summarise the task, progress and limits, wait for your confirmation and ask again before each commit, push or deletion. It cannot enforce these instructions. If your chat is already in the project folder, you can continue there. Otherwise, nextshift tries to open a new window in that folder.

**Reloading the preview discards your edits.** If your browser allows session storage, reloading in the same tab restores the original text. Check it again before sharing.

### If the command does not run

The AI may ask for permission to run `start` and, if the preview stays open, `wait`. You can approve each command just once. If the AI cannot run the command, open PowerShell in the project folder and run it yourself.

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" start --to codex
```

For Antigravity, replace `codex` with `agy`. To choose another project, add `--project my-project` or `--project "C:/Projects/My Project"`. When you start from PowerShell, nextshift tries to open a new window after you approve the handover.

### Preview settings

With **Do not show this page again** ticked when you share, future handovers go straight to the AI. This applies to **all projects and both tools**. Masking can miss passwords. Keep the preview on if you often include sensitive information in chats.

The page still opens if the project is uncertain, the chat spans projects, a possible secret is detected or you edited this chat at a previous handover. Edits apply to that handover alone. To turn the preview back on, run the following command. To turn it off, replace `on` with `off` and confirm in your own terminal.

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" config preview on
```

To switch the page and messages to Chinese, run `node "$HOME/.nextshift/app/bin/nextshift.js" config language zh`. The instructions to the AI stay in English and ask it to reply in your language.

### Uninstall

Copy any notes or settings you want to keep first. Uninstalling deletes them, removes the app and takes out the skill and the marked instructions. Files you added to the app or skill folders and versions of those files you edited are kept. The command tells you where to find them. Notes an AI has already read stay in its chat history.

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" uninstall
```

## What it can and cannot do

- **It cannot stop the other AI from committing.** "Ask before commit, push and delete" is an instruction to the AI. A real barrier is only what you set in Codex or Antigravity yourself.
- **The mask does not find every secret, and it can hide normal words too**, for example the "never" in `password: "never" log it`. The page warns you when nextshift notices signs of a password or a key. The next AI is told to read a sentence with a hidden word as a limit. Read the text before you press Share.
- **An extension of your browser can read the page**, if you allowed it to read web pages.
- **It does not guard the Claude folder.** If the settings of the other AI allow it to read all your files, it can also read `~/.claude`. The skill tells it not to.
- **It needs the saved chats.** If `~/.claude` is gone, or Claude Code has already deleted an old chat, there is nothing to take over.
- **Older answers of Claude are left out** (the newest ones come along, up to 30,000 characters together), and of a long answer only the last 3,000 characters come along, so that the notes do not use up the quota of the next AI. Your own messages all come along. When they are very long, the older ones are in a second file that the AI reads too.
- **There is no way back to Claude yet.** You can of course open Claude Code again and tell it to look at the changes.
- Claude Code can change the form of its chats at any time. Messages that are perhaps not yours are marked "NOT SURE IF FROM THE USER" in the text.

What was tried and what was not is in [REVIEW.md](REVIEW.md).

## Other tools

[cli-continues](https://github.com/yigitkonur/cli-continues) moves sessions between 16 tools, in every direction. If you want more than Claude Code to Codex or Antigravity, use that. The difference, as far as its README says on 22 December 2026:

| | nextshift | cli-continues |
|---|---|---|
| Tools | from Claude Code to Codex or Antigravity | 16 tools, each to each |
| Start | a word in the chat of the next AI | a command in the terminal |
| Your messages | all of them | the newest 10 messages of the chat by default, up to 50 |
| Before it is shared | you see the text, can change it, and say yes | can show the text on request |
| Your limits | the next AI must repeat them first and wait | not mentioned |

## Privacy

nextshift itself uploads nothing. It has no telemetry and no account. After your yes, the other AI reads the notes, and then they are with OpenAI or Google under your terms with them. Details: [PRIVACY.md](PRIVACY.md).

## Development

These Windows checks use fictional chats. To keep the test windows in the background, set `$env:NEXTSHIFT_TEST_NO_WINDOW='1'` in PowerShell first.

- `node --test` runs the test suite.
- `node tools/takeover-check.js` simulates handovers in both languages.
- `.\test\windows-check.ps1` tests installation, upgrades and removal in a temporary user folder.

[MIT license](LICENSE). Not made or supported by Anthropic, OpenAI or Google.
