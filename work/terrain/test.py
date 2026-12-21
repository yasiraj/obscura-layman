import json, numpy as np
from PIL import Image, ImageDraw
import gzip
w=np.unpackbits(np.frombuffer(gzip.open('work/terrain/ocean-mask.bin.gz','rb').read(),dtype=np.uint8)).reshape(3480,4480).astype(bool)
im=Image.open('src/assets/satellite.webp').resize((2240,1740))
d=ImageDraw.Draw(im)
data=json.load(open('work/qa/records.json'))
print(len(data),'objects')
for e in data:
 if e['kind']=='port':
  p=tuple(e['point'])
  d.ellipse((p[0]-7,p[1]-7,p[0]+7,p[1]+7),'yellow')
  d.text(p,e['id'])
 if e['kind']!='vessel':continue
 points=e['track'];p=tuple(e['point'])
 d.line([tuple(q) for q in points],fill='#68caff')
 d.ellipse((p[0]-6,p[1]-6,p[0]+6,p[1]+6),'green')
 d.text((p[0]+6,p[1]),str(int(e['id'].split('-')[-1])))
 for a,b in zip(points,points[1:]):
  cord=np.linspace(a,b,1+int(np.linalg.norm(np.array(a)-b)*3))
  sea=w[(cord[:,1]*2).astype(int),(cord[:,0]*2).astype(int)]
  if not np.all(sea):
   bad=cord[~sea];print(e['id'],a,b, 'land',len(bad),np.round(bad[0]),np.round(bad[-1]))
   d.line([tuple(x) for x in bad],fill='red',width=3)
im.crop((260,50,2090,1610)).save('work/qa/paths.jpg',quality=94)
