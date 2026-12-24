# Goodnight Stories

Ten narrated bedtime stories and one longer story in five chapters for a five-year-old, on a phone held upright. A web app that installs on Android,
opens full screen and works without internet.

- **Narrator**: recorded in advance with the Reverb-TTS voice model (voice `en_female_narrator`). Each word lights up as it is read.
- **Choices**: two picture choices in each story. If nobody taps for 14 seconds, the story chooses and carries on.
- **The Night Post**: one chapter a night. The phone remembers which chapter is next, and what was chosen in earlier chapters.
  A chapter opens when the one before it has been read to the end; read chapters can be played again.
- **Play a few in a row**: tap up to three stories in order, then Start. The Night Post plays its next chapter. A short card shows between
  stories, where you can stop; the screen only goes dark after the last one.
- **Taps**: things in the pictures move and play a soft note. The narrator is never interrupted.
- **Ending**: the characters fall asleep, the screen goes dark, and the phone is allowed to switch its screen off.
- **Narrator on / You read** (top right): turns the voice and automatic page turning off, for reading aloud yourself.

## Install on the phone
On the phone, download [goodnight-stories.apk](https://github.com/LuckyBrad08/goodnight-stories/raw/main/goodnight-stories.apk)
and open it. Everything is inside the app, so it never needs the internet.

It also runs as a website (GitHub Pages) and works without internet once it says "All stories saved". Many versions of Chrome
only allow one installed web app per web address, so if another app from the same `github.io` address is installed,
Chrome says "already installed". That is why there is an Android app too.

## Change or add a story
Words, choices and pictures are all in `stories.json`. A picture is written as `place|thing x y size|thing:mood x y size`;
the places and things are listed in `art.js`.
A story with `chapters` is a list of stories; `"on":"night1.0"` picks the words that match the first choice made in chapter `night1`.

1. Edit `stories.json`.
2. Record the narrator: `python3 tools/narrate.py` (what it needs is at the top of that file). Only changed lines are
   recorded, and each is checked for misread words. To try another reading of one line: `--only moon-1 --again --seed 20`.
3. Run `python3 tools/build.py`, so that the website picks up the change.
4. Rebuild the Android app: see the top of `android/build.py`.

## Credits
Narration made with [Reverb-TTS](https://huggingface.co/software-mansion/Reverb-TTS) by Software Mansion (CC BY-NC 4.0,
so the recordings are for non-commercial use only). Fonts: Andika and Grandstander (SIL Open Font License, see `FONT-LICENSE.txt`).
