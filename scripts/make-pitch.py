#!/usr/bin/env python3
"""Render pitch.md to pitch.pdf with no dependencies (plain PDF text)."""
import pathlib
import textwrap

ROOT = pathlib.Path(__file__).resolve().parent.parent
lines = []
for raw in (ROOT / "pitch.md").read_text().splitlines():
    line = raw.strip()
    if line.startswith("# "):
        lines.append(("", 18, True))
        lines.append((line[2:], 18, True))
    elif line.startswith("## "):
        lines.append(("", 13, True))
        lines.append((line[3:], 13, True))
    elif line.startswith("- "):
        for i, part in enumerate(textwrap.wrap(line[2:], 92)):
            lines.append((("  - " if i == 0 else "    ") + part, 10, False))
    elif line:
        for part in textwrap.wrap(line.replace("**", ""), 96):
            lines.append((part, 10, False))
    else:
        lines.append(("", 10, False))

pages, page, y = [], [], 770
for text, size, bold in lines:
    step = size + 5
    if y - step < 50:
        pages.append(page)
        page, y = [], 770
    y -= step
    if text:
        page.append((text, size, bold, y))
    else:
        y -= 4
pages.append(page)


def esc(s):
    return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").encode("latin-1", "replace").decode("latin-1")


objects = []
def add(body):
    objects.append(body if isinstance(body, bytes) else body.encode("latin-1"))
    return len(objects)

font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
font_bold = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>")
page_ids = []
for page in pages:
    stream = "\n".join(
        f"BT /{'FB' if bold else 'F'} {size} Tf 48 {y} Td ({esc(text)}) Tj ET"
        for text, size, bold, y in page
    )
    content = add(f"<< /Length {len(stream)} >>\nstream\n{stream}\nendstream")
    page_ids.append(add(
        f"<< /Type /Page /Parent PAGES /MediaBox [0 0 595 842] "
        f"/Resources << /Font << /F {font} 0 R /FB {font_bold} 0 R >> >> "
        f"/Contents {content} 0 R >>"))
pages_id = add(f"<< /Type /Pages /Kids [{' '.join(f'{i} 0 R' for i in page_ids)}] /Count {len(page_ids)} >>")
objects = [o.replace(b"PAGES", f"{pages_id} 0 R".encode()) for o in objects]
catalog = add(f"<< /Type /Catalog /Pages {pages_id} 0 R >>")

out = bytearray(b"%PDF-1.4\n")
offsets = []
for i, body in enumerate(objects, 1):
    offsets.append(len(out))
    out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
xref = len(out)
out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
for off in offsets:
    out += f"{off:010d} 00000 n \n".encode()
out += f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
(ROOT / "pitch.pdf").write_bytes(out)
print(f"pitch.pdf: {len(pages)} pages, {len(out)} bytes")
