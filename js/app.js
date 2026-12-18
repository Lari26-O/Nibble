import * as store from "./store.js";
import { QUIZ, visibleQuestions, optLabel, MADE_MULTI, hasAns } from "./quiz.js";
import { FOODS } from "./data/foods.js";
import { RECIPES } from "./data/recipes.js";
import { RECIPE_PHOTOS } from "./data/recipe-photos.js";
RECIPES.forEach((r) => { if (RECIPE_PHOTOS[r.id]) r.photo = RECIPE_PHOTOS[r.id]; });
RECIPES.find((r) => r.id === "r2").photoSearch = "Frittata";
import { WORKOUTS, EXERCISE_TYPES } from "./data/workouts.js";
import {
  NUTRIENTS, DAYS, DAY_NAMES, computeTargets, defaultTracked, verdict, healthScore, dayTotals, scaled, isTreat, fmt,
  generateSchedule, weeklyPlan, kcalBurned, profileSummary, uid, recommendedTargets, allergyTag,
} from "./health.js";
import * as ai from "./ai.js";
import { searchOFF, barcodeOFF } from "./off.js";
import { scanBarcodeLive, readBarcodeFromImage, warmUpScanner } from "./scanner.js";
import { $, $$, esc, toast, modal, confirmBox, ring, mascot, md, resizeImage } from "./ui.js";
import { recipeArt } from "./art.js";
import { defaultReminders, buildReminders, remindersIcs } from "./reminders.js";
import * as cloud from "./cloud.js";
import { VAPID_PUBLIC, QUICK_URL } from "./config.js";

const app = $("#app");
let D = null; // decrypted user data
let viewDate = null; // date key shown on Today (null = today)
const ui = { foodTab: "search", foodCat: "all", foodQuery: "", recipeMeal: "all", fitsMe: true, planTab: "schedule", planDay: null, scanState: null, chatBusy: false };

// ---------- helpers
const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayKey = () => dateKey(new Date());
const keyToDate = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const dayId = (d = new Date()) => DAYS[(d.getDay() + 6) % 7];
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const toMin = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const getLog = (k = todayKey()) => (D.logs[k] ||= { entries: [], water: 0, exercise: [], drinks: [] });
const waterOf = (lg) => (lg?.water || 0) * 250 + (lg?.drinks || []).reduce((s, d) => s + d.ml, 0);
const waterGoal = () => D.targets.waterMl || (D.targets.water || 8) * 250;
const ozOf = (ml) => Math.round(ml / 29.57);
const mlLabel = (ml) => (imperial() ? `${ozOf(ml)} oz` : ml >= 1000 ? `${Math.round(ml / 100) / 10} L` : `${Math.round(ml)} ml`);
const P = () => D.profile;
const tracked = () => D.tracked.filter((k) => !(D.settings.gentle && k === "kcal"));
const imperial = () => D.settings.units === "imperial";
const showWeight = (kg) => (imperial() ? `${Math.round(kg * 2.20462)} lb` : `${Math.round(kg * 10) / 10} kg`);
const save = () => store.save();
const mealNow = () => { const m = nowMin(); return m < 630 ? "breakfast" : m < 900 ? "lunch" : m < 1050 ? "snack" : m < 1260 ? "dinner" : "snack"; };
const MEALS = [["breakfast", "🌅 Breakfast"], ["lunch", "☀️ Lunch"], ["dinner", "🌙 Dinner"], ["snack", "🍪 Snacks"]];
const allFoods = () => [...(D.customFoods || []), ...FOODS];
const timeGreeting = () => { const h = new Date().getHours(); return h < 5 ? "Hi night owl" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const unitOf = (k) => NUTRIENTS[k]?.unit || "";
// Weight of one serving (g, or ml for drinks), if we know it — for weighing food on a kitchen scale
function servingGrams(food) {
  if (+food.grams > 0) return +food.grams;
  const m = String(food.serving || "").match(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml)\b/i);
  return m ? +m[1].replace(",", ".") : null;
}
const gramUnit = (food) => (/\bml\b|\boz\b|\bcup\b|\bglass\b|\bbottle\b/i.test(food.serving || "") && (food.tags || []).includes("drink") ? "ml" : "g");
const nTag = (k, v) => (k === "kcal" ? `${fmt(v || 0)} kcal` : `${fmt(v || 0)}${unitOf(k)} ${NUTRIENTS[k].short.toLowerCase()}`);

// ---------- theme
// Background colours: null = the original strawberry look; otherwise { hue, sat, bold, match }
const BG_PRESETS = [
  ["strawberry", "🍓 Strawberry", null, "#ffe1e9"],
  ["peach", "🍑 Peach", { hue: 24, sat: 95 }, "#ffd9bf"],
  ["lemon", "🍋 Lemon", { hue: 50, sat: 95 }, "#fff0a8"],
  ["mint", "🌿 Mint", { hue: 155, sat: 60 }, "#c6f0dc"],
  ["sky", "🩵 Sky", { hue: 205, sat: 85 }, "#c9e7fb"],
  ["lavender", "🪻 Lavender", { hue: 262, sat: 80 }, "#e0d6fb"],
  ["bubblegum", "🩷 Bubblegum", { hue: 322, sat: 85 }, "#fbcfe9"],
  ["cloud", "☁️ Cloud", { hue: 230, sat: 8 }, "#e6e7ec"],
];
const BG_VARS = ["--bg", "--bg2", "--surface", "--surface2", "--line", "--shadow", "--primary", "--primary-soft", "--primary-ink"];
function loadBg() { try { return JSON.parse(localStorage.getItem("nibble.bg") || "null"); } catch { return null; } }
function bgColors(bg, dark) {
  const h = bg.hue, s = Math.max(0, Math.min(100, bg.sat)), b = !!bg.bold;
  const hsl = (sa, l) => `hsl(${h} ${Math.round(sa)}% ${l}%)`;
  const v = dark ? {
    "--bg": hsl(s * (b ? 0.45 : 0.25), b ? 12 : 9), "--bg2": hsl(s * (b ? 0.55 : 0.35), b ? 18 : 13),
    "--surface": hsl(s * 0.22, b ? 17 : 15), "--surface2": hsl(s * 0.25, b ? 21 : 19), "--line": hsl(s * 0.22, 25),
    "--shadow": "0 6px 24px rgba(0,0,0,.35), 0 1px 3px rgba(0,0,0,.2)",
  } : {
    "--bg": hsl(s, b ? 91 : 97), "--bg2": hsl(s, b ? 84 : 93), "--surface": "#ffffff",
    "--surface2": hsl(s, b ? 92 : 96), "--line": hsl(s * 0.5, 89),
    "--shadow": `0 6px 24px hsl(${h} 45% 55% / .16), 0 1px 3px rgba(0,0,0,.04)`,
  };
  if (bg.match && s > 12) {
    const yellow = h >= 40 && h <= 70; // yellows need a darker button so white text stays readable
    Object.assign(v, dark
      ? { "--primary": hsl(Math.min(s, 85), 68), "--primary-ink": hsl(s * 0.5, 12), "--primary-soft": hsl(s * 0.4, 24) }
      : { "--primary": hsl(Math.min(s, 80), yellow ? 42 : 60), "--primary-ink": "#fff", "--primary-soft": hsl(s, 90) });
  }
  return v;
}
function applyTheme(t = localStorage.getItem("nibble.theme") || "auto") {
  localStorage.setItem("nibble.theme", t);
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.setAttribute("data-theme", dark ? "dark" : "light");
  const bg = D?.settings?.bg !== undefined ? D.settings.bg : loadBg();
  BG_VARS.forEach((k) => root.style.setProperty(k, ""));
  if (bg) for (const [k, val] of Object.entries(bgColors(bg, dark))) root.style.setProperty(k, val);
  const top = bg ? bgColors(bg, dark)["--bg"] : dark ? "#16141d" : "#fff7f2";
  $$('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
}
function setBg(bg) {
  if (D) { D.settings.bg = bg; save(); }
  localStorage.setItem("nibble.bg", JSON.stringify(bg));
  applyTheme();
}
const hexToHs = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { hue: Math.round((h * 60 + 360) % 360), sat: d ? Math.round((d / (1 - Math.abs(2 * l - 1))) * 100) : 0 };
};
const hsToHex = (h, s) => { // the colour shown in the picker (a mid-light version)
  const l = 0.8, a = (s / 100) * Math.min(l, 1 - l);
  const f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
};
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());
const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";
function toggleTheme() {
  const t = isDark() ? "light" : "dark";
  applyTheme(t);
  if (D) { D.settings.theme = t; save(); }
  route();
}

// ---------- boot
// Fade out the opening screen once the first page is drawn (shown at least ~0.9 s so it doesn't flicker)
function hideSplash() {
  const s = document.getElementById("splash"); if (!s) return;
  setTimeout(() => { s.classList.add("bye"); setTimeout(() => s.remove(), 500); }, Math.max(0, 900 - performance.now()));
}

async function boot() {
  applyTheme();
  D = await store.resume();
  window.addEventListener("hashchange", route);
  if (D) afterLogin(); else renderAuth("login");
  hideSplash();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}

function afterLogin() {
  for (const id of MADE_MULTI) if (D.profile && typeof D.profile[id] === "string") D.profile[id] = [D.profile[id]]; // old one-choice answers
  if (D.settings.bg !== undefined) localStorage.setItem("nibble.bg", JSON.stringify(D.settings.bg));
  applyTheme(D.settings.theme);
  if (!D.onboarded) return renderQuizIntro();
  if (!D.reminders) { D.reminders = defaultReminders(D.profile); save(); }
  startReminderLoop();
  if (!location.hash || location.hash === "#") location.hash = "#/today";
  route();
  takeQuickLogs();
  syncPush(true);
}

// ---------- auth screens
function renderAuth(mode, prefill = "") {
  document.body.classList.remove("has-nav");
  const signup = mode === "signup";
  const known = store.accountsOnDevice();
  app.innerHTML = `
  <div class="auth fade-in">
    <div class="logo">${mascot("happy", "mascot-bob")}<h1 class="brand">Nibble</h1><p class="muted">Your gentle buddy for eating better &amp; feeling great</p></div>
    <div class="card">
      <div class="tabs"><button class="${signup ? "" : "on"}" data-mode="login">Log in</button><button class="${signup ? "on" : ""}" data-mode="signup">Create account</button></div>
      <form id="authForm" autocomplete="on">
        ${signup ? `<label class="field"><span>Name</span><input class="input" name="name" required autocomplete="given-name" placeholder="Your name"></label>` : ""}
        <label class="field"><span>Email</span><input class="input" name="email" type="email" required autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="you@example.com" value="${esc(prefill)}"></label>
        ${!signup && known.length ? `<div class="chips" style="margin:-4px 0 10px"><small class="muted" style="width:100%">Accounts on this device:</small>${known.map((a) => `<button type="button" class="chip" data-acct="${esc(a.email)}">${esc(a.name || a.email)} · ${esc(a.email)}</button>`).join("")}</div>` : ""}
        <label class="field"><span>Password</span><span class="pw-wrap"><input class="input" name="password" type="password" required minlength="8" autocomplete="${signup ? "new-password" : "current-password"}" placeholder="At least 8 characters"><button type="button" class="pw-eye" data-eye="password" aria-label="Show password">👁️</button></span></label>
        ${signup ? `<label class="field"><span>Confirm password</span><span class="pw-wrap"><input class="input" name="password2" type="password" required minlength="8" autocomplete="new-password" placeholder="Type it again"><button type="button" class="pw-eye" data-eye="password2" aria-label="Show password">👁️</button></span></label>
        <div id="pwCheck" class="pw-check"></div>` : ""}
        <label class="check" style="margin:4px 0 14px"><input type="checkbox" name="remember" checked> Keep me signed in on this device</label>
        <div id="authErr" style="color:var(--bad);min-height:1em;margin:0 0 10px;font-weight:700;font-size:.92rem"></div>
        <button class="btn block lg" type="submit">${signup ? "Create my account ✨" : "Log in"}</button>
      </form>
    </div>
    <p class="muted center" style="font-size:.85rem">☁️ One account for all your devices. 🔒 Everything you log is locked on your device with your password before it's saved online, so only you can read it.</p>
    <p class="center"><button class="btn plain small" id="restoreBtn">Restore from a backup file</button></p>
  </div>`;
  const emailVal = () => $("#authForm [name=email]").value.trim();
  $$("[data-mode]").forEach((b) => (b.onclick = () => renderAuth(b.dataset.mode, emailVal())));
  $$("[data-acct]").forEach((b) => (b.onclick = () => { $("#authForm [name=email]").value = b.dataset.acct; $("#authForm [name=password]").focus(); }));
  $("#restoreBtn").onclick = restoreBackup;
  $$("[data-eye]").forEach((b) => (b.onclick = () => {
    const inp = $(`#authForm [name=${b.dataset.eye}]`), show = inp.type === "password";
    inp.type = show ? "text" : "password";
    b.textContent = show ? "🙈" : "👁️"; b.setAttribute("aria-label", show ? "Hide password" : "Show password");
  }));
  if (signup) {
    const pw1 = $("#authForm [name=password]"), pw2 = $("#authForm [name=password2]"), out = $("#pwCheck");
    const check = () => {
      const a = pw1.value, b = pw2.value;
      const strength = !a ? "" : a.length < 8 ? `<span class="bad">✗ ${8 - a.length} more character${8 - a.length > 1 ? "s" : ""} needed</span>`
        : /[0-9]/.test(a) && /[a-zA-Z]/.test(a) && a.length >= 10 ? `<span class="ok">✓ Strong password</span>` : `<span class="ok">✓ Long enough</span> <small class="muted">· mixing letters &amp; numbers makes it stronger</small>`;
      const match = !b ? "" : a === b ? `<span class="ok">✓ Passwords match</span>` : `<span class="bad">✗ Passwords don't match yet</span>`;
      out.innerHTML = [strength, match].filter(Boolean).join("<br>");
    };
    pw1.oninput = check; pw2.oninput = check;
  }
  $("#authForm").onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), err = $("#authErr"), btn = e.target.querySelector("button[type=submit]");
    err.textContent = "";
    if (signup && f.get("password") !== f.get("password2")) { err.textContent = "Passwords don't match."; return; }
    btn.disabled = true; btn.textContent = "One sec…";
    try {
      if (signup) {
        D = await store.signUp(f.get("name"), f.get("email"), f.get("password"), !!f.get("remember"));
      } else {
        D = await store.logIn(f.get("email"), f.get("password"), !!f.get("remember"));
      }
      afterLogin();
    } catch (ex) {
      err.textContent = ex.message; btn.disabled = false; btn.textContent = signup ? "Create my account ✨" : "Log in";
      if (/Wrong email or password|Wrong password/.test(ex.message)) {
        err.innerHTML = `${esc(ex.message)} <button type="button" class="btn plain small" id="forgot">Forgot password?</button>
          <div class="muted" style="font-weight:600;font-size:.85rem;margin-top:4px">New to Nibble? <button type="button" class="btn plain small" id="makeIt">Create an account</button></div>`;
        $("#makeIt").onclick = () => renderAuth("signup", emailVal());
        $("#forgot").onclick = () => modal(`<h2>🔑 Forgot your password?</h2>
          <p>Your Nibble data is <b>locked with your password</b> before it leaves your device, so nobody — not even Nibble's server — can open it without it. That keeps your health info private, but it also means the password can't be reset.</p>
          <p class="muted">Try the passwords you usually use (they're case-sensitive). If it's really gone, you can make a new account with a different email.</p>
          <button class="btn block" data-close>OK</button>`);
      }
    }
  };
}

function restoreBackup() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".json,application/json";
  inp.onchange = async () => {
    try {
      const email = store.importBackup(await inp.files[0].text());
      toast(`Restored! Log in as ${email}`);
    } catch (e) { toast(e.message); }
  };
  inp.click();
}

