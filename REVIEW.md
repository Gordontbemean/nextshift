# State of version 0.1.1, 22 December 2026

Another AI reviewed the code of Claude in several rounds (Codex, for two questions Gemini), and no blocking point is open. No person has read all of the code.

**Known, small, open**
- The page can count a word after "password" that was left out of the notes afterwards.
- A step without a saved folder can be shown as "a file outside the project".
- If the folder of `CODEX_HOME` is replaced by a link to another configured folder, and `CODEX_HOME` then names that other folder, install does not notice the change.
- Notes stay on the disk after an uninstall if their state file is missing or damaged.
- If the path of the program `codex` or `agy` has a percent sign in it on Windows, no new window opens. nextshift then says what to do by hand.
- If a link inside the project points to another folder later, a step can name the file in the new folder.
- With the page turned off, a chat that was started in the user folder itself counts as clear if it is the newest of all chats and the next AI is in the user folder too.
- On a Mac with a disk that tells large and small letters apart, two projects whose paths differ only in that count as one.
- With the page turned off, nobody sees two of its warnings: a password in the path of the project, and ordinary words after "password" that are not masked. The other warnings are in the notes too, for the AI.

**Tried on Windows 11**
- Install, check, change of the language and uninstall of the English and the Chinese version, in a clean user folder: all files of the user were the same before and after.
- One takeover each, just before the two languages were added, with Codex and Antigravity in a real window, on a copy of a middle size project: the page, the question if the folder can be trusted, the permission for the command, OPENED, the right task and all limits repeated, the wait for the yes, and then the task itself. Nothing was changed outside of the two files of the task, and there was no commit.
- In the Codex trial, the first two windows showed only "Your workspace is out of credits". A background program of Codex still used an older account of the author. The third window was opened by hand, with the same first message and with `codex --no-daemon`. After this, the text for a window without an answer got a hint about such errors.
- After the release, in a clean user folder with made-up practice chats, by the author: the four install lines from GitHub (the two for sh in Git Bash); 接手 in Codex 0.179.0 and "take over" in Antigravity 1.6.1. Both named the task and the limits, waited for the yes and made only the one file of the task. Because the user folder was not the real one, the skill for Codex had to be copied to the place where this Codex looked.
- This new Codex refused the start command on its own, because its default did not let it ask. It then showed the command for a terminal. With `codex -a on-request` it asked, and the takeover worked. With the default rights it could read the notes of a takeover that was already started.
- Before version 0.1.1: all tests with Node.js 20, 22, 24 and 26. Whole takeovers with a made-up `codex`, with Chinese letters, spaces, quotes, `&` and brackets in the names of the user folder and the project, in both languages: share, share after a change of the text, cancel, nobody decides, and the page turned off with the box on it. Nothing was shared without the yes. With the page off, the next takeover in the same project went on at once, and from a folder that does not tell the project the page opened all the same. Updates from the public 0.1.0, also while the page of a takeover was open. The texts of the installers without Node.js, with an old Node.js and without a connection.

**Tried on a Mac with an M1 chip**
- `test/mac-check.sh`, run by the author, who reports that everything passed: the tests, the install, the page, a new Terminal window in the right folder, OPENED, and the uninstall. The chat and the Codex in it are made up.
- One takeover with the real Codex app, by the author, who reports: the word 接手 in a new chat, the page, both limits repeated, the wait for the yes, and then only the one file of the task. The work went on in the same chat, because it was already in the project.
- Three takeovers of made-up practice chats, by the author, seen in screenshots: Codex 0.179.0 in a new Terminal window, Antigravity 1.6.1 in a new Terminal window, and the words "take over" in a new chat of the Antigravity app. Each one named the task and the limits and waited for the yes. After that each folder held only the one file of its task.
- After the release: the Chinese install line from GitHub, over an older install of the same version. It ended with 安装完成 (installed).

**Not tried**
- Linux.
