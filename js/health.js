// Targets, food scoring, personal verdicts, schedule & plan generation.
import { WORKOUTS } from "./data/workouts.js";
import { optLabel, hasGoal, hasAns, ansList, homeOnly } from "./quiz.js";

export const NUTRIENTS = {
  kcal: { label: "Calories", short: "Cal", unit: "kcal", emoji: "🔥", color: "var(--c-peach)", limit: true },
  sugar: { label: "Sugar", short: "Sugar", unit: "g", emoji: "🍬", color: "var(--c-pink)", limit: true },
  carbs: { label: "Carbs", short: "Carbs", unit: "g", emoji: "🍞", color: "var(--c-yellow)", limit: true },
  fat: { label: "Fat", short: "Fat", unit: "g", emoji: "🥑", color: "var(--c-mint)", limit: true },
  satFat: { label: "Saturated fat", short: "Sat fat", unit: "g", emoji: "🧈", color: "var(--c-butter)", limit: true },
  sodium: { label: "Sodium", short: "Salt", unit: "mg", emoji: "🧂", color: "var(--c-sky)", limit: true },
  caffeine: { label: "Caffeine", short: "Caffeine", unit: "mg", emoji: "☕", color: "var(--c-coffee)", limit: true },
  alcohol: { label: "Alcohol", short: "Alcohol", unit: "g", emoji: "🍷", color: "var(--c-plum)", limit: true },
  treats: { label: "Treats", short: "Treats", unit: "", emoji: "🍩", color: "var(--c-lav)", limit: true },
  protein: { label: "Protein", short: "Protein", unit: "g", emoji: "💪", color: "var(--c-mint)", limit: false },
  fiber: { label: "Fiber", short: "Fiber", unit: "g", emoji: "🌾", color: "var(--c-leaf)", limit: false },
};
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
export const DAY_NAMES = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

const has = (p, k, v) => (p[k] || []).includes(v);
const diabetic = (p) => ["t1d", "t2d", "prediabetes"].some((c) => has(p, "conditions", c));

export function computeTargets(p) {
  const w = +p.weight || 65, h = +p.height || 165, a = +p.age || 25;
  const sexAdj = p.sex === "male" ? 5 : p.sex === "female" ? -161 : -78;
  const bmr = 10 * w + 6.25 * h - 5 * a + sexAdj;
  const af = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, athlete: 1.9 }[p.activity] || 1.4;
  let tdee = bmr * (af + (hasAns(p, "occupation", "active") ? 0.05 : 0));
  const careful = a < 18 || p.edHistory === "yes" || p.pregnant === "pregnant" || p.pregnant === "breastfeeding";
  let delta = 0;
  if (hasGoal(p, "lose") && !careful) delta = { gentle: -250, steady: -400, fast: -550 }[p.pace] || -350;
  if (hasGoal(p, "gain")) delta = { gentle: 250, steady: 350, fast: 450 }[p.pace] || 300;
  if (p.pregnant === "pregnant") delta += 300;
  if (p.pregnant === "breastfeeding") delta += 400;
  const floor = p.sex === "male" ? 1500 : 1300;
  const kcal = Math.round(Math.max(floor, tdee + delta) / 10) * 10;

  let sugar = 50;
  if (hasGoal(p, "lose") || hasGoal(p, "lessSugar")) sugar = 40;
  if (diabetic(p)) sugar = 30;
  if (a < 12) sugar = 35;

  let carbs = Math.round((kcal * 0.5) / 4);
  if (diabetic(p)) carbs = +p.carbLimit || Math.round((kcal * 0.4) / 4);
  if (hasAns(p, "dietStyle", "keto")) carbs = 50;

  const fat = Math.round((kcal * 0.32) / 9);
  const heart = has(p, "conditions", "cholesterol") || has(p, "conditions", "heart");
  const satFat = Math.round((kcal * (heart ? 0.06 : 0.1)) / 9);

  let sodium = 2300;
  if (["hypertension", "heart", "kidney"].some((c) => has(p, "conditions", c))) sodium = 1500;
  else if (a < 14) sodium = 1800;

  let caffeine = 400;
  if (a < 12) caffeine = 45; else if (a < 18) caffeine = 100;
  if (p.pregnant === "pregnant" || p.pregnant === "breastfeeding") caffeine = 200;
  if (["anxiety", "gerd", "heart", "migraine"].some((c) => has(p, "conditions", c))) caffeine = Math.min(caffeine, 200);

  let alcohol = p.sex === "male" ? 28 : 14;
  if (a < 18 || p.pregnant === "pregnant" || p.pregnant === "breastfeeding" || has(p, "conditions", "fattyliver")) alcohol = 0;

  const treats = p.sweets === "multi" ? 2 : 1;
  const protein = Math.round(w * (hasGoal(p, "gain") || hasGoal(p, "muscle") ? 1.6 : hasGoal(p, "sport") || has(p, "exerciseLikes", "strength") ? 1.3 : 1.0));
  const fiber = Math.round((kcal / 1000) * 14);
  const water = { sedentary: 8, light: 8, moderate: 9, active: 10, athlete: 12 }[p.activity] || 8;

  const waterMl = Math.round(Math.max(water * 250, w * 33) / 50) * 50;
  const out = { kcal, sugar, carbs, fat, satFat, sodium, caffeine, alcohol, treats, protein, fiber, water, waterMl, bmr: Math.round(bmr), tdee: Math.round(tdee) };
  for (const [k, v] of Object.entries(p.customTargets || {})) if (+v >= 0 && k in out) out[k] = +v;
  return out;
}
// The recommended numbers, ignoring the person's own changes
export const recommendedTargets = (p) => computeTargets({ ...p, customTargets: undefined });

