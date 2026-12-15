// Nibble's AI relay. The app sends its AI request here; this function adds the secret key
// (stored as a Supabase secret, never in the public code) and passes it on to the free AI service.
// Only signed-in Nibble users can use it, with a daily fair-use limit per person.

const PROVIDERS: Record<string, { url: string; key: string | undefined; models: string[]; headers?: Record<string, string> }> = {
  gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    key: Deno.env.get("GEMINI_KEY"),
    models: ["gemini-flash-lite-latest", "gemini-3.5-flash-lite", "gemini-flash-latest", "gemini-3.8-flash"],
  },
  groq: {
    url: "https://api.groq.com/openai/v1/chat/completions",
    key: Deno.env.get("GROQ_KEY"),
    models: ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  },
  openrouter: {
    url: "https://openrouter.ai/api/v1/chat/completions",
    key: Deno.env.get("OPENROUTER_KEY"),
    models: ["nvidia/nemotron-3.5-super-vl:free", "openrouter/free", "google/gemma-4-31b-it:free"],
    headers: { "HTTP-Referer": "https://lari26-o.github.io/Nibble/", "X-Title": "Nibble" },
  },
};

const ORIGINS = ["https://lari26-o.github.io", "http://localhost:8765"];
// Nibble's second home on Cloudflare Pages (e.g. https://nibble.pages.dev, plus its preview addresses)
const okOrigin = (o: string) => ORIGINS.includes(o) || /^https:\/\/([a-z0-9-]+\.)?nibble[a-z0-9-]*\.pages\.dev$/.test(o);
const DAILY_LIMIT = 150;
const MAX_BODY = 6_000_000; // ~6 MB (photos are resized before sending)

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": okOrigin(o) ? o : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const json = (req: Request, status: number, obj: unknown) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors(req), "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "method" });

  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return json(req, 401, { error: "signin" });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json(req, 413, { error: "too_big" });
  let input: { provider?: string; body?: Record<string, unknown> };
  try { input = JSON.parse(raw); } catch { return json(req, 400, { error: "bad_json" }); }

  const p = PROVIDERS[input.provider || ""];
  const body = input.body || {};
  if (!p || !p.key) return json(req, 404, { error: "provider" });
  if (!p.models.includes(String(body.model))) return json(req, 404, { error: "model" });

  // Signed-in check + fair-use counter (runs as the user, so auth.uid() is theirs)
  const sb = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const bump = await fetch(`${sb}/rest/v1/rpc/bump_ai_usage`, {
    method: "POST",
    headers: { apikey: anon, Authorization: auth, "Content-Type": "application/json" },
    body: JSON.stringify({ max_per_day: DAILY_LIMIT }),
  });
  if (bump.status === 401 || bump.status === 403) return json(req, 401, { error: "signin" });
  if (!bump.ok) return json(req, 503, { error: "counter" });
  if ((await bump.json()) !== true) return json(req, 429, { error: "daily_limit" });

  // Only pass on the fields the app uses
  const out: Record<string, unknown> = {
    model: body.model,
    messages: body.messages,
    max_tokens: Math.min(Number(body.max_tokens) || 1200, 3000),
  };
  if (typeof body.temperature === "number") out.temperature = body.temperature;
  if (input.provider === "gemini" && typeof body.reasoning_effort === "string") out.reasoning_effort = body.reasoning_effort;

  let res: Response;
  try {
    res = await fetch(p.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${p.key}`, ...(p.headers || {}) },
      body: JSON.stringify(out),
    });
  } catch {
    return json(req, 502, { error: "upstream_unreachable" });
  }
  // A bad/disabled key upstream should make the app try the next service, not ask the user to sign in
  const status = res.status === 401 || res.status === 403 ? 502 : res.status;
  return new Response(await res.text(), { status, headers: { ...cors(req), "Content-Type": "application/json" } });
});
