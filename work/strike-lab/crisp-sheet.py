# python3 crisp-sheet.py <dir> <out.png> <x> <y> <name-quality> [...]   Before over after at 60, 80 and 100%, cut at 100% zoom.
import sys, os
from PIL import Image
d, out, x, y, names = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5:]
W, H = 620, 400
s = Image.new('RGB', (3 * W + 20, len(names) * (2 * H + 20)))
for n, name in enumerate(names):
    for k, kind in enumerate(('before', 'after')):
        for c, p in enumerate((60, 80, 100)):
            f = f'{d}/{name}-{p}-{kind}.png'
            if not os.path.exists(f): continue
            i = Image.open(f).convert('RGB')
            if i.width != 2560: i = i.resize((2560, 1600), Image.BILINEAR)
            s.paste(i.crop((x, y, x + W, y + H)), (c * (W + 10), n * (2 * H + 20) + k * (H + 10)))
s.save(out)
