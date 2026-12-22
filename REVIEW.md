# State of the review, 22 December 2026

DRAFT, not fully reviewed. Codex reviewed the code of Claude three times (30, 15 and 3 blocking points). All were fixed, each with a test, except where noted.

**Fixed after the last review, not yet accepted by another AI**
1. `src/notes.js`: "password: **NEVER** log it" was masked and turned into its opposite; a value after "=" that begins with a Chinese "do not" was not masked.
2. `src/store.js`: the cleaning after seven days did not look at the age of the notes themselves.
3. `src/install.js`: uninstall said REMOVED although the settings could not be deleted.

**Known, small, open**
- The page can count a word after "password" that was left out of the notes afterwards.
- A step without a saved folder can be shown as "a file outside the project".
- If the folder of `CODEX_HOME` is replaced by a link to another configured folder, install does not notice the change.

**Not tried**
- macOS and Linux.
- The words "take over" and 接手 in a real chat. The trials used the word "nextshift", because the computer of the author has older rules for the other two.
- The way through the question if a new folder can be trusted, up to OPENED. The windows opened in the right project; the opening sentence was tried on its own with both AIs.
- Antigravity with the version after the second review: its automatic mode refused the command once, without a person to ask. It worked with the versions before.
