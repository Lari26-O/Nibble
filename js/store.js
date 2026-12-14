// Accounts + encrypted storage, synced to Nibble's server so the same account works on every device.
// Passwords are never stored. A PBKDF2 key (310k iterations, SHA-256) is derived from the password:
//   first 256 bits -> login verifier (stored only as a SHA-256 hash, for offline log-in on this device)
//   last 256 bits  -> AES-GCM key that encrypts all of the user's data.
// The server (Supabase) handles the login itself and stores only the ENCRYPTED data ("vault"),
// plus the salt, so any device can unlock it with the password — and the server never can.
import * as cloud from "./cloud.js";
import { merge } from "./merge.js";
const USERS_KEY = "nibble.users";
const DATA_PREFIX = "nibble.data.";
const SESSION_KEY = "nibble.session";
const ITER = 310000;

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function users() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY)) || {}; } catch { return {}; }
}
function saveUsers(u) { localStorage.setItem(USERS_KEY, JSON.stringify(u)); }

async function derive(password, saltB64, iter = ITER) {
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(saltB64), iterations: iter, hash: "SHA-256" }, base, 512);
  const all = new Uint8Array(bits);
  const verifier = b64(await crypto.subtle.digest("SHA-256", all.slice(0, 32)));
  const rawKey = all.slice(32);
  return { verifier, rawKey };
}
const importAes = (raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", true, ["encrypt", "decrypt"]);

async function encryptJSON(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(obj)));
  return { v: 1, iv: b64(iv), ct: b64(ct) };
}
async function decryptJSON(key, blob) {
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, key, unb64(blob.ct));
  return JSON.parse(dec.decode(pt));
}

const norm = (email) => email.trim().toLowerCase();

let current = null; // { email, key, data }
let saveTimer = null;

export function newData(name) {
  return {
    name, created: Date.now(), onboarded: false,
    profile: {}, targets: {}, tracked: [],
    logs: {}, schedule: {}, customFoods: [], favorites: [], savedRecipes: [],
    chat: [], weights: [], bottles: [], myRecipePhotos: {},
    settings: { theme: "auto", gentle: false, units: "metric", ai: { key: "", model: "openai" } },
  };
}

export async function signUp(name, email, password, remember = true) {
  const id = norm(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id)) throw new Error("Please enter a valid email.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  await cloud.cloudSignUp(id, password, name.trim(), remember);
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const { verifier, rawKey } = await derive(password, salt);
  await openAccount(id, { salt, iter: ITER, verifier, name: name.trim(), uid: cloud.cloudUid() }, rawKey, newData(name.trim()), remember);
  await flush(true);
  return current.data;
}

// Log in online (any device). Falls back to this device's copy when there's no internet.
export async function logIn(email, password, remember) {
  const id = norm(email);
  const local = users()[id];
  try {
    await cloud.cloudSignIn(id, password, remember);
  } catch (e) {
    if (e.code === "offline") {                      // no internet: use this device's copy
      if (!local) throw new Error("No internet, and this account isn't saved on this device yet. Connect and try again.");
      const { verifier, rawKey } = await derive(password, local.salt, local.iter);
      if (verifier !== local.verifier) throw new Error("Wrong password — try again.");
      const blob = readLocal(id);
      await openAccount(id, local, rawKey, blob ? await decryptJSON(await importAes(rawKey), blob) : newData(local.name), remember);
      dirty = !!blob && !local.syncedAt;
      return current.data;
    }
    if (e.code === "invalid" && local && !local.uid) {
      // An older account that only lived on this device: move it online with the same email + password
      const { verifier } = await derive(password, local.salt, local.iter);
      if (verifier !== local.verifier) throw new Error("Wrong password — try again.");
      try { await cloud.cloudSignUp(id, password, local.name, remember); }
      catch (e2) { if (e2.code === "exists") throw new Error("Wrong email or password."); throw e2; }
      return finishLogIn(id, password, remember, null);
    }
    throw new Error(e.message);
  }
  return finishLogIn(id, password, remember, await cloud.getVault());
}

