from fetch import *
from region import *
import scipy.ndimage as nd
import math
def project():
 lon,lat,w,h,z=-123.76,49.32,4480,3480,11
 x=(lon+180)/360*2**z; y=(1-math.asinh(math.tan(math.radians(lat)))/math.pi)*.5*2**z
 X=int(x*256-w//2); Y=int(y*256-h//2)
 unit=40075016.68557849/(256*2**z)
 tx=from_bounds(X*unit-20037508.342789244,20037508.342789244-(Y+h)*unit,(X+w)*unit-20037508.342789244,20037508.342789244-Y*unit,w,h)
 im=np.zeros((3,h,w),dtype=np.uint8)
 for name in ['CU_20250810','CV_20250825','CA_20250825','EU_20250822','EV_20250822','EA_20250822','DV_20250822','DU_20250822','DA_20250822']:
  path=next(tiles.glob('*'+name+'*.tif'))
  with rasterio.open(path) as s:
   reproj,rtr=reproject(s.read(),np.zeros_like(im),src_transform=s.transform,src_crs=s.crs,dst_transform=tx,dst_crs='EPSG:3857',resampling=Resampling.bilinear)
   mask=reproj.max(0)>2
   im[:,mask]=reproj[:,mask]
 print('unfilled',np.mean(im.max(0)==0))
 return im[:,:,::-1].copy()
def process():
 f=base/'unwarped.npy'
 if not f.exists(): np.save(f,project())
 im=np.load(f)
 a=np.load(base/'elevation.npy')
 h,w=a.shape
 out=np.zeros((4,h,w),dtype='float32')
 for start in range(0,h,200):
  y,x=np.mgrid[start:min(h,start+200),0:w].astype('float32')*.5
  u,v=warp(x,y)
  # Taper deformation at outer margin to avoid clipped borders
  u=x+(u-x)*np.minimum(1,np.minimum(x,2239-x)/140)
  v=y+(v-y)*np.minimum(1,np.minimum(y,1739-y)/195)
  for k,layer in enumerate([*im,a]):
   out[k,start:start+200,:]=nd.map_coordinates(layer,[2*v,2*u],order=1,mode='nearest')
 np.save(base/'land.npy',out[3]); np.save(base/'photo.npy',out[:3].astype('uint8'))
 Image.fromarray(out[:3].astype('uint8').transpose((1,2,0))).resize((1344,1044)).save(base/'photo.jpg',quality=94)
if __name__=='__main__': process()
