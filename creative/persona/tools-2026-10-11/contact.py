"""contact.py out.jpg "Title" file1::label1 file2::label2 ... -> one numbered contact sheet (3 columns) for ticking."""
import sys
from PIL import Image, ImageDraw, ImageFont

out, title, items = sys.argv[1], sys.argv[2], [a.split("::") for a in sys.argv[3:]]
COLS, CW, CH, PAD, LAB = 3, 1180, 700, 40, 86
F = "/System/Library/Fonts/Helvetica.ttc"
f_lab, f_num, f_title = ImageFont.truetype(F, 40), ImageFont.truetype(F, 46, index=1), ImageFont.truetype(F, 56, index=1)
rows = (len(items) + COLS - 1) // COLS
W = PAD + COLS * (CW + PAD)
H = 150 + rows * (CH + LAB + PAD) + PAD
sheet = Image.new("RGB", (W, H), (246, 245, 242))
d = ImageDraw.Draw(sheet)
d.text((PAD, 50), title, fill=(30, 30, 34), font=f_title)
for i, (path, label) in enumerate(items):
    r, c = divmod(i, COLS)
    x0, y0 = PAD + c * (CW + PAD), 150 + r * (CH + LAB + PAD)
    im = Image.open(path).convert("RGB")
    im.thumbnail((CW, CH), Image.LANCZOS)
    d.rectangle([x0, y0, x0 + CW, y0 + CH], fill=(232, 230, 226))
    sheet.paste(im, (x0 + (CW - im.width) // 2, y0 + (CH - im.height) // 2))
    d.text((x0, y0 + CH + 18), f"{i + 1}", fill=(200, 40, 90), font=f_num)
    d.text((x0 + 70, y0 + CH + 22), label, fill=(40, 40, 44), font=f_lab)
sheet.save(out, quality=88)
print(out, sheet.size)
