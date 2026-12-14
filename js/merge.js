// Combines changes made on two devices instead of letting one overwrite the other.
// base = the last version both devices agreed on (when known), remote = server copy, local = this device.
// Lists of things with an id (foods, drinks, workouts, recipes, bottles…) are combined item by item,
// so something logged on the phone and something logged on the iPad both survive.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const idList = (a) => Array.isArray(a) && a.length > 0 && a.every((x) => isObj(x) && x.id != null);
const primList = (a) => Array.isArray(a) && a.every((x) => typeof x === "string" || typeof x === "number");

function mergeIdList(base, remote, local) {
  const b = new Map((base || []).map((x) => [x.id, x]));
  const r = new Map((remote || []).map((x) => [x.id, x]));
  const l = new Map((local || []).map((x) => [x.id, x]));
  const out = [];
  const seen = new Set();
  const push = (id) => {
    if (seen.has(id)) return; seen.add(id);
    const inB = b.has(id), inR = r.has(id), inL = l.has(id);
    if (inB && (!inR || !inL)) {                 // deleted on one side…
      const other = inR ? r.get(id) : inL ? l.get(id) : null;
      if (!other || same(other, b.get(id))) return; // …and unchanged on the other: stays deleted
      out.push(other); return;
    }
    if (inR && inL) out.push(merge(b.get(id), r.get(id), l.get(id)));
    else out.push(inL ? l.get(id) : r.get(id));
  };
  (local || []).forEach((x) => push(x.id));
  (remote || []).forEach((x) => push(x.id));
  return out;
}

function mergePrimList(base, remote, local) {
  const b = new Set(base || []), r = new Set(remote || []), l = new Set(local || []);
  return [...new Set([...(local || []), ...(remote || [])])].filter((x) => !(b.has(x) && (!r.has(x) || !l.has(x))));
}

export function merge(base, remote, local) {
  if (same(remote, local)) return local;
  if (base !== undefined && base !== null) {
    if (same(local, base)) return remote;        // only the other device changed it
    if (same(remote, base)) return local;        // only this device changed it
  }
  if (isObj(remote) && isObj(local)) {
    const out = {};
    for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const bk = isObj(base) ? base[k] : undefined;
      if (!(k in local)) { if (bk === undefined || !same(remote[k], bk)) out[k] = remote[k]; continue; } // deleted here
      if (!(k in remote)) { if (bk === undefined || !same(local[k], bk)) out[k] = local[k]; continue; } // deleted there
      out[k] = merge(bk, remote[k], local[k]);
    }
    return out;
  }
  if ((idList(remote) || remote?.length === 0) && (idList(local) || local?.length === 0)) return mergeIdList(Array.isArray(base) ? base : null, remote, local);
  if (primList(remote) && primList(local)) return mergePrimList(Array.isArray(base) ? base : null, remote, local);
  if (Array.isArray(remote) && Array.isArray(local) && Array.isArray(base) === false) {
    return local.length >= remote.length ? local : remote; // e.g. chat with no shared history: keep the longer one
  }
  return local;                                   // both changed the same setting: this device wins
}
