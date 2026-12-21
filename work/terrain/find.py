import numpy as np, math, os, functools, requests, itertools, time, subprocess, io
from PIL import Image, ImageDraw, ImageFont
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
base=Path(__file__).parent
cache=base/'cache'
cache.mkdir(exist_ok=True)
def get(z,x,y):
 f=cache/f'{z}-{x}-{y}.png'
 if not f.exists():
  url=f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
  subprocess.run(['curl','--retry','2','--connect-timeout','8','--max-time','20','-fsSL',url,'-o',str(f)],check=True)
 t=np.asarray(Image.open(f),dtype=np.float32)[:,:,:3]
 return ((t[:,:,0]-128)*256+t[:,:,1]+t[:,:,2]/256)
def extract(lon,lat,w,h,z):
 x=(lon+180)/360*2**z; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)*.5*2**z
 X=int(x*256-w//2); Y=int(y*256-h//2)
 a=np.zeros((h,w),dtype='float32')
 def place(t):
  tx,ty=t
  l=tx*256-X;r=ty*256-Y
  a[max(0,r):min(r+256,h),max(0,l):min(l+256,w)]=get(z,tx,ty)[max(0,-r):min(256,h-r),max(0,-l):min(256,w-l)]
 with ThreadPoolExecutor(8) as pool:
  list(pool.map(place, itertools.product(range(X//256,(X+w-1)//256+1),range(Y//256,(Y+h-1)//256+1))))
 return a
def preview(a):
 dy,dx=np.gradient(a)
 v=np.maximum(a,0)
 s=np.clip((dx*.8+dy*.6)*.65,-40,55) + np.log(v+1)*7+65
 im=np.where(a>1,s,30)
 return Image.fromarray(np.uint8(im))
candidates=[(-5.47,35.94), (15.47,38.21),(8.91,41.31),(-123.25,48.40),(-4.53,50.15),(24.58,37.5),(22.77,36.21),(20.75,38.04),(-6.07,56.15),(-4.71,55.28),(5.24,59.32),(26.3,39.72),(26.14,37.17),(-123.63,49.28),(10.03,57.92),(16.16,43.27),(11.05,42.28),(34.35,27.85)]
if __name__=='__main__':
 out=Image.new('RGB',(3*510,6*336))
 d=ImageDraw.Draw(out)
 for i,(lon,lat) in enumerate(candidates):
  x=(i%3)*510;y=(i//3)*336
  try:
   a=extract(lon,lat,492,310,9)
   out.paste(preview(a),(x,y)); d.text((x+4,y+312),f'{i} {lon} {lat} {np.mean(a>1):.1%}')
   print(i,flush=True)
  except Exception as exc: print(exc)
  out.save(base/'options.jpg',quality=93)
