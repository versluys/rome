"""Runs inside the Whisper environment: write down what an open speech recognizer (Whisper small, MIT
license) hears in each file. It is the only check on whether a line can be understood."""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from faster_whisper import WhisperModel
from huggingface_hub import snapshot_download

plan = json.loads(Path(sys.argv[1]).read_text())
where = snapshot_download(plan["model"], revision=plan["revision"], local_dir=plan["models"])
model = WhisperModel(where, device="cpu", compute_type="int8")
heard = {}


def samples(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype="<f4")


for j in plan["jobs"]:
    segs, _ = model.transcribe(samples(j["file"]), language=j["language"], beam_size=5, condition_on_previous_text=False)
    heard[j["file"]] = " ".join(s.text.strip() for s in segs)
Path(plan["out"]).write_text(json.dumps(heard))
