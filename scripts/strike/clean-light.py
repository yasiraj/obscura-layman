"""Take the render grain out of the baked room light, one wall at a time.
Light from the sky and the lamps is soft, so what is sharp in a bake is noise.
Usage: clean-light.py <maps dir> <in dir> <out dir> [ids...]"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

SPREAD = (1/16, 1/4, 3/8, 1/4, 1/16)

def linear(v):
    return np.where(v <= .04045, v/12.92, ((v+.055)/1.055)**2.4)

def gamma(v):
    return np.where(v < .0031308, 12.92*v, 1.055*np.maximum(v, 1e-9)**(1/2.4)-.055)

def shifted(a, dy, dx):
    h, w = a.shape[:2]
    return a[np.clip(np.arange(h)+dy, 0, h-1)][:, np.clip(np.arange(w)+dx, 0, w-1)]

def middle(a):
    """Lone bright or dark specks give way to the middle of their neighbours."""
    ring = np.stack([shifted(a, y, x) for y in (-1, 0, 1) for x in (-1, 0, 1)])
    return np.median(ring, 0)

def blur(a, step, edge):
    """One pass of a widening blur that stops where the light really changes."""
    out = np.zeros_like(a)
    weight = np.zeros(a.shape[:2]+(1,))
    guide = np.log(a.mean(-1, keepdims=True)+.004)
    for j, y in enumerate(SPREAD):
        for i, x in enumerate(SPREAD):
            dy, dx = (j-2)*step, (i-2)*step
            k = y*x*np.exp(-np.abs(shifted(guide, dy, dx)-guide)/edge)
            out += shifted(a, dy, dx)*k
            weight += k
    return np.where(weight > 1e-7, out/np.maximum(weight, 1e-7), a)

def buried(patch):
    """Texels inside another wall get no light at all. Fill them from the wall beside them."""
    light = patch.mean(-1)
    good = light > .1*np.percentile(light, 60)
    if good.all() or good.mean() < .15: return patch
    a, known = patch.copy(), good.copy()
    for _ in range(max(patch.shape[:2])):
        if known.all(): break
        total, count = np.zeros_like(a), np.zeros(known.shape)
        for y, x in ((0, 1), (1, 0), (0, -1), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            k = shifted(known, y, x).astype(float)
            total += shifted(a, y, x)*k[..., None]
            count += k
        new = ~known & (count > 0)
        a[new] = total[new]/count[new][:, None]
        known |= new
    return a

def clean(patch):
    a = middle(buried(patch))
    for step, edge in ((1, 1.2), (2, .8), (4, .5), (2, .4), (1, .4)):
        if min(a.shape[:2]) > step*2:
            a = blur(a, step, edge)
    # Colour changes even more slowly than brightness.
    light = a.mean(-1, keepdims=True)
    tint = a/(light+1e-5)
    for step in (1, 2, 4, 8):
        if min(a.shape[:2]) > step*2:
            tint = blur(tint*light, step, 9)/(blur(np.repeat(light, 3, -1), step, 9)+1e-5)
    return light*tint

maps, source, out = map(Path, sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)
noise = np.random.default_rng(4)
for name in sys.argv[4:] or [p.stem for p in sorted(maps.glob('*.json'))]:
    faces = json.loads((maps/(name+'.json')).read_text())['faces']
    raw = source/(name+'.npy')
    light = np.load(raw).astype(float) if raw.exists() else linear(np.asarray(Image.open(source/(name+'.webp')).convert('RGB'))/255.)
    size = light.shape[0]
    done = light.copy()
    for f in faces:
        uv = np.array(f['uv'])*size-.5
        # The bake counts rows from the bottom, the picture from the top.
        x0, x1 = round(uv[:, 0].min()), round(uv[:, 0].max())
        y0, y1 = size-1-round(uv[:, 1].max()), size-1-round(uv[:, 1].min())
        if x1-x0 < 1 or y1-y0 < 1: continue
        patch = clean(light[y0:y1+1, x0:x1+1])
        rows, cols = np.arange(y0-1, y1+2), np.arange(x0-1, x1+2)
        done[rows[:, None].clip(0, size-1), cols[None].clip(0, size-1)] = patch[(rows-y0).clip(0, y1-y0)][:, (cols-x0).clip(0, x1-x0)]
    # A trace of dither hides the steps of an 8-bit file in dark rooms.
    byte = 255*gamma(np.clip(done, 0, 1))+noise.uniform(-.5, .5, done.shape[:2]+(1,))
    path = out/(name+'.webp')
    Image.fromarray(np.uint8(np.clip(np.rint(byte), 0, 255))).save(path, quality=94, method=6)
    print(name, len(faces), 'walls', path.stat().st_size//1024, 'KiB', flush=True)
