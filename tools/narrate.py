"""Records the narrator for the bedtime stories, using the Reverb-TTS voice model on this computer.

    pip install reverb-tts faster-whisper soundfile          (ffmpeg must be installed too)
    python narrate.py

The first run downloads the models. Only lines whose words, voice or speed changed are recorded again.
Each line is read back by a speech recogniser: if a word was misread the line is recorded again, and the
recogniser also says when each word is spoken, so that it can light up. The voice itself is never cut or stretched.
Writes audio/*.mp3 and voice.json.
"""
import argparse, difflib, hashlib, json, re, subprocess
from pathlib import Path
import numpy as np

SAY = {"Giraffe": "Jiraffe"}                    # words the voice gets wrong, spelled the way they sound: {"Zuri": "Zoori"}
NAMES = "Fern, Nell, Zuri, Pim, Bo, Dot, Puffin, Posy, Ember, Hazel"   # helps the recogniser to spell the characters
TAKES = 5                         # how often a misread line is tried
LOUDNESS = -19
APP = Path(__file__).resolve().parent.parent
DIGITS = {str(i + 1): w for i, w in enumerate("one two three four five six seven eight nine ten".split())}


def lines(book):
    """Every spoken line as (key, text). app.js builds the same keys."""
    yield "goodnight", book["goodnight"]
    for s in [c for s in book["stories"] for c in s.get("chapters", [s])]:
        for i, step in enumerate(s["flow"]):
            k = f"{s['id']}-{i}"
            if "ask" in step:
                yield k, step["ask"]
                for side in "ab":
                    for j, p in enumerate(step[side]["p"]): yield f"{k}{side}{j}", p["t"]
            elif isinstance(step["t"], list):
                for side, t in zip("ab", step["t"]): yield k + side, t
            else: yield k, step["t"]


def spoken(text):
    for a, b in SAY.items(): text = re.sub(rf"\b{a}\b", b, text)
    return text.replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")


def plain(word):
    return re.sub(r"[^a-z0-9]", "", word.lower().replace("’", ""))


def listen(ear, wav, rate, text):
    """-> (misread words, start time of each word of the text, when the last word ends)"""
    import scipy.signal as sig
    x = sig.resample_poly(wav, 16000, rate).astype(np.float32)
    segs, _ = ear.transcribe(x, language="en", beam_size=5, word_timestamps=True, hotwords=NAMES, condition_on_previous_text=False)
    heard = [(DIGITS.get(plain(w.word), plain(w.word)), w.start, w.end) for s in segs for w in s.words if plain(w.word)]
    want = [plain(w) for w in text.split()]
    # line the two up letter by letter, so that "treetops" and "tree tops" still match
    a, b = "".join(want), "".join(h[0] for h in heard)
    ta = [h[1] + (h[2] - h[1]) * i / len(h[0]) for h in heard for i in range(len(h[0]))]
    where, wrong = {}, []
    for o, i, j, p, q in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if o == "equal": where.update({i + n: ta[p + n] for n in range(j - i)})
    starts, pos = [], 0
    for w in want:
        hit = [n for n in range(pos, pos + len(w)) if n in where]
        if len(hit) < len(w) * .5: wrong.append(w)
        starts.append(where[hit[0]] if hit else None); pos += len(w)
    extra = len(b) - len(a)
    if extra > 4: wrong.append(f"(+{extra} letters)")
    known = [i for i, s in enumerate(starts) if s is not None] or [0]
    if starts[known[0]] is None: starts[known[0]] = 0
    starts = np.maximum.accumulate(np.interp(range(len(want)), known, [starts[i] for i in known]))
    return wrong, starts, heard[-1][2] if heard else 0


