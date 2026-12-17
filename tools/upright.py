"""Rebuild Rift's soft piano layer from FreePats Upright Piano KW (2022-02-21, CC0)."""

import argparse
import base64
import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy import signal


KEYS = ["C2", "F#2", "C3", "F#3", "C4", "F#4", "C5", "F#5", "C6"]


def take(path, index):
    samples, rate = sf.read(path)
    if rate != 44100 or samples.ndim != 2:
        raise ValueError(f"Expected stereo 44.1 kHz input at {path}")
    mono = samples.mean(axis=1)
    rumble = signal.butter(2, 34, fs=rate, btype="highpass", output="sos")
    mono = signal.sosfilt(rumble, mono)
    start = max(0, np.argmax(abs(mono) > 0.035 * abs(mono).max()) - 100)
    # Preserve more of the long bass strings. Keep the natural decay and
    # fade to silence instead of looping the hammer strike.
    frames = int((3.4 - 0.14 * index) * 16000)
    audio = signal.resample_poly(mono[start:], 160, 441)[:frames]
    audio[:22] *= np.linspace(0, 1, 22)
    audio[-9000:] *= np.linspace(1, 0, 9000) ** 2
    audio *= min(0.974 / abs(audio).max(), 0.16 / np.std(audio[:16000]))
    pcm = np.rint(audio * 32767).astype("<i2")
    return {"root": 36 + 6 * index, "pcm": base64.b64encode(pcm).decode("ascii")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("samples", type=Path, help="Path to the extracted samples directory")
    parser.add_argument("--output", type=Path, default=Path("src/assets/upright.json"))
    args = parser.parse_args()
    bank = [take(args.samples / f"{key}vL.flac", i) for i, key in enumerate(KEYS)]
    args.output.write_text(json.dumps(bank, indent=2) + "\n")
