from find import *
from scipy import ndimage as nd
import sys
def makeraw():
 f=base/'elevation.npy'
 if not f.exists():
  a=extract(-123.76,49.32,4480,3480,11)[:,::-1].copy()
  print(a.min(),a.max(),a.shape,flush=True)
  np.save(f,a)
def warp(x,y):
 # Compress the shorelines to widen the strait and introduce an arc.
 mid=865-(x-1120)*.58+29*np.sin((x-1050)/150)
 a=(y-mid)
 u=x+np.sin(y/258.0)*19-14+10*np.cos((x+y)/156)
 v=y-102*np.tanh(a/177)*(.57+.43*np.tanh((x-760)/152))+16*np.sin(x/215)+7*np.cos((x*2-y)/148)
 return u,v

if __name__=='__main__':
 makeraw()
 a=np.load(base/'elevation.npy')
 y,x=np.mgrid[:1740,:2240].astype(np.float32)
 u,v=warp(x,y)
 a=nd.map_coordinates(a,[2*v,2*u],order=1,mode='nearest')
 p=preview(a).convert('RGB')
 d=ImageDraw.Draw(p)
 for x in range(0,2240,100):
  for y in range(0,1740,100):
   d.line((x-3,y,x+3,y),fill='white')
   d.line((x,y-3,x,y+3),fill='white')
   d.text((x-23,y+4),f'{x} {y}',fill='yellow')
 d.rectangle((600,460,1640,1280),outline='#cd8c29')
 p.crop((380,180,1860,1560)).save(base/'warped.png')
