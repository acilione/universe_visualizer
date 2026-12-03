import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('DR4 importer preserves native measurements, rejects wrong releases and retains ambiguous links', () => {
  const script = `
import runpy
m = runpy.run_path('scripts/import-gaia-dr4.py')
sid = '6341181494973204096'
row = dict.fromkeys(m['COLUMNS'], '')
row.update(source_id=sid, designation='Gaia DR4 '+sid, ref_epoch='2017.5', ra='359.9',
           dec='-80', phot_g_mean_mag='6', parallax='-0.3', unreliable_astrometry='false')
source = m['source'](row)
assert source['sourceId'] == sid and source['parallaxMas'] == -0.3 and source['pmRaMasYr'] is None
assert source['unreliableAstrometry'] == 0
for changes in [{'ref_epoch':'2016'}, {'ra':'360'}, {'designation':'Gaia DR3 '+sid}, {'phot_g_mean_mag':'nan'},
                {'source_id':'01','designation':'Gaia DR4 01'}]:
    try: m['source'](dict(row, **changes))
    except ValueError: pass
    else: raise AssertionError(changes)
links=[dict(source_id=sid, dr3_source_id=other, probable_match=flag)
       for other,flag in [('11','true'),('12','1'),('13','f')]]
assert m['probable'](links,'source_id','dr3_source_id')[sid] == {'11','12'}
`;
  const result = spawnSync('python3', ['-c', script], { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});
