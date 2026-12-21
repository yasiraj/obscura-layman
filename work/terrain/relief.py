"""Encode the warped, co-registered elevation grid for WebGL vertex displacement."""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage as nd
base = Path(__file__).parent
assets = base.parent.parent/'src'/'assets'
land = np.load(base/'land.npy',mmap_mode='r')
water = np.load(base/'water.npy',mmap_mode='r')
a = np.where(water,0,np.clip(land,3,3400))
# Quantization step 2 m on the coast, up to 25 m inland.
h,w=a.shape
low = a.reshape(h//4,4,w//4,4).mean((1,3))
relief = np.sqrt((low/3400).clip(0,1))*255
Image.fromarray(np.uint8(np.round(relief))).save(assets/'elevation.png',optimize=True)
# Four normalized channels of independent, deterministic sea spectrum slope and displacement.
# Fourier spectral synthesis on a periodic lattice, UVs are in metres in the ocean shader.
rng = np.random.default_rng(84694)
n = 512
y,x=np.meshgrid(np.fft.fftfreq(n),np.fft.fftfreq(n),indexing='ij')
k=np.sqrt(x*x+y*y); k[0,0]=1
falloff=(k**-1.95)*np.exp(-(.013/k)**2)*np.exp(-(k/.18)**2)
falloff[0,0]=0
def surface(direction):
    weight=.45+1.3*((x*np.cos(direction)+y*np.sin(direction))/k)**2
    spec=np.fft.fft2(rng.normal(size=(n,n)))*falloff*weight
    field=np.fft.ifft2(spec).real
    return field/np.std(field)
u=surface(.87)
v=surface(1.4)
slopex=np.roll(u,1,1)-np.roll(u,-1,1)
slopey=np.roll(u,1,0)-np.roll(u,-1,0)
channels=[slopex/slopex.std(),slopey/slopey.std(),u,v]
data=np.stack([np.uint8(((c+3.55)*255/7.1).clip(0,255)) for c in channels],2)
# Opaque RGB avoids premultiplied alpha losses in Safari.
Image.fromarray(data[:,:,:3]).save(assets/'spectrum.png',optimize=True)
print('Grid',relief.shape,land.min(),land.max(), 'slope',slopex.std(),slopey.std())
