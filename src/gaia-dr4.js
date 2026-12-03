export const DR4_TABLE = 'gaiadr4.gaia_source';
export const DR4_EPOCH = 2017.5;
export const DR4_ARCHIVE = 'https://gea.esac.esa.int/tap-server/tap/sync';
export const FIELD_LIMIT = 1500;
export const FILE_LIMIT = 1024 * 1024;
export const DETAIL_RADIUS = 20;
const radians = Math.PI / 180;

export const fieldColumns = [
  'source_id', 'designation', 'ref_epoch', 'ra', 'dec', 'phot_g_mean_mag', 'bp_rp', 'parallax',
  'parallax_error', 'ruwe', 'pmra', 'pmdec', 'radial_velocity', 'unreliable_astrometry', 'blended'
];
const fieldKeys = [
  'sourceId', 'designation', 'refEpoch', 'raDeg', 'decDeg', 'gMag', 'bpRp', 'parallaxMas',
  'parallaxErrorMas', 'ruwe', 'pmRaMasYr', 'pmDecMasYr', 'radialVelocityKmS', 'unreliableAstrometry', 'blended'
];

export function direction(ra, dec) {
  const cos = Math.cos(dec * radians);
  return [cos * Math.cos(ra * radians), cos * Math.sin(ra * radians), Math.sin(dec * radians)];
}
export const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];

export function fieldUrl(cone) {
  if (!cone) return null;
  const { raDeg, decDeg, radiusDeg } = cone;
  if (![raDeg, decDeg, radiusDeg].every(Number.isFinite) || raDeg < 0 || raDeg >= 360 ||
      Math.abs(decDeg) > 90 || radiusDeg <= 0 || radiusDeg > 2) return null;
  const circle = [raDeg, decDeg, radiusDeg].map(n => n.toFixed(7)).join(',');
  const query = 'SELECT TOP ' + FIELD_LIMIT + ' ' + fieldColumns.join(',') + ' FROM ' + DR4_TABLE +
    " WHERE 1=CONTAINS(POINT('ICRS',ra,dec),CIRCLE('ICRS'," + circle + ')) AND phot_g_mean_mag IS NOT NULL ORDER BY phot_g_mean_mag ASC';
  const params = new URLSearchParams({ REQUEST:'doQuery', LANG:'ADQL', FORMAT:'csv', MAXREC:String(FIELD_LIMIT), QUERY:query });
  return DR4_ARCHIVE + '?' + params;
}

// Each 30° square lies inside a 30° spherical cap about its centre, including at the poles.
const tileCentres = Array.from({length:72}, (_, i) => direction((i % 12)*30 + 15, Math.floor(i/12)*30 - 75));
export function tileIds(cone) {
  if (cone.radiusDeg > DETAIL_RADIUS) return [];
  const center = direction(cone.raDeg, cone.decDeg);
  const threshold = Math.cos((cone.radiusDeg + 30) * radians);
  const ids = [];
  for (const [id, tile] of tileCentres.entries()) {
    if (dot(center, tile) >= threshold - 1e-12) ids.push(id);
  }
  return ids;
}

function validateRow(row) {
  if (typeof row.sourceId !== 'string' || !/^[1-9]\d{0,18}$/.test(row.sourceId) ||
      BigInt(row.sourceId) > 9223372036854775807n || row.refEpoch !== DR4_EPOCH ||
      !Number.isFinite(row.gMag) || !Number.isFinite(row.raDeg) || row.raDeg < 0 || row.raDeg >= 360 ||
      !Number.isFinite(row.decDeg) || Math.abs(row.decDeg) > 90) throw new Error('Invalid Gaia DR4 source');
  return row;
}
export function unpackTile(tile) {
  const required = ['sourceId', 'raDeg', 'decDeg', 'gMag'];
  if (tile.table !== DR4_TABLE || tile.epoch !== DR4_EPOCH || !Array.isArray(tile.rows) ||
      !Array.isArray(tile.fields) || !required.every(k => tile.fields.includes(k))) throw new Error('Unexpected Gaia sky tile');
  return tile.rows.map(values => {
    if (!Array.isArray(values) || values.length !== tile.fields.length) throw new Error('Invalid Gaia sky row');
    const row = { refEpoch: tile.epoch };
    tile.fields.forEach((key, index) => { row[key] = values[index]; });
    return validateRow(row);
  });
}

// The query selects numeric columns and a release designation. None can contain commas or newlines.
const cells = line => line.split(',').map(value => value.trim().replace(/^"(.*)"$/, '$1'));
function measurement(key, text) {
  if (!text) return null;
  if (key === 'unreliableAstrometry') {
    if (/^(true|t|1)$/i.test(text)) return 1;
    if (/^(false|f|0)$/i.test(text)) return 0;
    throw new Error('Invalid DR4 quality flag');
  }
  const value = Number(text);
  if (!Number.isFinite(value)) throw new Error('Invalid measurement');
  return value;
}
export function parseFieldCsv(text) {
  if (text.length > FILE_LIMIT) throw new Error('Field exceeds byte budget');
  const lines = text.trim().split(/\r?\n/);
  if (cells(lines[0]).join(',') !== fieldColumns.join(',') || lines.length - 1 > FIELD_LIMIT) {
    throw new Error('Expected a bounded Gaia DR4 field CSV');
  }
  return lines.slice(1).map(line => {
    const values = cells(line);
    if (values.length !== fieldKeys.length || values[1] !== 'Gaia DR4 ' + values[0]) throw new Error('Wrong source designation');
    const row = { sourceId: values[0], designation: values[1] };
    for (let i = 2; i < fieldKeys.length; i++) row[fieldKeys[i]] = measurement(fieldKeys[i], values[i]);
    return validateRow(row);
  });
}
