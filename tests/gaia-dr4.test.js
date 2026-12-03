import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDr4Stream } from '../src/gaia-dr4-stream.js';
import { fieldColumns, fieldUrl, parseFieldCsv, tileIds, unpackTile, FILE_LIMIT } from '../src/gaia-dr4.js';
import summary from '../src/gaia-dr4-summary.json' with { type: 'json' };

const base = new URL('../public/catalog/gaia-dr4/', import.meta.url);
const read = async name => unpackTile(JSON.parse(await readFile(new URL(name + '.json',base),'utf8')));
const fields = ['sourceId','raDeg','decDeg','gMag'];
const tile = rows => ({table:'gaiadr4.gaia_source',epoch:2017.5,fields,rows});
const cone = {raDeg:0,decDeg:0,radiusDeg:1};
const csv = (id='9007199254740993') => fieldColumns.join(',') + '\n' +
  [id,'Gaia DR4 '+id,2017.5,0,0,14,.5,-1,,1.1,,,,false,0].join(',');

test('all 72 published tiles cover their advertised magnitude range, counts and sky cells',async()=>{
  const ids = new Set();
  const overview=await read('overview');
  assert.equal(overview.length,summary.overviewCount);
  for(const row of overview){assert.ok(row.gMag<=5.5);ids.add(row.sourceId);}
  for(let id=0;id<72;id++){
    for(const row of await read('tile-'+id)){
      assert.ok(row.gMag>5.5 && row.gMag<=summary.maxG);
      assert.equal(Math.floor(row.raDeg/30)+Math.min(5,Math.floor((row.decDeg+90)/30))*12,id);
      assert.ok(!ids.has(row.sourceId));ids.add(row.sourceId);
    }
  }
  assert.equal(ids.size,summary.sourceCount);
  for(const field of summary.deepFields){
    const rows=await read(field.key);
    assert.equal(rows.length,field.count);
    assert.ok(rows.some(row=>row.gMag>8));
  }
});

test('both sides of the RA seam and every polar sector survive cone selection',()=>{
  const seam=tileIds({raDeg:359.99,decDeg:0,radiusDeg:1});
  for(const id of [24,35,36,47]) assert.ok(seam.includes(id));
  assert.equal(tileIds({raDeg:30,decDeg:90,radiusDeg:1}).filter(id=>id>=60).length,12);
  assert.deepEqual(tileIds({...cone,radiusDeg:30}),[]);
});

test('archive query and CSV enforce release, epoch, source IDs, byte and row limits',()=>{
  assert.equal(fieldUrl({...cone,radiusDeg:2.01}),null);
  const params=new URL(fieldUrl(cone)).searchParams;
  assert.equal(params.get('MAXREC'),'1500');
  assert.match(params.get('QUERY'), /FROM gaiadr4\.gaia_source/);
  const input=csv(), [source]=parseFieldCsv(input);
  assert.equal(source.sourceId,'9007199254740993');assert.equal(source.parallaxMas,-1);
  assert.equal(source.unreliableAstrometry,0);assert.equal(source.pmRaMasYr,null);
  for(const bad of [input.replace('Gaia DR4','Gaia DR3'),input.replace('2017.5','2016'),csv('01'),
    csv('9223372036854775808'),input.replace(',14,',',NaN,'),input+' '.repeat(FILE_LIMIT),
    fieldColumns.join(',')+'\n'+(input.split('\n')[1]+'\n').repeat(1501)]) assert.throws(()=>parseFieldCsv(bad));
});

test('local and live fields deduplicate by exact ID and survive archive failure or invalid import',async()=>{
  let last,remote=0,offline=false;
  const stream=createDr4Stream({base,onUpdate:value=>{last=value;},fetchImpl:async url=>{
    if(String(url).startsWith('https:')){
      remote++;
      if(offline) throw new Error('offline');
      return new Response(csv());
    }
    return Response.json(tile(String(url).endsWith('overview.json')?[['9007199254740992',0,0,3]]:[]));
  }});
  await stream.setView(cone);
  assert.equal(last.archive,'loaded');assert.equal(last.records.length,2);
  await stream.importField(new Blob([csv()]));
  assert.equal(remote,1);assert.equal(last.records.length,2);assert.equal(last.imported,1);
  await stream.importField(new Blob([csv().replace('2017.5','2016')]));
  assert.equal(last.importError,true);assert.equal(last.imported,1);
  await stream.setBudget(1);
  assert.equal(last.sourceLimited,true);assert.equal(last.records.length,1);assert.equal(last.imported,1);
  await stream.setBudget(12000);
  offline=true;
  await stream.setView({...cone,raDeg:.1});
  assert.equal(last.archive,'unavailable');assert.equal(last.records.length,2);
  await stream.setView({...cone,raDeg:.2});assert.equal(remote,2);
  stream.dispose();
});

test('stale requests cannot publish after rotating or leaving the view',async()=>{
  let finishFirst, count=0;
  const updates=[];
  const stream=createDr4Stream({base,onUpdate:update=>updates.push(update),fetchImpl:async()=>{
    if(count++===0) await new Promise(resolve=>{finishFirst=resolve;});
    return Response.json(tile([['15',0,0,3]]));
  }});
  const first=stream.setView({...cone,radiusDeg:40});
  await stream.setView({...cone,raDeg:180,radiusDeg:40});
  finishFirst();await first;
  assert.equal(updates.length,1);assert.equal(updates[0].records.length,0);
  stream.dispose();await stream.setView(cone);
  assert.equal(updates.length,1);
});
