"""Runs inside the Resemblyzer environment (a free speaker recognizer, Apache-2.0): 256 numbers that stand
for the voice in each file. Close numbers mean one speaker. Only used to measure; nothing of it is shipped."""
import json
import sys
import warnings
from pathlib import Path

warnings.filterwarnings("ignore")
import librosa  # noqa: E402
from resemblyzer import VoiceEncoder, preprocess_wav  # noqa: E402

plan = json.loads(Path(sys.argv[1]).read_text())
enc = VoiceEncoder("cpu", verbose=False)
out = {}
for f in plan["files"]:
    x, sr = librosa.load(f, sr=None)
    out[f] = enc.embed_utterance(preprocess_wav(x, source_sr=sr)).tolist()
Path(plan["out"]).write_text(json.dumps(out))