def trim(wav, rate):
    """Only the silence before the first word and after the last one goes."""
    n = rate // 100; loud = np.array([np.sqrt(np.mean(wav[i:i + n] ** 2)) for i in range(0, len(wav) - n, n)])
    on = np.flatnonzero(loud > loud.max() * .012)
    a, b = max(0, on[0] * n - rate // 12), min(len(wav), (on[-1] + 1) * n + rate // 5)
    out = wav[a:b].copy(); f = rate // 50
    out[:f] *= np.linspace(0, 1, f); out[-f:] *= np.linspace(1, 0, f)
    return out


def save(wav, rate, path):
    raw = ["ffmpeg", "-y", "-hide_banner", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-"]; data = wav.astype(np.float32).tobytes()
    log = subprocess.run(raw + ["-af", "loudnorm=print_format=json", "-f", "null", "-"], input=data, capture_output=True, check=True).stderr.decode()
    info = json.loads(log[log.rindex("{"):log.rindex("}") + 1])
    gain = min(LOUDNESS - float(info["input_i"]), -1.5 - float(info["input_tp"]))     # one steady volume change, nothing that moves
    subprocess.run(raw + ["-af", f"volume={gain}dB", "-b:a", "64k", str(path)], input=data, capture_output=True, check=True)


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--voice", default="en_female_narrator"); a.add_argument("--speed", type=float, default=.92)
    a.add_argument("--model", default="software-mansion/Reverb-TTS"); a.add_argument("--variant", default="fp16")
    a.add_argument("--ear", default="small", help="the faster-whisper model that checks the reading")
    a.add_argument("--only", default="", help="only keys starting with this"); a.add_argument("--again", action="store_true", help="record them even if unchanged")
    a.add_argument("--seed", type=int, default=1)
    a = a.parse_args()
    book = json.loads((APP / "stories.json").read_text(encoding="utf-8")); listing = APP / "voice.json"
    done = json.loads(listing.read_text()) if listing.exists() else {}
    every = list(lines(book)); order = {k: i for i, (k, _) in enumerate(every)}
    mark = lambda t: hashlib.sha1(f"reverb|{a.voice}|{a.speed}|{spoken(t)}".encode()).hexdigest()[:10]
    todo = [(k, t) for k, t in every if k.startswith(a.only) and (a.again or not (APP / f"audio/{k}.mp3").exists() or done.get(k, {}).get("h", "")[:10] != mark(t))]
    (APP / "audio").mkdir(exist_ok=True)
    if todo:
        from reverb_tts import TTS
        from faster_whisper import WhisperModel
        tts = TTS.from_pretrained(a.model, variant=a.variant); voice = tts.preset_voice(a.voice); rate = tts.sample_rate
        ear = WhisperModel(a.ear, device="cpu", compute_type="int8")
    for k, t in todo:
        best = None
        for seed in range(a.seed, a.seed + TAKES):
            wav = trim(np.asarray(tts.generate(spoken(t), voice, language="en", seed=seed, speed=a.speed), np.float32).ravel(), rate)
            wrong, starts, end = listen(ear, wav, rate, t)
            if len(wav) / rate - end > 1: wrong.append("(sound after the last word)")
            if best is None or len(wrong) < len(best[0]): best = (wrong, starts, wav, seed)
            if not wrong: break
        wrong, starts, wav, seed = best
        save(wav, rate, APP / f"audio/{k}.mp3")
        # the seed is part of the mark, so that a new take replaces the one saved on phones
        done[k] = {"h": f"{mark(t)}{seed}", "d": round(len(wav) / rate, 2), "t": [round(float(s) + .06, 2) for s in starts]}
        done = {x: done[x] for x in sorted((x for x in done if x in order), key=order.get)}
        listing.write_text("{\n" + ",\n".join(f'"{x}":{json.dumps(v, separators=(",", ":"))}' for x, v in done.items()) + "\n}\n")
        print(k, done[k]["d"], f"take {seed - a.seed + 1}", "CHECK: " + ", ".join(wrong) if wrong else "", flush=True)
    for f in (APP / "audio").glob("*.mp3"):
        if f.stem not in order: f.unlink()
    print(len(done), "lines,", round(sum(v["d"] for v in done.values()) / 60, 1), "minutes")


if __name__ == "__main__": main()
