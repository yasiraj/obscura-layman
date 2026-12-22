# python3 crisp-zoom.py <dir> <view> <x> <y>   Low then medium at 60%, before | after, three times enlarged.
import sys
from PIL import Image
D, v, x, y = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
s = Image.new('RGB', (1230, 820))
for r, q in enumerate(('low', 'medium')):
    for c, k in enumerate(('before', 'after')):
        i = Image.open(f'{D}/{v}-{q}-60-{k}.png').convert('RGB')
        if i.width != 2560: i = i.resize((2560, 1600), Image.BILINEAR)
        s.paste(i.crop((x, y, x + 205, y + 135)).resize((615, 405), Image.NEAREST), (c * 620, r * 410))
s.save(f'{D}/zoom-{v}.png')
