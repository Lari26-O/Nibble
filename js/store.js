// Accounts + encrypted storage.
// Passwords are never stored. A PBKDF2 key (310k iterations, SHA-256) is derived from the password:
//   first 256 bits -> login verifier (stored only as a SHA-256 hash)
//   last 256 bits  -> AES-GCM key that encrypts all of the user's data.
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

export async function signUp(name, email, password) {
  const id = norm(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(id)) throw new Error("Please enter a valid email.");
  if (password.length < 8) throw new Error("Password must be at least 8 characters.");
  const u = users();
  if (u[id]) throw new Error("An account with that email already exists on this device. Try logging in!");
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const { verifier, rawKey } = await derive(password, salt);
  u[id] = { salt, iter: ITER, verifier, name: name.trim(), created: Date.now() };
  saveUsers(u);
  current = { email: id, key: await importAes(rawKey), data: newData(name.trim()) };
  await flush();
  return current.data;
}

export async function logIn(email, password, remember) {
  const id = norm(email);
  const rec = users()[id];
  if (!rec) throw new Error("No account found with that email on this device.");
  const { verifier, rawKey } = await derive(password, rec.salt, rec.iter);
  if (verifier !== rec.verifier) throw new Error("Wrong password — try again.");
  const key = await importAes(rawKey);
  const blob = JSON.parse(localStorage.getItem(DATA_PREFIX + id) || "null");
  const data = blob ? await decryptJSON(key, blob) : newData(rec.name);
  current = { email: id, key, data: migrate(data) };
  const sess = JSON.stringify({ email: id, k: b64(rawKey) });
  sessionStorage.setItem(SESSION_KEY, sess);
  if (remember) localStorage.setItem(SESSION_KEY, sess); else localStorage.removeItem(SESSION_KEY);
  return current.data;
}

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

export function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
export async function flush() {
  clearTimeout(saveTimer);
  if (!current) return;
  const { key, data, email } = current;
  const blob = await encryptJSON(key, data);
  if (!users()[email]) return; // account was deleted meanwhile
  try { localStorage.setItem(DATA_PREFIX + email, JSON.stringify(blob)); }
  catch { window.dispatchEvent(new CustomEvent("nibble:quota")); }
}

export function logOut() {
  flush();
  current = null;
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}

export async function changePassword(oldPw, newPw) {
  if (newPw.length < 8) throw new Error("New password must be at least 8 characters.");
  const u = users();
  const rec = u[current.email];
  const { verifier } = await derive(oldPw, rec.salt, rec.iter);
  if (verifier !== rec.verifier) throw new Error("Current password is wrong.");
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const d = await derive(newPw, salt);
  u[current.email] = { ...rec, salt, iter: ITER, verifier: d.verifier };
  saveUsers(u);
  current.key = await importAes(d.rawKey);
  await flush();
  const sess = JSON.stringify({ email: current.email, k: b64(d.rawKey) });
  sessionStorage.setItem(SESSION_KEY, sess);
  if (localStorage.getItem(SESSION_KEY)) localStorage.setItem(SESSION_KEY, sess);
}

export function deleteAccount() {
  clearTimeout(saveTimer);
  const u = users();
  delete u[current.email];
  saveUsers(u);
  localStorage.removeItem(DATA_PREFIX + current.email);
  current = null;
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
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
  u[b.email] = b.account;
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
