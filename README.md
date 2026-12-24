# Goodnight Stories

Six narrated bedtime stories for a five-year-old, on a phone held upright. A web app that installs on Android,
opens full screen and works without internet.

- **Narrator**: recorded in advance with the Reverb-TTS voice model (voice `en_female_narrator`). Each word lights up as it is read.
- **Choices**: two picture choices in each story. If nobody taps for 14 seconds, the story chooses and carries on.
- **Taps**: things in the pictures move and play a soft note. The narrator is never interrupted.
- **Ending**: the characters fall asleep, the screen goes dark, and the phone is allowed to switch its screen off.
- **Narrator on / You read** (top right): turns the voice and automatic page turning off, for reading aloud yourself.

## Install on the phone
Open the site link in Chrome, tap **⋮**, then **Install app** or **Add to Home screen**.
Wait for "All stories saved" at the bottom (about 9 MB). After that it works without internet.

## Change or add a story
Words, choices and pictures are all in `stories.json`. A picture is written as `place|thing x y size|thing:mood x y size`;
the places and things are listed in `art.js`.

1. Edit `stories.json`.
2. Record the narrator: `python3 tools/narrate.py` (what it needs is at the top of that file). Only changed lines are
   recorded, and each is checked for misread words. To try another reading of one line: `--only moon-1 --again --seed 20`.
3. Run `python3 tools/build.py`, so that installed phones pick up the change.

## Credits
Narration made with [Reverb-TTS](https://huggingface.co/software-mansion/Reverb-TTS) by Software Mansion (CC BY-NC 4.0,
so the recordings are for non-commercial use only). Fonts: Andika and Grandstander (SIL Open Font License, see `FONT-LICENSE.txt`).
