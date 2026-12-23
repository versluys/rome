"""Runs inside the Chatterbox environment: speak each job in the voice of a made-up reference take."""
import gc
import json
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
from chatterbox.tts import ChatterboxTTS
from huggingface_hub import snapshot_download

plan = json.loads(Path(sys.argv[1]).read_text())
end = time.time() + 60 * plan["minutes"]
FILES = {False: ["ve.safetensors", "t3_cfg.safetensors", "s3gen.safetensors", "tokenizer.json"],
         True: ["ve.pt", "t3_mtl23ls_v2.safetensors", "s3gen.pt", "grapheme_mtl_merged_expanded_v1.json", "Cangjie5_TC.json"]}
for many, cls in ((False, ChatterboxTTS), (True, ChatterboxMultilingualTTS)):
    todo = [j for j in plan["jobs"] if (j["language"] != "en") == many and not Path(j["out"]).exists()]
    if not todo:
        continue
    where = snapshot_download(plan["model"], revision=plan["revision"], local_dir=plan["models"], allow_patterns=FILES[many])
    model = cls.from_local(where, "cpu")
    for j in todo:
        if time.time() > end and not j.get("must"):
            continue
        t = time.time()
        torch.manual_seed(j["seed"])
        extra = {"language_id": j["language"]} if many else {}
        wav = model.generate(j["text"], audio_prompt_path=j["reference"], exaggeration=j["push"], cfg_weight=j["cfg"], temperature=0.8, **extra)
        sf.write(j["out"], wav.squeeze(0).numpy(), model.sr)
        print(f"  {Path(j['out']).name}: {wav.shape[-1] / model.sr:.1f}s of speech in {time.time() - t:.0f}s", flush=True)
    del model
    gc.collect()
