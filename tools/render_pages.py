"""Render each page of an official blank form PDF to a PNG background image.

Usage:  python tools/render_pages.py source-forms/Form_6_English.pdf public/forms/form6
"""
import sys
from pathlib import Path

import pymupdf

DPI = 150


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    pdf, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open(pdf)
    for i, page in enumerate(doc, start=1):
        target = out / f"page{i}.png"
        page.get_pixmap(dpi=DPI).save(target)
        print(f"{target}  ({page.rect.width:.0f} x {page.rect.height:.0f} pt)")


if __name__ == "__main__":
    main()
