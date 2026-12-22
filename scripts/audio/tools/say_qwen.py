"""Runs inside the Qwen environment: speak each job and save the raw take. See ../voices.py."""
import json
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from huggingface_hub import snapshot_download
from qwen_tts import Qwen3TTSModel

plan = json.loads(Path(sys.argv[1]).read_text())
end = time.time() + 60 * plan["minutes"]
where = snapshot_download(plan["model"], revision=plan["revision"], local_dir=plan["models"])
torch.set_num_threads(4)
model = Qwen3TTSModel.from_pretrained(where, device_map="cpu", dtype=torch.float32, attn_implementation="sdpa")
for j in plan["jobs"]:
    out = Path(j["out"])
    if out.exists() or (time.time() > end and not j.get("must")):
        continue
    t = time.time()
    torch.manual_seed(j["seed"])
    wavs, sr = model.generate_voice_design(text=j["text"], language=j["language"], instruct=j["voice"], max_new_tokens=int(12.5 * j["longest"]),
                                           do_sample=True, temperature=0.9, top_p=1.0, top_k=50)
    sf.write(out, wavs[0], sr)
    print(f"  {out.name}: {len(wavs[0]) / sr:.1f}s of speech in {time.time() - t:.0f}s", flush=True)
