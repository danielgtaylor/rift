"""Rebuild Rift's guitar bank from FreePats FSBS Direct (2022-09-11, CC0)."""

import argparse
import base64
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal


PICKS = [
    ("C2_s1", 36, [1, 2, 3, 4]),
    ("E2_s1", 40, [1, 3, 2, 4]),
    ("A2_s2", 45, [1, 4, 2, 3]),
    ("D3_s3", 50, [1, 4]),
    ("G3_s4", 55, [1, 2]),
    ("B3_s5", 59, [1, 2]),
    ("E4_s6", 64, [1, 2]),
    ("C5_s6", 72, [1, 3]),
]


def take(path, note):
    samples, rate = sf.read(path)
    if rate != 48000 or samples.ndim != 1:
        raise ValueError(f"Expected mono 48 kHz input at {path}")
    start = max(0, np.argmax(abs(samples) > 0.28 * abs(samples).max()) - 180)
    audio = signal.resample_poly(samples[start : start + rate * 2], 1, 2)
    audio[:30] *= np.linspace(0, 1, 30)

    # Match the phase of the last 100 ms to an earlier section of the note.
    frequency = 440 * 2 ** ((note - 69) / 12)
    end = round(24000 * 1.15)
    tail = audio[end - 2400 : end]
    target = round(24000 * round(frequency * 0.38) / frequency)
    delta = round(24000 / frequency * 0.6)

    def earlier(n):
        return audio[end - 2400 - n : end - n]

    loop = max(range(target - delta, target + delta), key=lambda n: np.corrcoef(tail, earlier(n))[0, 1])
    weight = np.linspace(0, 1, 2400)
    tail[:] = tail * (1 - weight) + earlier(loop) * weight
    pcm = np.clip(np.rint(31000 * audio[:end]), -32767, 32767).astype("<i2")
    return {"loop": loop, "pcm": base64.b64encode(pcm).decode("ascii")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bridge", type=Path, help="Path to the extracted samples/bridge directory")
    parser.add_argument("--output", type=Path, default=Path("src/assets/bridge.json"))
    args = parser.parse_args()
    bank = []
    for key, root, picks in PICKS:
        takes = [take(args.bridge / f"{key}_{pick:02d}.flac", root) for pick in picks]
        bank.append({"root": root, "takes": takes})
    args.output.write_text(json.dumps(bank, indent=2) + "\n")
