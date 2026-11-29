"""Generate every spoken prompt of the app as an MP3, in every language.

Reads the fixed phrases in public/data/prompts.json and the questions and
options in each public/forms/*/schema.json, and writes
public/audio/<lang>/<id>.mp3. Existing files are kept unless --force is given,
so adding a question only creates the new clips.

The voices come from edge-tts (free, no key). The app itself never calls a
voice service for these clips: they are plain files served with the app.

Usage:  pip install -r tools/requirements.txt
        python tools/generate_audio.py [--force]
"""
import asyncio
import json
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
VOICES = {"kn": "kn-IN-SapnaNeural", "hi": "hi-IN-SwaraNeural", "en": "en-IN-NeerjaNeural"}
RATE = "-8%"  # a little slower than normal, easier for elderly listeners


def collect():
    """Return {lang: {clip_id: text}} for every clip the app can play."""
    clips = {lang: {} for lang in VOICES}
    prompts = json.loads((PUBLIC / "data" / "prompts.json").read_text(encoding="utf-8"))
    for lang, phrases in prompts.items():
        clips[lang].update(phrases)
    for schema_path in sorted((PUBLIC / "forms").glob("*/schema.json")):
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
        for field in schema["fields"]:
            for lang, text in field["q"].items():
                clips[lang][f"q_{field['id']}"] = text
            for option in field.get("options", []):
                for lang, text in option["label"].items():
                    clips[lang][f"opt_{field['id']}_{option['value']}"] = text
    return clips


async def main(force):
    made = kept = 0
    for lang, items in collect().items():
        out_dir = PUBLIC / "audio" / lang
        out_dir.mkdir(parents=True, exist_ok=True)
        for clip_id, text in items.items():
            target = out_dir / f"{clip_id}.mp3"
            if target.exists() and not force:
                kept += 1
                continue
            await edge_tts.Communicate(text, VOICES[lang], rate=RATE).save(str(target))
            made += 1
            print(f"{lang}/{clip_id}.mp3")
    print(f"done: {made} generated, {kept} already present")


if __name__ == "__main__":
    asyncio.run(main("--force" in sys.argv))
