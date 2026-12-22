# Privacy

**What nextshift reads:** the chats that Claude Code saves in `~/.claude/projects` (or in `CLAUDE_CONFIG_DIR`). It reads them to find the newest one, only when you start a handover or run `doctor` (which only counts them). It never changes them.

**What leaves your computer because of nextshift itself:** nothing. The program makes no connection to the internet. The page with the preview is served by your own computer to your own browser (127.0.0.1), with a random secret, and it ends after your decision or after 30 minutes. An extension of your browser that may read pages can read this one too.

**What the other company gets:** after you press Share, Codex (OpenAI) or Antigravity (Google) reads the notes: the text on the page as you left it, the path of the project folder, and fixed rules. From then on it is in their chat history, and your terms with them count. nextshift cannot take it back, also not with `uninstall`.

**What is in the notes:** your messages, answers of Claude (shortened), its task list and summary, and its last steps: the name of the tool and the file, if it is in the project. No commands and no descriptions from these steps. But your messages and the answers can name anything that was in the chat, for example names of people, customers or files. That is why you see the text first.

**What is masked:** private keys, common kinds of access keys, passwords in web addresses, and values after words like "password" or "api key". This does not find everything. The path of the project folder is not masked where the AI needs it to work; the page warns you if a password seems to be in it.

**What stays on your computer:** the shared notes in `~/.nextshift/notes`, and the state of each handover in `~/.nextshift/state`. At the next handover, nextshift deletes each handover whose state and notes have all been unchanged for more than seven days. `uninstall` deletes all of them. If you cancel, no notes are written.

**Turning the preview off** (`config preview off`) means that the notes go to the other AI as soon as you say "take over". The mask stays on.
