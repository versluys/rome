"""Runs inside the Parler-TTS environment: speak each job in a voice described in words."""
import json
import sys
import time
from pathlib import Path

import soundfile as sf
import torch
from huggingface_hub import snapshot_download
from parler_tts import ParlerTTSForConditionalGeneration
from transformers import AutoTokenizer

plan = json.loads(Path(sys.argv[1]).read_text())
end = time.time() + 60 * plan["minutes"]
where = snapshot_download(plan["model"], revision=plan["revision"], local_dir=plan["models"])
model = ParlerTTSForConditionalGeneration.from_pretrained(where).eval()
words = AutoTokenizer.from_pretrained(where)
descr = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
for j in plan["jobs"]:
    out = Path(j["out"])
    if out.exists() or (time.time() > end and not j.get("must")):
        continue
    t = time.time()
    torch.manual_seed(j["seed"])
    d, p = descr(j["voice"], return_tensors="pt"), words(j["text"], return_tensors="pt")
    with torch.inference_mode():
        wav = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask, prompt_input_ids=p.input_ids,
                             prompt_attention_mask=p.attention_mask, max_new_tokens=int(86 * j["longest"]))
    wav = wav.float().numpy().squeeze()
    sf.write(out, wav, model.config.sampling_rate)
    print(f"  {out.name}: {len(wav) / model.config.sampling_rate:.1f}s of speech in {time.time() - t:.0f}s", flush=True)
