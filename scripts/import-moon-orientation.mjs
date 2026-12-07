// Extract the IAU satellite rotation series used by the static atlas.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { BODY_SHAPES, BODY_SHAPE_SOURCE } from '../src/body-shape-data.js';
import { solarMoons } from '../src/moons.js';

const response = process.argv[2] ? null : await fetch(BODY_SHAPE_SOURCE);
if (response && !response.ok) throw Error('Could not download ' + BODY_SHAPE_SOURCE);
const raw = response ? Buffer.from(await response.arrayBuffer()) : await readFile(process.argv[2]);
if (createHash('sha256').update(raw).digest('hex') !== '3dff7b1dbeceaa01f25467767d3fa25816051c85d162d1edf04acb310ee28bb1') {
  throw Error('Unexpected NAIF kernel revision');
}
// Kernel prose also contains example assignments. Only parse active data blocks.
const blocks = raw.toString().split(/^\s*\\begindata\s*$/m).slice(1);
const series = new Map();
for (const blockWithProse of blocks) {
  const block = blockWithProse.split(/^\s*\\begintext\s*$/m, 1)[0];
  for (const [, key, values] of block.matchAll(/\b(BODY\d+_\w+)\s*=\s*\(([^)]*)\)/g)) {
    const row = values.trim().split(/[\s,]+/).map(x => Number(x.replace(/D/i, 'e')));
    if (!row.every(Number.isFinite)) throw Error('Invalid numeric series ' + key);
    series.set(key, row);
  }
}
const models = [];
for (const { id } of solarMoons) {
  const naif = BODY_SHAPES[id].naifId;
  const get = key => series.get('BODY' + naif + '_' + key);
  if (!get('PM')) {
    if (['hyperion', 'nereid'].includes(id)) continue;
    throw Error('Missing rotation series for ' + id);
  }
  const system = Math.floor(naif / 100);
  const angles = series.get('BODY' + system + '_NUT_PREC_ANGLES');
  // Mars uses a quadratic argument polynomial. Other systems have a constant and rate.
  const stride = system === 4 ? 3 : 2;
  const harmonics = [];
  for (let i = 0; i < angles.length / stride; i++) {
    const amplitudes = ['RA', 'DEC', 'PM'].map(axis => get('NUT_PREC_' + axis)?.[i] || 0);
    if (amplitudes.some(v => v !== 0)) {
      const phase = angles.slice(i * stride, (i + 1) * stride);
      harmonics.push([...phase, ...(stride === 2 ? [0] : []), ...amplitudes]);
    }
  }
  const rows = { ra:get('POLE_RA'), dec:get('POLE_DEC'), w:get('PM'), harmonics };
  const fields = Object.entries(rows).map(([k,v]) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(v));
  models.push('  ' + JSON.stringify(id) + ': {\n' + fields.join(',\n') + '\n  }');
}
await writeFile(new URL('../src/moon-rotation-models.json', import.meta.url), '{\n' + models.join(',\n') + '\n}\n');
