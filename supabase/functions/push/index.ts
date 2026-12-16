// Sends Nibble's reminders as real notifications (Web Push), even when the app is closed.
// They also appear on a paired Apple Watch, like any iPhone notification.
// - Called every 5 minutes by the database scheduler (with the x-cron-secret header): sends what's due.
// - Called by a signed-in person with {"action":"test"}: sends a test notification to their devices.
import webpush from "npm:web-push@3.6.7";

const SB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
webpush.setVapidDetails("https://lari26-o.github.io/Nibble/", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);

const ORIGINS = ["https://lari26-o.github.io", "http://localhost:8765"];
// Nibble's second home on Cloudflare Pages (e.g. https://nibble.pages.dev, plus its preview addresses)
const okOrigin = (o: string) => ORIGINS.includes(o) || /^https:\/\/([a-z0-9-]+\.)?nibble[a-z0-9-]*\.pages\.dev$/.test(o);
const cors = (req: Request) => {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": okOrigin(o) ? o : ORIGINS[0], "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
};
const json = (req: Request, status: number, obj: unknown) => new Response(JSON.stringify(obj), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

const db = (path: string, init: RequestInit = {}) =>
  fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", ...(init.headers || {}) } });

type Rem = { id: string; time: string; title: string; body: string; emoji?: string; kind?: string; days: string[] };
type Sub = { id: string; user_id: string; endpoint: string; sub: webpush.PushSubscription; tz: string; reminders: Rem[]; sent: Record<string, string> };

const DAY_IDS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
function localNow(tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const hour = Number(p.hour) % 24;
  return { date: `${p.year}-${p.month}-${p.day}`, min: hour * 60 + Number(p.minute), day: DAY_IDS[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday)] };
}
const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const URLS: Record<string, string> = { water: "#/water", meal: "#/log", log: "#/today", move: "#/plan", sleep: "#/today", weigh: "#/weight" };

let lastErrors: string[] = [];
async function send(s: Sub, payload: Record<string, unknown>) {
  try {
    await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 900, urgency: "normal" });
    return true;
  } catch (e) {
    const err = e as { statusCode?: number; body?: string; message?: string };
    const code = err.statusCode;
    lastErrors.push(`${new URL(s.endpoint).host} ${code ?? ""} ${(err.body || err.message || "").slice(0, 120)}`.trim());
    if (code === 404 || code === 410 || (code === 400 && /BadWebPushToken|ExpiredSubscription/.test(err.body || ""))) await db(`push_subs?id=eq.${s.id}`, { method: "DELETE" }); // device unsubscribed
    return false;
  }
}

async function tick() {
  const res = await db("push_subs?select=id,user_id,endpoint,sub,tz,reminders,sent");
  const subs: Sub[] = await res.json();
  if (!Array.isArray(subs)) throw new Error("database: " + JSON.stringify(subs).slice(0, 200));
  let sentCount = 0;
  for (const s of subs) {
    let now;
    try { now = localNow(s.tz || "UTC"); } catch { now = localNow("UTC"); }
    const sent = { ...(s.sent || {}) };
    let changed = false;
    for (const r of s.reminders || []) {
      if (!r.days?.includes(now.day)) continue;
      const late = now.min - toMin(r.time);
      if (late < 0 || late > 9) continue;               // due in the last ~10 minutes
      if (sent[r.id] === now.date) continue;            // already sent today
      sent[r.id] = now.date; changed = true;
      if (await send(s, { title: `${r.emoji || "🍓"} ${r.title}`, body: r.body, tag: r.id, url: URLS[r.kind || ""] || "#/today" })) sentCount++;
    }
    if (changed) {
      for (const k of Object.keys(sent)) if (sent[k] !== now.date) delete sent[k];
      await db(`push_subs?id=eq.${s.id}`, { method: "PATCH", body: JSON.stringify({ sent }) });
    }
  }
  return { subs: subs.length, sent: sentCount };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "method" });
  if (req.headers.get("x-cron-secret") && req.headers.get("x-cron-secret") === Deno.env.get("CRON_SECRET")) {
    try { return json(req, 200, await tick()); } catch (e) { return json(req, 500, { error: String(e) }); }
  }
  // A signed-in person asking for a test notification
  const auth = req.headers.get("authorization") || "";
  const who = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } });
  if (!who.ok) return json(req, 401, { error: "signin" });
  const user = await who.json();
  const body = await req.json().catch(() => ({}));
  if (body.action !== "test") return json(req, 400, { error: "action" });
  const subs: Sub[] = await (await db(`push_subs?user_id=eq.${user.id}&select=id,user_id,endpoint,sub,tz,reminders,sent`)).json();
  let ok = 0; lastErrors = [];
  for (const s of subs) if (await send(s, { title: "🍓 Nibble reminders are on!", body: "This is what a reminder looks like — it shows on your Apple Watch too ⌚", tag: "test", url: "#/reminders" })) ok++;
  return json(req, 200, { devices: subs.length, sent: ok, problems: lastErrors });
});