export function defaultTracked(p) {
  const t = [...(p.control || [])].filter((x) => x !== "none");
  if (!t.length) t.push("sugar", "kcal");
  if (diabetic(p) && !t.includes("carbs")) t.push("carbs");
  if (has(p, "conditions", "hypertension") && !t.includes("sodium")) t.push("sodium");
  return t;
}

// ---------- Food scoring
export const isTreat = (food) => (food.tags || []).includes("upf") || (food.tags || []).includes("sweet");
export const scaled = (n, qty = 1) => Object.fromEntries(Object.entries(n).map(([k, v]) => [k, (+v || 0) * qty]));

export function healthScore(food) {
  const n = food.n, t = food.tags || [];
  let s = 70;
  s -= Math.max(0, n.sugar - 5) * 1.2;
  s -= Math.max(0, n.satFat - 2) * 2.5;
  s -= Math.max(0, n.sodium - 300) / 40;
  s -= Math.max(0, n.kcal - 400) / 25;
  s -= n.alcohol * 1.5;
  s -= Math.max(0, n.caffeine - 100) / 10;
  s += Math.min(n.fiber, 10) * 2.5;
  s += Math.min(n.protein, 30) * 0.6;
  if (t.includes("fruit") || t.includes("veg")) s += 12;
  if (t.includes("water")) s = 100;
  if (t.includes("upf")) s -= 12;
  s = Math.max(0, Math.min(100, Math.round(s)));
  const grade = s >= 80 ? "A" : s >= 65 ? "B" : s >= 50 ? "C" : s >= 35 ? "D" : "E";
  return { score: s, grade };
}

// Allergy answers -> the food tag they avoid (lactose intolerance avoids dairy, celiac avoids gluten)
export const allergyTag = (al) => ({ lactose: "dairy", celiac: "gluten" })[al] || al;
const ALLERGEN_NAMES = { dairy: "dairy", lactose: "lactose (dairy)", celiac: "gluten", gluten: "gluten", egg: "egg", peanut: "peanuts", nuts: "tree nuts", soy: "soy", fish: "fish", shellfish: "shellfish", sesame: "sesame" };