// ---------- quiz
let quiz = null;
function renderQuizIntro(edit = false) {
  document.body.classList.remove("has-nav");
  const n = QUIZ.length;
  app.innerHTML = `
  <div class="auth fade-in">
    <div class="logo">${mascot("wow", "mascot-bob")}</div>
    <div class="card center">
      <h1>${edit ? "Update your answers" : `Hi ${esc(D.name)}! I'm Nib 🍓`}</h1>
      <p>${edit ? "Change anything you like — your plan will update." : "Before we start, I'd love to get to know you so everything in Nibble fits <b>you</b>: what you want to control, your health, the food you love, your day and how you like to move."}</p>
      <p class="muted">About ${n} quick questions · ~5 minutes · you can skip optional ones</p>
      <button class="btn block lg" id="startQuiz">${edit ? "Let's go" : "Start the quiz 💫"}</button>
      ${edit ? `<button class="btn plain block" id="cancelQuiz" style="margin-top:6px">Cancel</button>` : ""}
    </div>
    <p class="muted center" style="font-size:.85rem">Nibble gives friendly guidance, not medical advice. Always follow your doctor's plan.</p>
  </div>`;
  $("#startQuiz").onclick = () => {
    quiz = { i: 0, a: { units: "metric", nickname: D.name, ...structuredClone(D.profile || {}) }, edit };
    renderQuestion();
  };
  if (edit) $("#cancelQuiz").onclick = () => route();
}

function renderQuestion() {
  const qs = visibleQuestions(quiz.a);
  if (quiz.i >= qs.length) return finishQuiz();
  const q = qs[quiz.i], a = quiz.a, v = a[q.id];
  const pct = Math.round((quiz.i / qs.length) * 100);
  let body = "";
  if (q.type === "text") body = `<input class="input" id="qIn" value="${esc(v || "")}" placeholder="${esc(q.placeholder || "")}" autofocus>`;
  if (q.type === "textarea") body = `<textarea class="input" id="qIn" placeholder="${esc(q.placeholder || "")}">${esc(v || "")}</textarea>`;
  if (q.type === "number") body = `<div class="row"><input class="input" id="qIn" type="number" inputmode="decimal" min="${q.min ?? ""}" max="${q.max ?? ""}" value="${esc(v ?? "")}" style="max-width:160px"><span class="muted">${esc(q.unit || "")}</span></div>`;
  if (q.type === "time") body = `<input class="input" id="qIn" type="time" value="${esc(v || q.def || "")}" style="max-width:180px">`;
  if (q.type === "height") {
    if (a.units === "imperial") {
      const totalIn = v ? v / 2.54 : 66;
      body = `<div class="row"><input class="input" id="qFt" type="number" inputmode="numeric" value="${Math.floor(totalIn / 12)}" style="max-width:100px"><span>ft</span><input class="input" id="qInch" type="number" inputmode="numeric" value="${Math.round(totalIn % 12)}" style="max-width:100px"><span>in</span></div>`;
    } else body = `<div class="row"><input class="input" id="qIn" type="number" inputmode="numeric" value="${esc(v ?? "")}" placeholder="165" style="max-width:160px"><span class="muted">cm</span></div>`;
  }
  if (q.type === "weight") {
    const shown = v ? (a.units === "imperial" ? Math.round(v * 2.20462) : v) : "";
    body = `<div class="row"><input class="input" id="qIn" type="number" inputmode="decimal" value="${shown}" placeholder="${a.units === "imperial" ? "150" : "65"}" style="max-width:160px"><span class="muted">${a.units === "imperial" ? "lb" : "kg"}</span></div>`;
  }
  if (q.type === "single") body = `<div class="opts">${q.options.map(([val, lbl]) => `<button class="opt ${v === val ? "on" : ""}" data-val="${esc(val)}">${esc(lbl)}<span class="tick">✓</span></button>`).join("")}</div>`;
  if (q.type === "multi") body = `<div class="chips">${q.options.map(([val, lbl]) => `<button class="chip ${[].concat(v || []).includes(val) ? "on" : ""}" data-val="${esc(val)}">${esc(lbl)}</button>`).join("")}</div>`;
  if (q.type === "targets") body = targetsStep(a);
  if (q.type === "scale") body = `<div class="scale">${[1, 2, 3, 4, 5].map((n) => `<button class="${v == n ? "on" : ""}" data-val="${n}">${n}</button>`).join("")}</div><div class="row" style="justify-content:space-between;margin-top:6px"><small>${q.labels[0]}</small><small>${q.labels[1]}</small></div>`;

  const auto = q.type === "single" || q.type === "scale";
  app.innerHTML = `
  <div class="quiz-top"><button class="icon-btn" id="qBack" aria-label="Back">←</button>${quiz.single ? `<b style="flex:1">Edit your answer</b>` : `<div class="bar"><i style="width:${pct}%;background:var(--primary)"></i></div><small><b>${quiz.i + 1}</b>/${qs.length}</small>`}</div>
  <div class="slide-in" style="min-height:58vh">
    <div class="quiz-sec">${esc(q.section)}</div>
    <h2 class="quiz-q">${esc(q.q)}</h2>
    ${q.hint ? `<p class="muted">${esc(q.hint)}</p>` : ""}
    <div style="margin-top:16px">${body}</div>
    <p id="qErr" style="color:var(--bad);font-weight:700;min-height:1em;margin-top:10px"></p>
  </div>
  <div class="quiz-foot">
    ${q.optional ? `<button class="btn ghost" id="qSkip">Skip</button>` : ""}
    <button class="btn block lg" id="qNext">${quiz.single ? "Save ✓" : auto && v == null ? "Choose one ↑" : "Next →"}</button>
  </div>`;

  $("#qBack").onclick = () => {
    if (quiz.single) { quiz = null; location.hash = "#/answers"; route(); return; }
    if (quiz.i === 0) renderQuizIntro(quiz.edit); else { quiz.i--; renderQuestion(); }
  };
  $("#qSkip")?.addEventListener("click", () => { delete a[q.id]; advance(); });
  $$(".opt, .scale button").forEach((b) => (b.onclick = () => {
    a[q.id] = q.type === "scale" ? +b.dataset.val : b.dataset.val;
    $$(".opt, .scale button").forEach((x) => x.classList.toggle("on", x === b));
    setTimeout(advance, 180);
  }));
  $$(".chip").forEach((b) => (b.onclick = () => {
    let cur = new Set([].concat(a[q.id] || []));
    const val = b.dataset.val;
    if (cur.has(val)) cur.delete(val); else {
      if (q.none && val === q.none) cur = new Set();
      if (q.none && val !== q.none) cur.delete(q.none);
      if (val === "none" && q.id !== "conditions" && q.id !== "allergies") cur = new Set();
      else if (val !== "none") cur.delete("none");
      for (const group of q.exclusive || []) if (group.includes(val)) group.forEach((g) => cur.delete(g));
      cur.add(val);
    }
    a[q.id] = [...cur];
    $$(".chip").forEach((x) => x.classList.toggle("on", cur.has(x.dataset.val)));
  }));
  const inp = $("#qIn");
  inp?.addEventListener("keydown", (e) => { if (e.key === "Enter" && q.type !== "textarea") $("#qNext").click(); });
  setTimeout(() => inp?.focus(), 50);

  $$("[data-tgt-reset]").forEach((b) => (b.onclick = () => { const i = $(`[data-tgt="${b.dataset.tgtReset}"]`); i.value = i.dataset.rec; }));
  $("#qNext").onclick = () => {
    const err = $("#qErr");
    if (q.type === "targets") {
      const rec = recommendedTargets(a), own = {};
      for (const i of $$("[data-tgt]")) {
        const k = i.dataset.tgt, v = parseFloat(String(i.value).replace(",", "."));
        if (i.value === "" || isNaN(v)) continue;
        if (v < 0) return (err.textContent = "Numbers can't be negative.");
        if (k === "kcal" && v < 1200) return (err.textContent = "Please keep calories at 1200 or more — eating too little isn't safe 💛");
        if (k === "protein" && v > 300) return (err.textContent = "That's a lot of protein — please check the number.");
        if (Math.abs(v - rec[k]) > 0.01) own[k] = v;
      }
      if (Object.keys(own).length) a.customTargets = own; else delete a.customTargets;
      return advance();
    }
    if (q.type === "height" && a.units === "imperial") {
      const cm = Math.round(((+$("#qFt").value || 0) * 12 + (+$("#qInch").value || 0)) * 2.54);
      if (cm < 90 || cm > 250) return (err.textContent = "Hmm, that height looks off.");
      a.height = cm;
    } else if (inp) {
      let val = inp.value.trim();
      if (!val && !q.optional) return (err.textContent = "Please answer this one 💛");
      if (q.type === "number" || q.type === "height" || q.type === "weight") {
        if (val) {
          let num = +val;
          if (q.type === "weight" && a.units === "imperial") num = Math.round((num / 2.20462) * 10) / 10;
          if (q.type === "height" && (num < 90 || num > 250)) return (err.textContent = "Please enter your height in cm.");
          if (q.type === "weight" && (num < 20 || num > 350)) return (err.textContent = "Hmm, that weight looks off.");
          if (q.min != null && num < q.min) return (err.textContent = `Must be at least ${q.min}.`);
          if (q.max != null && num > q.max) return (err.textContent = `Must be at most ${q.max}.`);
          a[q.id] = num;
        } else delete a[q.id];
      } else if (val) a[q.id] = val; else delete a[q.id];
    } else if (q.type === "multi") {
      if (!(a[q.id] || []).length && !q.optional) return (err.textContent = "Pick at least one 💛");
    } else if (a[q.id] == null && !q.optional) return (err.textContent = "Pick one to continue 💛");
    advance();
  };
}

// "Your daily numbers": the recommended amount for each thing they keep an eye on, which they can change
const TARGET_INFO = {
  protein: ["at least", "Helps you feel full and build muscle"], fiber: ["at least", "Good for your tummy"],
  sugar: ["at most", ""], kcal: ["about", ""], carbs: ["at most", ""], sodium: ["at most", ""], satFat: ["at most", ""],
  fat: ["at most", ""], caffeine: ["at most", ""], alcohol: ["at most", ""], treats: ["at most", "treats a day"],
};
function targetKeys(a) {
  const gentle = a.edHistory === "yes";
  return [...new Set([...defaultTracked(a), "protein", "fiber"])].filter((k) => !(gentle && k === "kcal"));
}
function targetsStep(a) {
  const rec = recommendedTargets(a), own = a.customTargets || {};
  return `<div class="list">${targetKeys(a).map((k) => {
    const [word, note] = TARGET_INFO[k] || ["", ""], unit = k === "treats" ? "a day" : k === "kcal" ? "kcal" : unitOf(k);
    return `<div class="item" style="align-items:center"><div class="em">${NUTRIENTS[k].emoji}</div>
      <div class="body"><b>${NUTRIENTS[k].label}</b><small>${word ? `${word} · ` : ""}recommended ${fmt(rec[k])} ${unit}${note && k !== "treats" ? ` · ${note}` : ""}</small></div>
      <input class="input" type="number" inputmode="decimal" min="0" step="any" data-tgt="${k}" data-rec="${rec[k]}" value="${own[k] ?? rec[k]}" style="width:86px;text-align:center;padding:8px">
      <small class="muted" style="width:34px">${k === "treats" ? "/day" : unit}</small>
      ${own[k] != null ? `<button type="button" class="btn plain small" data-tgt-reset="${k}" title="Use recommended">↺</button>` : ""}</div>`;
  }).join("")}</div>
  <p class="muted" style="font-size:.8rem;margin-top:10px">Recommended amounts follow general health guidelines for your age. If a doctor gave you numbers, use theirs. You can change these anytime in <b>Me</b>.</p>`;
}

function advance() {
  if (quiz.single) return finishSingle();
  quiz.i++;
  renderQuestion();
}

function finishQuiz() {
  const p = quiz.a;
  const wasEdit = quiz.edit;
  D.profile = p;
  D.name = p.nickname || D.name;
  D.settings.units = p.units || "metric";
  D.settings.gentle = p.edHistory === "yes";
  D.targets = computeTargets(p);
  D.tracked = defaultTracked(p);
  D.schedule = generateSchedule(p);
  if (p.weight && !D.weights.length) D.weights.push({ date: todayKey(), kg: p.weight });
  D.onboarded = true;
  D.reminders ||= defaultReminders(p);
  store.flush();
  startReminderLoop();
  quiz = null;
  const t = D.targets;
  app.innerHTML = `
  <div class="auth fade-in">
    <div class="logo">${mascot("happy", "mascot-bob")}</div>
    <div class="card">
      <h1 class="center">Your plan is ready! 🎉</h1>
      <p class="center muted">Here's what I'll help you keep an eye on each day:</p>
      <ul class="list">
        ${tracked().map((k) => `<li class="item"><div class="em">${NUTRIENTS[k].emoji}</div><div class="body"><b>${NUTRIENTS[k].label}</b><small>${k === "treats" ? `${t.treats} treat${t.treats > 1 ? "s" : ""} a day` : `Up to ${fmt(t[k])} ${unitOf(k)} a day`}</small></div></li>`).join("")}
        <li class="item"><div class="em">💪</div><div class="body"><b>Protein</b><small>Aim for ${t.protein} g</small></div></li>
        <li class="item"><div class="em">🌾</div><div class="body"><b>Fiber</b><small>Aim for ${t.fiber} g</small></div></li>
        <li class="item"><div class="em">💧</div><div class="body"><b>Water</b><small>${mlLabel(t.waterMl || t.water * 250)} a day</small></div></li>
      </ul>
      <p class="muted" style="font-size:.85rem;margin-top:10px">I also built your daily schedule and a weekly movement plan. You can change any of this in <b>Me</b>.</p>
      <button class="btn block lg" id="goToday">${wasEdit ? "Back to Nibble" : "Let's start! 🍓"}</button>
    </div>
  </div>`;
  $("#goToday").onclick = () => { location.hash = "#/today"; route(); };
}

// ---------- layout
const NAV = [["today", "🏡", "Today"], ["food", "🥗", "Food"], ["scan", "📷", "Scan"], ["plan", "🗓️", "Plan"], ["coach", "💬", "Coach"]];
function shell(title, sub, content, actions = "") {
  const r = currentRoute();
  document.body.classList.add("has-nav");
  app.innerHTML = `
  <header class="topbar">
    <div class="title"><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ""}</div>
    ${actions}
    <button class="icon-btn" data-act="theme" aria-label="Switch day/night">${isDark() ? "☀️" : "🌙"}</button>
    <a class="icon-btn" href="#/me" aria-label="Me & settings" style="text-decoration:none">${esc((D.name || "?")[0].toUpperCase())}</a>
  </header>
  <main class="fade-in">${content}</main>
  <nav class="nav">${NAV.map(([id, i, l]) => id === "scan"
    ? `<a href="#/scan" class="scan ${r === id ? "on" : ""}" aria-label="Scan food"><span class="bubble">${i}</span></a>`
    : `<a href="#/${id}" class="${r === id ? "on" : ""}"><span class="i">${i}</span>${l}</a>`).join("")}</nav>`;
}
const currentRoute = () => (location.hash.replace(/^#\/?/, "").split("/")[0] || "today");

function route() {
  if (location.hash.includes("api_key=")) { history.replaceState(null, "", location.pathname + "#/me"); }
  if (!D) return renderAuth("login");
  if (!D.onboarded) return renderQuizIntro();
  const r = currentRoute();
  window.scrollTo(0, 0);
  quiz = null;
  updateBadge();
  if (r === "water") { location.replace("#/today"); setTimeout(() => openWater(), 50); return; }
  if (r === "log") { ui.foodTab = "search"; location.replace("#/food"); return; }
  ({ reminders: renderReminders, watch: renderWatch, weight: renderWeight, today: renderToday, food: renderFood, scan: renderScan, plan: renderPlan, coach: renderCoach, me: renderMe, answers: renderAnswers }[r] || renderToday)();
}

// global click actions
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const fn = ACTIONS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});
const ACTIONS = {
  theme: toggleTheme,
  water: (el) => openWater(el.dataset.bottle),
  quickWater: (el) => { addDrink(+el.dataset.ml, el.dataset.label, "🥛"); renderToday(); },
  delDrink: (el) => { const lg = getLog(viewDate || todayKey()); lg.drinks = (lg.drinks || []).filter((d) => d.id !== el.dataset.id); save(); renderToday(); },
  delEntry: async (el) => {
    const lg = getLog(viewDate || todayKey());
    lg.entries = lg.entries.filter((x) => x.id !== el.dataset.id); save(); renderToday(); toast("Removed");
  },
  entry: (el) => openEntry(el.dataset.id),
  delEx: (el) => { const lg = getLog(viewDate || todayKey()); lg.exercise = lg.exercise.filter((x) => x.id !== el.dataset.id); save(); route(); },
  food: (el) => openFood(allFoods().find((f) => f.id === el.dataset.id) || ui.lastResults?.find((f) => f.id === el.dataset.id)),
  recipe: (el) => openRecipe([...(D.savedRecipes || []), ...RECIPES].find((r) => r.id === el.dataset.id)),
  workout: (el) => openWorkout(WORKOUTS.find((w) => w.id === el.dataset.id)),
  logFood: () => openQuickLog(),
  logActivity: () => openActivity(),
  dayPrev: () => { const d = keyToDate(viewDate || todayKey()); d.setDate(d.getDate() - 1); viewDate = dateKey(d); renderToday(); },
  dayNext: () => { const d = keyToDate(viewDate || todayKey()); d.setDate(d.getDate() + 1); viewDate = dateKey(d) >= todayKey() ? null : dateKey(d); renderToday(); },
};

// ---------- TODAY
function renderToday() {
  const key = viewDate || todayKey();
  const isToday = key === todayKey();
  const lg = getLog(key), tot = dayTotals(lg), t = D.targets, p = P();
  const dateLabel = keyToDate(key).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
  const tr = tracked();

  // mascot message
  const over = tr.filter((k) => tot[k] > t[k]);
  const close = tr.filter((k) => !over.includes(k) && t[k] > 0 && tot[k] >= t[k] * 0.8);
  const hour = new Date().getHours();
  let msg, mood = "happy";
  if (!isToday) msg = "Looking back at this day 📖";
  else if (over.length) { msg = `You went a little over on ${over.map((k) => NUTRIENTS[k].label.toLowerCase()).join(" & ")} — that's okay! Every meal is a fresh start 💛`; mood = "calm"; }
  else if (close.length) { const k = close[0]; msg = `Heads up: only ${fmt(Math.max(0, t[k] - tot[k]))} ${unitOf(k)} of ${NUTRIENTS[k].label.toLowerCase()} left today.`; mood = "wow"; }
  else if (!lg.entries.length) msg = hour < 11 ? "Good morning! What's for breakfast? 🥣" : hour < 16 ? "What did you eat today? Let's log it 🍽️" : "Tell me what you ate today and I'll do the math ✨";
  else if (hour >= 22) { msg = "Great job today! Time to wind down 🌙"; mood = "sleepy"; }
  else msg = pickMsg(lg, tot);

  // rings
  const rings = tr.map((k) => {
    const val = tot[k] || 0, target = t[k] ?? 0;
    return `<div class="ring ${val > target ? "over" : ""}">${ring(val, target, NUTRIENTS[k].color)}<div class="val">${fmt(val)}<small class="muted">/${fmt(target)}</small></div><div class="lbl">${NUTRIENTS[k].emoji} ${NUTRIENTS[k].short}${unitOf(k) ? ` (${unitOf(k)})` : ""}</div></div>`;
  }).join("");

  // meals
  const meals = MEALS.map(([m, label]) => {
    const items = lg.entries.filter((e) => e.meal === m);
    if (!items.length) return "";
    return `<h4 style="margin:12px 0 2px">${label}</h4><ul class="list">${items.map(entryRow).join("")}</ul>`;
  }).join("");

  // schedule & workout
  const sched = (D.schedule[dayId(keyToDate(key))] || []);
  const upcoming = isToday ? sched.filter((s) => toMin(s.time) >= nowMin() - 30).slice(0, 3) : [];
  const plan = weeklyPlan(p).find((x) => x.day === dayId(keyToDate(key)));
  const exMin = lg.exercise.reduce((s, x) => s + x.min, 0);

  shell(isToday ? `${timeGreeting()}, ${esc(p.nickname || D.name)}!` : "Your day", `
    <span class="row" style="gap:6px"><button class="btn plain small" data-act="dayPrev" style="padding:2px 6px">‹</button>${dateLabel}${isToday ? "" : `<button class="btn plain small" data-act="dayNext" style="padding:2px 6px">›</button>`}</span>`,
  `
  <section class="card hero">
    ${mascot(mood, "mascot-bob")}
    <div class="bubble-say">${esc(msg)}</div>
  </section>
  ${isToday ? nextReminderCard() : ""}

  <section class="card">
    <div class="card-head"><h3>🎯 Today's limits</h3><a class="btn plain small" href="#/me">Edit</a></div>
    <div class="rings">${rings || `<p class="muted">Pick what to control in Me.</p>`}</div>
    <div class="row" style="margin-top:14px"><button class="btn block" data-act="logFood">＋ Log food</button><label class="btn ghost block" for="quickSnap" style="cursor:pointer">📸 Snap &amp; log</label></div>
    <input type="file" id="quickSnap" accept="image/*" capture="environment" class="sr">
  </section>

  <section class="card">
    <div class="card-head"><h3>🍽️ What you ate</h3><span class="pill">${lg.entries.length} item${lg.entries.length === 1 ? "" : "s"}</span></div>
    ${meals || `<div class="empty"><div class="big">🍽️</div>Nothing logged yet.<br><button class="btn small" style="margin-top:10px" data-act="logFood">Log your first bite</button></div>`}
  </section>

  ${waterCard(lg)}

  ${isToday ? weightCard() : ""}

  <section class="card">
    <div class="card-head"><h3>🌱 Good stuff</h3></div>
    ${meter("Protein", "💪", tot.protein, t.protein, "g", "var(--c-mint)")}
    ${meter("Fiber", "🌾", tot.fiber, t.fiber, "g", "var(--c-leaf)")}
    ${meter("Movement", "🏃", exMin, 30, "min", "var(--c-lav)")}
  </section>

  <section class="card">
    <div class="card-head"><h3>🏃 Move</h3><button class="btn ghost small" data-act="logActivity">＋ Log activity</button></div>
    ${plan ? `<div class="item click" data-act="workout" data-id="${plan.workout.id}"><div class="em">${plan.workout.emoji}</div><div class="body"><b>Planned: ${esc(plan.workout.name)}</b><small>${plan.workout.min} min · ${plan.workout.level}</small></div><span class="pill">Go →</span></div>` : `<p class="muted">Rest day on your plan — a short walk still feels great 🌿</p>`}
    ${lg.exercise.length ? `<ul class="list">${lg.exercise.map((x) => `<li class="item"><div class="em">${x.emoji || "🏃"}</div><div class="body"><b>${esc(x.name)}</b><small>${x.min} min${D.settings.gentle ? "" : ` · ~${x.kcal} kcal burned`}</small></div><button class="btn plain small" data-act="delEx" data-id="${x.id}" aria-label="Remove">✕</button></li>`).join("")}</ul>` : ""}
  </section>

  ${upcoming.length ? `<section class="card"><div class="card-head"><h3>⏰ Coming up</h3><a class="btn plain small" href="#/plan">Schedule</a></div>
    <div class="timeline">${upcoming.map((s) => `<div class="tl"><div class="time">${s.time}</div><div class="dot">${s.emoji}</div><div class="t">${esc(s.title)}</div></div>`).join("")}</div></section>` : ""}

  ${weekChart()}

  <section class="card soft"><h3>💡 Tip of the day</h3><p style="margin:0">${tipOfDay()}</p></section>
  `);
  $("#quickSnap")?.addEventListener("change", (e) => startPhotoScan(e.target.files[0], true));
}

// A photo was taken: go to the Scan page and (when auto) start looking right away
async function startPhotoScan(file, auto) {
  if (!file) return;
  try {
    const [img, thumb] = await Promise.all([resizeImage(file), resizeImage(file, 160)]);
    ui.scanState = { img, thumb, file, auto };
    if (currentRoute() === "scan") renderScan(); else location.hash = "#/scan";
  } catch (err) { toast(err.message); }
}

function pickMsg(lg, tot) {
  const t = D.targets, k = tracked()[0];
  if (k && t[k] > 0) {
    const left = Math.max(0, t[k] - (tot[k] || 0));
    return `You're doing great! ${k === "treats" ? `${left} treat${left === 1 ? "" : "s"}` : `${fmt(left)} ${unitOf(k)} of ${NUTRIENTS[k].label.toLowerCase()}`} left for today 🌟`;
  }
  return "You're doing great today! 🌟";
}

const FEELS = [["loved", "😋", "Loved it"], ["ok", "🙂", "It was okay"], ["hungry", "🤤", "Still hungry"], ["full", "😮‍💨", "Too full"],
  ["bad", "🤢", "Didn't feel great"], ["craving", "🍫", "Was a craving"], ["stress", "😣", "Stress eating"], ["social", "👯", "With friends"]];
