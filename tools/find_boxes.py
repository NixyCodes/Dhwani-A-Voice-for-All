"""List the character boxes and tick boxes drawn on each page of a form PDF.

Government forms draw their boxes as thin vertical rules. Rules that share the
same top and bottom belong to one row of boxes, so grouping them gives the x
positions of every box edge. Copy the rows you need into the form's schema.json.

Usage:  python tools/find_boxes.py source-forms/Form_6_English.pdf
"""
import sys

import pymupdf


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    doc = pymupdf.open(sys.argv[1])
    for number, page in enumerate(doc, start=1):
        rows = {}
        for drawing in page.get_drawings():
            for item in drawing["items"]:
                if item[0] != "re":
                    continue
                r = item[1]
                if r.width <= 1.0 and r.height > 6 and 20 < r.x0 < page.rect.width - 25:
                    key = (round(r.y0), round(r.y1))
                    rows.setdefault(key, set()).add(round(r.x0 + r.width / 2, 1))
        print(f"--- page {number} ({page.rect.width:.0f} x {page.rect.height:.0f} pt)")
        for (y0, y1), xs in sorted(rows.items()):
            print(f"y {y0}-{y1}: {len(xs) - 1} boxes  x = {sorted(xs)}")


if __name__ == "__main__":
    main()