export function verdict(food, qty, p, targets, tracked, totals) {
  const n = scaled(food.n, qty), t = food.tags || [];
  const reasons = [];
  let level = 0; // 0 go, 1 moderation, 2 maybe skip, 3 avoid
  const bump = (l, text, icon = "•") => { level = Math.max(level, l); reasons.push({ l, text, icon }); };

  for (const al of p.allergies || []) {
    if (al !== "none" && t.includes("a:" + allergyTag(al))) bump(3, `Contains ${ALLERGEN_NAMES[al]} — you listed this as an allergy/intolerance.`, "⛔");
  }
  const meat = t.includes("meat"), fish = t.includes("fish"), animal = t.includes("animal") || meat || fish;
  if (hasAns(p, "dietStyle", "vegetarian") && (meat || fish)) bump(3, "Not vegetarian.", "🌱");
  if (hasAns(p, "dietStyle", "vegan") && animal) bump(3, "Not vegan — contains animal products.", "🌱");
  if (hasAns(p, "dietStyle", "pescatarian") && meat) bump(3, "Contains meat (you're pescatarian).", "🐟");
  if (hasAns(p, "dietStyle", "keto") && n.carbs > 20) bump(1, `${Math.round(n.carbs)} g carbs — a lot for low-carb.`, "🍞");

  if (diabetic(p) && n.sugar >= 15) bump(1, `${Math.round(n.sugar)} g sugar can spike blood sugar — pair it with protein/fiber or have a smaller portion.`, "🩸");
  if (diabetic(p) && n.carbs >= 60) bump(1, `${Math.round(n.carbs)} g carbs in one go — consider half a portion.`, "🩸");
  if (has(p, "conditions", "hypertension") && n.sodium >= 600) bump(1, `${Math.round(n.sodium)} mg sodium is high for blood pressure.`, "🧂");
  if ((has(p, "conditions", "cholesterol") || has(p, "conditions", "heart")) && n.satFat >= 6) bump(1, `${n.satFat.toFixed(1)} g saturated fat — go easy for heart health.`, "❤️");
  if (has(p, "conditions", "gerd") && (n.caffeine > 0 || n.fat >= 20)) bump(1, "Caffeine or greasy food can trigger reflux.", "🔥");
  if (has(p, "conditions", "gout") && (t.includes("meat") || t.includes("fish") || n.alcohol > 0)) bump(1, "Red meat, seafood and alcohol can trigger gout.", "🦶");
  if (n.alcohol > 0 && (p.age < 18 || p.pregnant === "pregnant" || p.pregnant === "breastfeeding")) bump(3, "Alcohol isn't safe for you right now.", "🚫");
  if (n.caffeine >= 80 && p.age < 18) bump(2, `${Math.round(n.caffeine)} mg caffeine is a lot for a teen.`, "⚡");

  for (const k of tracked) {
    const target = targets[k];
    if (target == null) continue;
    const have = totals[k] || 0;
    const add = k === "treats" ? (isTreat(food) ? qty : 0) : n[k] || 0;
    if (!add) continue;
    const remaining = target - have;
    const lbl = NUTRIENTS[k].label.toLowerCase();
    if (target === 0) bump(2, `You're aiming for zero ${lbl}.`, NUTRIENTS[k].emoji);
    else if (add > remaining) bump(2, `This would put you over today's ${lbl} limit${k === "treats" ? "" : ` (${fmt(have + add)} / ${fmt(target)} ${NUTRIENTS[k].unit})`}.`, NUTRIENTS[k].emoji);
    else if (add > remaining * 0.5 && add > target * 0.2) bump(1, `Uses ${Math.round((add / target) * 100)}% of your daily ${lbl}.`, NUTRIENTS[k].emoji);
  }

  const good = [];
  if (n.fiber >= 4) good.push(`Good fiber (${Math.round(n.fiber)} g) 🌾`);
  if (n.protein >= 15) good.push(`Nice protein (${Math.round(n.protein)} g) 💪`);
  if (t.includes("fruit") || t.includes("veg")) good.push("Fruit & veg power 🍓");
  if (t.includes("water")) good.push("Hydration! 💧");

  const levels = [
    { key: "go", title: "Go for it!", emoji: "💚", text: "This fits your goals nicely." },
    { key: "mod", title: "Okay in moderation", emoji: "💛", text: "Enjoy it mindfully — maybe a smaller portion." },
    { key: "skip", title: "Maybe skip this one", emoji: "🧡", text: "It doesn't fit today's plan well. Try a swap?" },
    { key: "avoid", title: "Better avoid", emoji: "❤️‍🩹", text: "This clashes with your health needs." },
  ];
  return { ...levels[level], level, reasons, good, score: healthScore({ n: food.n, tags: t }) };
}

