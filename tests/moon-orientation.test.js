import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { moonOrientationKind, moonRotationDays, setMoonOrientation } from '../src/moon-orientation.js';
import { solarMoons } from '../src/moons.js';

const rotationAt = (moon, utc) => {
  const q = new Quaternion();
  setMoonOrientation(q, moon, moonRotationDays(Date.parse(utc)));
  return q;
};

test('dated satellite poles and prime meridians match independent CSPICE body-to-J2000 transforms', () => {
  // pxform('IAU_<body>', 'J2000', str2et(utc)), pck00011.tpc + naif0012.tls.
  // Reference vectors are the SPICE matrix X and Z columns converted to atlas axes.
  const cases = [
    ['moon', '2026-12-07T00:00:00Z', [.6745428827,.2684149456,-.6877101980], [.0163805848,.9258878453,.3774432068]],
    ['moon', '2026-12-11T20:00:00Z', [-.3626615249,.3569556493,-.8608480021], [.0160150348,.9259857958,.3772185370]],
    ['phoebe', '2000-01-01T12:00:00Z', [-.0664735167,.0026847020,.9977845779], [.2110155586,.9774158943,.0114281941]],
    ['phobos', '2036-06-15T13:14:15Z', [.8613421260,-.5055723467,.0498632545], [.4493364964,.8039542037,.3895566087]],
    ['triton', '2026-12-07T00:00:00Z', [.7332708474,.2688542520,-.6245248238], [.5282797014,.3529783206,.7722220291]],
  ];
  for (const [id, utc, prime, north] of cases) {
    const q = rotationAt({id, moonState: {}}, utc);
    assert.ok(new Vector3(1,0,0).applyQuaternion(q).distanceTo(new Vector3(...prime)) < 1e-8, id);
    assert.ok(new Vector3(0,1,0).applyQuaternion(q).distanceTo(new Vector3(...north)) < 1e-8, id);
  }
});

test('synchronous bodies face their visible parent while waiting for the weekly positions', () => {
  const localPosition = [-.4, .33, .85];
  for (const moon of solarMoons) {
    const {id} = moon;
    const opening = {...moon, moonState: null, localPosition};
    const dated = {...opening, moonState: {}};
    if (['hyperion', 'nereid'].includes(id)) {
      assert.equal(moonOrientationKind(dated), 'unknown');
      const original = new Quaternion(.5,.5,.5,.5);
      const q = original.clone();
      setMoonOrientation(q, dated, 8000);
      assert.ok(q.equals(original));
      continue;
    }
    const kind = moonOrientationKind(opening);
    assert.equal(kind, id === 'phoebe' ? 'iau' : 'parent-facing');
    const coorbital = id === 'janus' || id === 'epimetheus';
    assert.equal(moonOrientationKind(dated), coorbital ? 'parent-facing' : 'iau');
    if (kind === 'parent-facing') {
      const q = rotationAt(coorbital ? dated : opening, '2026-12-07T00:00:00Z');
      const north = new Vector3(0,1,0).applyQuaternion(q);
      const expected = new Vector3(...localPosition).negate().projectOnPlane(north).normalize();
      assert.ok(new Vector3(1,0,0).applyQuaternion(q).distanceTo(expected) < 1e-10, id);
    }
  }
});
