# State of the review, 22 December 2026

The review of the code is done, and no blocking point is open. The trials are not complete, so this is not a release yet.

Codex reviewed the code of Claude in four rounds. The last point was about masking: no rule over words can know if a word after "password:" is a password or a part of a wish. Codex and Claude did not agree if this still blocks a release. Gemini decided the neutral question: it does not, because the next AI must read a sentence with a mask as a limit and ask, and the README names it. Gemini also checked the changes after the fourth round.

**Known, small, open**
- The page can count a word after "password" that was left out of the notes afterwards.
- A step without a saved folder can be shown as "a file outside the project".
- If the folder of `CODEX_HOME` is replaced by a link to another configured folder, and `CODEX_HOME` then names that other folder, install does not notice the change.

**Not tried**
- macOS and Linux.
- The words "take over" and 接手 in a real chat. The trials used the word "nextshift", because the computer of the author has older rules for the other two.
- The way through the question if a new folder can be trusted, up to OPENED. The windows opened in the right project; the opening sentence was tried on its own with both AIs.
- A real takeover with the last changes. Codex did one with the version of the third review. Antigravity did it with the versions before; with that one its automatic mode refused the command, without a person to ask.
- The one line install from GitHub, because there is no repository yet.