async function finishLogIn(id, password, remember, vault) {
  const local = users()[id];
  if (vault) {
    const { verifier, rawKey } = await derive(password, vault.enc_salt, vault.enc_iter);
    let data;
    try { data = await decryptJSON(await importAes(rawKey), vault.blob); }
    catch { throw new Error("Your data couldn't be unlocked with this password. If you changed it on another device, use the new one."); }
    await openAccount(id, { salt: vault.enc_salt, iter: vault.enc_iter, verifier, name: data.name, uid: cloud.cloudUid(), syncedAt: vault.updated_at }, rawKey, data, remember);
    remoteSeen = vault.updated_at; base = clone(data);
    // If this device has newer unsaved changes from offline use, keep them
    const lb = readLocal(id);
    if (local && local.uid === cloud.cloudUid() && local.salt === vault.enc_salt && lb && local.localAt && local.localAt > Date.parse(vault.updated_at)) {
      try { current.data = migrate(await decryptJSON(current.key, lb)); dirty = true; flush(); } catch { /* keep server copy */ }
    }
    return current.data;
  }
  // No data online yet: upload this device's copy if there is one (same password), else start fresh
  if (local) {
    const { verifier, rawKey } = await derive(password, local.salt, local.iter);
    if (verifier === local.verifier) {
      const blob = readLocal(id);
      const data = blob ? await decryptJSON(await importAes(rawKey), blob) : newData(local.name);
      await openAccount(id, { ...local, uid: cloud.cloudUid() }, rawKey, data, remember);
      await flush(true);
      return current.data;
    }
  }
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const { verifier, rawKey } = await derive(password, salt);
  const name = local?.name || id.split("@")[0];
  await openAccount(id, { salt, iter: ITER, verifier, name, uid: cloud.cloudUid() }, rawKey, newData(name), remember);
  await flush(true);
  return current.data;
}

async function openAccount(id, rec, rawKey, data, remember) {
  const u = users(); u[id] = { ...(u[id] || {}), ...rec }; saveUsers(u);
  current = { email: id, key: await importAes(rawKey), data: migrate(data) };
  dirty = false; base = null; remoteSeen = null;
  const sess = JSON.stringify({ email: id, k: b64(rawKey) });
  sessionStorage.setItem(SESSION_KEY, sess);
  if (remember) localStorage.setItem(SESSION_KEY, sess); else localStorage.removeItem(SESSION_KEY);
}

const readLocal = (id) => { try { return JSON.parse(localStorage.getItem(DATA_PREFIX + id) || "null"); } catch { return null; } };

