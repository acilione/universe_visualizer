const DAY = 86400000;
export const WEEK = 7 * DAY;
const MONDAY = Date.UTC(1970, 0, 5);
export const moonWeekStart = utcMs => MONDAY + Math.floor((utcMs - MONDAY) / WEEK) * WEEK;
const dateKey = time => new Date(time).toISOString().slice(0, 10);

export function readMoonWeek(data, start, ids) {
  if (data?.schema !== 1 || data.start !== dateKey(start)) throw new Error('Unexpected moon ephemeris date');
  for (const id of ids) {
    const row = data.moons?.[id];
    const step = row?.stepMinutes;
    if (!Number.isInteger(step) || step <= 0 || !Array.isArray(row.states) ||
        row.states.length !== WEEK / (step * 60000) + 1 ||
        !row.states.every(state => Array.isArray(state) && state.length === 6 && state.every(Number.isFinite))) {
      throw new Error('Incomplete moon ephemeris for ' + id);
    }
  }
  return {start, moons:data.moons};
}

// One same-origin file per UTC week, shared by the Solar System and combined views.
export function createMoonEphemeris(ids, fetchImpl=fetch) {
  let requestedStart, week, retryAt=0, pending, controller;
  return {
    at(utcMs) {
      const start = moonWeekStart(utcMs);
      if (start !== requestedStart || (!week && !pending && Date.now() >= retryAt)) {
        controller?.abort();
        controller = new AbortController();
        const {signal} = controller;
        requestedStart = start;
        week = null;
        pending = true;
        const url = (import.meta.env?.BASE_URL || '/') + 'catalog/moon-ephemerides/' + dateKey(start) + '.json';
        fetchImpl(url,{signal}).then(response => {
          if (!response.ok) throw new Error('Moon ephemeris unavailable');
          return response.json();
        }).then(data => {
          if (!signal.aborted) week = readMoonWeek(data,start,ids);
        }).catch(() => {
          if (!signal.aborted) retryAt = Date.now()+60000;
        }).finally(() => { if (!signal.aborted) pending = false; });
      }
      return week;
    },
    dispose() { controller?.abort(); week = null; }
  };
}

// Cubic Hermite interpolation in km and km/s. The tangent also defines the local orbital plane.
export function moonStateAt(week, id, utcMs) {
  if (!week || utcMs < week.start || utcMs >= week.start + WEEK) return null;
  const {stepMinutes,states,kernel} = week.moons[id];
  const seconds = stepMinutes * 60;
  const sample = (utcMs-week.start)/(seconds*1000);
  const index = Math.floor(sample), t = sample - index, t2=t*t, t3=t2*t;
  const a=states[index], b=states[index+1], position=[], velocity=[];
  for(let k=0;k<3;k++){
    position.push((2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*seconds*a[k+3]+
      (3*t2-2*t3)*b[k]+(t3-t2)*seconds*b[k+3]);
    velocity.push((6*t2-6*t)*(a[k]-b[k])/seconds+(3*t2-4*t+1)*a[k+3]+(3*t2-2*t)*b[k+3]);
  }
  const distanceKm = Math.hypot(...position);
  const radial = [position[0],position[2],-position[1]].map(v=>v/distanceKm);
  const v = [velocity[0],velocity[2],-velocity[1]];
  const dr = v.reduce((sum,n,k)=>sum+n*radial[k],0);
  const transverse = v.map((n,k)=>n-dr*radial[k]);
  const speed = Math.hypot(...transverse);
  return {utcMs, kernel, distanceKm, radial, tangent:transverse.map(n=>n/speed)};
}
