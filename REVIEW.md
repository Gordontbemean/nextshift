# State of version 0.1.1, 22 December 2026

Another AI reviewed the code of Claude in several rounds (Codex, and Gemini for the texts and two questions), and no blocking point is open. No person has read all of the code.

**Known, small, open**
- The page can count a password in the part of a long answer of Claude that was cut off.
- No program can find every password. The mask is the same as in 0.1.0. A password without a word like "password" before it can go unnoticed. The mask also does not hide one after `password：` with a Chinese colon, after "api key" with a space, or with no sign like `:` in between (`密码 abc123`), and it can hide words around a password too (`Password: 8-16 letters`).
- With the page turned off, nextshift does not try to judge these places. It opens the page all the same if something was masked, if a message of the user has a word like password, API key, secret, token or PIN in it, if the user gave a short answer just after Claude used such a word (4 to 100 characters, with a digit (0–9) or four visible ASCII characters in a row), or if such a word stands at most 40 letters before a sign like `:` (or in a longer name like `DB_PASS_FOR_X` before it), directly before "is" or 是, or just before a word of at least six characters with both letters and digits, in the words of Claude. This is a help, not a guarantee, and the page says so next to the box. Examples that go unnoticed: `login amy / Summer2026`, `my pass Summer2026`, and `I used the password Sunshine` in the words of Claude.
- So the page can open more often than needed: in 5 of 11 real chats of the author.
- A step without a saved folder can be shown as "a file outside the project".
- If the folder of `CODEX_HOME` is replaced by a link to another configured folder, and `CODEX_HOME` then names that other folder, install does not notice the change.
- Notes stay on the disk after an uninstall if their state file is missing or damaged.
- If the path of the program `codex` or `agy` has a percent sign in it on Windows, no new window opens. nextshift then says what to do by hand.
- If a link inside the project points to another folder later, a step can name the file in the new folder.
- With the page turned off, a chat that was started in the user folder itself counts as clear if it is the newest of all chats and the next AI is in the user folder too.

**Tried on Windows 11**
- Install, check, change of the language and uninstall of the English and the Chinese version, in a clean user folder: all files of the user were the same before and after.
- One takeover each, just before the two languages were added, with Codex and Antigravity in a real window, on a copy of a middle size project: the page, the question if the folder can be trusted, the permission for the command, OPENED, the right task and all limits repeated, the wait for the yes, and then the task itself. Nothing was changed outside of the two files of the task, and there was no commit.
- In the Codex trial, the first two windows showed only "Your workspace is out of credits". A background program of Codex still used an older account of the author. The third window was opened by hand, with the same first message and with `codex --no-daemon`. After this, the text for a window without an answer got a hint about such errors.
- After the release, in a clean user folder with made-up practice chats, by the author: the four install lines from GitHub (the two for sh in Git Bash); 接手 in Codex 0.179.0 and "take over" in Antigravity 1.6.1. Both named the task and the limits, waited for the yes and made only the one file of the task. Because the user folder was not the real one, the skill for Codex had to be copied to the place where this Codex looked.
- This new Codex refused the start command on its own, because its default did not let it ask. It then showed the command for a terminal. With `codex -a on-request` it asked, and the takeover worked. With the default rights it could read the notes of a takeover that was already started.
- Before version 0.1.1: all tests with Node.js 20.0, 20, 22, 24 and 26, and the install and uninstall in Windows PowerShell 5.1 and PowerShell 7. Whole takeovers with a made-up `codex`, with Chinese letters, spaces, quotes, `&` and brackets in the names of the user folder and the project, in both languages: share, share after a change of the text, cancel, nobody decides, and the page turned off with the box on it. Nothing was shared without the yes. With the page off, the next takeover in the same project went on at once, and from a folder that does not tell the project the page opened all the same. Updates from the public 0.1.0, also while the page of a takeover was open. The texts of the installers without Node.js, with an old Node.js and without a connection.
- Before version 0.1.1 too: a long made-up chat (two files of notes) with the real Codex and the real Gemini, by a script and without a window. Both read the two files, named the limits and waited for the yes. The masked text was the same as with 0.1.0 in more than 4 million random texts. The install worked with a short Windows path for the temporary folder and in a folder that tells small and capital letters apart.
- `tools/takeover-check.js` runs whole takeovers in a made-up user folder in both languages. It found that the install of 0.1.0 fails on Windows with Node.js 22 if the name of the user folder has Chinese letters. This is repaired in 0.1.1.

**Tried on a Mac with an M1 chip**
- `test/mac-check.sh`, run by the author, who reports that everything passed: the tests, the install, the page, a new Terminal window in the right folder, OPENED, and the uninstall. The chat and the Codex in it are made up.
- One takeover with the real Codex app, by the author, who reports: the word 接手 in a new chat, the page, both limits repeated, the wait for the yes, and then only the one file of the task. The work went on in the same chat, because it was already in the project.
- Three takeovers of made-up practice chats, by the author, seen in screenshots: Codex 0.179.0 in a new Terminal window, Antigravity 1.6.1 in a new Terminal window, and the words "take over" in a new chat of the Antigravity app. Each one named the task and the limits and waited for the yes. After that each folder held only the one file of its task.
- After the release: the Chinese install line from GitHub, over an older install of the same version. It ended with 安装完成 (installed).

**Tried on GitHub, by the automatic tests of version 0.1.1**
- On Windows and Ubuntu with Node.js 20, 22 and 24, and on macOS with Node.js 20 and 22 (GitHub had no free Mac for 24 at that time): all tests, whole takeovers with a made-up `codex` in both languages, and the install and uninstall with the installers. The Mac there did not let nextshift open a window in Terminal, so this one step did not run on macOS.

**Not tried by a person**
- Linux with a real Codex or Antigravity.
- On a Mac: version 0.1.1, the English version, and the uninstall of a real install.
- "take over" in Codex and 接手 in Antigravity. Only the other word was tried in each.
