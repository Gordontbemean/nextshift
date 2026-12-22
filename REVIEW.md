# State of the review, 22 December 2026

The review of the code is done, and no blocking point is open. Some trials are still open, so this is not a release yet.

Codex reviewed the code of Claude in four rounds. The last point was about masking: no rule over words can know if a word after "password:" is a password or a part of a wish. Codex and Claude did not agree if this still blocks a release. Gemini decided the neutral question: it does not, because the next AI must read a sentence with a mask as a limit and ask, and the README names it. Gemini also checked the changes after the fourth round.

**Known, small, open**
- The page can count a word after "password" that was left out of the notes afterwards.
- A step without a saved folder can be shown as "a file outside the project".
- If the folder of `CODEX_HOME` is replaced by a link to another configured folder, and `CODEX_HOME` then names that other folder, install does not notice the change.

**Tried with this version, on Windows 11**
- One takeover each with Codex and Antigravity in a real window, on a copy of a middle size project: the page, the question if the folder can be trusted, the permission for the command, OPENED, the right task and all limits repeated, the wait for the yes, and then the task itself. Nothing was changed outside of the two files of the task, and there was no commit.
- In the Codex trial, the first two windows showed only "Your workspace is out of credits". A background program of Codex still used an older account of the author. The third window was opened by hand, with the same first message and with `codex --no-daemon`. After this, the text for a window without an answer got a hint about such errors.

**Not tried**
- macOS and Linux.
- The words "take over" and 接手 in a real chat. The trials used the word "nextshift", because the computer of the author has older rules for the other two.
- The one line install from GitHub, because the repository is not public yet.
