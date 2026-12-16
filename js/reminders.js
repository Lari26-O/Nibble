// Daily reminders: built from the user's schedule + settings.
// Delivered 3 ways: calendar file (works when the app is closed), notifications while the app runs, and in-app cards.
import { DAYS } from "./health.js";

const toMin = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const toTime = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function defaultReminders(p) {
  const want = p.reminders || ["water", "meals"];
  const none = want.includes("none");
  return {
    water: { on: !none && want.includes("water"), every: 120 },
    meals: { on: !none && want.includes("meals") },
    move: { on: !none && want.includes("move") },
    sleep: { on: !none && want.includes("sleep") },
    log: { on: !none && want.includes("meals"), time: "20:30" },
    badge: "water",
  };
}

// Returns [{ id, time, title, body, emoji, kind, days: [...] }]
export function buildReminders(D) {
  const r = D.reminders, p = D.profile, out = [];
  const wake = toMin(p.wake || "07:00"), bed = toMin(p.bed || "23:00");
  const end = bed > wake ? bed : bed + 1440;
  if (r.water.on) {
    for (let m = wake + 60; m <= end - 60; m += r.water.every) {
      out.push({ id: `water-${m}`, time: toTime(m), kind: "water", emoji: "💧", title: "Water break!", body: "Have a few big gulps and log them in Nibble 💧", days: DAYS });
    }
  }
  const byKey = {};
  for (const d of DAYS) {
    for (const it of D.schedule[d] || []) {
      let rem = null;
      if (r.meals.on && it.type === "meal") rem = { kind: "meal", emoji: it.emoji, title: `${it.title} time`, body: "Enjoy your food — then log it in Nibble 🍓" };
      if (r.move.on && it.type === "workout") rem = { kind: "move", emoji: "💪", title: "Time to move!", body: "Your workout is waiting — even 10 minutes counts 🏃" };
      if (r.sleep.on && it.type === "sleep" && /wind/i.test(it.title)) rem = { kind: "sleep", emoji: "🌙", title: "Wind-down time", body: "Screens off soon — sleep helps cravings too 😴" };
      if (!rem) continue;
      const key = `${rem.kind}-${it.time}-${it.title}`;
      if (byKey[key]) byKey[key].days.push(d);
      else out.push((byKey[key] = { id: key, time: it.time, ...rem, days: [d] }));
    }
  }
  if (r.weigh?.on) out.push({ id: "weigh", time: r.weigh.time || "07:30", kind: "weigh", emoji: "⚖️", title: "Weigh-in day", body: "Step on the scale and log it in Nibble — it's the trend that counts ⚖️", days: [r.weigh.day || "mon"] });
  if (r.log.on) out.push({ id: "log", time: r.log.time, kind: "log", emoji: "📝", title: "How did today go?", body: "Log anything you ate or drank that you missed ✨", days: DAYS });
  return out.sort((a, b) => toMin(a.time) - toMin(b.time));
}

// ---------- calendar (.ics) with alarms
const ICS_DAY = { mon: "MO", tue: "TU", wed: "WE", thu: "TH", fri: "FR", sat: "SA", sun: "SU" };
const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

function fold(line) {
  // RFC 5545: lines longer than 75 octets are folded
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = []; let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (parts.length ? 74 : 75)) { parts.push(cur); cur = ""; }
    cur += ch;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}

export function remindersIcs(list, appUrl) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nibble//Reminders//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Nibble reminders 🍓"];
  for (const r of list) {
    const [h, m] = r.time.split(":").map(Number);
    const endMin = h * 60 + m + 5;
    const all = r.days.length === 7;
    lines.push(
      "BEGIN:VEVENT",
      `UID:nibble-${r.id.replace(/[^a-z0-9-]/gi, "")}-${r.days.join("")}@nibble`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${day}T${pad(h)}${pad(m)}00`,
      `DTEND:${day}T${pad(Math.floor(endMin / 60) % 24)}${pad(endMin % 60)}00`,
      all ? "RRULE:FREQ=DAILY" : `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map((d) => ICS_DAY[d]).join(",")}`,
      `SUMMARY:${icsText(`${r.emoji} ${r.title}`)}`,
      `DESCRIPTION:${icsText(`${r.body}\n${appUrl}`)}`,
      `URL:${appUrl}`,
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(r.title)}`, "TRIGGER:PT0M", "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
