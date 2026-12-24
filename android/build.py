"""Builds goodnight-stories.apk: the whole app, stories and recordings included, for installing straight onto a phone.

    apt install default-jdk-headless aapt apksigner zipalign dalvik-exchange
    python3 android/build.py --android android.jar --key goodnight.jks

--android  an Android 12 framework jar (org.robolectric:android-all:12-robolectric-7732740 from Maven Central, or the SDK's android.jar)
--key      the signing key; made if it isn't there. Keep it, and keep it out of this repository: a phone only accepts an
           update signed with the same key. With a new key, uninstall the old app first (nothing is lost).
"""
import argparse, os, shutil, subprocess, tempfile, time
from pathlib import Path
here = Path(__file__).resolve().parent; app = here.parent
a = argparse.ArgumentParser(); a.add_argument("--android", required=True); a.add_argument("--key", required=True); a.add_argument("--out", default=str(app / "goodnight-stories.apk"))
a = a.parse_args(); jar, key, out = (str(Path(x).resolve()) for x in (a.android, a.key, a.out))
def run(*c, cwd=None): subprocess.run([str(x) for x in c], check=True, cwd=cwd)
with tempfile.TemporaryDirectory() as t:
    t = Path(t); assets = t / "assets"; assets.mkdir()
    for f in ("index.html", "style.css", "art.js", "app.js", "stories.json", "voice.json"): shutil.copy(app / f, assets)
    for d in ("audio", "fonts", "icons"): shutil.copytree(app / d, assets / d)
    res = t / "res"; shutil.copytree(here / "res", res); (res / "drawable-nodpi").mkdir(exist_ok=True); shutil.copy(app / "icons/icon-512.png", res / "drawable-nodpi/icon.png")
    run("aapt2", "compile", "--dir", res, "-o", t / "res.zip")
    version = str(int(time.time() // 60 - 29_000_000))
    run("aapt2", "link", "-I", jar, "--manifest", here / "AndroidManifest.xml", "--min-sdk-version", "26", "--target-sdk-version", "31",
        "--version-code", version, "--version-name", time.strftime("%Y.%m.%d"), "-A", assets, "-0", "mp3", "-0", "arsc", "-o", t / "a.apk", t / "res.zip")
    run("javac", "-nowarn", "--release", "8", "-classpath", jar, "-d", t / "classes", *here.glob("java/**/*.java"), cwd=t)
    run("dalvik-exchange", "--dex", "--min-sdk-version=26", f"--output={t}/classes.dex", t / "classes")
    run("aapt", "add", "a.apk", "classes.dex", cwd=t)
    run("zipalign", "-f", "-p", "4", t / "a.apk", t / "b.apk")
    if not os.path.exists(key):
        run("keytool", "-genkeypair", "-keystore", key, "-storepass", "goodnight", "-alias", "goodnight", "-keyalg", "RSA", "-keysize", "2048", "-validity", "20000", "-dname", "CN=Goodnight Stories")
    run("apksigner", "sign", "--ks", key, "--ks-pass", "pass:goodnight", "--out", out, t / "b.apk")
run("apksigner", "verify", "--print-certs", out)
print(out, round(os.path.getsize(out) / 1e6, 1), "MB")
