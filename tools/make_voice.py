"""
Records Munim ji's voice clips with Kokoro (Apache-2.0), a neural text-to-speech model.

    pip install kokoro-onnx soundfile numpy scipy        (also needs ffmpeg)
    python tools/make_voice.py kokoro-v1.0.onnx voices-v1.0.bin

The model files are on github.com/thewh1teagle/kokoro-onnx, under Releases. The lines come from
client/src/lib/munim-lines.json and the names from tools/names.tsv. Writes one packed file of
small MP3s plus an index: { clip: [offset, bytes, milliseconds] }.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
import scipy.signal as sg
from kokoro_onnx import Kokoro

ROOT = Path(__file__).resolve().parent.parent / "client/src"
SR = 24000
VOICE = {"am_onyx": 0.45, "am_michael": 0.40, "hm_omega": 0.15}  # deep and smooth, with a touch of Indian accent


def load(model, voices):
    k = Kokoro(model, voices)
    return k, sum(k.get_voice_style(v) * w for v, w in VOICE.items())


def polish(a):
    """
    Trim, a little warmth, gentle levelling, and nothing else. Heavier treatment (pitch
    shifting, saturation, presence boost) measurably hurt how natural he sounds.
    """
    a = a.astype(np.float64)
    env = sg.filtfilt(np.ones(240) / 240, 1, np.abs(a))
    on = np.where(env > env.max() * 0.02)[0]
    a = a[max(0, on[0] - 360): on[-1] + 1800].copy()
    a += 0.10 * sg.sosfilt(sg.butter(1, [90, 200], "bp", fs=SR, output="sos"), a)
    rms = np.sqrt((a**2).mean())
    level = np.sqrt(np.maximum(sg.filtfilt(np.ones(4800) / 4800, 1, a**2, padlen=min(len(a) - 1, 14000)), 1e-8))
    a *= (rms / np.maximum(level, 0.35 * rms)) ** 0.2
    a *= 0.085 / np.sqrt((a**2).mean())
    a *= min(1, 0.92 / np.abs(a).max())
    a[:120] *= np.linspace(0, 1, 120)
    a[-900:] *= np.linspace(1, 0, 900) ** 2
    return a


def mp3(a):
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", "64k", "-f", "mp3", "-"],
                          input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout


def clips(k, style):
    for group, lines in json.loads((ROOT / "lib/munim-lines.json").read_text()).items():
        for i, l in enumerate(lines):
            a, _ = k.create(l["v"], voice=style, speed=0.92, lang="en-us")
            yield f"{group}-{i}", l["v"], polish(a)
    for row in (Path(__file__).parent / "names.tsv").read_text().splitlines():
        spellings, hindi = row.split("\t")
        # Slowed down, a name that starts with a vowel picks up a stray "l" (Ansh became "lunch").
        a, _ = k.create(hindi + "!", voice=style, speed=1.0 if hindi[0] in "अआइईउऊएऐओऔ" else 0.9, lang="hi")
        for j, s in enumerate(spellings.split()):
            yield f"name:{s}", None, polish(a) if j == 0 else None  # None: same clip as the last


if __name__ == "__main__":
    k, style = load(*sys.argv[1:3])
    blob, index, last = b"", {}, None
    for name, _, a in clips(k, style):
        if a is not None:
            data = mp3(a)
            last = [len(blob), len(data), round(len(a) / SR * 1000)]
            blob += data
        index[name] = last
    (ROOT / "assets/munim.bin").write_bytes(blob)
    (ROOT / "lib/munim-index.json").write_text(json.dumps(index, separators=(",", ":")))
    print(len(index), "clips,", len(blob) // 1024, "KB")
