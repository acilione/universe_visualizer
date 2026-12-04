import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createCombinedMap } from '../src/combined-map.js';
import { julianYear } from '../src/stellar-motion.js';
import { moonStateAt,moonWeekStart,readMoonWeek,WEEK,createMoonEphemeris } from '../src/moon-ephemeris.js';
import { solarMoons,updateSolarPositions } from '../src/moons.js';
import { orbitPath } from '../src/orbit-paths.js';
import { catalog } from '../src/data.js';
import { equatorialVector } from '../src/sky-math.js';
import * as THREE from 'three';

const DAY=86400000, ids=solarMoons.map(o=>o.id);
const start=Date.UTC(2026,10,30);
const source=new URL('../public/catalog/moon-ephemerides/',import.meta.url);
const file=async key=>JSON.parse(await readFile(new URL(key+'.json',source),'utf8'));
const near=(a,b,tol)=>assert.ok(Math.hypot(...a.map((v,k)=>v-b[k]))<tol,JSON.stringify([a,b]));

test('stellar motion uses the device date, retains native astrometry, and updates GPU and ray picking across epochs',()=>{
  const entry={id:'moving',raDeg:0,decDeg:60,positionEpoch:2000,pmRaMasYr:1000,pmDecMasYr:0,bodyKind:'catalog-star'};
  const fixed={id:'static',raDeg:20,decDeg:10,positionEpoch:2000,pmRaMasYr:null,pmDecMasYr:10};
  const nebula={id:'nebula',raDeg:1,decDeg:-2,bodyKind:'nebula'};
  const catalogue={stars:[entry,fixed],nebulae:[nebula]};
  const time=Date.UTC(2026,11,4);
  const map=createCombinedMap({catalogue,utcMs:time});
  const star=map.getObject('moving'), points=map.group.getObjectByName('combined-star-points');
  function verify(now){
    const years=julianYear(now)-2000;
    const expected=Math.atan2(years*Math.PI/648000,0.5)*180/Math.PI;
    assert.ok(Math.abs(star.raDeg-expected)<1e-10);
    near(star.position,equatorialVector(star.raDeg,star.decDeg,60),1e-9);
    near(new THREE.Vector3().fromBufferAttribute(points.geometry.attributes.position,0).toArray(),star.position,1e-5);
    const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(...star.position).normalize());
    assert.equal(ray.intersectObject(points)[0]?.dataObject,star);
    assert.equal(map.getObject('static').positionEpoch,2000);
    assert.equal(map.getObject('nebula').decDeg,-2);
  }
  verify(time);
  const later=Date.UTC(2040,5,21);map.update(.1,true,later);verify(later);
  assert.equal(entry.raDeg,0);assert.equal(entry.positionEpoch,2000);
});

test('each moon interpolates in three dimensions, keeps its pick position on its orbital guide and falls back outside coverage',async()=>{
  const data=await file('2026-11-30'), week=readMoonWeek(data,start,ids);
  assert.equal(moonWeekStart(start+WEEK-1),start);
  assert.equal(moonStateAt(week,'moon',start+WEEK),null);
  const t=start+4*DAY+9.25*3600000;
  try {
    updateSolarPositions(t,week);
    for(const moon of solarMoons){
      const state=moon.moonState, parent=catalog.solar.find(body=>body.id===moon.parentId);
      assert.equal(state.utcMs,t);assert.equal(moon.positionKind,'planetocentric-ephemeris');
      assert.ok(state.distanceKm>moon.radiusKm);
      const later=moonStateAt(week,moon.id,t+60000);
      assert.ok(Math.hypot(...state.radial.map((v,i)=>v-later.radial[i]))>1e-8,moon.id);
      near(orbitPath(moon,parent.position)[0],moon.position,1e-10);
      assert.ok(Math.abs(state.radial.reduce((acc,v,i)=>acc+v*state.tangent[i],0))<1e-10);
    }
    const next=readMoonWeek(await file('2026-12-07'),start+WEEK,ids);
    for(const id of ids){
      near(week.moons[id].states.at(-1),next.moons[id].states[0],1e-9);
    }
  } finally {updateSolarPositions(Date.now());}
  assert.equal(solarMoons.find(m=>m.id==='moon').moonState,null);
});

test('weekly ephemeris loading ignores a late previous week and never returns stale positions',async()=>{
  const first=await file('2026-11-30'), next=await file('2026-12-07');
  const pending=[];
  const loader=createMoonEphemeris(ids,async(url,{signal})=>new Promise(resolve=>pending.push({url,signal,resolve})));
  assert.equal(loader.at(start),null);assert.equal(loader.at(start+DAY),null);
  assert.equal(pending.length,1);
  assert.equal(loader.at(start+WEEK),null);assert.ok(pending[0].signal.aborted);
  pending[1].resolve(Response.json(next));pending[0].resolve(Response.json(first));
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(loader.at(start+WEEK).start,start+WEEK);
  assert.throws(()=>readMoonWeek({...next,moons:{}},start+WEEK,ids));
  loader.dispose();
});

test('interpolated states agree with independent JPL Horizons geometric vectors',async()=>{
  const week=readMoonWeek(await file('2026-11-30'),start,ids);
  // Horizons VECTORS table 2, planet centre, ICRF frame, UTC 2026-12-04 09:15.
  const references=[
    ['moon',[-368671.577539,-108362.528116,-78182.753642],0.1],
    ['phobos',[-5765.403105,-7527.417171,-681.808983],1],
    ['janus',[139158.481289,55809.956143,-15746.483614],6],
    ['triton',[293304.807729,199549.608373,-2233.588660],6],
  ];
  for(const [id,reference,toleranceKm] of references){
    const state=moonStateAt(week,id,Date.UTC(2026,11,4,9,15));
    const [x,z,minusY]=state.radial;
    near([x,-minusY,z].map(v=>v*state.distanceKm),reference,toleranceKm);
  }
});