export async function resume() {
  const s = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
  if (!s) return null;
  try {
    const { email, k } = JSON.parse(s);
    const key = await importAes(unb64(k));
    const blob = JSON.parse(localStorage.getItem(DATA_PREFIX + email) || "null");
    if (!blob) return null;
    current = { email, key, data: migrate(await decryptJSON(key, blob)) };
    sessionStorage.setItem(SESSION_KEY, s);
    remoteSeen = users()[email]?.syncedAt || null;
    if (!cloud.signedIn()) { current = null; return null; }   // must log in online once (accounts are online now)
    setTimeout(() => pull(), 400);
    return current.data;
  } catch {
    sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

function migrate(d) {
  const base = newData(d.name || "friend");
  const out = { ...base, ...d };
  delete out.recipeImages; // old AI-generated pictures are no longer used (real photos only)
  out.settings = { ...base.settings, ...(d.settings || {}), ai: { ...base.settings.ai, ...((d.settings || {}).ai || {}) } };
  return out;
}

export function data() { return current?.data; }
export function email() { return current?.email; }

let dirty = false;        // this device has changes the server doesn't have yet
let base = null;          // last version this device and the server agreed on (for combining changes)
const clone = (o) => JSON.parse(JSON.stringify(o));
// Replace the data in place, so screens holding a reference to it keep working
function replaceData(next) {
  const d = current.data;
  if (next === d) return;
  const fresh = migrate(clone(next));      // copy first: "next" may share parts with the current data
  for (const k of Object.keys(d)) delete d[k];
  Object.assign(d, fresh);
}
let remoteSeen = null;    // updated_at of the newest server copy we know about
let pushTimer = null, pushing = null;

export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
// Save locally right away, then send to the server shortly after (or now, with push=true)
export async function flush(push = false) {
  clearTimeout(saveTimer);
  if (!current) return;
  const { key, data, email } = current;
  const blob = await encryptJSON(key, data);
  const u = users();
  if (!u[email]) return; // account was deleted meanwhile
  try { localStorage.setItem(DATA_PREFIX + email, JSON.stringify(blob)); }
  catch { window.dispatchEvent(new CustomEvent("nibble:quota")); }
  u[email].localAt = Date.now(); saveUsers(u);
  dirty = true;
  clearTimeout(pushTimer);
  if (push) return pushNow();
  pushTimer = setTimeout(pushNow, 1500);
}

async function pushNow() {
  if (!current || !dirty || !cloud.signedIn()) return;
  if (pushing) { await pushing; if (!dirty) return; }
  pushing = (async () => {
    for (let attempt = 0; attempt < 4 && current && dirty; attempt++) {
      const email = current.email, rec = users()[email];
      if (!rec) return;
      const sent = clone(current.data);
      const blob = await encryptJSON(current.key, sent);
      dirty = false;                         // changes made from now on will set it again
      try {
        const r = await cloud.putVault({ enc_salt: rec.salt, enc_iter: rec.iter, blob }, { matchSalt: rec.salt, matchUpdated: remoteSeen });
        if (current?.email !== email) return;
        if (r.conflict) {
          // Another device saved in the meantime: combine both versions, then try again
          const theirs = migrate(await decryptJSON(current.key, r.conflict.blob));
          replaceData(merge(base, theirs, current.data));
          base = theirs; remoteSeen = r.conflict.updated_at; dirty = true;
          window.dispatchEvent(new CustomEvent("nibble:remote"));
          continue;
        }
        remoteSeen = r.updated_at; base = sent;
        const u = users(); if (u[email]) { u[email].syncedAt = r.updated_at; saveUsers(u); }
        if (dirty) continue;                 // something changed while we were sending
        try { localStorage.setItem(DATA_PREFIX + email, JSON.stringify(blob)); } catch { /* full */ }
        window.dispatchEvent(new CustomEvent("nibble:sync", { detail: { ok: true } }));
        return;
      } catch (e) {
        dirty = true;
        if (e.code === "salt_changed") { dirty = false; passwordChangedElsewhere(); return; }
        window.dispatchEvent(new CustomEvent("nibble:sync", { detail: { ok: false, offline: e.code === "offline" } }));
        return;
      }
    }
  })();
  try { await pushing; } finally { pushing = null; }
}

// Get changes made on another device. Fires "nibble:remote" when the data was replaced.
export async function pull() {
  if (!current || !cloud.signedIn()) return false;
  if (dirty) { await pushNow(); return true; }
  try {
    const email = current.email;
    const v = await cloud.getVault();
    if (!v || !current || current.email !== email || dirty) return false;
    if (remoteSeen && Date.parse(v.updated_at) <= Date.parse(remoteSeen)) return false;
    const rec = users()[email];
    let key = current.key;
    if (v.enc_salt !== rec.salt) return passwordChangedElsewhere();
    const data = migrate(await decryptJSON(key, v.blob));
    replaceData(data); base = clone(data); remoteSeen = v.updated_at;
    try { localStorage.setItem(DATA_PREFIX + email, JSON.stringify(v.blob)); } catch { /* full */ }
    const u = users(); u[email].syncedAt = v.updated_at; saveUsers(u);
    window.dispatchEvent(new CustomEvent("nibble:remote"));
    return true;
  } catch { return false; }
}

function passwordChangedElsewhere() {
  // Forget this device's copy (it's locked with the old password); the new data stays safe online
  if (current) { const email = current.email; dirty = false; clearTimeout(pushTimer); clearTimeout(saveTimer); current = null; localStorage.removeItem(DATA_PREFIX + email); }
  sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new CustomEvent("nibble:relogin"));
  return false;
}

// Keep devices in step: send changes when going to the background, fetch them when coming back
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.hidden) pushNow(); else pull(); });
  window.addEventListener("online", () => (dirty ? pushNow() : pull()));
  setInterval(() => { if (!document.hidden) pull(); }, 60_000);
}