const feelOf = (k) => FEELS.find((f) => f[0] === k);
const noteLine = (e) => (e.note || e.feel ? `<small class="note">${e.feel ? `${feelOf(e.feel)?.[1] || ""} ${esc(feelOf(e.feel)?.[2] || "")}` : ""}${e.feel && e.note ? " · " : ""}${e.note ? `“${esc(e.note)}”` : ""}</small>` : "");
const entryRow = (e) => `<li class="item click" data-act="entry" data-id="${e.id}"><div class="em">${e.image ? `<img src="${esc(e.image)}" alt="">` : e.emoji || "🍽️"}</div>
  <div class="body"><b>${esc(e.name)}</b><small>${e.grams ? `⚖️ ${fmt(e.grams)} ${e.gUnit || "g"}` : `${e.qty !== 1 ? `${fmt(e.qty)} × ` : ""}${esc(e.serving || "")}`} · ${tracked().slice(0, 3).map((k) => k === "treats" ? (e.treat ? "🍩 treat" : "") : nTag(k, e.n[k])).filter(Boolean).join(" · ")}</small>${noteLine(e)}</div>
  <button class="btn plain small" data-act="delEntry" data-id="${e.id}" aria-label="Remove">✕</button></li>`;

const meter = (label, emoji, val, target, unit, color) => `<div class="meter"><div class="row"><span>${emoji} ${label}</span><span class="spacer"></span><small><b>${fmt(val)}</b> / ${fmt(target)} ${unit}</small></div>
  <div class="bar"><i style="width:${Math.min(100, (val / (target || 1)) * 100)}%;background:${color}"></i></div></div>`;

function weekChart() {
  const k = tracked()[0];
  if (!k) return "";
  const days = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const vals = days.map((d) => dayTotals(D.logs[dateKey(d)])[k] || 0);
  const target = D.targets[k] || 1, max = Math.max(target * 1.25, ...vals, 1);
  const avg = vals.reduce((a, b) => a + b, 0) / 7;
  return `<section class="card"><div class="card-head"><h3>📈 This week · ${NUTRIENTS[k].label}</h3><small>avg ${fmt(avg)} ${unitOf(k)}</small></div>
    <div class="chart"><div class="limit" style="bottom:${(target / max) * 100 * 0.8 + 14}%" title="Your limit"></div>
    ${days.map((d, i) => `<div class="col"><div class="b ${vals[i] > target ? "over" : ""}" style="height:${(vals[i] / max) * 80}%;${vals[i] <= target ? `background:${NUTRIENTS[k].color}` : ""}"></div><div class="d">${d.toLocaleDateString(undefined, { weekday: "narrow" })}</div></div>`).join("")}
    </div><small class="muted">Dashed line = your daily limit</small></section>`;
}

function tipOfDay() {
  const p = P(), tips = [
    "Drink a glass of water before each meal — thirst often feels like hunger. 💧",
    "Add a fruit or veggie to every meal — half your plate is a great goal. 🥦",
    "Eat slowly! It takes about 20 minutes for your brain to feel full. 🐢",
    "Protein + fiber at breakfast keeps cravings away until lunch. 🥚",
    "A 10-minute walk after eating helps your body handle sugar better. 🚶",
    "Sleep matters! Tired bodies crave more sugar the next day. 😴",
    "Read labels: 4 g of sugar ≈ 1 teaspoon. 🔎",
    "Keep healthy snacks where you can see them, and treats out of sight. 👀",
  ];
  if (+p.sodas >= 1) tips.push("Swap one soda for sparkling water with fruit — that's ~35 g less sugar! 🫧", "Try diluting juice half-and-half with water to cut the sugar. 🧃");
  if (p.sweets === "daily" || p.sweets === "multi") tips.push("Craving sweets? Try frozen grapes, berries with yogurt, or 2 squares of dark chocolate. 🍫");
  if (p.emotional === "often") tips.push("Before a snack, pause and ask: am I hungry, or bored/stressed? A short walk or a chat can help. 💛");
  if ((p.conditions || []).includes("hypertension")) tips.push("Season with herbs, lemon and garlic instead of salt — your heart will thank you. 🌿");
  if (p.lateEating === "often") tips.push("Brush your teeth after dinner — it signals 'kitchen closed' to your brain. 🪥");
  if (+p.coffee >= 2) tips.push("Try to stop caffeine 8 hours before bed for better sleep. ☕");
  const doy = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0)) / 864e5);
  return tips[doy % tips.length];
}

