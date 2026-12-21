from region import *
from scipy.ndimage import gaussian_filter as blur
assets=base.parent.parent/'src'/'assets'
a=np.load(base/'land.npy')
sat=np.load(base/'photo.npy').astype('float32')
h,w=a.shape
r,g,b=sat
elev=np.maximum(0,a)
light=r*.26+g*.63+b*.11
dy,dx=np.gradient(elev)
slope=np.tanh((dy+dx*1.2)/17)
# subpixel coast and waterline 
water= (a<.8) & ((g-r>1.5) | (light<30) | (a<-.1))
water |= (light<20) & (b>r) & (g-r>2) & (a<30)
water = nd.binary_closing(water,iterations=1)
depth=nd.distance_transform_edt(water).astype('float32')
shallow=np.exp(-depth/45)
shelf=np.exp(-depth/230)
coastline=blur(water*1.,.78).astype('float32')
edge=np.clip(4*coastline*(1-coastline),0,1)
np.save(base/'water.npy',water)
import gzip
(base/'ocean-mask.bin.gz').write_bytes(gzip.compress(np.packbits(water).tobytes(),mtime=0))
# Urban areas and snow contribute different spectral values.
mix=(light+4)**.79*1.94
tone=(mix-52)*.69+55+slope*16
def texture(seed):
 rnd=np.random.default_rng(seed)
 tex=np.zeros((h,w),dtype='float32')
 for freq,wt in [(3,.2),(17,.3),(54,.53),(150,1.2),(380,1.7)]:
  nx=w//freq;ny=h//freq
  tex+=np.asarray(Image.fromarray(rnd.standard_normal((ny,nx)).astype('float32')).resize((w,h),Image.Resampling.BICUBIC))*wt
 return tex
tex=texture(1234)
ocean=tex*1.35+np.tanh((light-12)/34)*4.3+np.clip(light-18,0,55)*.09
def draw(theme):
 if theme=='satellite':
  land=[tone*.78+(r-light)*.55+6,tone*.83+(g-light)*.7+13,tone*.79+(b-light)*.4+16]
  sea=[ocean*.5+8+shelf*3+shallow*3, 25+ocean*1.05+shallow*23+shelf*10, 44+ocean*1.27+shallow*19+shelf*10]
  edgeamt=16
 else:
  night=theme=='tactical'
  landmask=nd.gaussian_filter(np.minimum(elev,950),2)
  contours=np.exp(-(np.abs((landmask+105)%210 -105)/11)**2)
  relief=(((light-54)*.21+slope*9+contours*7)*(1 if night else .6)).clip(-26,52)
  land=[relief+u for u in ([36,49,60] if night else [227,230,223])]
  sea=[ocean*.23+shelf*1.5+shallow*5+u for u in ([6,16,29] if night else [163,195,212])]
  edgeamt=55 if night else -70
 out=np.zeros((h,w,3),dtype='uint8')
 for i in range(3):
  channel=land[i]*(1-coastline)+sea[i]*coastline+edge*edgeamt
  out[:,:,i]=np.uint8(np.clip(channel,0,255))
 im=Image.fromarray(out)
 if theme!='satellite': im=im.resize((2240,1740),Image.Resampling.LANCZOS)
 im.save(assets/(theme+'.webp'),quality=85,method=5)
 im.resize((2240,1740)).crop((560,440,1700,1340)).save(base/(theme+'.jpg'),quality=96)
 print(theme,flush=True)
for t in ['satellite','tactical','daylight']: draw(t)
