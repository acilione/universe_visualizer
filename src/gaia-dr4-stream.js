import sky from './gaia-dr4-summary.json' with { type: 'json' };
import { direction, dot, tileIds, unpackTile, parseFieldCsv, fieldUrl, FILE_LIMIT, FIELD_LIMIT, DETAIL_RADIUS } from './gaia-dr4.js';

const radians = Math.PI / 180;
const withDirections = rows => rows.map(row => ({ ...row, direction: direction(row.raDeg, row.decDeg) }));

async function readArchiveCsv(response) {
  if (!response.ok || Number(response.headers.get('content-length')) > FILE_LIMIT) throw new Error('Archive field unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return parseFieldCsv(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > FILE_LIMIT) throw new Error('Field exceeds byte budget');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel();
  }
}

export function createDr4Stream({ base, maxSources = 12000, onUpdate, fetchImpl = fetch }) {
  const tiles = new Map(), archiveFields = new Map();
  let view, active, imported = [], hasImport = false, importGeneration = 0, importError = false, disposed = false;
  let retryArchiveAfter = 0;

  async function loadTile(key, signal) {
    if (tiles.has(key)) {
      const rows = tiles.get(key);
      tiles.delete(key);
      tiles.set(key, rows);
      return rows;
    }
    const response = await fetchImpl(new URL(key + '.json', base), { signal });
    if (!response.ok) throw new Error('Sky tile unavailable');
    const rows = withDirections(unpackTile(await response.json()));
    if (signal.aborted || disposed) return [];
    tiles.set(key, rows);
    if (tiles.size > 33) tiles.delete([...tiles.keys()].find(id => id !== 'overview'));
    return rows;
  }

  async function setView(cone) {
    if (disposed) return;
    active?.abort();
    view = cone;
    active = new AbortController();
    const { signal } = active;
    const center = direction(cone.raDeg, cone.decDeg);
    const threshold = Math.cos(cone.radiusDeg * radians);
    const keys = tileIds(cone).map(id => 'tile-' + id);
    const savedFields = cone.radiusDeg <= 2 ? (sky.deepFields || []).filter(field =>
      dot(center, direction(field.raDeg, field.decDeg)) >= Math.cos((cone.radiusDeg + field.radiusDeg) * radians)) : [];
    keys.push(...savedFields.map(field => field.key));
    const url = fieldUrl(cone), records = new Map();
    let loaded = 0, error = null, archive = null, fieldCapped = false, savedDeepField = false;
    const add = rows => {
      let visible = false;
      for (const row of rows) {
        if (dot(center, row.direction) < threshold - 1e-12) continue;
        records.set(row.sourceId, row);
        visible = true;
      }
      return visible;
    };
    const publish = loading => {
      if (signal.aborted || disposed) return;
      const rows = [...records.values()].sort((a,b) => a.gMag - b.gMag);
      onUpdate({ records: rows.slice(0,maxSources), loading, error, importError, imported: hasImport ? imported.length : null,
        cone, overview: cone.radiusDeg > DETAIL_RADIUS, sourceLimited: rows.length > maxSources, archive, fieldCapped, savedDeepField,
        loadedTiles: loaded, pending: loading ? keys.length - loaded : 0, metadataValidated: tiles.has('overview') });
    };
    add(imported);
    try { add(await loadTile('overview', signal)); } catch { error = 'overview'; }
    if (signal.aborted) return;
    publish(Boolean(keys.length || url));
    if (!keys.length && !url) return;
    let next = 0;
    async function consume() {
      while (!signal.aborted && next < keys.length) {
        const key = keys[next++];
        try {
          const visible = add(await loadTile(key, signal));
          if (visible && key.startsWith('field-')) savedDeepField = true;
          loaded++;
        } catch { error = 'tile'; }
      }
    }
    await Promise.all([consume(), consume()]);
    if (signal.aborted) return;
    if (url) {
      if (archiveFields.has(url)) {
        const rows = archiveFields.get(url);
        add(rows);
        archive = 'loaded';
        fieldCapped = rows.length === FIELD_LIMIT;
      } else if (Date.now() >= retryArchiveAfter) {
        archive = 'loading';
        publish(true);
        const request = new AbortController();
        const abort = () => request.abort();
        signal.addEventListener('abort', abort, { once: true });
        const timeout = setTimeout(abort, 15000);
        try {
          const response = await fetchImpl(url, { signal: request.signal, credentials: 'omit' });
          const rows = withDirections(await readArchiveCsv(response));
          if (signal.aborted) return;
          archiveFields.set(url, rows);
          if (archiveFields.size > 3) archiveFields.delete(archiveFields.keys().next().value);
          add(rows);
          archive = 'loaded';
          fieldCapped = rows.length === FIELD_LIMIT;
        } catch {
          if (signal.aborted) return;
          archive = 'unavailable';
          retryArchiveAfter = Date.now() + 60000;
        } finally {
          clearTimeout(timeout);
          signal.removeEventListener('abort', abort);
        }
      } else archive = 'unavailable';
    }
    publish(false);
  }

  return {
    setView,
    setBudget(limit) {
      maxSources = limit;
      if (view) return setView(view);
    },
    retry() {
      retryArchiveAfter = 0;
      if (view) return setView(view);
    },
    async importField(file) {
      const generation = ++importGeneration;
      try {
        if (!file || file.size > FILE_LIMIT) throw new Error('Field exceeds byte budget');
        const rows = withDirections(parseFieldCsv(await file.text()));
        if (disposed || generation !== importGeneration) return;
        imported = rows;
        hasImport = true;
        importError = false;
      } catch {
        if (generation !== importGeneration) return;
        importError = true;
      }
      if (view && !disposed) return setView(view);
    },
    dispose() {
      disposed = true;
      active?.abort();
      tiles.clear();
      archiveFields.clear();
      imported = [];
    }
  };
}
