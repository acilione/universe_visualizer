import { MathUtils, Matrix4, Vector3 } from 'three';
import models from './moon-rotation-models.json' with { type: 'json' };
import { BODY_SHAPES } from './body-shape-data.js';

const radians = MathUtils.DEG2RAD;
const secondsPerDay = 86400;
const j2000 = Date.UTC(2000, 0, 1, 12);
// Effective UTC dates of the leap seconds after TAI−UTC reached 10 s in 1972.
// Source: NAIF naif0012.tls. JavaScript time has no representation for 23:59:60.
const leapDates = [
  '1972-07', '1973-01', '1974-01', '1975-01', '1976-01', '1977-01', '1978-01',
  '1979-01', '1980-01', '1981-07', '1982-07', '1983-07', '1985-07', '1988-01',
  '1990-01', '1991-01', '1992-07', '1993-07', '1994-07', '1996-01', '1997-07',
  '1999-01', '2006-01', '2009-01', '2012-07', '2015-07', '2017-01',
].map(month => Date.parse(month + '-01T00:00:00Z'));

export function moonRotationDays(utcMs) {
  let count = leapDates.length;
  while (count && utcMs < leapDates[count - 1]) count--;
  const tt = (utcMs - j2000) / 1000 + 42.184 + count;
  const anomaly = 6.239996 + 1.99096871e-7 * tt;
  const tdb = tt + 0.001657 * Math.sin(anomaly + 0.01671 * Math.sin(anomaly));
  return tdb / secondsPerDay;
}

export function moonOrientationKind(moon) {
  if (!models[moon.id]) return 'unknown';
  // The mean spin rates for these co-orbitals do not follow their orbit swaps.
  if (BODY_SHAPES[moon.id].tidallyLocked && moon.localPosition &&
      (!moon.moonState || moon.id === 'janus' || moon.id === 'epimetheus')) return 'parent-facing';
  return 'iau';
}

const pole = new Vector3(), prime = new Vector3(), west = new Vector3();
const basis = new Matrix4();
const polynomial = ([a, b, c], t) => a + t * (b + t * c);

// The atlas maps J2000 (x,y,z) to (x,z,-y). Local +X is 0° longitude,
// +Y is the IAU north pole and -Z is 90° east in this right-handed frame.
export function setMoonOrientation(targetQuaternion, moon, days) {
  const model = models[moon.id];
  if (!model) return;
  const centuries = days / 36525;
  let ra = polynomial(model.ra, centuries), dec = polynomial(model.dec, centuries);
  let w = polynomial(model.w, days);
  for (const [a, b, c, raSin, decCos, wSin] of model.harmonics) {
    const angle = (a + centuries * (b + centuries * c)) * radians;
    const sine = Math.sin(angle);
    ra += raSin * sine;
    dec += decCos * Math.cos(angle);
    w += wSin * sine;
  }
  ra *= radians;
  dec *= radians;
  pole.set(Math.cos(dec) * Math.cos(ra), Math.sin(dec), -Math.cos(dec) * Math.sin(ra));
  if (moonOrientationKind(moon) === 'parent-facing') {
    prime.fromArray(moon.localPosition).negate().projectOnPlane(pole);
  } else {
    prime.set(0, 0, 0);
  }
  if (prime.lengthSq() < 1e-20) {
    prime.set(-Math.sin(ra), 0, -Math.cos(ra)).applyAxisAngle(pole, (w % 360) * radians);
  }
  prime.normalize();
  west.crossVectors(prime, pole);
  targetQuaternion.setFromRotationMatrix(basis.makeBasis(prime, pole, west));
}