// ---------- food detail & logging
function openFood(food, opts = {}) {
  if (!food) return;
  let qty = opts.qty || 1, meal = opts.meal || mealNow(), note = "", feel = null, noteOpen = false;
  const key = viewDate || todayKey();
  const base = servingGrams(food), gu = gramUnit(food);
  let weigh = !!base && D.settings.portionMode === "grams" && !(food.tags || []).includes("water");
  let grams = base || 100;
  const amount = () => (weigh ? grams / base : qty);
  const live = () => {
    const tot = dayTotals(getLog(key));
    const v = verdict(food, amount(), P(), D.targets, tracked(), tot);
    const n = scaled(food.n, amount());
    const show = ["kcal", "sugar", "carbs", "fat", "satFat", "protein", "fiber", "sodium", "caffeine", "alcohol"].filter((k) => !(D.settings.gentle && k === "kcal") && (n[k] || ["kcal", "sugar", "carbs", "protein"].includes(k)));
    return { v, html: `<div class="verdict ${v.key}"><h3>${v.emoji} ${v.title}</h3><div>${v.text}</div>
        ${v.reasons.length || v.good.length ? `<ul>${v.reasons.map((r) => `<li>${r.icon} ${esc(r.text)}</li>`).join("")}${v.good.map((g) => `<li>✅ ${esc(g)}</li>`).join("")}</ul>` : ""}</div>
      <div class="nutri">${show.map((k) => `<div><b>${fmt(n[k] || 0)}<small> ${k === "kcal" ? "" : unitOf(k)}</small></b><small>${k === "kcal" ? "Calories" : NUTRIENTS[k].label}</small></div>`).join("")}</div>
      ${weigh ? `<p class="muted center" style="font-size:.78rem;margin:6px 0 0">For ${fmt(grams)} ${gu} · 1 serving = ${esc(food.serving)}${food.grams && !/\d\s*(g|ml)\b/i.test(food.serving) ? ` ≈ ${fmt(base)} ${gu}` : ""}</p>` : ""}` };
  };
  const draw = (m) => {
    const { v, html } = live();
    const fav = D.favorites.includes(food.id);
    const swaps = findSwaps(food);
    m.innerHTML = `<div class="grab"></div>
      <div class="row"><div class="item" style="border:0;padding:0;flex:1"><div class="em" style="width:56px;height:56px;font-size:1.8rem">${food.image ? `<img src="${esc(food.image)}" alt="">` : food.emoji}</div><div class="body"><h2 style="margin:0;white-space:normal">${esc(food.name)}</h2><small>${esc(food.serving)}</small></div></div>
      <div class="grade ${v.score.grade}" title="Health grade">${v.score.grade}</div></div>
      <div id="liveBox">${html}</div>
      ${swaps.length && v.level >= 1 ? `<h3 style="margin-top:16px">🔄 Healthier swaps</h3><ul class="list">${swaps.map((s) => `<li class="item click" data-swap="${s.id}"><div class="em">${s.emoji}</div><div class="body"><b>${esc(s.name)}</b><small>${esc(s.serving)}</small></div><div class="grade ${healthScore(s).grade}">${healthScore(s).grade}</div></li>`).join("")}</ul>` : ""}
      <hr>
      ${base && !(food.tags || []).includes("water") ? `<div class="tabs" style="margin:0 0 10px"><button class="${weigh ? "" : "on"}" data-pm="servings">🍽️ Servings</button><button class="${weigh ? "on" : ""}" data-pm="grams">⚖️ Weigh it</button></div>` : ""}
      ${weigh ? `<div class="row" style="gap:8px;align-items:center;margin-bottom:6px">
          <button class="btn ghost small" data-g="-10">−10</button>
          <input class="input" id="gIn" type="number" inputmode="decimal" min="1" max="5000" step="1" value="${fmt(grams)}" style="flex:1;text-align:center;font-size:1.3rem;font-weight:800">
          <b>${gu}</b><button class="btn ghost small" data-g="10">＋10</button></div>
        <small class="muted">Tip: put your empty bowl on the scale, press <b>tare / zero</b>, then add your food and type the number.</small>` : ""}
      <div class="row wrap" style="justify-content:space-between;margin-top:${weigh ? 10 : 0}px">
        ${weigh ? "" : `<div class="qty"><button data-q="-">−</button><b>${fmt(qty)}</b><button data-q="+">＋</button><small class="muted">servings</small></div>`}
        <select class="input" id="mealSel" style="width:auto">${MEALS.map(([k, l]) => `<option value="${k}" ${k === meal ? "selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <details id="noteBox" style="margin-top:12px" ${noteOpen ? "open" : ""}><summary class="muted" style="cursor:pointer;font-weight:700">📝 Add a comment ${note || feel ? "✓" : "(optional)"}</summary>
        ${noteEditor(note, feel)}</details>
      <div class="row" style="margin-top:14px">
        <button class="btn ghost" id="favBtn" aria-label="Favourite">${fav ? "★" : "☆"}</button>
        <button class="btn block lg" id="logBtn">Log it${key !== todayKey() ? " (that day)" : ""} ✓</button>
      </div>
      ${food.source === "off" ? `<p class="muted center" style="font-size:.75rem;margin-top:10px">Data from Open Food Facts</p>` : food.source === "ai" ? `<p class="muted center" style="font-size:.75rem;margin-top:10px">AI estimate — real values may vary</p>` : ""}`;
    m.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => { qty = Math.max(0.5, qty + (b.dataset.q === "+" ? 0.5 : -0.5)); draw(m); }));
    m.querySelectorAll("[data-pm]").forEach((b) => (b.onclick = () => {
      weigh = b.dataset.pm === "grams"; D.settings.portionMode = b.dataset.pm; save();
      if (weigh) grams = Math.round(base * qty); else qty = Math.max(0.5, Math.round((grams / base) * 2) / 2);
      draw(m); if (weigh) m.querySelector("#gIn")?.select();
    }));
    const gIn = m.querySelector("#gIn");
    if (gIn) {
      gIn.oninput = () => { const g = parseFloat(String(gIn.value).replace(",", ".")); if (g > 0) { grams = Math.min(5000, g); m.querySelector("#liveBox").innerHTML = live().html; } };
      m.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { grams = Math.max(1, Math.round(grams + +b.dataset.g)); gIn.value = grams; m.querySelector("#liveBox").innerHTML = live().html; }));
    }
    m.querySelector("#mealSel").onchange = (e) => (meal = e.target.value);
    m.querySelector("#noteBox").ontoggle = (e) => (noteOpen = e.target.open);
    bindNoteEditor(m, (n, f) => { note = n; feel = f; }, () => draw(m));
    m.querySelector("#favBtn").onclick = () => {
      if (fav) D.favorites = D.favorites.filter((x) => x !== food.id);
      else { D.favorites.push(food.id); if (!allFoods().some((f) => f.id === food.id)) D.customFoods.push({ ...food }); }
      save(); draw(m);
    };
    m.querySelectorAll("[data-swap]").forEach((el) => (el.onclick = () => { close(); openFood(FOODS.find((f) => f.id === el.dataset.swap), { meal }); }));
    m.querySelector("#logBtn").onclick = () => {
      if (weigh && !(grams > 0)) return toast("Type how much it weighs ⚖️");
      logEntry(food, amount(), meal, key, { note: note.trim() || undefined, feel: feel || undefined, ...(weigh ? { grams: Math.round(grams), gUnit: gu } : {}) });
      close();
      toast(live().v.level >= 2 ? "Logged. Tomorrow's a new day 💛" : "Logged! Yum ✨");
      if (currentRoute() === "today") renderToday(); else route();
    };
  };
  const close = modal("", (m) => draw(m));
}

function logEntry(food, qty, meal, key = todayKey(), extra = {}) {
  if ((food.tags || []).includes("water")) {
    const ml = +((food.serving || "").match(/(\d+)\s*ml/) || [0, 250])[1];
    addDrink(Math.round(ml * qty), food.name, food.emoji, key);
    return;
  }
  getLog(key).entries.push({
    id: uid(), name: food.name, emoji: food.emoji, serving: food.serving, qty, meal, time: Date.now(),
    n: scaled(food.n, qty), treat: isTreat(food), tags: food.tags, foodId: food.id, image: food.image, ...extra,
  });
  save();
}

function findSwaps(food) {
  const cats = ["drink", "sweet", "snack", "meal", "fastfood", "grain", "dairy", "protein"];
  const cat = cats.find((c) => (food.tags || []).includes(c));
  if (!cat) return [];
  const p = P(), mine = healthScore(food).score;
  return FOODS.filter((f) => f.id !== food.id && f.tags.includes(cat) && healthScore(f).score >= mine + 10)
    .filter((f) => verdict(f, 1, p, D.targets, [], {}).level < 3)
    .sort((a, b) => healthScore(b).score - healthScore(a).score).slice(0, 3);
}

function openQuickLog() {
  location.hash = "#/food";
  ui.foodTab = "search";
  setTimeout(() => $("#foodQ")?.focus(), 80);
}

// ---------- FOOD tab
function foodBadge(f) {
  const v = verdict(f, 1, P(), D.targets, tracked(), dayTotals(getLog(viewDate || todayKey())));
  const dot = ["💚", "💛", "🧡", "⛔"][v.level];
  return `<li class="item click" data-act="food" data-id="${f.id}"><div class="em">${f.image ? `<img src="${esc(f.image)}" alt="" loading="lazy">` : f.emoji}</div>
    <div class="body"><b>${esc(f.name)}</b><small>${esc(f.serving)} · ${tracked().filter((k) => k !== "treats").slice(0, 2).map((k) => nTag(k, f.n[k])).join(" · ")}</small></div>
    <span title="${esc(v.title)}">${dot}</span><div class="grade ${v.score.grade}">${v.score.grade}</div></li>`;
}

function renderFood() {
  const tab = ui.foodTab;
  shell("Food", "Look up, log & cook", `
    <div class="tabs"><button class="${tab === "search" ? "on" : ""}" data-ft="search">🔎 Look up</button><button class="${tab === "recipes" ? "on" : ""}" data-ft="recipes">👩‍🍳 Recipes</button><button class="${tab === "mine" ? "on" : ""}" data-ft="mine">★ Mine</button></div>
    <div id="foodBody"></div>`);
  $$("[data-ft]").forEach((b) => (b.onclick = () => { ui.foodTab = b.dataset.ft; renderFood(); }));
  ({ search: foodSearch, recipes: foodRecipes, mine: foodMine })[tab]();
}

function foodSearch() {
  const cats = [["all", "All"], ["fruit", "🍎 Fruit"], ["veg", "🥦 Veg"], ["protein", "🍗 Protein"], ["grain", "🍞 Grains"], ["dairy", "🥛 Dairy"], ["drink", "🥤 Drinks"], ["snack", "🥨 Snacks"], ["sweet", "🍩 Sweets"], ["meal", "🍝 Meals"], ["fastfood", "🍔 Fast food"]];
  $("#foodBody").innerHTML = `
    <div class="card">
      <input class="input" id="foodQ" type="search" placeholder="Search a food… e.g. banana, pizza, latte" value="${esc(ui.foodQuery)}" autocomplete="off">
      <div class="chips" style="margin-top:10px;overflow-x:auto;flex-wrap:nowrap;padding-bottom:4px">${cats.map(([c, l]) => `<button class="chip sm ${ui.foodCat === c ? "on" : ""}" data-cat="${c}" style="white-space:nowrap">${l}</button>`).join("")}</div>
    </div>
    <div class="card"><ul class="list" id="foodList"></ul><div id="moreSearch"></div></div>
    <div class="card soft">
      <h3>🛒 Packaged food?</h3>
      <p class="muted" style="margin-bottom:8px">Scan the barcode to get the exact label info — or type the numbers under it.</p>
      <button class="btn block" id="scanCodeBtn" style="margin-bottom:10px">📦 Scan a barcode</button>
      <div class="row"><input class="input" id="barcode" inputmode="numeric" placeholder="e.g. 5449000000996"><button class="btn ghost" id="barcodeBtn">Find</button></div>
    </div>`;
  const draw = () => {
    const q = ui.foodQuery.trim().toLowerCase();
    let list = allFoods();
    if (ui.foodCat !== "all") list = list.filter((f) => f.tags.includes(ui.foodCat));
    if (q) list = list.filter((f) => f.name.toLowerCase().includes(q)).sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q));
    else list = list.slice(0, 60);
    $("#foodList").innerHTML = list.map(foodBadge).join("") || `<div class="empty"><div class="big">🔎</div>Not in my pocket list.</div>`;
    $("#moreSearch").innerHTML = q ? `<hr><p class="muted" style="margin-bottom:8px">Can't find "${esc(q)}"? Try:</p>
      <div class="row wrap"><button class="btn ghost small" id="offBtn">🌍 Search 3M+ products online</button><button class="btn ghost small" id="aiFoodBtn">✨ Ask AI to estimate</button></div><ul class="list" id="offList"></ul>` : "";
    $("#offBtn")?.addEventListener("click", async (e) => {
      e.target.disabled = true; e.target.textContent = "Searching…";
      try {
        const res = await searchOFF(q);
        ui.lastResults = res;
        $("#offList").innerHTML = res.map(foodBadge).join("") || `<p class="muted">No products found.</p>`;
      } catch (err) { toast(err.message); }
      e.target.disabled = false; e.target.textContent = "🌍 Search 3M+ products online";
    });
    $("#aiFoodBtn")?.addEventListener("click", async (e) => {
      if (!ai.ready()) return connectAiPrompt();
      e.target.disabled = true; e.target.textContent = "Thinking…";
      try {
        const r = await ai.estimateFood(D.settings, ui.foodQuery);
        const food = { id: "ai" + uid(), name: r.name || ui.foodQuery, emoji: r.emoji || "🍽️", serving: r.serving || "1 serving", n: normN(r.n), tags: r.tags || [], source: "ai" };
        ui.lastResults = [food];
        openFood(food);
      } catch (err) { aiError(err); }
      e.target.disabled = false; e.target.textContent = "✨ Ask AI to estimate";
    });
  };
  draw();
  $("#foodQ").oninput = (e) => { ui.foodQuery = e.target.value; draw(); };
  $$("[data-cat]").forEach((b) => (b.onclick = () => { ui.foodCat = b.dataset.cat; $$("[data-cat]").forEach((x) => x.classList.toggle("on", x === b)); draw(); }));
  warmUpScanner();
  $("#scanCodeBtn").onclick = () => scanAndOpen();
  $("#barcodeBtn").onclick = async () => {
    const code = $("#barcode").value.replace(/\D/g, "");
    if (code.length < 6) return toast("Enter the numbers under the barcode");
    $("#barcodeBtn").textContent = "…";
    await lookupBarcode(code);
    $("#barcodeBtn").textContent = "Find";
  };
}

// Scan with the camera, then look the product up
async function scanAndOpen() {
  const code = await scanBarcodeLive();
  if (code) await lookupBarcode(code);
}

async function lookupBarcode(code) {
  toast(`🔎 Looking up ${code}…`, 8000);
  try {
    const f = await barcodeOFF(code);
    document.querySelector(".toast")?.remove();
    if (!f) { productNotFound(code); return false; }
    ui.lastResults = [f]; openFood(f); return true;
  } catch { toast("Couldn't reach the food database — check your internet", 3500); return false; }
}

function productNotFound(code) {
  modal(`<h2>😕 Not in the food database</h2>
    <p class="muted">Barcode <b>${esc(code)}</b> isn't in Open Food Facts yet (it's a free database that people fill in, so some products are missing).</p>
    <p class="muted">You can search the product by name, or snap the food or its nutrition label for the AI.</p>
    <div class="row" style="margin-top:14px"><button class="btn ghost block" data-close>OK</button><button class="btn block" id="nfSearch">Search by name</button></div>`,
  (m, close) => { m.querySelector("#nfSearch").onclick = () => { close(); ui.foodTab = "search"; location.hash = "#/food"; renderFood(); setTimeout(() => $("#foodQ")?.focus(), 50); }; });
}

const normN = (n = {}) => Object.fromEntries(["kcal", "sugar", "carbs", "fat", "satFat", "protein", "fiber", "sodium", "caffeine", "alcohol"].map((k) => [k, Math.max(0, +n[k] || 0)]));

function recipeFits(r) {
  const p = P();
  for (const a of p.allergies || []) if (r.tags.includes("a:" + allergyTag(a))) return false;
  if (hasAns(p, "dietStyle", "vegan") && !r.tags.includes("vegan")) return false;
  if (hasAns(p, "dietStyle", "vegetarian") && !r.tags.includes("vegetarian") && !r.tags.includes("vegan")) return false;
  if (hasAns(p, "dietStyle", "pescatarian") && !["vegan", "vegetarian", "pescatarian"].some((t) => r.tags.includes(t))) return false;
  return true;
}

function foodRecipes() {
  const meals = [["all", "All"], ["breakfast", "🌅 Breakfast"], ["lunch", "☀️ Lunch"], ["dinner", "🌙 Dinner"], ["snack", "🍪 Snacks"], ["drink", "🥤 Drinks"]];
  let list = [...(D.savedRecipes || []), ...RECIPES];
  if (ui.recipeMeal !== "all") list = list.filter((r) => r.meal === ui.recipeMeal);
  if (ui.fitsMe) list = list.filter((r) => r.ai || recipeFits(r));
  const maxTime = +P().cookTime || 60;
  $("#foodBody").innerHTML = `
    <div class="card" style="background:linear-gradient(135deg,var(--primary-soft),var(--surface))">
      <h3>✨ Make me a recipe</h3>
      <p class="muted" style="margin-bottom:8px">Tell the AI chef what you're craving or what's in your fridge — it knows your goals, allergies and taste.</p>
      <textarea class="input" id="recipeReq" placeholder="e.g. a healthier pizza · something sweet but low sugar · I have eggs, spinach and rice" style="min-height:70px"></textarea>
      <button class="btn block" id="recipeBtn" style="margin-top:10px">Create recipe 👩‍🍳</button>
    </div>
    <div class="card">
      <h3>📸 Get the recipe from a photo</h3>
      <p class="muted" style="margin-bottom:8px">Saw something yummy? Send a picture and I'll tell you how to make it.</p>
      <label class="drop" for="rpFile" style="padding:14px;display:block">${ui.rpImg ? `<img src="${ui.rpImg}" alt="" style="max-height:180px;border-radius:14px">` : `<div style="font-size:2rem">📷</div><b>Take or choose a photo</b>`}
        <input type="file" id="rpFile" accept="image/*" capture="environment" class="sr"></label>
      <textarea class="input" id="rpDesc" placeholder="Tell me about it (optional) — e.g. a chocolate cake from my grandma's bakery, it had a gooey middle" style="min-height:64px;margin-top:10px">${esc(ui.rpDesc || "")}</textarea>
      <label class="check" style="margin:10px 0"><input type="checkbox" id="rpHealthy" ${ui.rpHealthy === false ? "" : "checked"}> Make it a healthier version for me</label>
      <button class="btn block" id="rpBtn" ${ui.rpImg ? "" : "disabled"}>Tell me the recipe 👩‍🍳</button>
    </div>
    <div class="chips" style="margin-bottom:12px">${meals.map(([m, l]) => `<button class="chip sm ${ui.recipeMeal === m ? "on" : ""}" data-meal="${m}">${l}</button>`).join("")}
      <button class="chip sm ${ui.fitsMe ? "on" : ""}" id="fitsMe">✓ Fits my diet</button></div>
    ${list.length ? `<div class="rgrid">${list.map((r) => {
      const fits = r.time <= maxTime + 10, g = healthScore({ n: r.n, tags: [] }).grade;
      return `<div class="rcard" data-act="recipe" data-id="${r.id}" role="button" tabindex="0">${recipeArt(r, { size: "card", photo: recipePhoto(r) })}
        <div class="info"><div class="row" style="align-items:flex-start"><b style="flex:1">${esc(r.name)}</b><div class="grade ${g}" style="width:24px;height:24px;font-size:.75rem">${g}</div></div>
        <small class="muted">⏱ ${r.time} min${fits ? "" : " ⚠️"} · ${D.settings.gentle ? "" : `${Math.round(r.n.kcal)} kcal · `}${fmt(r.n.sugar)} g sugar${r.ai ? " · ✨ yours" : ""}</small></div></div>`;
    }).join("")}</div>` : `<div class="card"><div class="empty"><div class="big">🥄</div>No recipes match — try the AI chef!</div></div>`}`;
  $$("[data-meal]").forEach((b) => (b.onclick = () => { ui.recipeMeal = b.dataset.meal; foodRecipes(); }));
  $("#fitsMe").onclick = () => { ui.fitsMe = !ui.fitsMe; foodRecipes(); };
  // Recipes without a photo yet: look up a real one on Wikipedia (once per visit)
  list.filter((r) => !recipePhoto(r) && !r.wikiTried && (r.photoSearch || r.ai)).slice(0, 4).forEach((r) => {
    r.wikiTried = true;
    findRealPhoto(r, r.photoSearch).then(() => { if (r.wiki && currentRoute() === "food" && ui.foodTab === "recipes" && !document.querySelector(".modal")) foodRecipes(); });
  });
  $("#rpFile").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { ui.rpImg = await resizeImage(f, 768); ui.rpDesc = $("#rpDesc").value; foodRecipes(); } catch (err) { toast(err.message); }
  };
  $("#rpDesc").oninput = (e) => (ui.rpDesc = e.target.value);
  $("#rpHealthy").onchange = (e) => (ui.rpHealthy = e.target.checked);
  $("#rpBtn").onclick = (e) => recipeFromPhoto(ui.rpImg, $("#rpDesc").value.trim(), $("#rpHealthy").checked, e.target);
  $("#recipeBtn").onclick = async (e) => {
    const req = $("#recipeReq").value.trim() || "a healthy meal I'd love, based on my favourite foods";
    if (!ai.ready()) return connectAiPrompt();
    e.target.disabled = true; e.target.innerHTML = `Cooking up ideas… 🍳`;
    try {
      const r = await ai.makeRecipe(D.settings, req, profileSummary(D));
      const recipe = { id: "ai" + uid(), photoSearch: r.photoSearch, name: r.name, emoji: r.emoji || "🍽️", time: +r.time || 20, serves: +r.serves || 1, meal: r.meal || "dinner", tags: [], ingredients: r.ingredients || [], steps: r.steps || [], n: normN(r.n), why: r.why, ai: true };
      openRecipe(recipe, true);
      findRealPhoto(recipe, r.photoSearch);
    } catch (err) { aiError(err); }
    e.target.disabled = false; e.target.textContent = "Create recipe 👩‍🍳";
  };
}

function openRecipe(r, unsaved = false) {
  if (!r) return;
  const saved = D.savedRecipes.some((x) => x.id === r.id);
  const asFood = { id: r.id, name: r.name, emoji: r.emoji, serving: "1 serving", n: r.n, tags: r.tags };
  const v = verdict(asFood, 1, P(), D.targets, tracked(), dayTotals(getLog(viewDate || todayKey())));
  modal(`
    <div style="position:relative" id="rHero">${recipeArt(r, { photo: recipePhoto(r) })}
      <label class="btn small photo-btn" style="cursor:pointer">📷 ${D.myRecipePhotos?.[r.id] || r.userPhoto ? "Change my photo" : "Add my photo"}<input type="file" id="rPhoto" accept="image/*" capture="environment" class="sr"></label></div>
    <div id="rCredit">${photoCredit(r)}</div>
    <div class="row"><div style="flex:1"><h2 style="margin:0">${r.emoji} ${esc(r.name)}</h2><small class="muted">⏱ ${r.time} min · serves ${r.serves}</small></div></div>
    ${r.why ? `<p class="bubble-say" style="margin-top:12px">${esc(r.why)}</p>` : ""}
    <div class="verdict ${v.key}"><h3>${v.emoji} ${v.title}</h3>${v.reasons.length ? `<ul>${v.reasons.map((x) => `<li>${x.icon} ${esc(x.text)}</li>`).join("")}</ul>` : ""}</div>
    <div class="nutri">${["kcal", "sugar", "carbs", "protein", "fiber", "sodium"].filter((k) => !(D.settings.gentle && k === "kcal")).map((k) => `<div><b>${fmt(r.n[k] || 0)}<small> ${k === "kcal" ? "" : unitOf(k)}</small></b><small>${k === "kcal" ? "Calories" : NUTRIENTS[k].label}</small></div>`).join("")}</div>
    <small class="muted">per serving</small>
    <h3 style="margin-top:14px">🛒 Ingredients</h3><ul>${r.ingredients.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
    <h3>👩‍🍳 Steps</h3><ol class="recipe-steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    <div class="row" style="margin-top:14px">
      ${r.ai ? `<button class="btn ghost" id="saveR">${saved ? "🗑 Remove" : "★ Save"}</button>` : ""}
      <button class="btn block" id="logR">Log a serving ✓</button>
    </div>`, (m, close) => {
    m.querySelector("#rPhoto").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        (D.myRecipePhotos ||= {})[r.id] = await resizeImage(f, 520); save();
        $("#rHero .rart").outerHTML = recipeArt(r, { photo: recipePhoto(r) });
        $("#rCredit").innerHTML = photoCredit(r);
        toast("Looks delicious! 📸");
      } catch (err) { toast(err.message); }
    };
    m.querySelector("#logR").onclick = () => { logEntry(asFood, 1, mealNow(), viewDate || todayKey()); close(); toast("Logged! Enjoy 😋"); route(); };
    m.querySelector("#saveR")?.addEventListener("click", () => {
      if (saved) D.savedRecipes = D.savedRecipes.filter((x) => x.id !== r.id); else D.savedRecipes.unshift(r);
      save(); close(); toast(saved ? "Removed" : "Saved to your recipes ★");
    });
    void unsaved;
  }, () => { if (currentRoute() === "food" && ui.foodTab === "recipes") renderFood(); });
}

function foodMine() {
  const favs = D.favorites.map((id) => allFoods().find((f) => f.id === id)).filter(Boolean);
  const recent = [];
  const seen = new Set();
  Object.keys(D.logs).sort().reverse().slice(0, 14).forEach((k) => D.logs[k].entries.slice().reverse().forEach((e) => {
    if (!seen.has(e.name) && recent.length < 12) { seen.add(e.name); recent.push(e); }
  }));
  $("#foodBody").innerHTML = `
    <div class="card"><div class="card-head"><h3>★ Favourites</h3></div><ul class="list">${favs.map(foodBadge).join("") || `<p class="muted">Tap ☆ on any food to save it here.</p>`}</ul></div>
    <div class="card"><div class="card-head"><h3>🕘 Recently eaten</h3></div><ul class="list">${recent.map((e) => `<li class="item click" data-relog="${e.id}"><div class="em">${e.emoji || "🍽️"}</div><div class="body"><b>${esc(e.name)}</b><small>${esc(e.serving || "")}</small></div><span class="pill">＋ again</span></li>`).join("") || `<p class="muted">Nothing yet.</p>`}</ul></div>
    <div class="card"><div class="card-head"><h3>✏️ Add your own food</h3></div>
      <form id="customForm">
        <div class="grid2"><label class="field"><span>Name</span><input class="input" name="name" required></label><label class="field"><span>Serving</span><input class="input" name="serving" placeholder="1 bowl" required></label></div>
        <div class="grid2">${["kcal:Calories", "sugar:Sugar (g)", "carbs:Carbs (g)", "fat:Fat (g)", "satFat:Sat fat (g)", "protein:Protein (g)", "fiber:Fiber (g)", "sodium:Sodium (mg)", "caffeine:Caffeine (mg)", "alcohol:Alcohol (g)"].map((s) => { const [k, l] = s.split(":"); return `<label class="field"><span>${l}</span><input class="input" name="${k}" type="number" step="any" min="0" value="0"></label>`; }).join("")}</div>
        <label class="check" style="margin-bottom:12px"><input type="checkbox" name="treat"> It's a treat / junk food</label>
        <button class="btn block">Save food</button>
      </form></div>`;
  $$("[data-relog]").forEach((el) => (el.onclick = () => {
    const e = recent.find((x) => x.id === el.dataset.relog);
    const base = { id: e.foodId || e.id, name: e.name, emoji: e.emoji, serving: e.serving, n: scaled(e.n, 1 / (e.qty || 1)), tags: e.tags || (e.treat ? ["upf"] : []), image: e.image };
    openFood(allFoods().find((f) => f.id === e.foodId) || base);
  }));
  $("#customForm").onsubmit = (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.target);
    const food = { id: "c" + uid(), name: f.get("name"), emoji: "🍽️", serving: f.get("serving"), n: normN(Object.fromEntries(f)), tags: f.get("treat") ? ["upf", "snack"] : ["meal"], custom: true };
    D.customFoods.push(food); D.favorites.push(food.id); save();
    toast("Saved ★"); foodMine();
  };
}

// ---------- SCAN
function renderScan() {
  const s = ui.scanState;
  shell("Scan your food", "Snap a pic — I'll tell you what's in it", `<div id="scanBody"></div>`);
  const body = $("#scanBody");
  if (!s) {
    body.innerHTML = `
      ${!ai.ready() ? aiConnectCard("Photo scanning uses an AI helper to recognise food.") : ""}
      <label class="drop" for="photoIn">
        <div class="big">📸</div><h3>Take or choose a photo</h3>
        <p class="muted" style="margin:0">A meal, a snack, a drink — or a nutrition label / barcode</p>
      </label>
      <input type="file" id="photoIn" accept="image/*" capture="environment" class="sr">
      <button class="btn ghost block" id="scanBarcode" style="margin-top:12px">📦 Scan a barcode instead</button>
      <div class="card soft" style="margin-top:14px">
        <h3>How it works</h3>
        <ol style="margin:0;padding-left:20px"><li>Snap your food (good light helps!)</li><li>Nibble finds each item and estimates sugar, calories &amp; more</li><li>You get a personal "should I eat this?" answer and can log it in one tap</li></ol>
      </div>`;
    warmUpScanner();
    $("#scanBarcode").onclick = () => scanAndOpen();
    $("#photoIn").onchange = (e) => startPhotoScan(e.target.files[0], false);
    return;
  }
  if (s.auto && !s.stage && !s.result) { s.auto = false; analyze(""); return; }
  if (s.stage === "loading") {
    body.innerHTML = `<div class="card center"><img class="preview" src="${s.img}" alt="Your photo"><div class="spinner"></div><p><b>Nib is looking closely…</b></p><p class="muted">Identifying foods and estimating nutrition</p></div>`;
    return;
  }
  if (s.result) return drawScanResult(body, s);
  body.innerHTML = `
    <div class="card"><img class="preview" src="${s.img}" alt="Your photo">
      <label class="field" style="margin-top:12px"><span>Anything I should know? (optional)</span><input class="input" id="scanNote" placeholder="e.g. it's a small portion · the drink is diet"></label>
      <div class="row"><button class="btn ghost" id="retake">Retake</button><button class="btn block lg" id="analyze">Analyze ✨</button></div>
    </div>`;
  $("#retake").onclick = () => { ui.scanState = null; renderScan(); };
  $("#analyze").onclick = () => analyze($("#scanNote").value.trim());
}

async function analyze(note) {
  const s = ui.scanState;
  s.stage = "loading"; renderScan();
  // 1) Is there a barcode in the photo? (works on iPhone and Android)
  let code = null;
  try { code = await readBarcodeFromImage(s.file); } catch { /* no reader: fall through to AI */ }
  if (code) {
    try {
      const f = await barcodeOFF(code);
      if (f) { ui.scanState = null; renderScan(); ui.lastResults = [f]; openFood(f); return; }
    } catch { /* database unreachable: let the AI try */ }
    toast(`Barcode ${code} isn't in the food database — asking the AI instead`, 3500);
  }
  if (!ai.ready()) { s.stage = null; renderScan(); return connectAiPrompt(); }
  try {
    const r = await ai.analyzePhoto(D.settings, s.img, profileSummary(D), note);
    s.result = r; s.stage = null;
  } catch (err) { s.stage = null; aiError(err); }
  if (currentRoute() === "scan") renderScan();
}

function drawScanResult(body, s) {
  const r = s.result;
  if (!r.isFood || !(r.items || []).length) {
    body.innerHTML = `<div class="card center"><img class="preview" src="${s.img}" alt=""><div class="empty"><div class="big">🤔</div><b>I couldn't spot any food here.</b><p>Try a clearer, closer photo.</p></div><button class="btn block" id="again">Try another photo</button></div>`;
    $("#again").onclick = () => { ui.scanState = null; renderScan(); };
    return;
  }
  const items = r.items.map((it) => ({ id: "ai" + uid(), name: it.name, emoji: it.emoji || "🍽️", serving: it.portion || "1 portion", ...(+it.grams > 0 ? { grams: Math.round(+it.grams) } : {}), n: normN(it.n), tags: it.tags || [], source: "ai" }));
  const combined = { id: "scan", name: r.dish || items.map((i) => i.name).join(" + "), emoji: "📸", serving: "as pictured", tags: [...new Set(items.flatMap((i) => i.tags))], n: normN(items.reduce((acc, i) => { for (const k in i.n) acc[k] = (acc[k] || 0) + i.n[k]; return acc; }, {})) };
  const v = verdict(combined, 1, P(), D.targets, tracked(), dayTotals(getLog(viewDate || todayKey())));
  const keys = ["kcal", "sugar", "carbs", "fat", "satFat", "protein", "fiber", "sodium", "caffeine"].filter((k) => !(D.settings.gentle && k === "kcal") && (combined.n[k] || ["kcal", "sugar", "protein"].includes(k)));
  body.innerHTML = `
    <div class="card"><img class="preview" src="${s.img}" alt="">
      <h2 style="margin-top:12px">${esc(combined.name)}</h2>
      <small class="muted">Confidence: ${esc(r.confidence || "medium")} · AI estimate</small>
      <div class="verdict ${v.key}"><h3>${v.emoji} ${v.title}</h3><div>${esc(r.advice || v.text)}</div>
        ${v.reasons.length || v.good.length ? `<ul>${v.reasons.map((x) => `<li>${x.icon} ${esc(x.text)}</li>`).join("")}${v.good.map((g) => `<li>✅ ${esc(g)}</li>`).join("")}</ul>` : ""}</div>
      <div class="nutri">${keys.map((k) => `<div><b>${fmt(combined.n[k] || 0)}<small> ${k === "kcal" ? "" : unitOf(k)}</small></b><small>${k === "kcal" ? "Calories" : NUTRIENTS[k].label}</small></div>`).join("")}</div>
      ${r.swap ? `<p class="bubble-say" style="margin-top:12px">🔄 <b>Swap idea:</b> ${esc(r.swap)}</p>` : ""}
    </div>
    <div class="card"><h3>What I found</h3><ul class="list">${items.map((i, idx) => `<li class="item"><label class="check"><input type="checkbox" data-pick="${idx}" checked></label><div class="em">${i.emoji}</div><div class="body"><b>${esc(i.name)}</b><small>${esc(i.serving)} · ${tracked().filter((k) => k !== "treats").slice(0, 2).map((k) => nTag(k, i.n[k])).join(" · ")}</small></div><button class="btn plain small" data-open="${idx}">Details</button></li>`).join("")}</ul>
      <div class="row" style="margin-top:10px"><select class="input" id="scanMeal" style="width:auto">${MEALS.map(([k, l]) => `<option value="${k}" ${k === mealNow() ? "selected" : ""}>${l}</option>`).join("")}</select><button class="btn block" id="logAll">Log selected ✓</button></div>
      <button class="btn ghost block" id="scanRecipe" style="margin-top:8px">👩‍🍳 Get the recipe for this</button>
      <button class="btn plain block" id="again" style="margin-top:6px">Scan something else</button>
    </div>
    <p class="muted center" style="font-size:.78rem">Estimates from a photo can be off — adjust portions if needed. Not medical advice.</p>`;
  $$("[data-open]").forEach((b) => (b.onclick = () => { ui.lastResults = items; openFood(items[+b.dataset.open]); }));
  $("#scanRecipe").onclick = (e) => recipeFromPhoto(s.img, r.dish || "", true, e.target);
  $("#again").onclick = () => { ui.scanState = null; renderScan(); };
  $("#logAll").onclick = () => {
    const meal = $("#scanMeal").value;
    const picked = $$("[data-pick]").filter((c) => c.checked).map((c) => items[+c.dataset.pick]);
    if (!picked.length) return toast("Pick at least one item");
    picked.forEach((it) => logEntry(it, 1, meal, viewDate || todayKey(), s.thumb ? { image: s.thumb, fromPhoto: true } : {}));
    ui.scanState = null;
    toast(`Logged ${picked.length} item${picked.length > 1 ? "s" : ""} ✨`);
    location.hash = "#/today";
  };
}

// ---------- PLAN (schedule + exercise)
function renderPlan() {
  const tab = ui.planTab;
  shell("Your plan", "Schedule & movement", `
    <div class="tabs"><button class="${tab === "schedule" ? "on" : ""}" data-pt="schedule">🗓️ Schedule</button><button class="${tab === "move" ? "on" : ""}" data-pt="move">🏃 Exercise</button></div>
    <div id="planBody"></div>`);
  $$("[data-pt]").forEach((b) => (b.onclick = () => { ui.planTab = b.dataset.pt; renderPlan(); }));
  (tab === "schedule" ? planSchedule : planMove)();
}

function planSchedule() {
  const day = ui.planDay || dayId();
  const isToday = day === dayId();
  const items = (D.schedule[day] ||= []).slice().sort((a, b) => toMin(a.time) - toMin(b.time));
  const nm = nowMin();
  const nowIdx = isToday ? items.reduce((acc, it, i) => (toMin(it.time) <= nm ? i : acc), -1) : -1;
  $("#planBody").innerHTML = `
    <div class="daypick">${DAYS.map((d) => `<button class="${d === day ? "on" : ""}" data-day="${d}">${d[0].toUpperCase() + d.slice(1, 3)}${d === dayId() ? "•" : ""}</button>`).join("")}</div>
    <div class="card">
      <div class="card-head"><h3>${DAY_NAMES[day]}${isToday ? " · today" : ""}</h3><button class="btn ghost small" id="addBlock">＋ Add</button></div>
      <div class="timeline">${items.map((it, i) => `<div class="tl click ${i === nowIdx ? "now" : ""} ${isToday && i < nowIdx ? "past" : ""}" data-block="${it.id}" style="cursor:pointer"><div class="time">${it.time}</div><div class="dot">${it.emoji}</div><div class="t">${esc(it.title)}</div><span class="muted">›</span></div>`).join("") || `<div class="empty">Empty day. Add something!</div>`}</div>
    </div>
    <div class="card soft">
      <p class="muted" style="margin:0 0 10px">Your schedule was built from your quiz answers. Later on it can sync with other apps too.</p>
      <div class="row wrap"><button class="btn ghost small" id="copyDay">Copy this day to…</button><button class="btn ghost small" id="regen">↻ Rebuild from my answers</button></div>
    </div>`;
  $$("[data-day]").forEach((b) => (b.onclick = () => { ui.planDay = b.dataset.day; planSchedule(); }));
  $$("[data-block]").forEach((el) => (el.onclick = () => editBlock(day, items.find((x) => x.id === el.dataset.block))));
  $("#addBlock").onclick = () => editBlock(day, null);
  $("#regen").onclick = async () => { if (await confirmBox("Rebuild schedule?", "This replaces your whole weekly schedule with a fresh one from your quiz answers.", "Rebuild")) { D.schedule = generateSchedule(P()); save(); planSchedule(); } };
  $("#copyDay").onclick = () => modal(`<h2>Copy ${DAY_NAMES[day]} to…</h2><div class="chips">${DAYS.filter((d) => d !== day).map((d) => `<button class="chip" data-to="${d}">${DAY_NAMES[d]}</button>`).join("")}</div><button class="btn block" id="doCopy" style="margin-top:16px">Copy</button>`, (m, close) => {
    m.querySelectorAll("[data-to]").forEach((c) => (c.onclick = () => c.classList.toggle("on")));
    m.querySelector("#doCopy").onclick = () => {
      m.querySelectorAll("[data-to].on").forEach((c) => (D.schedule[c.dataset.to] = D.schedule[day].map((x) => ({ ...x, id: uid() }))));
      save(); close(); toast("Copied!");
    };
  });
}

function editBlock(day, it) {
  const emojis = ["🌅", "🥣", "🥗", "🍽️", "🍎", "📚", "💼", "💪", "🏃", "🧘", "💧", "💊", "🎮", "👫", "🛁", "🌙", "😴", "⭐"];
  let em = it?.emoji || "⭐";
  modal(`<h2>${it ? "Edit" : "Add"} activity</h2>
    <label class="field"><span>What</span><input class="input" id="bTitle" value="${esc(it?.title || "")}" placeholder="e.g. Piano practice"></label>
    <label class="field"><span>Time</span><input class="input" id="bTime" type="time" value="${it?.time || "12:00"}" style="max-width:160px"></label>
    <div class="chips" id="emojis">${emojis.map((e) => `<button class="chip sm ${e === em ? "on" : ""}" data-e="${e}">${e}</button>`).join("")}</div>
    <div class="row" style="margin-top:16px">${it ? `<button class="btn danger" id="bDel">Delete</button>` : ""}<button class="btn block" id="bSave">Save</button></div>`, (m, close) => {
    m.querySelectorAll("[data-e]").forEach((b) => (b.onclick = () => { em = b.dataset.e; m.querySelectorAll("[data-e]").forEach((x) => x.classList.toggle("on", x === b)); }));
    m.querySelector("#bSave").onclick = () => {
      const title = m.querySelector("#bTitle").value.trim();
      if (!title) return toast("Give it a name");
      const time = m.querySelector("#bTime").value || "12:00";
      if (it) Object.assign(it, { title, time, emoji: em });
      else D.schedule[day].push({ id: uid(), title, time, emoji: em, type: "custom" });
      save(); close(); planSchedule();
    };
    m.querySelector("#bDel")?.addEventListener("click", () => { D.schedule[day] = D.schedule[day].filter((x) => x.id !== it.id); save(); close(); planSchedule(); });
  });
}

function planMove() {
  const p = P(), plan = weeklyPlan(p);
  // minutes this week (Mon..today)
  const now = new Date(), monday = new Date(now); monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  let weekMin = 0; const doneDays = new Set();
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday); d.setDate(monday.getDate() + i);
    const lg = D.logs[dateKey(d)];
    const m = (lg?.exercise || []).reduce((s, x) => s + x.min, 0);
    weekMin += m; if (m) doneDays.add(DAYS[i]);
  }
  const goal = p.age < 18 ? 420 : 150;
  const likes = p.exerciseLikes || [];
  const lib = WORKOUTS.slice().sort((a, b) => (likes.includes(b.type) ? 1 : 0) - (likes.includes(a.type) ? 1 : 0));
  $("#planBody").innerHTML = `
    <div class="card">
      <div class="card-head"><h3>⚡ This week</h3><small><b>${weekMin}</b> / ${goal} min</small></div>
      <div class="bar"><i style="width:${Math.min(100, (weekMin / goal) * 100)}%;background:linear-gradient(90deg,var(--c-mint),var(--c-sky))"></i></div>
      <small class="muted">${p.age < 18 ? "Teens: aim for ~60 min of activity a day." : "Health experts suggest 150+ min of moderate activity a week."}</small>
      <button class="btn block" data-act="logActivity" style="margin-top:12px">＋ Log activity</button>
    </div>
    <div class="card">
      <div class="card-head"><h3>🗓️ Your weekly plan</h3><small>${plan.length} days</small></div>
      <ul class="list">${plan.map(({ day, workout: w }) => `<li class="item click" data-act="workout" data-id="${w.id}"><div class="em">${doneDays.has(day) ? "✅" : w.emoji}</div><div class="body"><b>${DAY_NAMES[day]} — ${esc(w.name)}</b><small>${w.min} min · ${w.level}${day === dayId() ? " · today!" : ""}</small></div><span class="muted">›</span></li>`).join("")}</ul>
      ${p.injuries ? `<p class="muted" style="font-size:.85rem">🩹 Remember to go easy on: ${esc(p.injuries)}. Stop if anything hurts.</p>` : ""}
    </div>
    <div class="card">
      <div class="card-head"><h3>📚 Workout ideas</h3></div>
      <ul class="list">${lib.map((w) => `<li class="item click" data-act="workout" data-id="${w.id}"><div class="em">${w.emoji}</div><div class="body"><b>${esc(w.name)}${likes.includes(w.type) ? " 💗" : ""}</b><small>${w.min} min · ${w.level}</small></div><span class="muted">›</span></li>`).join("")}</ul>
    </div>
    <div class="card soft"><h3>✨ Want a custom plan?</h3><p class="muted">Ask Coach Nib for a workout made just for you.</p><a class="btn ghost" href="#/coach" id="askPlan">Ask the coach →</a></div>`;
  $("#askPlan").onclick = () => { ui.coachPrefill = "Make me a workout for today based on my plan and how I feel."; };
}

