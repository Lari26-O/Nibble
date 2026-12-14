// Talks to Nibble's server (Supabase): sign-up / log-in, and saving the person's LOCKED data.
// Everything in the vault is encrypted on the device first (see store.js), so the server only
// ever stores scrambled data it can't read.
import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const AUTH_KEY = "nibble.auth";
let auth = null; // { access_token, refresh_token, expires_at, uid, email }
let refreshing = null;

export class CloudError extends Error {
  constructor(msg, code) { super(msg); this.code = code; }
}

function loadAuth() {
  if (auth) return auth;
  try { auth = JSON.parse(sessionStorage.getItem(AUTH_KEY) || localStorage.getItem(AUTH_KEY) || "null"); } catch { auth = null; }
  return auth;
}
function storeAuth(a, remember) {
  auth = a;
  const s = JSON.stringify(a);
  sessionStorage.setItem(AUTH_KEY, s);
  if (remember ?? !!localStorage.getItem(AUTH_KEY)) localStorage.setItem(AUTH_KEY, s); else localStorage.removeItem(AUTH_KEY);
}
export function clearAuth() {
  auth = null; sessionStorage.removeItem(AUTH_KEY); localStorage.removeItem(AUTH_KEY);
}
export const signedIn = () => !!loadAuth()?.refresh_token;
export const cloudUid = () => loadAuth()?.uid || null;

async function request(path, { method = "GET", body, token, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(SUPABASE_URL + path, {
      method,
      headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch { throw new CloudError("Can't reach Nibble's server — check your internet.", "offline"); }
  const text = await res.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const code = j?.error_code || j?.code || j?.error || String(res.status);
    throw new CloudError(j?.msg || j?.message || j?.error_description || `Server error (${res.status})`, code);
  }
  return j;
}

function fromSession(s) {
  return { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), uid: s.user?.id, email: s.user?.email };
}

export async function cloudSignUp(email, password, name, remember) {
  try {
    const s = await request("/auth/v1/signup", { method: "POST", body: { email, password, data: { name } } });
    if (!s?.access_token) throw new CloudError("Couldn't finish creating your account — please try logging in.", "no_session");
    storeAuth(fromSession(s), remember);
    return auth;
  } catch (e) {
    if (/already|exists|registered/i.test(e.code + " " + e.message)) throw new CloudError("An account with that email already exists. Try logging in!", "exists");
    if (/weak_password/.test(e.code)) throw new CloudError("Please choose a stronger password (at least 8 characters).", "weak");
    if (/email_address_invalid|validation/.test(e.code)) throw new CloudError("Please enter a valid email.", "email");
    throw e;
  }
}

export async function cloudSignIn(email, password, remember) {
  try {
    const s = await request("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
    storeAuth(fromSession(s), remember);
    return auth;
  } catch (e) {
    if (/invalid_credentials|invalid_grant|400/.test(e.code)) throw new CloudError("Wrong email or password.", "invalid");
    throw e;
  }
}

// A fresh access token (renews it when it's about to expire)
export async function cloudToken() {
  const a = loadAuth();
  if (!a?.refresh_token) return null;
  if (a.expires_at - 60 > Date.now() / 1000) return a.access_token;
  if (!refreshing) {
    refreshing = request("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: a.refresh_token } })
      .then((s) => { storeAuth(fromSession(s)); return auth.access_token; })
      .catch((e) => { if (e.code !== "offline") clearAuth(); throw e; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function authed(path, opts = {}) {
  const token = await cloudToken();
  if (!token) throw new CloudError("Please log in again.", "signin");
  return request(path, { ...opts, token });
}

export async function getVault() {
  const rows = await authed(`/rest/v1/vaults?select=enc_salt,enc_iter,blob,updated_at&user_id=eq.${cloudUid()}`);
  return rows?.[0] || null;
}

// Save the locked data, but only if the server copy is still the one we last saw (matchUpdated)
// and is locked with the same password (matchSalt). Otherwise returns { conflict: serverRow } so
// the caller can combine both versions, or throws "salt_changed" if the password changed elsewhere.
export async function putVault({ enc_salt, enc_iter, blob }, { matchSalt = enc_salt, matchUpdated = null } = {}) {
  const updated_at = new Date().toISOString();
  const uid = cloudUid();
  const filter = `user_id=eq.${uid}&enc_salt=eq.${encodeURIComponent(matchSalt)}` + (matchUpdated ? `&updated_at=eq.${encodeURIComponent(matchUpdated)}` : "");
  const rows = await authed(`/rest/v1/vaults?${filter}&select=user_id`, {
    method: "PATCH",
    body: { enc_salt, enc_iter, blob, updated_at },
    headers: { Prefer: "return=representation" },
  });
  if (rows?.length) return { updated_at };
  const existing = await getVault();
  if (!existing) {
    await authed("/rest/v1/vaults", { method: "POST", body: { user_id: uid, enc_salt, enc_iter, blob, updated_at }, headers: { Prefer: "return=minimal" } });
    return { updated_at };
  }
  if (existing.enc_salt !== matchSalt) throw new CloudError("Your password was changed on another device.", "salt_changed");
  return { conflict: existing };
}

export async function cloudChangePassword(password) {
  await authed("/auth/v1/user", { method: "PUT", body: { password } });
}

export async function cloudDeleteAccount() {
  await authed("/rest/v1/rpc/delete_my_account", { method: "POST", body: {} });
}

export async function cloudSignOut() {
  const token = loadAuth()?.access_token;
  clearAuth();
  if (token) request("/auth/v1/logout", { method: "POST", token }).catch(() => {});
}

// ---------- Reminders as real notifications (Web Push)
export async function savePushSub(sub, tz, reminders) {
  await authed("/rest/v1/push_subs?on_conflict=endpoint", {
    method: "POST",
    body: { user_id: cloudUid(), endpoint: sub.endpoint, sub, tz, reminders, updated_at: new Date().toISOString() },
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
}
export async function deletePushSub(endpoint) {
  await authed(`/rest/v1/push_subs?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: "DELETE" });
}
export async function testPush() {
  return authed("/functions/v1/push", { method: "POST", body: { action: "test" } });
}

// ---------- Quick logging from Apple Watch / Siri / widgets
export async function setQuickToken(tokenHash) {
  await authed("/rest/v1/rpc/set_quick_token", { method: "POST", body: { token_hash: tokenHash } });
}
// Takes everything waiting in the inbox (deleting it in the same step, so two devices never add it twice)
export async function takeInbox() {
  return (await authed(`/rest/v1/inbox?user_id=eq.${cloudUid()}&select=id,kind,payload,created_at`, {
    method: "DELETE", headers: { Prefer: "return=representation" },
  })) || [];
}
