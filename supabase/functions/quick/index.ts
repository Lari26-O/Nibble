// Quick logging from Apple Watch, Siri and Home Screen widgets (via the Shortcuts app).
// The personal link carries a secret token; this adds the item to the person's inbox, and the
// Nibble app moves it into their encrypted diary the next time it opens.
//   …/functions/v1/quick?t=TOKEN&water=250            -> 250 ml of water
//   …/functions/v1/quick?t=TOKEN&food=apple&kcal=95   -> a food (kcal optional)
const SB = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = (path: string, init: RequestInit = {}) =>
  fetch(`${SB}/rest/v1/${path}`, { ...init, headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", ...(init.headers || {}) } });
const text = (status: number, msg: string) => new Response(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Access-Control-Allow-Origin": "*" } });

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const q = url.searchParams;
  if (req.method === "POST") {
    const ct = req.headers.get("content-type") || "";
    const extra = ct.includes("json") ? await req.json().catch(() => ({})) : Object.fromEntries(new URLSearchParams(await req.text()));
    for (const [k, v] of Object.entries(extra)) if (!q.has(k)) q.set(k, String(v));
  }
  const token = q.get("t") || "";
  if (token.length < 20) return text(401, "This Nibble link is missing its code. Copy it again from Nibble → Me → Watch, Siri & widgets.");
  const rows = await (await db(`quick_tokens?token_hash=eq.${await sha256(token)}&select=user_id`)).json();
  const uid = rows?.[0]?.user_id;
  if (!uid) return text(401, "This Nibble link doesn't work anymore. Make a new one in Nibble → Me → Watch, Siri & widgets.");

  // Fair use: at most 60 quick logs a day
  const since = new Date(Date.now() - 86400_000).toISOString();
  const count = await db(`inbox?user_id=eq.${uid}&created_at=gte.${since}&select=id`, { headers: { Prefer: "count=exact", Range: "0-0" } });
  if (Number(count.headers.get("content-range")?.split("/")[1] || 0) >= 60) return text(429, "That's a lot of quick logs today! Open Nibble to add more 🍓");

  let item: { kind: string; payload: Record<string, unknown> } | null = null;
  let reply = "";
  const ml = Math.round(Number(q.get("water")));
  if (ml > 0 && ml <= 3000) { item = { kind: "water", payload: { ml, label: (q.get("label") || "").slice(0, 40) } }; reply = `💧 Added ${ml} ml of water to Nibble!`; }
  const food = (q.get("food") || "").trim().slice(0, 80);
  if (!item && food) {
    const kcal = Math.max(0, Math.min(5000, Math.round(Number(q.get("kcal")) || 0)));
    item = { kind: "food", payload: { name: food, kcal: kcal || null } };
    reply = `🍓 Added "${food}" to Nibble! Open the app to see if it fits your day.`;
  }
  if (!item) return text(400, "Tell me what to log: add &water=250 or &food=apple to the link.");
  await db("inbox", { method: "POST", body: JSON.stringify({ user_id: uid, ...item, payload: { ...item.payload, at: Date.now() } }), headers: { Prefer: "return=minimal" } });
  return text(200, reply);
});