function openWorkout(w) {
  if (!w) return;
  const kg = P().weight;
  modal(`<div class="row"><span style="font-size:2.4rem">${w.emoji}</span><div><h2 style="margin:0">${esc(w.name)}</h2><small class="muted">${w.min} min · ${w.level}${D.settings.gentle ? "" : ` · ~${kcalBurned(w.met, w.min, kg)} kcal`}</small></div></div>
    <ol class="recipe-steps" style="margin-top:14px">${w.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
    <p class="muted" style="font-size:.85rem">Warm up first, drink water, and stop if anything hurts. 💛</p>
    <label class="field"><span>Minutes you did</span><input class="input" id="wMin" type="number" value="${w.min}" style="max-width:140px"></label>
    <button class="btn block lg" id="wDone">I did it! 🎉</button>`, (m, close) => {
    m.querySelector("#wDone").onclick = () => {
      const min = +m.querySelector("#wMin").value || w.min;
      getLog(viewDate || todayKey()).exercise.push({ id: uid(), name: w.name, emoji: w.emoji, min, kcal: kcalBurned(w.met, min, kg) });
      save(); close(); toast("Amazing work! 💪"); route();
    };
  });
}

function openActivity() {
  const mets = { walking: 3.5, running: 8, strength: 4.5, yoga: 2.8, dance: 5, cycling: 6.5, swimming: 7, hiit: 8, sports: 7 };
  modal(`<h2>Log activity</h2>
    <label class="field"><span>What did you do?</span><select class="input" id="aType">${EXERCISE_TYPES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select></label>
    <label class="field"><span>Minutes</span><input class="input" id="aMin" type="number" value="30" style="max-width:140px"></label>
    <button class="btn block lg" id="aSave">Save 💪</button>`, (m, close) => {
    m.querySelector("#aSave").onclick = () => {
      const type = m.querySelector("#aType").value, min = +m.querySelector("#aMin").value || 0;
      if (min <= 0) return toast("Add the minutes");
      const lbl = EXERCISE_TYPES.find((x) => x[0] === type)[1];
      getLog(viewDate || todayKey()).exercise.push({ id: uid(), name: lbl.replace(/^\S+\s/, ""), emoji: lbl.split(" ")[0], min, kcal: kcalBurned(mets[type], min, P().weight) });
      save(); close(); toast("Logged! 🎉"); route();
    };
  });
}

