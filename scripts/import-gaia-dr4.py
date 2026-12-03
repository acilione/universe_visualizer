#!/usr/bin/env python3
"""Build a magnitude-limited DR4 sky and an audited HIP overlay. No bulk archive files."""
import argparse
import csv
import hashlib
import io
import json
import math
import tempfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
TAP = "https://gaia.ari.uni-heidelberg.de/tap/sync"
TABLE = "gaiadr4.gaia_source"
BRIDGE = "gaiadr4.dr3_neighbourhood"
HIP = "gaiadr3.hipparcos2_best_neighbour"
COLUMNS = "source_id designation ref_epoch ra dec phot_g_mean_mag bp_rp parallax parallax_error ruwe pmra pmdec radial_velocity unreliable_astrometry blended phot_bp_mean_mag phot_rp_mean_mag ra_error dec_error pmra_error pmdec_error radial_velocity_error".split()
KEYS = "sourceId designation refEpoch raDeg decDeg gMag bpRp parallaxMas parallaxErrorMas ruwe pmRaMasYr pmDecMasYr radialVelocityKmS unreliableAstrometry blended bpMag rpMag raErrorMas decErrorMas pmRaErrorMasYr pmDecErrorMasYr radialVelocityErrorKmS".split()
DEEP_FIELDS = [("field-orion", 83.82, -5.39), ("field-galactic-centre", 266.4051, -28.9362)]
SKY_KEYS = [k for k in KEYS[:15] if k not in ("designation", "refEpoch")]

def fetch(query, limit, endpoint=TAP):
    params = urlencode(dict(REQUEST="doQuery", LANG="ADQL", FORMAT="csv", MAXREC=limit, QUERY=query))
    with urlopen(endpoint+"?"+params, timeout=100) as response:
        raw = response.read(30*1024*1024+1)
    if len(raw)>30*1024*1024:
        raise ValueError("Archive response exceeds import budget")
    return raw

def csv_rows(raw, columns=None):
    reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
    if columns is not None and reader.fieldnames != columns:
        raise ValueError("Unexpected archive columns")
    return list(reader)

def links(ids, key):
    result=[]
    for i in range(0,len(ids),200):
        batch=ids[i:i+200]
        if not all(s.isdigit() for s in batch):
            raise ValueError("Non-numeric archive ID")
        query="SELECT source_id,dr3_source_id,probable_match FROM "+BRIDGE+" WHERE "+key+" IN ("+",".join(batch)+")"
        rows=csv_rows(fetch(query,12000), ["source_id","dr3_source_id","probable_match"])
        if len(rows)>=12000 or any(r[key] not in batch for r in rows):
            raise ValueError("Unexpected crossmatch coverage")
        result.extend(rows)
    return result

def probable(rows,key,value):
    result=defaultdict(set)
    for row in rows:
        if row["probable_match"].lower() in ("1","t","true"):
            result[row[key]].add(row[value])
    return result

def source(row, columns=COLUMNS):
    if list(row)!=columns or row["designation"]!="Gaia DR4 "+row["source_id"] or not row["source_id"].isascii() or not row["source_id"].isdigit() or row["source_id"].startswith("0") or int(row["source_id"])>2**63-1:
        raise ValueError("Unexpected archive schema or release")
    def measurement(k):
        value=row[k]
        if k in COLUMNS[:2]: return value
        if k=="unreliable_astrometry" and value.lower() in ("true","false","t","f"):
            return int(value.lower() in ("true","t"))
        return float(value) if value else None
    values=[measurement(k) for k in columns]
    if any(isinstance(v,float) and not math.isfinite(v) for v in values):
        raise ValueError("Non-finite measurement")
    s=dict(zip(KEYS,values))
    if s["refEpoch"]!=2017.5 or not 0<=s["raDeg"]<360 or not -90<=s["decDeg"]<=90 or s["gMag"] is None:
        raise ValueError("Invalid source coordinates, epoch or magnitude")
    return s

