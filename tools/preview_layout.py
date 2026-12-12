"""Draw every layout entry of a form schema onto its page images, to check positions.

Usage:  python tools/preview_layout.py public/forms/form6 out_dir [edition]

The edition is the form language key in schema.json "editions" (default: en).
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

COLOURS = {"text": "blue", "tick": "red", "circle": "purple", "boxes": "green"}


def main():
    if len(sys.argv) not in (3, 4):
        sys.exit(__doc__)
    form_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    schema = json.loads((form_dir / "schema.json").read_text(encoding="utf-8"))
    edition = schema["editions"][sys.argv[3] if len(sys.argv) == 4 else "en"]
    width = edition["page"]["width"]
    for number, name in enumerate(edition["page"]["images"], start=1):
        img = Image.open(form_dir / name).convert("RGB")
        scale = img.width / width
        draw = ImageDraw.Draw(img)
        for entry in edition["layout"]:
            if entry["page"] != number:
                continue
            colour = COLOURS[entry["kind"]]
            if entry["kind"] == "boxes":
                for row in entry["rows"]:
                    y0, y1 = row["y"]
                    for x0, x1 in zip(row["x"], row["x"][1:]):
                        draw.rectangle([x0 * scale + 2, y0 * scale + 2, x1 * scale - 2, y1 * scale - 2], outline=colour, width=2)
            else:
                x0, y0, x1, y1 = entry["box"]
                draw.rectangle([x0 * scale, y0 * scale, x1 * scale, y1 * scale], outline=colour, width=3)
                draw.text((x0 * scale + 3, y0 * scale), entry["from"], fill=colour)
        target = out / f"preview_page{number}.png"
        img.save(target)
        print(target)


if __name__ == "__main__":
    main()