// ---------- COACH (AI chat)
function renderCoach() {
  const hasKey = ai.ready();
  const prompts = ["What should I eat for dinner tonight?", "I'm craving sweets 😩 help!", "Make me a 3-day meal plan", "Plan a workout for today", "How am I doing today?", "Healthier version of my favourite food?"];
  shell("Coach Nib", "Your AI health buddy", `
    ${hasKey ? "" : aiConnectCard("Coach Nib needs the AI helper to chat with you.")}
    <div class="chat" id="chat">
      <div class="msg bot">${md(`Hi ${P().nickname || D.name}! I'm Nib 🍓 Ask me anything about food, cravings, recipes, workouts or your day. I know your goals, so my tips are made for **you**.`)}</div>
      ${D.chat.map((m) => `<div class="msg ${m.role === "user" ? "user" : "bot"}">${m.role === "user" ? esc(m.content) : md(m.content)}</div>`).join("")}
      ${ui.chatBusy ? `<div class="msg bot"><div class="spinner" style="width:22px;height:22px;border-width:3px;margin:2px"></div></div>` : ""}
    </div>
    ${D.chat.length ? "" : `<div class="chips" style="margin-bottom:14px">${prompts.map((p) => `<button class="chip sm" data-prompt="${esc(p)}">${esc(p)}</button>`).join("")}</div>`}
    ${D.chat.length ? `<p class="center"><button class="btn plain small" id="clearChat">Clear chat</button></p>` : ""}
    <form class="composer" id="composer"><input class="input" id="chatIn" placeholder="Message Nib…" autocomplete="off" value="${esc(ui.coachPrefill || "")}"><button class="btn" ${ui.chatBusy ? "disabled" : ""}>➤</button></form>
    <div style="height:70px"></div>`);
  ui.coachPrefill = "";
  window.scrollTo(0, document.body.scrollHeight);
  $$("[data-prompt]").forEach((b) => (b.onclick = () => sendChat(b.dataset.prompt)));
  $("#clearChat")?.addEventListener("click", () => { D.chat = []; save(); renderCoach(); });
  $("#composer").onsubmit = (e) => { e.preventDefault(); const v = $("#chatIn").value.trim(); if (v) sendChat(v); };
}

async function sendChat(text) {
  if (ui.chatBusy) return;
  if (!ai.ready()) return connectAiPrompt();
  D.chat.push({ role: "user", content: text });
  ui.chatBusy = true; renderCoach();
  const lg = getLog(), tot = dayTotals(lg);
  const recentNotes = [0, 1, 2].flatMap((i) => { const d = new Date(); d.setDate(d.getDate() - i); return (D.logs[dateKey(d)]?.entries || []).filter((e) => e.note || e.feel).map((e) => `${i ? `${i}d ago` : "today"}: ${e.name} — ${[feelOf(e.feel)?.[2], e.note].filter(Boolean).join(", ")}`); }).slice(-12);
  const today = `Time now: ${new Date().toLocaleString()}. Eaten today: ${lg.entries.map((e) => e.name).join(", ") || "nothing yet"}.
User's comments on recent food: ${recentNotes.join("; ") || "none"}.
Totals: ${tracked().map((k) => `${NUTRIENTS[k].label} ${fmt(tot[k] || 0)}/${fmt(D.targets[k])}${unitOf(k)}`).join(", ")}; protein ${fmt(tot.protein)}g; fiber ${fmt(tot.fiber)}g; water ${waterOf(lg)}/${waterGoal()} ml; exercise ${lg.exercise.reduce((s, x) => s + x.min, 0)} min.
Today's schedule: ${(D.schedule[dayId()] || []).map((s) => `${s.time} ${s.title}`).join("; ")}.`;
  try {
    const reply = await ai.coach(D.settings, D.chat.map(({ role, content }) => ({ role, content })), profileSummary(D), today);
    D.chat.push({ role: "assistant", content: reply || "Hmm, I got lost in thought 🤔 Try asking again?" });
  } catch (err) { D.chat.pop(); aiError(err); }
  D.chat = D.chat.slice(-40);
  ui.chatBusy = false; save();
  if (currentRoute() === "coach") renderCoach();
}

// ---------- AI availability (shared free AI — nothing for people to set up)
function aiConnectCard(why) {
  return `<div class="card soft"><h3>😴 The AI helper is resting</h3><p class="muted" style="margin:0">${why} It'll be back soon — everything else in Nibble works as normal.</p></div>`;
}
function connectAiPrompt() { toast("The AI helper is taking a little break — try again later 🍓", 3500); }
function aiError(err) { toast(err.message, 4000); }

// ---------- ME / settings
function bgPickerHtml(bg) {
  const cur = bg ? (BG_PRESETS.find(([, , v]) => v && v.hue === bg.hue && v.sat === bg.sat)?.[0] || "custom") : "strawberry";
  return `<div class="chips">${BG_PRESETS.map(([k, l, , sw]) => `<button class="chip sm ${cur === k ? "on" : ""}" data-bg="${k}"><span class="swatch" style="background:${sw}"></span>${l}</button>`).join("")}
    <label class="chip sm ${cur === "custom" ? "on" : ""}" style="cursor:pointer"><span class="swatch" style="background:conic-gradient(#ff8fab,#ffd166,#6fd3b0,#7cc4f5,#b39dfa,#ff8fab)"></span>🎨 Any color<input type="color" id="bgPick" value="${bg ? hsToHex(bg.hue, bg.sat) : "#ffd1dc"}" class="sr"></label></div>
  ${bg ? `<div class="tabs" style="margin:10px 0 0">${[[false, "🌸 Soft"], [true, "🌈 Bold"]].map(([v, l]) => `<button class="${!!bg.bold === v ? "on" : ""}" data-bgbold="${v}">${l}</button>`).join("")}</div>
    <label class="check" style="margin-top:10px"><input type="checkbox" id="bgMatch" ${bg.match ? "checked" : ""}> Make buttons match the color</label>` : ""}`;
}

function renderMe() {
  const p = P(), t = D.targets, s = D.settings;
  const lastW = D.weights[D.weights.length - 1];
  const controllable = ["sugar", "kcal", "carbs", "sodium", "satFat", "fat", "caffeine", "alcohol", "treats"];
  shell("Me", esc(store.email()), `
    <section class="card hero">${mascot("happy")}<div><h2 style="margin:0">${esc(p.nickname || D.name)}</h2><small class="muted">${p.age} yrs · ${esc(optLabel("goal", p.goal))}</small>${p.why ? `<p style="margin:6px 0 0;font-style:italic">“${esc(p.why)}”</p>` : ""}</div></section>

    <section class="card">
      <h3>🎨 Look</h3>
      <div class="tabs" style="margin:0">${[["auto", "✨ Auto"], ["light", "☀️ Day"], ["dark", "🌙 Night"]].map(([k, l]) => `<button class="${s.theme === k ? "on" : ""}" data-theme-set="${k}">${l}</button>`).join("")}</div>
      <h4 style="margin:16px 0 8px">Background color</h4>
      ${bgPickerHtml(s.bg || null)}
    </section>

    <section class="card">
      <h3>🎯 What I'm controlling</h3>
      <div class="chips">${controllable.map((k) => `<button class="chip ${D.tracked.includes(k) ? "on" : ""}" data-track="${k}">${NUTRIENTS[k].emoji} ${NUTRIENTS[k].label}</button>`).join("")}</div>
      <hr>
      <h3>📏 My daily limits</h3>
      <div class="grid2">${[...controllable.filter((k) => D.tracked.includes(k)), "protein", "fiber", "waterMl"].filter((k) => !(s.gentle && k === "kcal")).map((k) => `<label class="field"><span>${k === "waterMl" ? "💧 Water (ml)" : `${NUTRIENTS[k].emoji} ${NUTRIENTS[k].label}${unitOf(k) ? ` (${unitOf(k)})` : ""}`}${["protein", "fiber", "waterMl"].includes(k) ? " goal" : ""}</span><input class="input" type="number" min="0" step="any" data-target="${k}" value="${k === "waterMl" ? waterGoal() : t[k]}"></label>`).join("")}</div>
      <button class="btn ghost small" id="resetTargets">↻ Use recommended</button>
      <p class="muted" style="font-size:.8rem;margin-top:8px">Recommended limits are based on your answers and general health guidelines (WHO / dietary guidelines). If your doctor gave you numbers, use theirs.</p>
    </section>

    <a class="card row" href="#/weight" style="text-decoration:none;color:inherit"><span style="font-size:1.6rem">⚖️</span><span style="flex:1"><b>My weight</b><br><small class="muted">${lastW ? `${showWeight(lastW.kg)} · ${niceDate(lastW.date)}` : "Track your weigh-ins and see your trend"}</small></span><span class="muted">›</span></a>

    <section class="card">
      <h3>💗 Gentle mode</h3>
      <label class="check"><input type="checkbox" id="gentle" ${s.gentle ? "checked" : ""}> Hide calorie numbers &amp; focus on positive habits</label>
    </section>

    <section class="card">
      <h3>✨ AI helper</h3>
      <p class="muted" style="margin:0">${ai.ready() ? "✅ On, and free for you — no account or payment needed." : "😴 Resting right now — it'll be back soon."} Nib's photo scans, AI chef and coach use free AI services (Google Gemini, with Groq and OpenRouter as backups). Photos and messages you send to the AI go to these services to get an answer, so please don't send anything private.</p>
    </section>

    <section class="card">
      <h3>👤 Account</h3>
      <div class="stack">
        <a class="btn ghost block" href="#/reminders">🔔 Reminders &amp; app icon</a>
        <a class="btn ghost block" href="#/watch">⌚ Apple Watch, Siri &amp; widgets</a>
        <a class="btn ghost block" href="#/answers">📝 See &amp; change my quiz answers</a>
        <button class="btn ghost block" id="exportBtn">💾 Download a backup</button>
        <button class="btn ghost block" id="pwBtn">🔑 Change password</button>
        <button class="btn block" id="logout">Log out</button>
        <button class="btn danger block" id="delAcc">Delete account</button>
      </div>
      <p class="muted" style="font-size:.8rem;margin-top:10px">☁️ Your account works on all your devices — just log in. 🔒 Your data is encrypted (AES-256) with your password before it's saved online, so only you can read it.</p>
    </section>

    <p class="muted center" style="font-size:.78rem">Nibble 🍓 · Food data: built-in + <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> · AI: free <a href="https://ai.google.dev" target="_blank" rel="noopener">Gemini</a>, <a href="https://groq.com" target="_blank" rel="noopener">Groq</a> &amp; <a href="https://openrouter.ai" target="_blank" rel="noopener">OpenRouter</a> models<br>Nibble offers general wellness guidance, not medical advice.</p>
  `);

  $$("[data-theme-set]").forEach((b) => (b.onclick = () => { s.theme = b.dataset.themeSet; applyTheme(s.theme); save(); renderMe(); }));
  const keepY = (fn) => { const y = scrollY; fn(); renderMe(); scrollTo(0, y); };
  const nextBg = (extra) => ({ bold: !!s.bg?.bold, match: s.bg ? !!s.bg.match : true, ...extra });
  $$("[data-bg]").forEach((b) => (b.onclick = () => keepY(() => {
    const preset = BG_PRESETS.find(([k]) => k === b.dataset.bg)[2];
    setBg(preset ? nextBg(preset) : null);
  })));
  $("#bgPick")?.addEventListener("input", (e) => { D.settings.bg = nextBg(hexToHs(e.target.value)); applyTheme(); }); // live preview
  $("#bgPick")?.addEventListener("change", (e) => keepY(() => setBg(nextBg(hexToHs(e.target.value)))));
  $$("[data-bgbold]").forEach((b) => (b.onclick = () => keepY(() => setBg({ ...s.bg, bold: b.dataset.bgbold === "true" }))));
  $("#bgMatch")?.addEventListener("change", (e) => keepY(() => setBg({ ...s.bg, match: e.target.checked })));
  $$("[data-track]").forEach((b) => (b.onclick = () => {
    const k = b.dataset.track;
    D.tracked = D.tracked.includes(k) ? D.tracked.filter((x) => x !== k) : [...D.tracked, k];
    save(); renderMe();
  }));
  $$("[data-target]").forEach((i) => (i.onchange = () => {
    const k = i.dataset.target, v = Math.max(0, +i.value || 0);
    if (k === "kcal" && v < 1200) { i.value = D.targets.kcal; return toast("Please keep calories at 1200 or more 💛", 3500); }
    D.targets[k] = v;
    { p.customTargets = { ...(p.customTargets || {}), [k]: v }; if (Math.abs(v - recommendedTargets(p)[k]) < 0.01) delete p.customTargets[k]; }
    save(); toast("Updated");
  }));
  $("#resetTargets").onclick = () => { delete p.customTargets; D.targets = computeTargets(p); save(); renderMe(); toast("Back to recommended"); };
  $("#gentle").onchange = (e) => { s.gentle = e.target.checked; save(); };
  $("#exportBtn").onclick = async () => {
    const blob = new Blob([await store.exportBackup()], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `nibble-backup-${todayKey()}.json`; a.click();
    toast("Backup downloaded (still encrypted 🔒)");
  };
  $("#pwBtn").onclick = () => modal(`<h2>Change password</h2>
    <label class="field"><span>Current password</span><input class="input" type="password" id="pw0"></label>
    <label class="field"><span>New password</span><input class="input" type="password" id="pw1" minlength="8"></label>
    <button class="btn block" id="pwSave">Change</button>`, (m, close) => {
    m.querySelector("#pwSave").onclick = async () => {
      try { await store.changePassword(m.querySelector("#pw0").value, m.querySelector("#pw1").value); close(); toast("Password changed 🔑"); }
      catch (e) { toast(e.message); }
    };
  });
  $("#logout").onclick = async (e) => {
    e.target.disabled = true; e.target.textContent = "Saving…";
    clearInterval(reminderTimer); navigator.clearAppBadge?.().catch(() => {});
    await pushOff().catch(() => {});
    await store.logOut(); D = null; viewDate = null; location.hash = ""; renderAuth("login");
  };
  $("#delAcc").onclick = async () => {
    if (await confirmBox("Delete your account?", "This permanently erases your account and everything you logged, on every device.", "Delete forever", true)) {
      try { await store.deleteAccount(); D = null; location.hash = ""; renderAuth("signup"); }
      catch (err) { toast(err.message || "Couldn't delete right now — check your internet.", 3500); }
    }
  };
}

// ---------- WEIGHT: weigh-ins, trend chart, goal
const niceDate = (k) => keyToDate(k).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const sortedWeights = () => [...(D.weights || [])].sort((a, b) => a.date.localeCompare(b.date));
const kgIn = (v) => (imperial() ? Math.round((v / 2.20462) * 10) / 10 : Math.round(v * 10) / 10);
const wNum = (kg) => (imperial() ? Math.round(kg * 2.20462 * 10) / 10 : Math.round(kg * 10) / 10);
const wUnit = () => (imperial() ? "lb" : "kg");
const showWeightOn = () => !D.settings.gentle && !D.settings.hideWeight;

function saveWeight(kg, date = todayKey()) {
  D.weights = (D.weights || []).filter((w) => w.date !== date);
  D.weights.push({ date, kg });
  const latest = sortedWeights().at(-1);
  P().weight = latest.kg; D.targets.protein = computeTargets(P()).protein;
  save();
}

function weightCard() {
  if (!showWeightOn()) return "";
  const ws = sortedWeights(), last = ws.at(-1);
  const today = last?.date === todayKey();
  const days = last ? Math.round((keyToDate(todayKey()) - keyToDate(last.date)) / 86400000) : null;
  return `<a class="card row" href="#/weight" style="text-decoration:none;color:inherit"><span style="font-size:1.6rem">⚖️</span>
    <span style="flex:1"><b>${today ? `Weighed in: ${showWeight(last.kg)} ✓` : last ? `Last weigh-in: ${showWeight(last.kg)}` : "Track your weight"}</b><br>
    <small class="muted">${today ? "See your trend" : last ? `${days === 1 ? "yesterday" : `${days} days ago`} · tap to weigh in` : "Tap to add your first weigh-in"}</small></span><span class="muted">›</span></a>`;
}

function weightChart(ws, goal) {
  if (ws.length < 2) return `<p class="muted center" style="margin:18px 0">${ws.length ? "Add another weigh-in to see your trend line 📈" : "Your chart shows up after your first weigh-ins 📈"}</p>`;
  const W = 320, H = 150, L = 34, R = 8, T = 10, B = 22;
  const t0 = keyToDate(ws[0].date).getTime(), t1 = keyToDate(ws.at(-1).date).getTime(), tspan = t1 - t0 || 1;
  const vals = ws.map((w) => wNum(w.kg)).concat(goal ? [wNum(goal)] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad_ = Math.max(0.5, (hi - lo) * 0.12); lo -= pad_; hi += pad_;
  const x = (k) => L + ((keyToDate(k).getTime() - t0) / tspan) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const pts = ws.map((w) => `${x(w.date).toFixed(1)},${y(wNum(w.kg)).toFixed(1)}`);
  const grid = [lo + (hi - lo) * 0.15, (lo + hi) / 2, hi - (hi - lo) * 0.15].map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end" font-size="9" fill="var(--muted)">${Math.round(v)}</text>`).join("");
  const goalLine = goal ? `<line x1="${L}" x2="${W - R}" y1="${y(wNum(goal))}" y2="${y(wNum(goal))}" stroke="var(--c-mint)" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${W - R}" y="${y(wNum(goal)) - 4}" text-anchor="end" font-size="9" fill="var(--c-mint)">goal</text>` : "";
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="Weight chart">
    ${grid}${goalLine}
    <polyline points="${pts.join(" ")}" fill="none" stroke="var(--primary)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
    ${pts.map((p_) => `<circle cx="${p_.split(",")[0]}" cy="${p_.split(",")[1]}" r="${ws.length > 40 ? 1.5 : 3}" fill="var(--primary)"/>`).join("")}
    <text x="${L}" y="${H - 6}" font-size="9" fill="var(--muted)">${niceDate(ws[0].date)}</text>
    <text x="${W - R}" y="${H - 6}" font-size="9" text-anchor="end" fill="var(--muted)">${niceDate(ws.at(-1).date)}</text>
  </svg>`;
}

function renderWeight() {
  const all = sortedWeights(), p = P(), goal = p.goalWeight || null;
  const range = ui.wRange || "3m";
  const cut = { "1m": 31, "3m": 92, "1y": 366 }[range];
  const ws = cut ? all.filter((w) => keyToDate(todayKey()) - keyToDate(w.date) <= cut * 86400000) : all;
  const last = all.at(-1), first = all[0];
  const diff = last && first && all.length > 1 ? wNum(last.kg) - wNum(first.kg) : null;
  const toGoal = last && goal ? wNum(goal) - wNum(last.kg) : null;
  const sign = (v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v * 10) / 10)} ${wUnit()}`;
  shell("My weight", "Weigh-ins & trend", `
    <section class="card">
      <div class="row" style="align-items:flex-end;gap:14px">
        <div style="flex:1"><small class="muted">${last ? `Latest · ${niceDate(last.date)}` : "No weigh-ins yet"}</small>
          <div style="font-size:2.2rem;font-weight:800;line-height:1.1">${last ? `${wNum(last.kg)} <small style="font-size:1rem">${wUnit()}</small>` : "—"}</div></div>
        ${diff != null ? `<div class="center"><small class="muted">since ${niceDate(first.date)}</small><div class="pill">${sign(diff)}</div></div>` : ""}
      </div>
      ${goal && last ? `<p style="margin:10px 0 0">🎯 Goal: <b>${showWeight(goal)}</b> · ${Math.abs(toGoal) < 0.3 ? "you're there! 🎉" : `${Math.abs(Math.round(toGoal * 10) / 10)} ${wUnit()} to go`}</p>` : ""}
    </section>

    <section class="card">
      <h3>➕ Weigh in</h3>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <input class="input" id="wIn" type="number" inputmode="decimal" step="0.1" min="20" max="700" placeholder="${wUnit()}" value="${last ? wNum(last.kg) : ""}" style="flex:1;min-width:90px">
        <input class="input" id="wDate" type="date" value="${todayKey()}" max="${todayKey()}" style="flex:1;min-width:130px">
        <button class="btn" id="wSave">Save</button>
      </div>
      <small class="muted">Tip: weigh yourself at the same time each time — e.g. in the morning after the bathroom, before breakfast.</small>
    </section>

    <section class="card">
      <div class="card-head"><h3>📈 Trend</h3>
        <div class="chips" style="margin:0">${[["1m", "1M"], ["3m", "3M"], ["1y", "1Y"], ["all", "All"]].map(([k, l]) => `<button class="chip sm ${range === k ? "on" : ""}" data-wr="${k}">${l}</button>`).join("")}</div></div>
      ${weightChart(ws, goal)}
    </section>

    <section class="card soft"><h3>💛 Good to know</h3><p class="muted" style="margin:0">Your weight naturally goes up and down by 1–2 ${imperial() ? "lb or more" : "kg"} from day to day (water, food, sleep, time of day). Look at the trend over weeks, not one number. Growing bodies change too — how you feel and what you can do matter more than the scale.</p></section>

    <section class="card">
      <h3>🔔 Weigh-in reminder</h3>
      <label class="check"><input type="checkbox" id="wRem" ${D.reminders?.weigh?.on ? "checked" : ""}> Remind me once a week</label>
      ${D.reminders?.weigh?.on ? `<div class="row" style="margin-top:8px;gap:8px"><select class="input" id="wRemDay" style="width:auto">${DAYS.map((d) => `<option value="${d}" ${D.reminders.weigh.day === d ? "selected" : ""}>${DAY_NAMES[d]}</option>`).join("")}</select><input class="input" type="time" id="wRemTime" value="${D.reminders.weigh.time}" style="max-width:140px"></div>` : ""}
      <label class="check" style="margin-top:10px"><input type="checkbox" id="wHide" ${D.settings.hideWeight ? "checked" : ""}> Don't show my weight on the Today screen</label>
      ${D.settings.gentle ? `<small class="muted">Gentle mode is on, so your weight stays off the Today screen.</small>` : ""}
    </section>

    ${all.length ? `<section class="card"><h3>🗒️ History</h3><ul class="list">${[...all].reverse().map((w, i, arr) => {
      const prev = arr[i + 1];
      return `<li class="item"><div class="em">⚖️</div><div class="body"><b>${showWeight(w.kg)}</b><small>${keyToDate(w.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}${prev ? ` · ${sign(wNum(w.kg) - wNum(prev.kg))}` : ""}</small></div><button class="btn plain small" data-wdel="${w.date}" aria-label="Remove">✕</button></li>`;
    }).join("")}</ul></section>` : ""}
    <p class="center"><a class="btn plain small" href="#/me">← Back to Me</a></p>`);

  $("#wSave").onclick = () => {
    const v = parseFloat(String($("#wIn").value).replace(",", "."));
    const date = $("#wDate").value || todayKey();
    const kg = kgIn(v);
    if (!v || kg < 20 || kg > 320) return toast("Please enter a real weight");
    if (date > todayKey()) return toast("That date is in the future");
    saveWeight(kg, date); toast("Saved ⚖️"); renderWeight();
  };
  $$("[data-wr]").forEach((b) => (b.onclick = () => { ui.wRange = b.dataset.wr; renderWeight(); }));
  $$("[data-wdel]").forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox("Remove this weigh-in?", `${niceDate(b.dataset.wdel)} will be removed from your history.`, "Remove", true))) return;
    D.weights = D.weights.filter((w) => w.date !== b.dataset.wdel);
    const latest = sortedWeights().at(-1); if (latest) P().weight = latest.kg;
    save(); renderWeight();
  }));
  const rem = () => (D.reminders.weigh ||= { on: false, day: "mon", time: "07:30" });
  $("#wRem").onchange = (e) => { rem().on = e.target.checked; save(); renderWeight(); };
  $("#wRemDay")?.addEventListener("change", (e) => { rem().day = e.target.value; save(); });
  $("#wRemTime")?.addEventListener("change", (e) => { rem().time = e.target.value || "07:30"; save(); });
  $("#wHide").onchange = (e) => { D.settings.hideWeight = e.target.checked; save(); };
}

// ---------- My quiz answers (change any one answer)
const SCHEDULE_IDS = ["wake", "bed", "busyStart", "busyEnd", "busyDays", "occupation", "breakfast", "snacks", "exerciseDays", "exerciseTime"];

function fmtAnswer(q, v) {
  if (v == null || v === "" || (Array.isArray(v) && !v.length)) return null;
  if (q.type === "single") return optLabel(q.id, v);
  if (q.type === "multi") return [].concat(v).map((x) => optLabel(q.id, x)).join(", ");
  if (q.type === "height") return imperial() ? `${Math.floor(v / 2.54 / 12)} ft ${Math.round((v / 2.54) % 12)} in` : `${v} cm`;
  if (q.type === "weight") return showWeight(v);
  if (q.type === "scale") return `${v} / 5`;
  if (q.type === "number") return `${v} ${q.unit || ""}`;
  if (q.type === "targets") return Object.entries(v).map(([k, n]) => `${NUTRIENTS[k]?.label || k} ${fmt(n)}${k === "kcal" || k === "treats" ? "" : ` ${unitOf(k)}`}`).join(", ") || null;
  return String(v);
}

function renderAnswers() {
  const p = P();
  const qs = visibleQuestions(p);
  const sections = [...new Set(qs.map((q) => q.section))];
  shell("My answers", "Tap any answer to change it", `
    <div class="card soft"><p style="margin:0">Changed something? Update it here — your limits, plan and tips will adjust to match. 💛</p></div>
    ${sections.map((sec) => `<section class="card"><h3>${esc(sec)}</h3>
      ${qs.filter((q) => q.section === sec).map((q) => {
        const val = fmtAnswer(q, p[q.id]);
        return `<div class="ans" data-edit="${q.id}"><div class="q"><b>${esc(q.q)}</b><small class="${val ? "v" : "muted"}">${val ? esc(val) : "Not answered"}</small></div><span class="muted">✏️</span></div>`;
      }).join("")}</section>`).join("")}
    <button class="btn ghost block" id="retake">Retake the whole quiz</button>
    <p class="center"><a class="btn plain small" href="#/me">← Back to Me</a></p>`);
  $$("[data-edit]").forEach((el) => (el.onclick = () => {
    const a = structuredClone(P());
    a.units ||= D.settings.units || "metric";
    quiz = { a, single: el.dataset.edit, edit: true, i: visibleQuestions(a).findIndex((q) => q.id === el.dataset.edit) };
    document.body.classList.remove("has-nav");
    renderQuestion();
  }));
  $("#retake").onclick = () => renderQuizIntro(true);
}

async function finishSingle() {
  const id = quiz.single, p = quiz.a;
  quiz = null;
  D.profile = p;
  if (id === "nickname") D.name = p.nickname || D.name;
  if (id === "units") D.settings.units = p.units;
  if (id === "edHistory") D.settings.gentle = p.edHistory === "yes";
  D.targets = computeTargets(p);
  if (["control", "conditions"].includes(id)) D.tracked = defaultTracked(p);
  save();
  location.hash = "#/answers";
  route();
  toast("Saved! Your limits were updated ✨");
  if (SCHEDULE_IDS.includes(id) && await confirmBox("Update your schedule too?", "This rebuilds your weekly schedule from your answers (your own edits to the schedule will be replaced).", "Update schedule")) {
    D.schedule = generateSchedule(p); save(); toast("Schedule updated 🗓️");
  }
}

// ---------- WATER
const GULP = { sip: 10, gulp: 25, big: 40 }; // rough ml per sip / normal gulp / big gulp
const PRESETS = [
  ["glass", "Glass", 250, "🥛"], ["mug", "Mug / cup", 350, "☕"], ["small", "Small bottle", 330, "🧴"], ["bottle", "Water bottle", 500, "🍶"],
  ["big", "Big bottle", 750, "🍶"], ["liter", "1 L bottle", 1000, "🧴"], ["stanley40", "Stanley 40 oz", 1180, "🥤"], ["stanley30", "Stanley 30 oz", 887, "🥤"],
  ["hydro32", "Hydro Flask 32 oz", 946, "🧊"], ["owala24", "Owala 24 oz", 710, "🫗"],
];
const allContainers = () => [...(D.bottles || []).map((b) => ({ ...b, mine: true })), ...PRESETS.map(([id, name, ml, emoji]) => ({ id, name, ml, emoji }))];
const bottleIcon = (b) => (b.photo ? `<img src="${esc(b.photo)}" alt="">` : b.emoji || "🥤");

function addDrink(ml, label, emoji = "💧", key = viewDate || todayKey()) {
  if (!(ml > 0)) return;
  const lg = getLog(key);
  (lg.drinks ||= []).push({ id: uid(), ml: Math.round(ml), label, emoji, time: Date.now() });
  save();
  const goal = waterGoal(), now = waterOf(lg);
  updateBadge();
  toast(now >= goal && now - ml < goal ? "🎉 Water goal reached! Amazing!" : `💧 +${mlLabel(ml)} · ${mlLabel(now)} today`);
}

function waterCard(lg) {
  const have = waterOf(lg), goal = waterGoal(), pct = Math.min(100, (have / goal) * 100);
  const mine = D.bottles || [];
  return `<section class="card">
    <div class="card-head"><h3>💧 Water</h3><button class="btn ghost small" data-act="water">＋ Log water</button></div>
    <div class="water-top">
      <div class="jug" aria-hidden="true"><i style="height:${pct}%"></i></div>
      <div style="flex:1"><b style="font-size:1.5rem">${mlLabel(have)}</b><small class="muted"> / ${mlLabel(goal)}</small>
        <div class="bar" style="margin:6px 0"><i style="width:${pct}%;background:var(--c-sky)"></i></div>
        <small class="muted">${have >= goal ? "Goal reached — you're glowing! ✨" : `${mlLabel(goal - have)} to go`}</small></div>
    </div>
    <div class="bottle-chips" style="margin-top:12px">
      <button class="bchip" data-act="quickWater" data-ml="250" data-label="Glass of water"><span class="bi">🥛</span>+ Glass</button>
      ${mine.map((b) => `<button class="bchip" data-act="water" data-bottle="${b.id}"><span class="bi">${bottleIcon(b)}</span>${esc(b.name)}</button>`).join("")}
      <button class="bchip" data-act="water" data-bottle="new"><span class="bi">＋</span>My bottle</button>
    </div>
    ${(lg.drinks || []).length ? `<ul class="list">${lg.drinks.slice().reverse().map((d) => `<li class="item"><div class="em">${d.emoji || "💧"}</div><div class="body"><b>${mlLabel(d.ml)}</b><small>${esc(d.label || "Water")} · ${new Date(d.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div><button class="btn plain small" data-act="delDrink" data-id="${d.id}" aria-label="Remove">✕</button></li>`).join("")}</ul>` : ""}
  </section>`;
}

