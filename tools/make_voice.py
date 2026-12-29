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
VOICE = {"bm_lewis": 0.8, "hm_omega": 0.2}  # a deep voice, with a touch of Indian accent
DEEPER = 0.93  # play back this much slower: lower pitch AND a bigger chest. Speech is sped up to match


def load(model, voices):
    k = Kokoro(model, voices)
    return k, sum(k.get_voice_style(v) * w for v, w in VOICE.items())


def polish(a):
    """Trim, add chest and a little presence, even out the level."""
    a = sg.resample_poly(a.astype(np.float64), 100, round(100 * DEEPER))
    env = np.abs(sg.hilbert(a)); env = sg.filtfilt(np.ones(240) / 240, 1, env)
    on = np.where(env > env.max() * 0.02)[0]
    a = a[max(0, on[0] - 240): on[-1] + 1200]
    a = sg.sosfiltfilt(sg.butter(2, 55, "hp", fs=SR, output="sos"), a)
    a = a + 0.35 * sg.sosfilt(sg.butter(1, [80, 190], "bp", fs=SR, output="sos"), a)
    a = a + 0.18 * sg.sosfilt(sg.butter(1, [2500, 5500], "bp", fs=SR, output="sos"), a)
    level = np.sqrt(sg.filtfilt(np.ones(2400) / 2400, 1, a**2, padlen=min(len(a) - 1, 7200)).clip(1e-9))
    a = a * (0.12 / np.maximum(level, 0.03)) ** 0.45
    a = np.tanh(a / np.sqrt((a**2).mean()) * 0.13 * 1.3) / 1.3
    fade = np.linspace(0, 1, 120); a[:120] *= fade; a[-600:] *= np.linspace(1, 0, 600)
    return a


def mp3(a):
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-b:a", "48k", "-f", "mp3", "-"],
                          input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout


def clips(k, style):
    for group, lines in json.loads((ROOT / "lib/munim-lines.json").read_text()).items():
        for i, l in enumerate(lines):
            a, _ = k.create(l["v"], voice=style, speed=0.98 / DEEPER, lang="en-gb")
            yield f"{group}-{i}", l["v"], polish(a)
    for row in (Path(__file__).parent / "names.tsv").read_text().splitlines():
        spellings, hindi = row.split("\t")
        a, _ = k.create(hindi + "!", voice=style, speed=0.95 / DEEPER, lang="hi")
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
