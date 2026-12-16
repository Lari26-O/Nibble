// AI features, powered by free AI services (Google Gemini, with Groq and OpenRouter as backups).
// The keys live in config.js. Every request tries the main service first and moves to the
// next one if it's busy, out of free quota or down — so the app keeps working.
import { AI_PROVIDERS, AI_DAILY_LIMIT, AI_PROXY, SUPABASE_KEY } from "./config.js";
import { cloudToken, signedIn } from "./cloud.js";

export class AiError extends Error {
  constructor(msg, code) { super(msg); this.code = code; }
}

// The keys live on Nibble's server; you need to be signed in online to use the AI
const providers = () => (AI_PROXY ? AI_PROVIDERS : []);
export const ready = () => providers().length > 0 && signedIn();

// Remember for a few minutes which service/model was busy, so we skip it straight away
const COOL = "nibble.aiCooldown";
const cooling = () => { try { return JSON.parse(sessionStorage.getItem(COOL) || "{}"); } catch { return {}; } };
function coolDown(id, ms) { const c = cooling(); c[id] = Date.now() + ms; sessionStorage.setItem(COOL, JSON.stringify(c)); }
const isCool = (id) => (cooling()[id] || 0) > Date.now();

// Fair-use counter (per device, per day)
function countUse() {
  const day = new Date().toDateString();
  let u; try { u = JSON.parse(localStorage.getItem("nibble.aiUse") || "{}"); } catch { u = {}; }
  if (u.day !== day) u = { day, n: 0 };
  if (u.n >= AI_DAILY_LIMIT) throw new AiError("You've used Nib's AI a lot today 🙈 It resets tomorrow — the free AI is shared by everyone.", "limit");
  u.n++; localStorage.setItem("nibble.aiUse", JSON.stringify(u));
}

const hasImage = (messages) => messages.some((m) => Array.isArray(m.content) && m.content.some((c) => c.type === "image_url"));

// Pull the JSON object out of an answer, even if the AI wrapped it in ``` or added a sentence
function parseJson(text) {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(t); } catch { /* try harder */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } }
  return null;
}

async function tryOne(p, model, messages, json, maxTokens) {
  const body = { model, messages, max_tokens: Math.max(maxTokens, p.minTokens || 0), temperature: 0.4, ...(p.extra || {}) };
  if (!/^gemini|^gemma/.test(model)) delete body.reasoning_effort;
  const token = await cloudToken().catch(() => null);
  if (!token) throw new AiError("Please log in again to use the AI helper.", "signin");
  const res = await fetch(AI_PROXY, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ provider: p.id, body }),
  });
  if (res.status === 429) {
    const j = await res.json().catch(() => ({}));
    if (j.error === "daily_limit") throw new AiError("You've used Nib's AI a lot today 🙈 It resets tomorrow — the free AI is shared by everyone.", "limit");
  }
  if (res.status === 401 && !(await res.clone().json().catch(() => ({}))).choices) throw new AiError("Please log in again to use the AI helper.", "signin");
  if (!res.ok) { const e = new Error("http " + res.status); e.status = res.status; throw e; }
  const data = await res.json();
  const text = (data.choices?.[0]?.message?.content || "").trim();
  if (!text) { const e = new Error("empty"); e.status = 0; throw e; }
  if (!json) return text;
  const obj = parseJson(text);
  if (!obj) { const e = new Error("garbled"); e.status = 0; throw e; }
  return obj;
}

async function call(_settings, messages, { json = false, maxTokens = 1200 } = {}) {
  const list = providers();
  if (!list.length) throw new AiError("The AI helper is taking a little break right now. Please try again later 🍓", "nokey");
  if (!signedIn()) throw new AiError("Log in with internet to use the AI helper 🍓", "signin");
  countUse();
  const vision = hasImage(messages);
  let sawNet = false;
  for (const pass of [0, 1]) {               // pass 1 ignores cooldowns, as a last try
    for (const p of list) {
      if (pass === 0 && isCool(p.name + "|*")) continue;
      const models = vision ? p.models : [...(p.textModels || []), ...p.models];
      for (const model of models) {
        const id = p.name + "|" + model;
        if (pass === 0 && isCool(id)) continue;
        try { return await tryOne(p, model, messages, json, maxTokens); }
        catch (e) {
          if (e instanceof AiError) throw e;                         // signed out / daily limit: stop here
          if (e.status === undefined) { sawNet = true; coolDown(p.name + "|*", 60_000); break; } // can't reach this service: skip it for a minute
          if (e.status === 429) coolDown(id, 60_000);                 // busy / free quota used up
          else if (e.status === 401 || e.status === 403) { coolDown(p.name + "|*", 10 * 60_000); break; } // bad key: skip this service
          else if (e.status === 404 || e.status === 400) coolDown(id, 30 * 60_000); // model gone / can't do this
          else if (e.status >= 500) coolDown(id, 30_000);
          // then try the next model / service
        }
      }
    }
  }
  if (sawNet && !navigator.onLine) throw new AiError("Couldn't reach the AI — check your internet connection.", "net");
  throw new AiError("All of Nib's free AI helpers are busy right now 😴 Try again in a minute.", "busy");
}

const NUTR_SPEC = `"kcal","sugar","carbs","fat","satFat","protein","fiber" (grams), "sodium","caffeine" (mg), "alcohol" (g)`;

export async function analyzePhoto(settings, dataUrl, summary, note) {
  const sys = `You are Nibble's food-photo analyst — a careful nutrition expert. Identify every food/drink in the photo, estimate realistic portion sizes, and estimate nutrition for the portion shown.
Return ONLY JSON: {"isFood":bool,"dish":string,"items":[{"name":string,"emoji":string,"portion":string,"grams":number,"n":{${NUTR_SPEC}},"tags":[...]}],"confidence":"low|medium|high","advice":string,"swap":string}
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
Return ONLY JSON: {"name":string,"emoji":string,"serving":string,"grams":number,"n":{${NUTR_SPEC}},"tags":[...]} ("grams" = weight of that serving in grams, or ml for drinks) using the same tags as a food database (fruit, veg, grain, protein, dairy, drink, sweet, upf, fastfood, meat, fish, animal, a:dairy, a:gluten, a:egg, a:peanut, a:nuts, a:soy, a:fish, a:shellfish, a:sesame).`;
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
  const sys = `You are "Nib", the cute, warm health coach inside the Nibble app. Help the user eat better, control what they want to limit, move more, sleep well and build habits.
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
