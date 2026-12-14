// AI features powered by Pollinations (https://pollinations.ai) — an independent AI gateway
// running OpenAI GPT models. Each Nibble user connects their own free Pollinations account
// ("Bring Your Own Pollen"), so no secret key is ever shipped inside this website.
const API = "https://gen.pollinations.ai/v1/chat/completions";
const AUTH = "https://enter.pollinations.ai/authorize";
export const PENDING_KEY = "nibble.pendingAiKey";

export function connectUrl() {
  const redirect = location.origin + location.pathname;
  const q = new URLSearchParams({ redirect_uri: redirect, redirect_url: redirect, scope: "usage", models: "text" });
  return `${AUTH}?${q}`;
}

// Called at startup: grabs #api_key=... after the Pollinations redirect.
export function captureKeyFromUrl() {
  const m = location.hash.match(/api_key=([^&]+)/);
  if (!m) return null;
  const key = decodeURIComponent(m[1]);
  sessionStorage.setItem(PENDING_KEY, key);
  history.replaceState(null, "", location.pathname + "#/me");
  return key;
}

export class AiError extends Error {
  constructor(msg, code) { super(msg); this.code = code; }
}

function httpError(status) {
  if (status === 401 || status === 403) return new AiError("Your AI connection expired or isn't valid. Please reconnect it in Me → AI helper.", "auth");
  if (status === 402) return new AiError("Your Pollinations AI balance ran out. Top it up or do a free quest at enter.pollinations.ai, then try again.", "funds");
  if (status === 429) return new AiError("The AI is a bit busy. Wait a few seconds and try again.", "rate");
  return new AiError(`The AI had a problem (${status}). Try again in a moment.`, "http");
}

async function call(settings, messages, { json = false, maxTokens = 1200 } = {}) {
  const key = settings.ai?.key;
  if (!key) throw new AiError("Connect the AI helper first (Me → AI helper).", "nokey");
  const body = { model: settings.ai?.model || "openai", messages, max_tokens: maxTokens };
  if (json) body.response_format = { type: "json_object" };
  let res;
  try {
    res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
  } catch {
    throw new AiError("Couldn't reach the AI — check your internet connection.", "net");
  }
  if (!res.ok) throw httpError(res.status);
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content || "";
  // When the account is out of balance, Pollinations can send its notice back as a normal "answer" with zero usage
  if (!data.usage?.total_tokens && /more than your balance|top up|complete a quest/i.test(text)) throw httpError(402);
  if (!json) return text.trim();
  try { return JSON.parse(text.replace(/^```(json)?|```$/g, "").trim()); }
  catch { throw new AiError("The AI answer was garbled — please try again.", "parse"); }
}

const NUTR_SPEC = `"kcal","sugar","carbs","fat","satFat","protein","fiber" (grams), "sodium","caffeine" (mg), "alcohol" (g)`;

export async function analyzePhoto(settings, dataUrl, summary, note) {
  const sys = `You are Nibble's food-photo analyst — a careful nutrition expert. Identify every food/drink in the photo, estimate realistic portion sizes, and estimate nutrition for the portion shown.
Return ONLY JSON: {"isFood":bool,"dish":string,"items":[{"name":string,"emoji":string,"portion":string,"n":{${NUTR_SPEC}},"tags":[...]}],"confidence":"low|medium|high","advice":string,"swap":string}
tags may include: fruit, veg, grain, protein, dairy, drink, sweet, upf (ultra-processed/junk), fastfood, meat, fish, animal, and allergens as a:dairy a:gluten a:egg a:peanut a:nuts a:soy a:fish a:shellfish a:sesame.
"advice": 1-2 friendly sentences on whether THIS user should eat it, based on their profile. "swap": one healthier alternative they'd enjoy. Never shame. If not food, isFood=false.`;
  return call(settings, [
    { role: "system", content: sys },
    { role: "user", content: [
      { type: "text", text: `User profile:\n${summary}\n${note ? `User note about the photo: ${note}` : ""}` },
      { type: "image_url", image_url: { url: dataUrl, detail: "low" } },
    ] },
  ], { json: true, maxTokens: 1500 });
}

export async function estimateFood(settings, text) {
  const sys = `You are a nutrition database. Estimate nutrition for the food the user describes, for the portion they describe (or a typical single serving).
Return ONLY JSON: {"name":string,"emoji":string,"serving":string,"n":{${NUTR_SPEC}},"tags":[...]} using the same tags as a food database (fruit, veg, grain, protein, dairy, drink, sweet, upf, fastfood, meat, fish, animal, a:dairy, a:gluten, a:egg, a:peanut, a:nuts, a:soy, a:fish, a:shellfish, a:sesame).`;
  return call(settings, [{ role: "system", content: sys }, { role: "user", content: text }], { json: true, maxTokens: 500 });
}

