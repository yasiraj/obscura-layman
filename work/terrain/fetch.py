from pathlib import Path
import json, rasterio, os
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
from rasterio.enums import Resampling
from rasterio.warp import reproject,transform_bounds
from rasterio.transform import from_bounds
import certifi, time
base=Path(__file__).parent
tiles=base/'tiles'
tiles.mkdir(exist_ok=True)
def fetch(x):
 name=x['id']; path=tiles/(name+'.tif')
 if path.exists(): return path
 url=x['assets']['visual']['href']
 print('start',name,flush=True)
 with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MULTIRANGE='YES',GDAL_HTTP_MERGE_CONSECUTIVE_RANGES='YES', GDAL_HTTP_MAX_RETRY='3',CURL_CA_BUNDLE=certifi.where(),GDAL_HTTP_TIMEOUT='30',CPL_VSIL_CURL_CHUNK_SIZE='131072'):
  with rasterio.open(url) as s:
   w=s.width//4
   a=s.read(out_shape=(3,w,w),resampling=Resampling.bilinear)
   tr=from_bounds(*s.bounds,w,w)
   with rasterio.open(path,'w',driver='GTiff',compress='deflate',width=w,height=w,count=3,dtype=a.dtype,crs=s.crs,transform=tr) as o: o.write(a)
   Image.fromarray(a.transpose((1,2,0))).resize((350,350)).save(tiles/(name+'.jpg'))
   print('done',name,flush=True)
 return path
fs=json.load(open(base/'scenes.json'))['features']
if __name__=='__main__':
 fetch(next(x for x in fs if '10UDV_20250825' in x['id']))
