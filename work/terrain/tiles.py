from fetch import *
ids=['CU_20250810','CV_20250825','CA_20250825','EU_20250822','EV_20250822','EA_20250822','DV_20250822','DU_20250822','DA_20250822']
with ThreadPoolExecutor(3) as pool:
 futs=[pool.submit(fetch,next(f for f in fs if '10U'+id in f['id'])) for id in ids]
 for f in futs:
  try: print(f.result(),flush=True)
  except Exception as e: print(e)