function openWater(bottleId) {
  if (bottleId === "new") return editBottle(null, (b) => openWater(b.id));
  const st = { bottle: allContainers().find((b) => b.id === bottleId) || null, mode: "gulps", gulps: { sip: 0, gulp: 0, big: 0 }, pct: 50, ml: null, before: null, after: null, wasFull: true, aiNote: "" };
  modal("", (m, close) => {
    const estimate = () => {
      if (st.mode === "gulps") return st.gulps.sip * GULP.sip + st.gulps.gulp * GULP.gulp + st.gulps.big * GULP.big;
      if (st.mode === "amount") return Math.round(((st.bottle?.ml || 500) * st.pct) / 100);
      return st.ml ?? 0;
    };
    const draw = () => {
      const b = st.bottle;
      const est = estimate();
      m.innerHTML = `<div class="grab"></div><h2>💧 How much did you drink?</h2>
        <p class="muted" style="margin-bottom:6px">1. What did you drink from?</p>
        <div class="bottle-chips">${allContainers().map((c) => `<button class="bchip ${b?.id === c.id ? "on" : ""}" data-b="${c.id}"><span class="bi">${bottleIcon(c)}</span>${esc(c.name)} <small class="muted">${mlLabel(c.ml)}</small></button>`).join("")}
          <button class="bchip" data-b="new"><span class="bi">＋</span>Add my bottle</button></div>
        ${b?.mine ? `<button class="btn plain small" id="editB">✏️ Edit ${esc(b.name)}</button>` : ""}
        <p class="muted" style="margin:12px 0 6px">2. How much of it?</p>
        <div class="tabs"><button class="${st.mode === "gulps" ? "on" : ""}" data-mode="gulps">👄 Gulps</button><button class="${st.mode === "amount" ? "on" : ""}" data-mode="amount">📏 Amount</button><button class="${st.mode === "photo" ? "on" : ""}" data-mode="photo">📸 Photo</button></div>
        <div id="wBody">${waterModeBody(st)}</div>
        <div class="estimate"><small class="muted">${st.mode === "photo" && st.ml == null ? "Add a photo to estimate" : "About"}</small><b>${mlLabel(est)}</b>
          ${imperial() ? "" : `<small class="muted">≈ ${ozOf(est)} oz</small>`}${st.aiNote ? `<p style="margin:6px 0 0">${esc(st.aiNote)}</p>` : ""}</div>
        <label class="field"><span>Adjust if you like (${imperial() ? "oz" : "ml"})</span><input class="input" id="wFinal" type="number" min="0" value="${imperial() ? ozOf(est) : est}"></label>
        <button class="btn block lg" id="wLog" ${est > 0 || st.mode !== "photo" ? "" : ""}>Log it 💧</button>
        <p class="muted center" style="font-size:.78rem;margin-top:8px">Estimates: sip ≈ ${GULP.sip} ml, gulp ≈ ${GULP.gulp} ml, big gulp ≈ ${GULP.big} ml.</p>`;
      m.querySelectorAll("[data-b]").forEach((el) => (el.onclick = () => {
        if (el.dataset.b === "new") { close(); return editBottle(null, (nb) => openWater(nb.id)); }
        st.bottle = allContainers().find((c) => c.id === el.dataset.b); st.ml = null; st.aiNote = ""; draw();
      }));
      m.querySelector("#editB")?.addEventListener("click", () => { close(); editBottle(D.bottles.find((x) => x.id === b.id), (nb) => openWater(nb?.id)); });
      m.querySelectorAll("[data-mode]").forEach((el) => (el.onclick = () => { st.mode = el.dataset.mode; draw(); }));
      m.querySelectorAll("[data-g]").forEach((el) => (el.onclick = () => { const [k, d] = el.dataset.g.split(":"); st.gulps[k] = Math.max(0, st.gulps[k] + +d); draw(); }));
      m.querySelectorAll("[data-pct]").forEach((el) => (el.onclick = () => { st.pct = +el.dataset.pct; draw(); }));
      const rng = m.querySelector("#wPct");
      if (rng) rng.oninput = () => { st.pct = +rng.value; m.querySelector("#pctLbl").textContent = `${st.pct}% · ${mlLabel(estimate())}`; m.querySelector(".estimate b").textContent = mlLabel(estimate()); m.querySelector("#wFinal").value = imperial() ? ozOf(estimate()) : estimate(); };
      m.querySelector("#wasFull")?.addEventListener("change", (e) => { st.wasFull = e.target.checked; });
      for (const which of ["before", "after"]) {
        m.querySelector(`#ph_${which}`)?.addEventListener("change", async (e) => {
          const f = e.target.files[0]; if (!f) return;
          try { st[which] = await resizeImage(f, 640); st.ml = null; st.aiNote = ""; draw(); } catch (err) { toast(err.message); }
        });
      }
      m.querySelector("#wEstimate")?.addEventListener("click", async (e) => {
        if (!ai.ready()) { close(); return connectAiPrompt(); }
        e.target.disabled = true; e.target.textContent = "Looking at your bottle… 👀";
        try {
          const r = await ai.estimateWater(D.settings, { after: st.after, before: st.before, bottleMl: b?.ml, bottleName: b?.name, wasFull: !st.before && st.wasFull });
          if (r.isContainer === false) { st.aiNote = "Hmm, I couldn't see a bottle or cup in that photo. Try again closer?"; st.ml = 0; }
          else { st.ml = Math.max(0, Math.round(+r.mlDrunk || 0)); st.aiNote = r.note || `Looks like it went from ${Math.round(r.fillBeforePct)}% to ${Math.round(r.fillNowPct)}% full.`; }
        } catch (err) { aiError(err); }
        draw();
      });
      m.querySelector("#wLog").onclick = () => {
        let ml = +m.querySelector("#wFinal").value || 0;
        if (imperial()) ml = Math.round(ml * 29.57);
        if (ml <= 0) return toast("How much? Add a few gulps 💧");
        addDrink(ml, b ? b.name : "Water", b?.mine ? "🥤" : b?.emoji || "💧");
        close(); if (currentRoute() === "today") renderToday();
      };
    };
    draw();
  });
}

function waterModeBody(st) {
  const b = st.bottle;
  if (st.mode === "gulps") {
    const row = (k, label, emoji) => `<div class="gulp-row"><span style="font-size:1.4rem">${emoji}</span><span class="lbl">${label} <small class="muted">~${GULP[k]} ml</small></span>
      <div class="qty"><button data-g="${k}:-1" aria-label="Less">−</button><b>${st.gulps[k]}</b><button data-g="${k}:1" aria-label="More">＋</button></div></div>`;
    return `<div>${row("sip", "Little sips", "💧")}${row("gulp", "Normal gulps", "👄")}${row("big", "Big gulps", "😮‍💨")}</div>`;
  }
  if (st.mode === "amount") {
    if (!b) return `<p class="muted">Pick what you drank from above ☝️</p>`;
    return `<div class="chips" style="margin-bottom:10px">${[[25, "¼"], [50, "½"], [75, "¾"], [100, "All of it"]].map(([v, l]) => `<button class="chip sm ${st.pct === v ? "on" : ""}" data-pct="${v}">${l}</button>`).join("")}</div>
      <input type="range" id="wPct" min="0" max="100" step="5" value="${st.pct}"><small class="muted" id="pctLbl">${st.pct}% · ${mlLabel(Math.round((b.ml * st.pct) / 100))}</small>`;
  }
  return `<p class="muted" style="margin-top:0">Snap your bottle and the AI estimates how much is gone${b ? "" : " (pick your bottle above for a better guess)"}.</p>
    <div class="grid2">
      ${photoSlot("before", "Before (optional)", st.before)}
      ${photoSlot("after", "Now", st.after)}
    </div>
    ${st.before ? "" : `<label class="check" style="margin:10px 0"><input type="checkbox" id="wasFull" ${st.wasFull ? "checked" : ""}> It was full when I started</label>`}
    <button class="btn ghost block" id="wEstimate" ${st.after ? "" : "disabled"}>✨ Estimate from photo${st.before ? "s" : ""}</button>`;
}
const photoSlot = (id, label, img) => `<label class="drop" style="padding:10px;min-height:120px;display:grid;place-items:center" for="ph_${id}">
  ${img ? `<img src="${img}" alt="" style="max-height:110px;border-radius:12px">` : `<div><div style="font-size:1.8rem">📷</div><b style="font-size:.9rem">${label}</b></div>`}
  <input type="file" id="ph_${id}" accept="image/*" capture="environment" class="sr"></label>`;

function editBottle(b, after) {
  const st = { name: b?.name || "", ml: b?.ml || 500, emoji: b?.emoji || "🥤", photo: b?.photo || null };
  modal("", (m, close) => {
    const draw = () => {
      m.innerHTML = `<div class="grab"></div><h2>${b ? "Edit" : "Add"} my bottle</h2>
        <label class="drop" for="bPhoto" style="padding:14px;margin-bottom:12px;display:block">${st.photo ? `<img src="${st.photo}" alt="" style="max-height:120px;border-radius:12px">` : `<div style="font-size:2rem">📸</div><b>Add a photo of it</b> <small class="muted">(optional)</small>`}
          <input type="file" id="bPhoto" accept="image/*" capture="environment" class="sr"></label>
        <p class="muted" style="margin:0 0 6px">Start from a common one:</p>
        <div class="chips" style="margin-bottom:12px">${PRESETS.slice(2).map(([, n, ml, e]) => `<button class="chip sm" data-pre="${ml}" data-n="${esc(n)}" data-e="${e}">${e} ${esc(n)}</button>`).join("")}</div>
        <label class="field"><span>Name</span><input class="input" id="bName" value="${esc(st.name)}" placeholder="e.g. My pink Stanley"></label>
        <label class="field"><span>How much it holds when full</span><div class="row"><input class="input" id="bSize" type="number" min="50" value="${imperial() ? ozOf(st.ml) : st.ml}" style="max-width:140px"><span class="muted">${imperial() ? "oz" : "ml"}</span></div></label>
        <div class="row" style="margin-top:8px">${b ? `<button class="btn danger" id="bDel">Delete</button>` : ""}<button class="btn block" id="bSave">Save bottle</button></div>`;
      m.querySelector("#bPhoto").onchange = async (e) => { const f = e.target.files[0]; if (!f) return; st.name = m.querySelector("#bName").value; st.photo = await resizeImage(f, 200); draw(); };
      m.querySelectorAll("[data-pre]").forEach((el) => (el.onclick = () => {
        st.ml = +el.dataset.pre; st.emoji = el.dataset.e; st.name = m.querySelector("#bName").value || el.dataset.n; draw();
      }));
      m.querySelector("#bSave").onclick = () => {
        const name = m.querySelector("#bName").value.trim() || "My bottle";
        let ml = +m.querySelector("#bSize").value || 0; if (imperial()) ml = Math.round(ml * 29.57);
        if (ml < 50) return toast("How much does it hold?");
        D.bottles ||= [];
        let saved = b ? D.bottles.find((x) => x.id === b.id) : null;
        if (saved) Object.assign(saved, { name, ml, emoji: st.emoji, photo: st.photo });
        else { saved = { id: "b" + uid(), name, ml, emoji: st.emoji, photo: st.photo }; D.bottles.push(saved); }
        save(); close(); toast("Bottle saved 🥤"); after ? after(saved) : route();
      };
      m.querySelector("#bDel")?.addEventListener("click", () => { D.bottles = D.bottles.filter((x) => x.id !== b.id); save(); close(); route(); });
    };
    draw();
  });
}

// ---------- Recipe photos: REAL photos only
// 1) the user's own photo of the dish, 2) the recipe's curated Wikimedia Commons photo,
// 3) for AI-chef recipes: a real photo of the dish found on Wikipedia. Otherwise the drawn picture.
function recipePhoto(r) {
  return D.myRecipePhotos?.[r.id] || r.userPhoto || r.photo?.src || r.wiki?.src || null;
}
function photoCredit(r) {
  if (D.myRecipePhotos?.[r.id] || r.userPhoto) return `<small class="muted" style="display:block;margin:-8px 0 10px;font-size:.72rem">📷 Your photo</small>`;
  const c = r.photo || r.wiki;
  if (!c) return "";
  return `<small class="muted" style="display:block;margin:-8px 0 10px;font-size:.72rem">Photo${r.wiki && !r.photo ? " of a similar dish" : ""}: <a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.credit || "Wikimedia")}</a>${c.license ? ` · ${esc(c.license)}` : ""}</small>`;
}

async function findRealPhoto(recipe, hint) {
  const term = (hint || recipe.name).replace(/\b(healthier|healthy|easy|quick|simple|homemade|mini|light|lighter|low[- ]sugar|sugar[- ]free|protein|my|the|best|bites?|style|cups?)\b/gi, " ").replace(/\s+/g, " ").trim();
  if (!term) return;
  try {
    const q = new URLSearchParams({ action: "query", generator: "search", gsrsearch: term, gsrlimit: "6", prop: "pageimages|info", inprop: "url", piprop: "thumbnail", pithumbsize: "640", format: "json", origin: "*" });
    const j = await (await fetch(`https://en.wikipedia.org/w/api.php?${q}`)).json();
    const pages = Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index);
    const hit = pages.find((p) => p.thumbnail && /\.(jpe?g|png)$/i.test(p.thumbnail.source) && !/\.svg/i.test(p.thumbnail.source));
    if (!hit) return;
    recipe.wiki = { src: hit.thumbnail.source, page: hit.fullurl, credit: `Wikipedia · ${hit.title}` };
    if (D.savedRecipes.some((x) => x.id === recipe.id)) save();
    const hero = $("#rHero .rart");
    if (hero && !D.myRecipePhotos?.[recipe.id]) { hero.outerHTML = recipeArt(recipe, { photo: recipePhoto(recipe) }); $("#rCredit").innerHTML = photoCredit(recipe); }
  } catch { /* offline or blocked: keep the drawn picture */ }
}

// Changes made on another device arrived: redraw what's on screen (unless a pop-up or typing is in progress)
window.addEventListener("nibble:remote", () => {
  D = store.data();
  if (D) applyTheme(D.settings.theme);
  if (!D || quiz || document.querySelector(".modal") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  route();
});
// The password was changed on another device: this one has to log in again
window.addEventListener("nibble:relogin", async () => {
  toast("Your password was changed on another device — please log in again 🔑", 4500);
  clearInterval(reminderTimer); D = null; location.hash = ""; renderAuth("login");
});
window.addEventListener("nibble:quota", () => toast("Your phone's storage for Nibble is full — try deleting some photos 📸", 4000));

// ---------- REMINDERS, notifications & app icon badge
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canNotify = () => "Notification" in window;
const appUrl = () => location.origin + location.pathname;

function todaysReminders() {
  const d = dayId();
  return buildReminders(D).filter((r) => r.days.includes(d));
}

function nextReminderCard() {
  if (!D.reminders) return "";
  const list = todaysReminders(), now = nowMin();
  const next = list.find((r) => toMin(r.time) >= now);
  const anyOn = ["water", "meals", "move", "sleep", "log"].some((k) => D.reminders[k].on);
  if (!anyOn) return `<a class="card soft row" href="#/reminders" style="text-decoration:none;color:inherit"><span style="font-size:1.4rem">🔔</span><span style="flex:1"><b>Want daily reminders?</b><br><small class="muted">Water, meals, moving & bedtime nudges</small></span><span class="muted">›</span></a>`;
  if (!next) return "";
  return `<a class="card soft row" href="#/reminders" style="text-decoration:none;color:inherit;padding:12px 16px"><span style="font-size:1.4rem">${next.emoji}</span><span style="flex:1"><small class="muted">Next reminder · ${next.time}</small><br><b>${esc(next.title)}</b></span><span class="muted">🔔</span></a>`;
}

function renderReminders() {
  const r = D.reminders ||= defaultReminders(P());
  const list = buildReminders(D);
  const perm = canNotify() ? Notification.permission : "unsupported";
  const toggle = (k, emoji, label, sub) => `<label class="ans" style="cursor:pointer"><span style="font-size:1.4rem">${emoji}</span><span class="q"><b>${label}</b><small class="muted">${sub}</small></span><input type="checkbox" data-rem="${k}" ${r[k].on ? "checked" : ""} style="width:22px;height:22px;accent-color:var(--primary)"></label>`;
  shell("Reminders", "Gentle nudges through your day", `
    ${isIOS() && !isInstalled() ? `<section class="card" style="background:linear-gradient(135deg,var(--primary-soft),var(--surface))">
      <h3>📲 Put Nibble on your Home Screen</h3>
      <p class="muted" style="margin-bottom:6px">On iPhone, notifications and the app-icon number only work once Nibble is on your Home Screen:</p>
      <ol style="margin:0;padding-left:20px"><li>Tap the <b>Share</b> button <span class="pill">⬆️</span> in Safari</li><li>Choose <b>Add to Home Screen</b></li><li>Open Nibble from the new 🍓 icon</li></ol></section>` : ""}

    <section class="card">
      <h3>🔔 What should I remind you about?</h3>
      ${toggle("water", "💧", "Drink water", "")}
      ${r.water.on ? `<div class="chips" style="margin:4px 0 8px 40px">${[[60, "Every hour"], [90, "Every 1½ h"], [120, "Every 2 h"], [180, "Every 3 h"]].map(([v, l]) => `<button class="chip sm ${r.water.every === v ? "on" : ""}" data-every="${v}">${l}</button>`).join("")}</div>` : ""}
      ${toggle("meals", "🍽️", "Meal times", "From your schedule")}
      ${toggle("move", "💪", "Time to move", "On your workout days")}
      ${toggle("sleep", "🌙", "Wind down for bed", "Before your bedtime")}
      ${toggle("log", "📝", "Evening check-in", "Log anything you missed")}
      ${r.log.on ? `<div class="row" style="margin:4px 0 0 40px"><small class="muted">at</small><input class="input" type="time" id="logTime" value="${r.log.time}" style="max-width:140px;padding:8px 10px"></div>` : ""}
    </section>

    <section class="card">
      <h3>📅 Or put them in your Calendar</h3>
      <p class="muted">Adds your ${list.length} reminders to your phone's Calendar app as repeating alerts. Your phone does the pinging, so it works any time.</p>
      <button class="btn block" id="addCal" ${list.length ? "" : "disabled"}>📅 Add reminders to my calendar</button>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">${isIOS() ? "On iPhone tap <b>Add All</b> when Calendar opens. If nothing happens, open Nibble in Safari and tap again." : "Open the downloaded file and choose your calendar app."} Changed your reminders? Delete the old “Nibble reminders” events and add them again.</p>
    </section>

    <section class="card" id="pushCard">
      <h3>📳 Notifications — even when Nibble is closed</h3>
      ${pushCardBody(perm)}
    </section>

    <section class="card">
      <h3>🍓 Number on the app icon</h3>
      <p class="muted" style="margin-bottom:8px">Your Home Screen icon can show a little number, like a mini widget:</p>
      <div class="chips">${[["water", "💧 Glasses of water left"], ["reminders", "🔔 Reminders left today"], ["off", "Off"]].map(([k, l]) => `<button class="chip sm ${r.badge === k ? "on" : ""}" data-badge="${k}">${l}</button>`).join("")}</div>
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">${"setAppBadge" in navigator ? "Updates whenever you open Nibble." : "Works when Nibble is on your Home Screen with notifications allowed."}</p>
    </section>

    <section class="card">
      <h3>🗓️ Today's reminders</h3>
      ${todaysReminders().map((x) => `<div class="tl ${toMin(x.time) < nowMin() ? "past" : ""}"><div class="time">${x.time}</div><div class="dot">${x.emoji}</div><div class="t">${esc(x.title)}</div></div>`).join("") || `<p class="muted">No reminders turned on.</p>`}
      <small class="muted">Times come from your schedule — change them in Plan.</small>
    </section>

    <a class="card soft row" href="#/watch" style="text-decoration:none;color:inherit"><span style="font-size:1.4rem">⌚</span><span style="flex:1"><b>Apple Watch, Siri &amp; widgets</b><br><small class="muted">Log water or food from your wrist, by voice, or with a Home Screen button</small></span><span class="muted">›</span></a>
    <p class="center"><a class="btn plain small" href="#/me">← Back to Me</a></p>`);

  $$("[data-rem]").forEach((c) => (c.onchange = () => { r[c.dataset.rem].on = c.checked; save(); renderReminders(); }));
  $$("[data-every]").forEach((b) => (b.onclick = () => { r.water.every = +b.dataset.every; save(); renderReminders(); }));
  $("#logTime")?.addEventListener("change", (e) => { r.log.time = e.target.value || "20:30"; save(); });
  $$("[data-badge]").forEach((b) => (b.onclick = () => { r.badge = b.dataset.badge; save(); updateBadge(); renderReminders(); }));
  $("#addCal")?.addEventListener("click", addToCalendar);
  $("#pushOn")?.addEventListener("click", async (e) => {
    e.target.disabled = true; e.target.textContent = "One sec…";
    try { await pushOn(); toast("🔔 Reminders are on — even when Nibble is closed!"); updateBadge(); }
    catch (ex) { toast(ex.message || "Couldn't turn on notifications", 4500); }
    renderReminders();
  });
  $("#pushOff")?.addEventListener("click", async () => { await pushOff().catch(() => {}); toast("Notifications turned off on this device"); renderReminders(); });
  $("#pushTest")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try { const r = await cloud.testPush(); toast(r?.sent ? "📨 Sent! It should pop up in a few seconds" : "Hmm, it didn't go through — try turning notifications off and on again", 4000); }
    catch (ex) { toast(ex.message, 4000); }
    e.target.disabled = false;
  });
  $("#testNote")?.addEventListener("click", () => notify("💧 Water break!", "This is what a Nibble reminder looks like."));
}