def save(path,data):
    path.write_text(json.dumps(data,separators=(",",":"),allow_nan=False)+"\n")

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input-dir",type=Path,help="Directory containing stars, count, release links and deep-field CSV responses")
    args=parser.parse_args()
    def raw(name,query,limit,endpoint=TAP):
        return (args.input_dir/(name+".csv")).read_bytes() if args.input_dir else fetch(query,limit,endpoint)
    query="SELECT TOP 90001 "+",".join(COLUMNS)+" FROM "+TABLE+" WHERE phot_g_mean_mag <= 8"
    source_bytes=raw("stars",query,90001)
    stars=sorted(map(source,csv_rows(source_bytes)),key=lambda s:(s["gMag"],s["sourceId"]))
    expected=int(csv_rows(raw("count","SELECT COUNT(*) AS n FROM "+TABLE+" WHERE phot_g_mean_mag <= 8",1))[0]["n"])
    if not 0<expected<90001 or any(s["gMag"]>8 for s in stars) or len(stars)!=expected or len({s["sourceId"] for s in stars})!=expected:
        raise ValueError("Source count or identity verification failed")
    bright=[s for s in stars if s["gMag"]<=6]
    ids=sorted(s["sourceId"] for s in bright)
    forward=csv_rows((args.input_dir/"source_id-all.csv").read_bytes()) if args.input_dir else links(ids,"source_id")
    f=probable(forward,"source_id","dr3_source_id")
    older=sorted(set().union(*f.values()))
    reverse=csv_rows((args.input_dir/"dr3_source_id-all.csv").read_bytes()) if args.input_dir else links(older,"dr3_source_id")
    rev=probable(reverse,"dr3_source_id","source_id")
    old=json.loads((ROOT/"scripts/data/dr3-hip-associations.json").read_text())["links"]
    for s in bright:
        sid=s["sourceId"]
        choices=f[sid]
        if any(sid not in rev[dr3] for dr3 in choices):
            raise ValueError("Forward and reverse archive responses disagree")
        unique=len(choices)==1 and rev[next(iter(choices))]=={sid}
        dr3=next(iter(choices)) if unique else None
        flagged, associations=old.get(dr3,(False,[]))
        s.update(bridgeAmbiguous=bool(choices and not unique) or flagged is not False,
                 bridgeDr3Id=dr3,hipMatches=associations)
    bins=defaultdict(list)
    for s in stars:
        tile=min(5,int((s["decDeg"]+90)//30))*12+int(s["raDeg"]//30)
        bins["overview" if s["gMag"]<=5.5 else "tile-"+str(tile)].append([s[k] for k in SKY_KEYS])
    fields=[]
    for key,ra,dec in DEEP_FIELDS:
        cols=COLUMNS[:15]
        radius=0.5
        field_query=(f"SELECT TOP 1500 {','.join(cols)} FROM {TABLE} WHERE "
                     f"1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS',{ra:.7f},{dec:.7f},{radius:.7f})) "
                     "AND phot_g_mean_mag IS NOT NULL ORDER BY phot_g_mean_mag ASC")
        rows=[source(r,cols) for r in csv_rows(raw(key,field_query,1500,"https://gea.esac.esa.int/tap-server/tap/sync"),cols)]
        if not 0<len(rows)<=1500 or len({r["sourceId"] for r in rows})!=len(rows):
            raise ValueError("Unexpected archive field")
        for r in rows:
            delta=math.radians(r["decDeg"])
            cos_distance=(math.sin(delta)*math.sin(math.radians(dec))+
                          math.cos(delta)*math.cos(math.radians(dec))*math.cos(math.radians(r["raDeg"]-ra)))
            if cos_distance<math.cos(math.radians(radius))-1e-12:
                raise ValueError("Archive source is outside the requested field")
        bins[key]=[[r[k] for k in SKY_KEYS] for r in rows]
        fields.append(dict(key=key,raDeg=ra,decDeg=dec,radiusDeg=radius,count=len(rows)))
    metadata=dict(sourceTable=TABLE,crossmatchTable=BRIDGE,hipTable=HIP,referenceEpoch=2017.5,
        generatedAt=datetime.now(timezone.utc).isoformat(),sourceCount=len(bright),officialCount=len(bright),
        selection=dict(maxGMag=6,completeForSelection=True,completeGaiaCatalogue=False),query=query,
        endpoint=TAP,sourceResponseSha256=hashlib.sha256(source_bytes).hexdigest())
    # Stage all outputs after completeness and bridge checks, before replacing published files.
    with tempfile.TemporaryDirectory(dir=ROOT/"public/catalog") as tmp:
        stage=Path(tmp)
        for key in ["overview"]+["tile-"+str(i) for i in range(72)]+[f["key"] for f in fields]:
            save(stage/(key+".json"),dict(table=TABLE,epoch=2017.5,fields=SKY_KEYS,rows=bins[key]))
        save(ROOT/"src/gaia-dr4-summary.json",dict(table=TABLE,epoch=2017.5,overviewCount=len(bins["overview"]),sourceCount=expected,maxG=8,deepFields=fields))
        save(stage/"comparison.json",dict(metadata=metadata,stars=bright))
        target=ROOT/"public/catalog/gaia-dr4"
        target.mkdir(exist_ok=True)
        for path in stage.iterdir():
            path.replace(target/path.name)
    print(f"{expected} DR4 sources, {len(bins['overview'])} overview, {len(bright)} for comparison")

if __name__=="__main__":
    main()
