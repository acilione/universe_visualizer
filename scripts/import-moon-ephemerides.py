"""Build a weekly, date-bounded moon ephemeris from NASA/JPL SPK kernel excerpts."""
import argparse
import json
from datetime import date, datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
import hashlib
import tempfile
import time
from http.client import IncompleteRead
from pathlib import Path
from urllib.request import Request, urlopen


BASE = 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/'
def kernel_for(target):
    if target in (301,399): return 'planets/de440s'
    if target//100 == 4: return 'satellites/mar099s'
    if target//100 == 5: return 'satellites/jup365'
    if target in (610,611): return 'satellites/sat415'
    if target//100 == 6: return 'satellites/sat441'
    if target//100 == 7: return 'https://ssd.jpl.nasa.gov/ftp/eph/satellites/bsp/ura182'
    if target == 801: return 'satellites/nep098_part-1'
    if target == 802: return 'satellites/nep105'
    if target in (807,808): return 'satellites/nep098_part-3'
    raise ValueError(f'No satellite solution for {target}')

class RangeFile:
    """Check that the server honours byte ranges; never download a complete large kernel."""
    def __init__(self,url,cache):
        self.url=url
        self.offset=0
        self.cache=cache
        self.prefix=b''

    def seek(self, offset, whence=0):
        if whence!=0: raise ValueError("An absolute kernel offset is required")
        self.offset=offset

    def read(self, size):
        if not size: return b''
        start=self.offset
        if start+size<=len(self.prefix):
            self.offset+=size
            return self.prefix[start:self.offset]
        length=65536 if start==0 and size<=65536 else size
        if length>12*1024*1024: raise ValueError('Kernel excerpt exceeds size budget')
        end=start+length-1
        byte_range=f'{start}-{end}'
        path=self.cache/(hashlib.sha256(self.url.encode()).hexdigest()[:16]+'-'+byte_range)
        if path.exists():
            data=path.read_bytes()
        else:
            request=Request(self.url+'?range='+byte_range,headers={'Range':'bytes='+byte_range})
            for attempt in range(3):
                try:
                    with urlopen(request,timeout=35) as response:
                        if response.status!=206 or not response.getheader('Content-Range','').startswith('bytes '+byte_range+'/'):
                            raise ValueError('JPL server did not return the requested range')
                        data=response.read(length+1)
                    if len(data)!=length: raise IncompleteRead(data,length-len(data))
                    path.write_bytes(data)
                    break
                except (OSError,IncompleteRead):
                    if attempt==2: raise
                    time.sleep(attempt+1)
        if len(data)!=length: raise ValueError('Incomplete kernel range')
        if start==0: self.prefix=data
        self.offset+=size
        return data[:size]