function addToCalendar() {
  const ics = remindersIcs(buildReminders(D), appUrl());
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  if (isIOS()) { location.href = url; }
  else { const a = document.createElement("a"); a.href = url; a.download = "nibble-reminders.ics"; document.body.appendChild(a); a.click(); a.remove(); }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast("📅 Opening your calendar…");
}

async function notify(title, body) {
  try {
    const opts = { body, icon: "icons/icon-192.png", badge: "icons/icon-192.png", tag: title, data: { url: appUrl() + "#/today" } };
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch { /* notifications unavailable */ }
}

let reminderTimer = null, ticks = 0;
function startReminderLoop() {
  clearInterval(reminderTimer);
  const tick = () => {
    if (!D || !D.reminders) return;
    const now = nowMin(), today = todayKey();
    let fired;
    try { fired = JSON.parse(localStorage.getItem("nibble.fired") || "{}"); } catch { fired = {}; }
    if (fired.date !== today) fired = { date: today, ids: [] };
    for (const r of todaysReminders()) {
      const t = toMin(r.time);
      if (now < t || now > t + 10 || fired.ids.includes(r.id)) continue;
      fired.ids.push(r.id);
      if (r.kind === "water" && waterOf(getLog()) >= waterGoal()) continue;
      toast(`${r.emoji} ${r.title}`, 4000);
      if (canNotify() && Notification.permission === "granted" && !pushIsOn()) notify(`${r.emoji} ${r.title}`, r.body);
    }
    localStorage.setItem("nibble.fired", JSON.stringify(fired));
    updateBadge();
    syncPush();
    if (++ticks % 4 === 0) takeQuickLogs();
  };
  tick();
  reminderTimer = setInterval(tick, 30000);
}

// ---------- Real notifications (Web Push): Nibble's server sends the reminders at the right times,
// so they arrive even when the app is closed — and show on a paired Apple Watch like any iPhone notification.
const PUSH_KEY = "nibble.push"; // { endpoint, uid, sig } for this device
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && canNotify() && (location.protocol === "https:" || location.hostname === "localhost");
const pushState = () => { try { return JSON.parse(localStorage.getItem(PUSH_KEY) || "null"); } catch { return null; } };
const pushIsOn = () => { const p = pushState(); return !!p && p.uid === cloud.cloudUid() && canNotify() && Notification.permission === "granted"; };
const pushTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
const remindersForServer = () => buildReminders(D).map(({ id, time, kind, emoji, title, body, days }) => ({ id, time, kind, emoji, title, body, days }));
function vapidKey() {
  const b = atob(VAPID_PUBLIC.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((VAPID_PUBLIC.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}
async function swReg() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register("sw.js");
  return navigator.serviceWorker.ready.then(() => reg);
}
function pushCardBody(perm) {
  if (pushIsOn()) return `<p>✅ <b>On for this device.</b> Nibble's server sends your reminders at the right time, even when the app is closed.${isIOS() ? " They also show on your Apple Watch ⌚ (when your iPhone is locked)." : ""}</p>
    <div class="row"><button class="btn ghost small" id="pushTest">Send a test</button><button class="btn plain small" id="pushOff">Turn off</button></div>`;
  if (perm === "denied") return `<p class="muted">Notifications are blocked for Nibble. ${isIOS() ? "Turn them on in iPhone Settings → Notifications → Nibble." : "Allow them in your browser's site settings."}</p>`;
  if (!canPush()) return `<p class="muted">${isIOS() ? (isInstalled() ? "Your iPhone needs iOS 16.4 or newer for this — update in Settings → General → Software Update." : "On iPhone, add Nibble to your Home Screen first (see above), then open it from the 🍓 icon and come back here.") : "This browser can't receive notifications."}</p>`;
  return `<p class="muted">Get your reminders as real notifications — on your phone's lock screen${isIOS() ? " and your Apple Watch ⌚" : ""} — even when Nibble is closed.</p>
    <button class="btn block" id="pushOn">🔔 Turn on notifications</button>`;
}
async function pushOn() {
  if (!canPush()) throw new Error("This device can't receive notifications here.");
  if (!cloud.signedIn()) throw new Error("Please go online and log in again first.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications weren't allowed.");
  const reg = await swReg();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await Promise.race([
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey() }),
    new Promise((_, no) => setTimeout(() => no(new Error("Your phone's notification service didn't answer — check your internet and try again.")), 20000)),
  ]);
  const rem = remindersForServer();
  await cloud.savePushSub(sub.toJSON(), pushTz(), rem);
  localStorage.setItem(PUSH_KEY, JSON.stringify({ endpoint: sub.endpoint, uid: cloud.cloudUid(), sig: JSON.stringify([pushTz(), rem]) }));
}
async function pushOff() {
  const p = pushState();
  localStorage.removeItem(PUSH_KEY);
  if (!p || !("serviceWorker" in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  await cloud.deletePushSub(p.endpoint).catch(() => {});
  await sub?.unsubscribe().catch(() => {});
}
// Keeps the server's copy of your reminder times up to date (times change with your schedule)
let pushSyncing = false;
async function syncPush(force) {
  const p = pushState();
  if (!D || !p || pushSyncing || !navigator.onLine) return;
  if (p.uid !== cloud.cloudUid()) { localStorage.removeItem(PUSH_KEY); return; }
  const rem = remindersForServer(), sig = JSON.stringify([pushTz(), rem]);
  if (!force && sig === p.sig) return;
  pushSyncing = true;
  try {
    const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
    if (!sub) { localStorage.removeItem(PUSH_KEY); return; }
    await cloud.savePushSub(sub.toJSON(), pushTz(), rem);
    localStorage.setItem(PUSH_KEY, JSON.stringify({ ...p, endpoint: sub.endpoint, sig }));
  } catch { /* try again on the next tick */ } finally { pushSyncing = false; }
}

// ---------- Quick logs from Apple Watch / Siri / Home Screen widgets (Shortcuts app)
// The shortcut calls Nibble's server with a personal link; the item waits in an inbox until the
// app opens, then it's moved into the encrypted diary here.
let takingQuick = false;
async function takeQuickLogs() {
  if (!D || takingQuick || !cloud.signedIn() || !navigator.onLine || !D.quickToken) return;
  takingQuick = true;
  try {
    const items = await cloud.takeInbox();
    if (!items.length) return;
    for (const it of items.sort((a, b) => a.id - b.id)) {
      const pl = it.payload || {}, at = pl.at || Date.parse(it.created_at) || Date.now();
      const when = new Date(at), lg = getLog(dateKey(when));
      if (it.kind === "water" && pl.ml > 0) {
        (lg.drinks ||= []).push({ id: uid(), ml: Math.round(pl.ml), label: pl.label || "Quick log", emoji: "⌚", time: at });
      } else if (it.kind === "food" && pl.name) {
        const m = when.getHours() * 60 + when.getMinutes();
        const meal = m < 630 ? "breakfast" : m < 900 ? "lunch" : m < 1050 ? "snack" : m < 1260 ? "dinner" : "snack";
        lg.entries.push({ id: uid(), name: String(pl.name).slice(0, 80), emoji: "🍽️", serving: "⌚ quick log", qty: 1, meal, time: at, n: { kcal: pl.kcal || 0 }, tags: [], quick: true });
      }
    }
    save();
    toast(`⌚ Added ${items.length} quick log${items.length > 1 ? "s" : ""} from your watch / Siri`, 3500);
    if (!document.querySelector(".modal") && !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) route();
  } catch { /* offline: try again later */ } finally { takingQuick = false; }
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") takeQuickLogs(); });

async function sha256Hex(s) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
async function makeQuickToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await cloud.setQuickToken(await sha256Hex(token));
  D.quickToken = token; save();
}
const quickLink = (params) => `${QUICK_URL}?t=${encodeURIComponent(D.quickToken)}&${params}`;

function renderWatch() {
  const has = !!D.quickToken;
  const bottle = (D.bottles || [])[0];
  const links = has ? [
    ["💧", "A glass of water (250 ml)", quickLink("water=250")],
    ...(bottle ? [["🥤", `My ${esc(bottle.name)} (${mlLabel(bottle.ml)})`, quickLink(`water=${Math.round(bottle.ml)}&label=${encodeURIComponent(bottle.name)}`)]] : [["🍶", "A water bottle (500 ml)", quickLink("water=500")]]),
    ["🍽️", "A food (put its name at the end)", quickLink("food=")],
  ] : [];
  const step = (n, html) => `<div class="row" style="align-items:flex-start;gap:10px;margin:8px 0"><span class="pill" style="min-width:26px;justify-content:center">${n}</span><span style="flex:1">${html}</span></div>`;
  shell("Watch, Siri & widgets", "Log from your wrist or your voice", `
    <section class="card hero">${mascot("happy")}<div><h3 style="margin:0">⌚ Nibble on your wrist</h3><p class="muted" style="margin:4px 0 0">Apple Watch can't open websites, so Nibble works with it in two ways:</p></div></section>

    <section class="card">
      <h3>🔔 1. Reminders on your watch</h3>
      <p class="muted" style="margin-bottom:8px">${pushIsOn() ? "✅ Already on! When your iPhone is locked, Nibble's reminders tap you on the wrist." : "Turn on notifications and your reminders show on your Apple Watch automatically (when your iPhone is locked)."}</p>
      ${pushIsOn() ? "" : `<a class="btn ghost block" href="#/reminders">Turn on notifications</a>`}
    </section>

    <section class="card">
      <h3>⚡ 2. Quick log with Shortcuts</h3>
      <p class="muted">Apple's free <b>Shortcuts</b> app can send water or food to Nibble with one tap — from your <b>Apple Watch</b>, by asking <b>Siri</b>, or with a <b>widget</b> on your Home Screen. It lands in your diary next time you open Nibble.</p>
      ${has ? `<p style="margin:8px 0 4px"><b>Your personal links</b> <small class="muted">(keep them private — anyone with one can add to your diary)</small></p>
        ${links.map(([e, l, u], i) => `<div class="card soft" style="padding:10px 12px;margin:8px 0"><div class="row"><span style="font-size:1.3rem">${e}</span><b style="flex:1">${l}</b><button class="btn small" data-copy="${i}">Copy</button></div><input class="input" readonly value="${esc(u)}" style="margin-top:6px;font-size:.75rem;padding:6px 8px" data-link="${i}"></div>`).join("")}
        <div class="row" style="margin-top:6px"><button class="btn ghost small" id="qTest">Try it (adds 250 ml)</button><button class="btn plain small" id="qNew">Make new links</button></div>`
      : `<button class="btn block" id="qMake">✨ Make my quick-log links</button>`}
    </section>

    ${has ? `<section class="card">
      <h3>🛠️ Set it up (2 minutes, on your iPhone)</h3>
      ${step(1, `Tap <b>Copy</b> next to a link above.`)}
      ${step(2, `Open the <b>Shortcuts</b> app → tap <b>+</b> (top right).`)}
      ${step(3, `Search for the action <b>Get Contents of URL</b> and add it. Tap “URL” and <b>paste</b> your link.`)}
      ${step(4, `Add the action <b>Show Result</b> (so you see “💧 Added 250 ml…”).`)}
      ${step(5, `Tap the name at the top → call it something like <b>Nibble water</b>. Tap <b>ⓘ</b> and turn on <b>Show on Apple Watch</b>.`)}
      ${step(6, `Done! Now you can:`)}
      <ul style="margin:0 0 0 36px;padding-left:16px">
        <li>⌚ Open <b>Shortcuts</b> on your Apple Watch and tap it (you can also add it as a watch-face complication)</li>
        <li>🗣️ Say <b>“Hey Siri, Nibble water”</b></li>
        <li>🧩 Long-press your Home Screen → <b>Edit</b> → <b>Add Widget</b> → <b>Shortcuts</b> for a one-tap widget</li>
      </ul>
      <hr>
      <h3>🍽️ Logging food by voice</h3>
      ${step("a", `Make a new shortcut and add <b>Dictate Text</b> first.`)}
      ${step("b", `Add <b>Get Contents of URL</b> with the <b>food</b> link, and right after <code>food=</code> insert the <b>Dictated Text</b> variable.`)}
      ${step("c", `Add <b>Show Result</b>, name it <b>Nibble food</b>, and turn on <b>Show on Apple Watch</b>. Say “Hey Siri, Nibble food” → “banana”.`)}
      <p class="muted" style="font-size:.8rem;margin:8px 0 0">Foods logged this way have no nutrition info yet — tap them in Today to add details. Tip: add <code>&amp;kcal=95</code> to the link to include calories.</p>
    </section>` : ""}

    <section class="card soft"><h3>🧩 Why not a “real” widget?</h3><p class="muted" style="margin:0">Real widgets and watch apps only come with apps from the App Store. Nibble is a web app, so Shortcuts widgets and notifications are the best way to get it on your Home Screen and wrist.</p></section>
    <p class="center"><a class="btn plain small" href="#/me">← Back to Me</a></p>`);

  const make = async (btn) => {
    if (!cloud.signedIn()) return toast("Please go online and log in again first", 3500);
    btn.disabled = true;
    try { await makeQuickToken(); toast("✨ Your links are ready!"); renderWatch(); }
    catch (ex) { btn.disabled = false; toast(ex.message || "Couldn't make the links — check your internet", 4000); }
  };
  $("#qMake")?.addEventListener("click", (e) => make(e.target));
  $("#qNew")?.addEventListener("click", async (e) => {
    if (await confirmBox("Make new links?", "Your old links and the shortcuts that use them will stop working. You'll need to paste the new link into your shortcuts.", "Make new links")) make(e.target);
  });
  $$("[data-copy]").forEach((b) => (b.onclick = async () => {
    const inp = $(`[data-link="${b.dataset.copy}"]`);
    try { await navigator.clipboard.writeText(inp.value); } catch { inp.select(); document.execCommand?.("copy"); }
    b.textContent = "Copied ✓"; setTimeout(() => (b.textContent = "Copy"), 1500);
  }));
  $("#qTest")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      const res = await fetch(links[0][2]);
      toast(await res.text(), 3500);
      if (res.ok) setTimeout(takeQuickLogs, 400);
    } catch { toast("Couldn't reach Nibble's server — check your internet", 3500); }
    e.target.disabled = false;
  });
}

function updateBadge() {
  if (!D || !("setAppBadge" in navigator)) return;
  try {
    const mode = D.reminders?.badge || "off";
    let n = 0;
    if (mode === "water") n = Math.max(0, Math.ceil((waterGoal() - waterOf(D.logs[todayKey()])) / 250));
    if (mode === "reminders") n = todaysReminders().filter((r) => toMin(r.time) >= nowMin()).length;
    (n > 0 ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
  } catch { /* not supported */ }
}

boot().catch((e) => { console.error(e); hideSplash(); });
setTimeout(hideSplash, 8000); // safety net

// ---------- Comments on food
function noteEditor(note, feel) {
  return `<div class="chips" style="margin:10px 0">${FEELS.map(([k, e, l]) => `<button type="button" class="chip sm ${feel === k ? "on" : ""}" data-feel="${k}">${e} ${l}</button>`).join("")}</div>
    <textarea class="input" id="noteIn" placeholder="Write a comment… e.g. ate it with my friends after practice, felt bloated later" style="min-height:70px">${esc(note || "")}</textarea>`;
}
function bindNoteEditor(m, onChange, redraw) {
  const ta = m.querySelector("#noteIn");
  let feel = m.querySelector("[data-feel].on")?.dataset.feel || null;
  ta.oninput = () => onChange(ta.value, feel);
  m.querySelectorAll("[data-feel]").forEach((b) => (b.onclick = () => {
    feel = feel === b.dataset.feel ? null : b.dataset.feel;
    onChange(ta.value, feel);
    if (redraw) redraw(); else m.querySelectorAll("[data-feel]").forEach((x) => x.classList.toggle("on", x.dataset.feel === feel));
  }));
}

function openEntry(id) {
  const key = viewDate || todayKey();
  const e = getLog(key).entries.find((x) => x.id === id);
  if (!e) return;
  let note = e.note || "", feel = e.feel || null, meal = e.meal;
  const keys = ["kcal", "sugar", "carbs", "protein", "fiber", "sodium"].filter((k) => !(D.settings.gentle && k === "kcal"));
  modal(`<div class="row"><div class="em" style="width:52px;height:52px;border-radius:16px;background:var(--surface2);display:grid;place-items:center;font-size:1.7rem;overflow:hidden">${e.image ? `<img src="${esc(e.image)}" alt="" style="width:100%;height:100%;object-fit:cover">` : e.emoji || "🍽️"}</div>
      <div style="flex:1"><h2 style="margin:0">${esc(e.name)}</h2><small class="muted">${e.grams ? `⚖️ ${fmt(e.grams)} ${e.gUnit || "g"}` : `${e.qty !== 1 ? `${fmt(e.qty)} × ` : ""}${esc(e.serving || "")}`} · ${new Date(e.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</small></div></div>
    <div class="nutri" style="margin-top:14px" id="eNutri">${keys.map((k) => `<div><b>${fmt(e.n[k] || 0)}<small> ${k === "kcal" ? "" : unitOf(k)}</small></b><small>${k === "kcal" ? "Calories" : NUTRIENTS[k].label}</small></div>`).join("")}</div>
    ${e.grams ? `<label class="field" style="margin-top:10px"><span>⚖️ How much did it weigh? (${e.gUnit || "g"})</span><input class="input" id="eGrams" type="number" inputmode="decimal" min="1" max="5000" value="${fmt(e.grams)}"></label>` : ""}
    <h3 style="margin-top:16px">📝 Your comment</h3>
    <p class="muted" style="margin:0">How was it? How did you feel after? Notes help you (and Coach Nib) spot patterns.</p>
    <div id="noteWrap">${noteEditor(note, feel)}</div>
    <label class="field" style="margin-top:10px"><span>Meal</span><select class="input" id="eMeal">${MEALS.map(([k, l]) => `<option value="${k}" ${k === meal ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <div class="row"><button class="btn danger" id="eDel">Delete</button><button class="btn block" id="eSave">Save ✓</button></div>`, (m, close) => {
    bindNoteEditor(m, (n, f) => { note = n; feel = f; });
    m.querySelector("#eMeal").onchange = (ev) => (meal = ev.target.value);
    m.querySelector("#eSave").onclick = () => {
      e.note = note.trim() || undefined; e.feel = feel || undefined; e.meal = meal;
      const ng = parseFloat(String(m.querySelector("#eGrams")?.value || "").replace(",", "."));
      if (e.grams && ng > 0 && ng !== e.grams) { const f = ng / e.grams; e.n = scaled(e.n, f); e.qty = Math.round(e.qty * f * 1000) / 1000; e.grams = Math.round(ng); }
      save(); close(); toast(e.note || e.feel ? "Comment saved 📝" : "Saved"); renderToday();
    };
    m.querySelector("#eDel").onclick = () => { const lg = getLog(key); lg.entries = lg.entries.filter((x) => x.id !== id); save(); close(); renderToday(); toast("Removed"); };
  });
}

// ---------- Recipe from a photo
async function recipeFromPhoto(img, desc, healthier, btn) {
  if (!img) return toast("Add a photo first 📷");
  if (!ai.ready()) return connectAiPrompt();
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Reading your photo… 👀"; }
  try {
    const r = await ai.recipeFromPhoto(D.settings, img, desc, profileSummary(D), healthier);
    if (r.isFood === false) toast("Hmm, I couldn't spot food in that photo 🤔", 3000);
    else {
      const recipe = { id: "ai" + uid(), name: r.name || r.dish || "My recipe", emoji: r.emoji || "🍽️", time: +r.time || 30, serves: +r.serves || 2, meal: r.meal || "dinner", tags: [],
        ingredients: r.ingredients || [], steps: r.steps || [], n: normN(r.n), ai: true, userPhoto: img,
        why: [r.why, (r.swaps || []).length ? `Swaps I made: ${r.swaps.join("; ")}` : ""].filter(Boolean).join(" ") };
      openRecipe(recipe, true);
    }
  } catch (err) { aiError(err); }
  if (btn) { btn.disabled = false; btn.textContent = label; }
}
