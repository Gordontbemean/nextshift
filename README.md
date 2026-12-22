# nextshift

**English version**: you are here. Install it on [Windows](#windows) or on a [Mac](#mac).

**[中文版：说明、按钮和提示都是中文，点这里](README.zh-CN.md)**

**Claude Code stopped in the middle of your task? Say `take over` in Codex or Antigravity, and it goes on.**

Claude Code runs out of quota, or it is down. Your task is half done, and the next AI knows nothing about it. nextshift reads the chat that Claude Code already saved on your computer, shows you what it would hand over, and after your yes the other AI goes on with the task. What you said comes along word for word, also the limits: "do not commit", "leave the tests alone", "only the login page".

> Version 0.1. Windows is supported. It was also tried on one Mac with an M1 chip: small practice tasks were taken over by Codex and by Antigravity, both in their apps and in a new Terminal window. Linux: only the automatic tests have run there, nobody has used it with a real Codex or Antigravity yet.

## What happens

1. In Codex or Antigravity you send only the words `take over`. (`take over my-project` picks a project.)
2. A page opens in your browser, on your computer only. It shows the text that would be shared. Things that look like passwords are already masked. You can change or delete whatever you want in the text. The other AI also gets the path of the project folder, because it works there.
3. You press **Share with Codex** (or **Share with Antigravity**), or **Cancel**. Before that, the other AI gets no text from nextshift.
4. The AI says what it understood: the task, where it stands, your limits. It waits for your yes.
5. It works. Before each commit, push or delete it asks you.

The other AI may ask for your permission to run a command of `nextshift.js`: first `start`, and `wait` if you take some time on the page. Allow it just for this one time, each time. It needs no lasting permission.

**It says that it may not run the command?** With some settings Codex refuses such commands on its own, without a question. A new Codex on Windows did this in a test. Then start the takeover yourself, in PowerShell or in a terminal:

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" start --to codex
```

For Antigravity, write `agy` in place of `codex`. If the terminal is not in the folder of your project, add `--project my-project`. The page opens as before, unless you turned it off. After your yes, a new window goes on with the task.

**You do not want to see the page each time?** Tick **Do not show this page again** on it before you press Share. From then on the text goes at once to the AI where you say `take over`, and you do not see it first. This counts for all projects, for Codex and for Antigravity. What looks like a password is still masked, but not everything is found: a password can go along without your seeing it. If you often write passwords in your chats, keep the page. What you deleted on the page was deleted only for that one takeover. So the page still opens in three cases: nextshift is not sure about the project (you named none and the folder does not tell it for certain, or the chat also has messages from another project), something was masked or it notices words like "password" or "API key" in the text (what belongs to them cannot be told for certain, so you should look), or you changed the text of the same chat before. To get the page back, run this (`off` in place of `on` does the same as the box):

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" config preview on
```

If your chat is already in the right project, the work goes on right there. If not, a new window opens in the project. For this the command `codex` or `agy` must be on your computer; if it is not, nextshift tells you what to do by hand.

## Install

You need [Node.js](https://nodejs.org) 20 or newer, Claude Code, and Codex or Antigravity. One of the two is enough. These lines install the English version.

### Windows

Open PowerShell and paste this line:

```powershell
$env:NEXTSHIFT_LANGUAGE='en'; irm https://raw.githubusercontent.com/Gordontbemean/nextshift/v0.1.2/install.ps1 | iex
```

### Mac

Open Terminal and paste this line. It installs version 0.1.1. Version 0.1.2 repairs a problem on Windows, and nobody has tried it on a Mac yet. It is also the line for Linux, where only the automatic tests have run:

```sh
curl -fsSL https://raw.githubusercontent.com/Gordontbemean/nextshift/v0.1.1/install.sh | NEXTSHIFT_LANGUAGE=en sh
```

You would rather not run a script from the internet, or the line cannot download it? On the GitHub page press Code, then Download ZIP, unpack it, look at it, and run `node bin/nextshift.js install --language en` in its folder. There are no dependencies.

### After the install

Open a new chat in Codex or Antigravity and send `take over`.

The page, its buttons and the messages of nextshift are in English in this version. There is also a [Chinese version](README.zh-CN.md). It is the same program: to change it, run the install line of the other version, or `node "$HOME/.nextshift/app/bin/nextshift.js" config language zh`. The fixed rules for the next AI are in English in both. The AI is told to answer in the language that you used in the chat.

**What the install changes:** it copies the program to `~/.nextshift`, adds a skill named `nextshift` for each AI that you have, and adds a block of three lines, with its marks, to `~/.codex/AGENTS.md` and `~/.gemini/GEMINI.md`, so that the AI knows the words. The skill is in `~/.agents/skills` for Codex and in `~/.gemini/config/skills` for Antigravity. If you use `CODEX_HOME` or an `AGENTS.override.md`, the block goes there, because Codex reads that one. It does not touch the settings for trust, sandbox or approval.

**Check it** (this line and the next one work in PowerShell and in a terminal on a Mac):

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" doctor
```

**Take it out:**

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" uninstall
```

This removes the program, the notes, the skill and exactly that block. Files that you put into the folders of the program or the skill, or changed there, stay, and it tells you where they are. The shared notes and the settings are always deleted, also if you changed them: copy them first if you want to keep them. What Codex or Antigravity already read stays in their own chat history.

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

`node --test` runs the tests. They use made-up chats in temporary folders. On Windows they start a small program in a minimized window. `test/windows-check.ps1` and `sh test/mac-check.sh` try the install and the uninstall in a made-up user folder, the one for the Mac also the page and the new window. `node tools/takeover-check.js` goes through whole takeovers in both languages.

[MIT license](LICENSE). Not made or supported by Anthropic, OpenAI or Google.