export async function logOut() {
  try { await flush(true); } catch { /* offline: kept on this device */ }
  current = null;
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  cloud.cloudSignOut();
}

export async function changePassword(oldPw, newPw) {
  if (newPw.length < 8) throw new Error("New password must be at least 8 characters.");
  const u = users();
  const rec = u[current.email];
  const { verifier } = await derive(oldPw, rec.salt, rec.iter);
  if (verifier !== rec.verifier) throw new Error("Current password is wrong.");
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const d = await derive(newPw, salt);
  const newKey = await importAes(d.rawKey);
  const newBlob = await encryptJSON(newKey, current.data);
  // 1) change the login password on the server, 2) re-lock the data with the new password
  await cloud.cloudChangePassword(newPw);
  try { await cloud.putVault({ enc_salt: salt, enc_iter: ITER, blob: newBlob }, { matchSalt: rec.salt }); }
  catch (e) {
    await cloud.cloudChangePassword(oldPw).catch(() => {});   // undo, so nothing gets locked out
    throw new Error("Couldn't change your password right now — check your internet and try again.");
  }
  u[current.email] = { ...rec, salt, iter: ITER, verifier: d.verifier };
  saveUsers(u);
  current.key = newKey;
  localStorage.setItem(DATA_PREFIX + current.email, JSON.stringify(newBlob));
  const sess = JSON.stringify({ email: current.email, k: b64(d.rawKey) });
  sessionStorage.setItem(SESSION_KEY, sess);
  if (localStorage.getItem(SESSION_KEY)) localStorage.setItem(SESSION_KEY, sess);
}

export async function deleteAccount() {
  clearTimeout(saveTimer); clearTimeout(pushTimer);
  await cloud.cloudDeleteAccount();          // removes the login and the data on the server
  const u = users();
  delete u[current.email];
  saveUsers(u);
  localStorage.removeItem(DATA_PREFIX + current.email);
  current = null;
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  cloud.clearAuth();
}

// Encrypted backup file: contains the account record + encrypted data blob.
export async function exportBackup() {
  await flush();
  return JSON.stringify({
    app: "nibble", version: 1, email: current.email,
    account: users()[current.email],
    data: JSON.parse(localStorage.getItem(DATA_PREFIX + current.email)),
  });
}
export function importBackup(text) {
  const b = JSON.parse(text);
  if (b.app !== "nibble" || !b.account || !b.data) throw new Error("That doesn't look like a Nibble backup file.");
  const u = users();
  u[b.email] = { ...b.account, uid: undefined, syncedAt: undefined, localAt: undefined }; // goes online at the next log-in
  saveUsers(u);
  localStorage.setItem(DATA_PREFIX + b.email, JSON.stringify(b.data));
  return b.email;
}

// Accounts saved in this browser (emails + names only), so the login screen can offer them
export function accountsOnDevice() {
  return Object.entries(users()).map(([email, r]) => ({ email, name: r.name || "" }));
}

// "Forgot password": data is encrypted with the password, so the only way forward is to erase that account here
export function forgetAccount(email) {
  const id = norm(email), u = users();
  delete u[id]; saveUsers(u);
  localStorage.removeItem(DATA_PREFIX + id);
}
