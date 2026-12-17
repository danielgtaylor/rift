"""Prepare solo bow strokes from Karoryfer x bigcat cello v1.001 (CC0)."""

import argparse
import base64
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal


RATE = 16000
# The library calls middle C "C3". Correct the average tuning of each take
# in the playback clock, preserving the player's natural pitch movements.
KEYS = [
    ("C1", 36, 5, 12),
    ("Gb1", 42, -8, 0),
    ("C2", 48, -3, 0),
    ("Gb2", 54, 4, 3),
    ("C3", 60, 2, 4),
    ("Gb3", 66, 0, 11),
    ("C4", 72, -5, 8),
]


def take(path, root, cents, length, sustain=False):
    data, rate = sf.read(path)
    if rate != 44100 or data.ndim != 1:
        raise ValueError(f"Expected mono 44.1 kHz input at {path}")
    audio = signal.resample_poly(data, 160, 441)[:round(length * RATE)]
    audio[:48] *= np.linspace(0, 1, 48)
    audio *= min(.96 / abs(audio).max(), .22 / np.std(audio[:4800]))
    loop = 0
    if sustain:
        # Crossfade into a phase-matched region of the same bow stroke.
        freq = 440 * 2 ** ((root + cents / 100 - 69) / 12)
        period = RATE / freq
        target = round(.51 * freq) * period
        tail = audio[-1920:]

        def earlier(n):
            return audio[-len(tail) - n:-n]

        candidates = range(round(target - period), round(target + period))
        loop = max(candidates, key=lambda n: np.corrcoef(tail, earlier(n))[0, 1])
        blend = np.linspace(0, 1, len(tail))
        tail[:] = tail * (1 - blend) + earlier(loop) * blend
    else:
        audio[-1200:] *= np.linspace(1, 0, 1200)
    pcm = np.rint(audio * 32767).astype("<i2")
    return {"cents": cents, "loop": loop, "pcm": base64.b64encode(pcm).decode("ascii")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("samples", type=Path, help="Path to the library's Samples folder")
    parser.add_argument("--output", type=Path, default=Path("src/assets/cello.json"))
    args = parser.parse_args()
    zones = []
    for name, root, long_cents, short_cents in KEYS:
        bow = take(args.samples / "sus" / f"{name}_f_d.wav", root, long_cents, 1.12, True)
        bite = take(args.samples / "staccato" / f"{name}_f_1.wav", root, short_cents, .4)
        zones.append({"root": root, "bow": bow, "bite": bite})
    # Separate, gentler take for the second cello's answering phrases.
    arco = take(args.samples / "sus/C3_mf_g.wav", 60, -1, 1.7)
    args.output.write_text(json.dumps({"zones": zones, "arco": arco}, indent=2) + "\n")