def excerpt(kernel, targets, first_jd, last_jd, cache):
    from jplephem.daf import DAF
    from jplephem.excerpter import write_excerpt
    from jplephem.spk import SPK
    url=(kernel if kernel.startswith('https://') else BASE+kernel)+'.bsp'
    daf=DAF(RangeFile(url,cache))
    summaries=[(name,s) for name,s in daf.summaries() if s[2] in targets and s[1]>=(first_jd-2451545)*86400 and s[0]<=(last_jd-2451545)*86400]
    for target in targets:
        matches=[s for _,s in summaries if s[2]==target]
        if len(matches)!=1 or matches[0][3:5]!=(target//100,1) or matches[0][5] not in (2,3) or matches[0][0]>(first_jd-2451545)*86400 or matches[0][1]<(last_jd-2451545)*86400:
            raise ValueError(f'Unsupported segment or date for {target} in {kernel}: {matches}')
    handle=tempfile.TemporaryFile()
    write_excerpt(SPK(daf),handle,first_jd,last_jd,summaries)
    handle.seek(0)
    return SPK(DAF(handle))

def states(kernel, target, dates):
    import numpy as np
    segment=kernel[target//100,target]
    if segment.data_type==3:
        return segment.compute(dates).T
    positions,derivatives=segment.compute_and_differentiate(dates)
    return np.concatenate([positions,derivatives/86400]).T

def satellite_states(first,end,cache):
    import numpy as np
    from astropy.time import Time
    # Evaluate geometric, parent-relative states in the J2000/ICRF frame.
    # SPK time is TDB; Astropy applies leap seconds and the TT–TDB correction.
    seconds=(end-first).days*86400
    midnight=datetime(first.year,first.month,first.day,tzinfo=timezone.utc).timestamp()
    bounds=Time([midnight-86400,midnight+seconds+86400],format='unix',scale='utc').tdb.jd
    needed={}
    for target,parent,_ in MOONS.values():
        kernel=kernel_for(target)
        parent_kernel=kernel_for(parent) if parent//100==7 else kernel
        needed.setdefault(kernel,set()).add(target)
        needed.setdefault(parent_kernel,set()).add(parent)
    def load(item):
        kernel,targets=item
        print('Reading',kernel,sorted(targets),flush=True)
        return kernel,excerpt(kernel,targets,*bounds,cache)
    with ThreadPoolExecutor(max_workers=3) as pool:
        kernels=dict(pool.map(load,needed.items()))
    for name,(target,parent,step) in MOONS.items():
        times=midnight+np.arange(0,seconds+1,step*30)
        dates=Time(times,format='unix',scale='utc').tdb.jd
        kernel=kernel_for(target)
        parent_kernel=kernel_for(parent) if parent//100==7 else kernel
        rows=states(kernels[kernel],target,dates)-states(kernels[parent_kernel],parent,dates)
        if not np.isfinite(rows).all(): raise ValueError(f'Invalid vector for {name}')
        a,truth,b=rows[:-2:2],rows[1::2],rows[2::2]
        mid=(a[:,:3]+b[:,:3])/2+step*60*(a[:,3:]-b[:,3:])/8
        worst=float(np.max(np.linalg.norm(mid-truth[:,:3],axis=1)/np.linalg.norm(truth[:,:3],axis=1)))
        if worst>0.002: raise ValueError(f'{name} interpolation exceeds tolerance: {worst}')
        print(f'{name}: maximum midpoint relative error {worst:.6g}',flush=True)
        knots=rows[::2].copy()
        knots[:,:3]=np.round(knots[:,:3],3)
        knots[:,3:]=np.round(knots[:,3:],8)
        yield name,step,knots.tolist()
    for kernel in kernels.values(): kernel.close()


DEST = Path(__file__).resolve().parents[1] / 'public/catalog/moon-ephemerides'
# Horizons target, parent centre, minutes between published position/velocity states.
MOONS = {
    'moon': (301,399,360), 'phobos': (401,499,30), 'deimos': (402,499,120),
    'amalthea': (505,599,60), 'io': (501,599,120), 'europa': (502,599,240),
    'ganymede': (503,599,360), 'callisto': (504,599,720),
    'epimetheus': (611,699,60), 'janus': (610,699,60), 'mimas': (601,699,60),
    'enceladus': (602,699,120), 'tethys': (603,699,120), 'dione': (604,699,180),
    'rhea': (605,699,360), 'titan': (606,699,720), 'hyperion': (607,699,720),
    'iapetus': (608,699,1440), 'phoebe': (609,699,1440),
    'miranda': (705,799,120), 'ariel': (701,799,180), 'umbriel': (702,799,360),
    'titania': (703,799,720), 'oberon': (704,799,720), 'larissa': (807,899,60),
    'proteus': (808,899,60), 'triton': (801,899,360), 'nereid': (802,899,720),
}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start',type=date.fromisoformat,default=datetime.now(timezone.utc).date())
    parser.add_argument('--weeks',type=int,default=8)
    parser.add_argument('--check',action='store_true',help='Check the requested coverage without network access')
    parser.add_argument('--refresh',action='store_true',help='Regenerate existing weeks using the current kernel selection')
    parser.add_argument('--cache',type=Path,help='Optional local cache for validated archive responses')
    args = parser.parse_args()
    if not 1<=args.weeks<=12: parser.error('Choose 1 to 12 weeks')
    if args.cache: args.cache.mkdir(parents=True, exist_ok=True)
    DEST.mkdir(parents=True,exist_ok=True)
    monday = args.start - timedelta(days=args.start.weekday())
    starts = [monday+timedelta(weeks=i) for i in range(args.weeks)]
    missing = [d for d in starts if args.refresh or not (DEST/(d.isoformat()+'.json')).exists()]
    if args.check: raise SystemExit(1 if missing else 0)
    if not missing: return
    first, end = missing[0], missing[-1]+timedelta(weeks=1)
    weeks = {d:dict(schema=1,start=d.isoformat(),moons={}) for d in missing}
    with tempfile.TemporaryDirectory() as tmp_cache:
        for name,step,rows in satellite_states(first,end,args.cache or Path(tmp_cache)):
            for day,week in weeks.items():
                i = (day-first).days*1440//step
                week['moons'][name] = dict(kernel=kernel_for(MOONS[name][0]).split('/')[-1],stepMinutes=step,states=rows[i:i+10080//step+1])
    # Publish only after every satellite and midpoint has passed validation.
    with tempfile.TemporaryDirectory(dir=DEST) as tmp:
        for day,week in weeks.items():
            path=Path(tmp)/(day.isoformat()+'.json')
            path.write_text(json.dumps(week,separators=(',',':'),allow_nan=False)+'\n')
        for path in Path(tmp).iterdir(): path.replace(DEST/path.name)

if __name__=='__main__': main()