export async function makeRecipe(settings, request, summary) {
  const sys = `You are Nibble's friendly healthy chef. Create ONE recipe matching the request and the user's profile (respect allergies, diet style, dislikes, cooking skill, time and budget; favour their loved cuisines; keep it lower in what they're limiting).
Return ONLY JSON: {"name":string,"emoji":string,"time":number,"serves":number,"meal":"breakfast|lunch|dinner|snack|drink","ingredients":[string],"steps":[string],"n":{${NUTR_SPEC}},"why":string,"photoSearch":string}
"n" is per serving. "why" = one cute sentence on why it fits them. "photoSearch" = the plain, common name of the classic dish it is closest to (e.g. "brigadeiro", "pad thai", "overnight oats"), used to find a real photo.`;
  return call(settings, [{ role: "system", content: sys }, { role: "user", content: `Profile:\n${summary}\n\nRequest: ${request}` }], { json: true, maxTokens: 1500 });
}

export async function recipeFromPhoto(settings, dataUrl, description, summary, healthier) {
  const sys = `You are Nibble's friendly chef. The user sends a photo of a dish (plus maybe a description) and wants the RECIPE to make it at home.
Identify the dish carefully, then write a realistic, home-cook-friendly recipe that recreates it.
${healthier ? "Make it a HEALTHIER version that fits the user's goals and limits while keeping the look and taste they love (smart swaps, less sugar/salt/fat where it matters)." : "Keep it faithful to the original dish."}
Always respect their allergies and diet style: if the dish contains something they can't eat, swap it and say so.
Return ONLY JSON: {"isFood":bool,"dish":string,"name":string,"emoji":string,"time":number,"serves":number,"meal":"breakfast|lunch|dinner|snack|drink","ingredients":[string],"steps":[string],"n":{${NUTR_SPEC}},"why":string,"swaps":[string]}
"name" = recipe title. "n" is per serving. "why" = one cute sentence about the dish. "swaps" = short list of the healthier/allergy swaps you made (empty if none). If the photo isn't food, isFood=false.`;
  return call(settings, [
    { role: "system", content: sys },
    { role: "user", content: [
      { type: "text", text: `User profile:\n${summary}\n\n${description ? `What the user says about it: ${description}` : "No description given."}` },
      { type: "image_url", image_url: { url: dataUrl, detail: "low" } },
    ] },
  ], { json: true, maxTokens: 1800 });
}

export async function coach(settings, history, summary, today) {
  const sys = `You are "Nib", the cute, warm health coach inside the Nibble app (you are powered by an OpenAI model via Pollinations). Help the user eat better, control what they want to limit, move more, sleep well and build habits.
Personalise everything using their profile and today's log. Match their preferred tone. Keep replies short and friendly (under ~150 words unless they ask for a plan or recipe), use a couple of emojis, use simple markdown lists when helpful.
Safety: you are not a doctor — for medical decisions (insulin, medication, symptoms) tell them to check with their doctor. Never encourage extreme dieting, very low calories, or skipping meals. If they mention self-harm or an eating disorder crisis, respond with care and encourage reaching out to a trusted adult or a helpline.

USER PROFILE:
${summary}

TODAY SO FAR:
${today}`;
  return call(settings, [{ role: "system", content: sys }, ...history.slice(-16)], { maxTokens: 900 });
}

// Estimate how much water was drunk from photos of a bottle.
export async function estimateWater(settings, { after, before, bottleMl, bottleName, wasFull, note }) {
  const sys = `You estimate how much water someone drank from a bottle/cup using photos. Look at the liquid level (fill %) carefully, considering the container's shape.
Container: ${bottleName || "unknown"}${bottleMl ? `, holds about ${bottleMl} ml when full` : " (estimate its capacity)"}.
${before ? "Photo 1 = BEFORE drinking, photo 2 = NOW (after)." : wasFull ? "The container was FULL before; the photo shows it NOW." : "The photo shows the container NOW."}
Return ONLY JSON: {"isContainer":bool,"capacityMl":number,"fillBeforePct":number,"fillNowPct":number,"mlDrunk":number,"note":string}. "note" = one short friendly sentence. If you can't see a container, isContainer=false.`;
  const content = [{ type: "text", text: note ? `User note: ${note}` : "Please estimate." }];
  if (before) content.push({ type: "image_url", image_url: { url: before, detail: "low" } });
  content.push({ type: "image_url", image_url: { url: after, detail: "low" } });
  return call(settings, [{ role: "system", content: sys }, { role: "user", content }], { json: true, maxTokens: 300 });
}
