# Privacy

[Chinese version](PRIVACY.zh-CN.md)

**What nextshift reads:** the chats that Claude Code saves in `~/.claude/projects` (or in `CLAUDE_CONFIG_DIR`). It reads them to find the newest one, only when you start a handover or run `doctor` (which only counts them). It never changes them.

**What leaves your computer because of nextshift itself:** nothing. The program makes no connection to the internet. The page with the preview is served by your own computer to your own browser (127.0.0.1), with a random secret, and it ends after your decision or after 30 minutes. An extension of your browser that may read pages can read this one too. A program that runs on your computer with your rights, also an AI that may run commands without asking you, could change the settings of nextshift or press the button in your place. nextshift tells the AI not to, but it cannot prevent it.

**What the other company gets:** after you press Share, Codex (OpenAI) or Antigravity (Google) reads the notes: the text on the page as you left it, the path of the project folder, and fixed rules. From then on it is in their chat history, and your terms with them count. nextshift cannot take it back, also not with `uninstall`.

**What is in the notes:** your messages, answers of Claude (shortened), its task list and summary, and its last steps: the name of the tool and the file, if it is in the project. No commands and no descriptions from these steps. But your messages and the answers can name anything that was in the chat, for example names of people, customers or files. That is why you see the text first.

**What is masked:** private keys, common kinds of access keys, passwords in web addresses, and values after words like "password" or "api key". This does not find everything. The path of the project folder is not masked where the AI needs it to work; the page warns you if a password seems to be in it.

**What stays on your computer:** the shared notes in `~/.nextshift/notes`, and the state of each handover in `~/.nextshift/state`. At the next handover, nextshift deletes each handover whose state and notes have all been unchanged for more than seven days. `uninstall` deletes all of them. If you cancel, no notes are written.

**Turning the page off** (the box on the page, or `config preview off`) means that the notes go at once to the AI where you say "take over", and you do not see them first. This counts for all projects, for Codex and for Antigravity. The mask stays on. A change that you make on the page counts only for that one takeover: text that you deleted is still in the chat of Claude Code. So the page opens all the same if you changed the text of the same chat before, and also if nextshift is not sure about the project: you named none and the folder where you are does not tell it for certain, or the chat has messages of yours from another project. For this, nextshift keeps the file names of the chats that you changed on the page in its settings. A copy of a chat, for example a branch of it, has another name, so nextshift does not know that you changed it.
