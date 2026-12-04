const RAD = Math.PI / 180;
const MAS_TO_RAD = RAD / 3600000;
const J2000 = Date.UTC(2000, 0, 1, 12);
export const julianYear = utcMs => 2000 + (utcMs - J2000) / (365.25 * 86400000);

// ICRS stays ICRS: this propagates the observation epoch, not an equinox rotation.
// Gaia pmra is mu_alpha * cos(delta), so the tangent-vector update remains finite
// at the poles. It is a first-order angular propagation, without perspective
// acceleration or covariance propagation.
export function propagateProperMotion(row, nativeEpoch, targetEpoch) {
  if (!Number.isFinite(row.raDeg) || row.raDeg<0 || row.raDeg>=360 || !Number.isFinite(row.decDeg) || Math.abs(row.decDeg)>90 || !Number.isFinite(nativeEpoch) || !Number.isFinite(targetEpoch) || !Number.isFinite(row.pmRaMasYr) || !Number.isFinite(row.pmDecMasYr)) {
    return { raDeg: row.raDeg, decDeg: row.decDeg, positionEpoch: nativeEpoch, positionPropagated: false };
  }
  const a = row.raDeg * RAD, d = row.decDeg * RAD, dt = (targetEpoch - nativeEpoch) * MAS_TO_RAD;
  const x = Math.cos(d) * Math.cos(a) + dt * (-row.pmRaMasYr * Math.sin(a) - row.pmDecMasYr * Math.sin(d) * Math.cos(a));
  const y = Math.cos(d) * Math.sin(a) + dt * (row.pmRaMasYr * Math.cos(a) - row.pmDecMasYr * Math.sin(d) * Math.sin(a));
  const z = Math.sin(d) + dt * row.pmDecMasYr * Math.cos(d);
  return { raDeg: (Math.atan2(y, x) / RAD + 360) % 360, decDeg: Math.atan2(z, Math.hypot(x, y)) / RAD,
    positionEpoch: targetEpoch, positionPropagated: targetEpoch !== nativeEpoch };
}