export const fmt = (v) => (v >= 100 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString();

export function dayTotals(log) {
  const t = { kcal: 0, sugar: 0, carbs: 0, fat: 0, satFat: 0, protein: 0, fiber: 0, sodium: 0, caffeine: 0, alcohol: 0, treats: 0 };
  for (const e of log?.entries || []) {
    for (const k in e.n) t[k] = (t[k] || 0) + (+e.n[k] || 0);
    if (e.treat) t.treats += e.qty || 1;
  }
  return t;
}

// ---------- Schedule
const toMin = (s) => { const [h, m] = (s || "00:00").split(":").map(Number); return h * 60 + m; };
const toTime = (m) => { m = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
export const uid = () => Math.random().toString(36).slice(2, 10);

export function generateSchedule(p) {
  const wake = toMin(p.wake || "07:00"), bed = toMin(p.bed || "23:00");
  const busyDays = homeOnly(p) ? [] : p.busyDays || ["mon", "tue", "wed", "thu", "fri"];
  const nWork = +p.exerciseDays || 3;
  const workoutDays = pickDays(nWork);
  const times = ansList(p, "exerciseTime").filter((x) => x !== "any");
  const pref = times[0] || "any"; // their first choice
  const sched = {};
  for (const d of DAYS) {
    const items = [];
    const add = (min, title, emoji, type) => items.push({ id: uid(), time: toTime(min), title, emoji, type });
    const busy = busyDays.includes(d);
    add(wake, "Wake up + glass of water", "🌅", "wake");
    if (p.breakfast !== "no") add(wake + 30, "Breakfast", "🥣", "meal");
    const occ = ansList(p, "occupation"), school = occ.includes("student"), job = occ.includes("desk") || occ.includes("active");
    const busyName = school && job ? "School / work" : school ? "School" : "Work";
    if (busy && p.busyStart) add(toMin(p.busyStart), busyName, school ? "📚" : "💼", "busy");
    add(toMin("12:30"), "Lunch", "🥗", "meal");
    if (busy && p.busyEnd) add(toMin(p.busyEnd), school && !job ? "School's out" : busyName === "Work" ? "Done with work" : "Done for the day", "🎉", "busy");
    if (p.snacks !== "0") add(toMin("16:00"), "Healthy snack", "🍎", "meal");
    if (workoutDays.includes(d)) {
      let t = pref === "morning" ? wake + 60 : pref === "afternoon" ? toMin("15:00") : toMin("18:00");
      if (pref === "any") t = busy ? Math.max(toMin(p.busyEnd || "17:00") + 30, toMin("17:00")) : toMin("10:00");
      if (pref === "morning" && busy && p.busyStart && wake + 60 > toMin(p.busyStart) - 30) t = wake + 15;
      add(t, "Move! 🏃 (see your plan)", "💪", "workout");
    }
    add(toMin("19:00"), "Dinner", "🍽️", "meal");
    add(bed - 45, "Wind down — screens off", "🌙", "sleep");
    add(bed, "Sleep", "😴", "sleep");
    items.sort((a, b) => toMin(a.time) - toMin(b.time));
    sched[d] = items;
  }
  return sched;
}

function pickDays(n) {
  const patterns = { 1: ["wed"], 2: ["tue", "sat"], 3: ["mon", "wed", "sat"], 4: ["mon", "tue", "thu", "sat"], 5: ["mon", "tue", "wed", "fri", "sat"], 6: ["mon", "tue", "wed", "thu", "fri", "sat"] };
  return patterns[Math.min(6, Math.max(1, n))];
}

export function weeklyPlan(p) {
  const days = pickDays(+p.exerciseDays || 3);
  const likes = (p.exerciseLikes || []).length ? p.exerciseLikes : ["walking", "yoga", "strength"];
  const lvl = p.fitness || "beginner";
  const order = { beginner: 0, intermediate: 1, advanced: 2 };
  let pool = WORKOUTS.filter((w) => likes.includes(w.type) && order[w.level] <= order[lvl]);
  if (!pool.length) pool = WORKOUTS.filter((w) => w.level === "beginner");
  // Give a mix: alternate cardio / strength-ish where possible
  return days.map((d, i) => ({ day: d, workout: pool[i % pool.length] }));
}

export const kcalBurned = (met, minutes, kg) => Math.round(met * (kg || 65) * (minutes / 60));

// ---------- Profile summary for the AI coach
export function profileSummary(d) {
  const p = d.profile, t = d.targets;
  const list = (k) => (p[k] || []).filter((x) => x !== "none").map((v) => String(optLabel(k, v)).replace(/^[^\p{L}\p{N}]+/u, "")).join(", ") || "none";
  return [
    `Name: ${p.nickname || d.name}. Age ${p.age}, sex ${p.sex}, height ${p.height} cm, weight ${p.weight} kg${p.goalWeight ? `, goal weight ${p.goalWeight} kg` : ""}.`,
    `Goals: ${optLabel("goal", p.goal)}. Why: ${p.why || "n/a"}.`,
    `Tracking/limiting: ${d.tracked.map((k) => NUTRIENTS[k]?.label).join(", ")}.`,
    `Daily targets: ${d.settings.gentle ? "" : `${t.kcal} kcal, `}sugar ≤${t.sugar} g, carbs ≤${t.carbs} g, sodium ≤${t.sodium} mg, sat fat ≤${t.satFat} g, caffeine ≤${t.caffeine} mg, alcohol ≤${t.alcohol} g, protein ≥${t.protein} g, fiber ≥${t.fiber} g, water ${t.waterMl || t.water * 250} ml.`,
    `Health conditions: ${list("conditions")}. Allergies: ${list("allergies")}. Medication: ${p.meds || "n/a"}.`,
    `Diet style: ${optLabel("dietStyle", p.dietStyle)}. Loves cuisines: ${list("cuisines")}. Favourite foods: ${p.favFoods || "n/a"}. Dislikes: ${p.dislikes || "n/a"}. Proteins enjoyed: ${list("proteins")}.`,
    `Who makes their food: ${optLabel("whoCooks", p.whoCooks) || "n/a"}. Coach tone they want: ${optLabel("tone", p.tone) || "friendly"}.`,
    `Cooking skill: ${optLabel("cookSkill", p.cookSkill)}, time per meal ~${p.cookTime} min, budget ${p.budget}.`,
    `Habits: ${p.meals} meals + ${p.snacks} snacks/day, sugary drinks/day ${p.sodas}, sweets ${p.sweets}, fast food ${p.fastFood}, emotional eating ${p.emotional}, cravings: ${list("cravings")}.`,
    `Activity: ${optLabel("activity", p.activity)}, fitness ${p.fitness}, enjoys ${list("exerciseLikes")}, wants to move ${p.exerciseDays} days/week, equipment: ${list("equipment")}, injuries: ${p.injuries || "none"}.`,
    `Day: ${optLabel("occupation", p.occupation)}, wakes ${p.wake}, sleeps ${p.bed}, sleep ${p.sleep} h, stress ${p.stress}/5.`,
    p.edHistory === "yes" ? "IMPORTANT: user has a history of disordered eating — never mention calories, weight loss numbers or restriction; focus on nourishment, balance and kindness." : "",
  ].filter(Boolean).join("\n");
}
