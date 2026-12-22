"""Runs inside the Whisper environment: write down what an open speech recognizer (Whisper small, MIT
license) hears in each file. It is the only check on whether a line can be understood."""
import json
import sys
from pathlib import Path

from faster_whisper import WhisperModel
from huggingface_hub import snapshot_download

plan = json.loads(Path(sys.argv[1]).read_text())
where = snapshot_download(plan["model"], revision=plan["revision"], local_dir=plan["models"])
model = WhisperModel(where, device="cpu", compute_type="int8")
heard = {}
for j in plan["jobs"]:
    segs, _ = model.transcribe(j["file"], language=j["language"], beam_size=5, condition_on_previous_text=False)
    heard[j["file"]] = " ".join(s.text.strip() for s in segs)
Path(plan["out"]).write_text(json.dumps(heard))
