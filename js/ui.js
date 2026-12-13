// Small UI helpers
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export function toast(msg, ms = 2200) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

export function modal(html, onMount, onClose) {
  const bg = document.createElement("div");
  bg.className = "modal-bg";
  bg.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  const close = () => { if (!bg.isConnected) return; bg.remove(); document.removeEventListener("keydown", onKey); onClose?.(); };
  const onKey = (e) => e.key === "Escape" && close();
  bg.addEventListener("click", (e) => { if (e.target === bg || e.target.closest("[data-close]")) close(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(bg);
  onMount?.(bg.querySelector(".modal"), close);
  return close;
}

export function confirmBox(title, text, okLabel = "Yes", danger = false) {
  return new Promise((resolve) => {
    let answer = false;
    modal(`<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
      <div class="row" style="margin-top:16px"><button class="btn ghost block" data-close>Cancel</button><button class="btn block ${danger ? "danger" : ""}" data-yes>${esc(okLabel)}</button></div>`,
    (m, close) => { m.querySelector("[data-yes]").onclick = () => { answer = true; close(); }; },
    () => resolve(answer));
  });
}

export function ring(value, target, color, size = 84) {
  const r = 34, c = 2 * Math.PI * r;
  const pct = target > 0 ? Math.min(value / target, 1) : value > 0 ? 1 : 0;
  const over = target >= 0 && value > target;
  return `<svg viewBox="0 0 84 84" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--surface2)" stroke-width="10"/>
    <circle cx="42" cy="42" r="${r}" fill="none" stroke="${over ? "var(--bad)" : color}" stroke-width="10" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" transform="rotate(-90 42 42)" style="transition:stroke-dashoffset .6s"/>
  </svg>`;
}

// Nib, the mascot: a cute little strawberry
export function mascot(mood = "happy", cls = "") {
  const mouths = {
    happy: `<path d="M44 63 Q50 69 56 63" stroke="#4a2a35" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    wow: `<ellipse cx="50" cy="65" rx="4" ry="5" fill="#4a2a35"/>`,
    calm: `<path d="M45 64 Q50 66 55 64" stroke="#4a2a35" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    sleepy: `<path d="M45 65 Q50 67 55 65" stroke="#4a2a35" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  };
  const eyes = mood === "sleepy"
    ? `<path d="M36 53 Q40 56 44 53 M56 53 Q60 56 64 53" stroke="#4a2a35" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<circle cx="40" cy="53" r="4.5" fill="#4a2a35"/><circle cx="60" cy="53" r="4.5" fill="#4a2a35"/><circle cx="41.5" cy="51.5" r="1.6" fill="#fff"/><circle cx="61.5" cy="51.5" r="1.6" fill="#fff"/>`;
  return `<svg class="mascot ${cls}" viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff9db4"/><stop offset="1" stop-color="#ff5f82"/></linearGradient></defs>
    <path d="M50 28 C 31 23, 13 31, 14 49 C 15 67, 33 86, 50 92 C 67 86, 85 67, 86 49 C 87 31, 69 23, 50 28 Z" fill="url(#sg)"/>
    <g fill="#ffe49a"><ellipse cx="27" cy="40" rx="1.8" ry="2.6"/><ellipse cx="73" cy="40" rx="1.8" ry="2.6"/><ellipse cx="22" cy="56" rx="1.8" ry="2.6"/><ellipse cx="78" cy="56" rx="1.8" ry="2.6"/><ellipse cx="33" cy="75" rx="1.8" ry="2.6"/><ellipse cx="67" cy="75" rx="1.8" ry="2.6"/><ellipse cx="50" cy="84" rx="1.8" ry="2.6"/><ellipse cx="40" cy="38" rx="1.6" ry="2.3"/><ellipse cx="60" cy="38" rx="1.6" ry="2.3"/></g>
    <g fill="#5fc98a"><path d="M50 30 C 40 30, 30 26, 26 20 C 36 19, 44 22, 50 28 Z"/><path d="M50 30 C 60 30, 70 26, 74 20 C 64 19, 56 22, 50 28 Z"/><path d="M50 31 C 44 26, 40 19, 42 12 C 48 16, 51 22, 50 31 Z"/><path d="M50 31 C 56 26, 60 19, 58 12 C 52 16, 49 22, 50 31 Z"/></g>
    <path d="M50 22 C 50 16, 52 11, 56 8" stroke="#3fa86c" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <ellipse cx="32" cy="64" rx="6" ry="3.6" fill="#ff3f6e" opacity=".35"/><ellipse cx="68" cy="64" rx="6" ry="3.6" fill="#ff3f6e" opacity=".35"/>
    ${eyes}${mouths[mood] || mouths.happy}
  </svg>`;
}

// Tiny safe markdown (bold, italics, lists, line breaks) for AI replies
export function md(text) {
  const lines = esc(text).split(/\n/);
  let out = "", list = null;
  for (let line of lines) {
    const ul = line.match(/^\s*[-*•]\s+(.*)/), ol = line.match(/^\s*\d+[.)]\s+(.*)/);
    const type = ul ? "ul" : ol ? "ol" : null;
    if (list && type !== list) { out += `</${list}>`; list = null; }
    if (type && !list) { out += `<${type}>`; list = type; }
    line = (ul || ol) ? (ul || ol)[1] : line;
    line = line.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|\W)\*(.+?)\*(?=\W|$)/g, "$1<i>$2</i>").replace(/^#{1,4}\s*(.*)/, "<b>$1</b>");
    out += type ? `<li>${line}</li>` : line.trim() ? `<p>${line}</p>` : "";
  }
  if (list) out += `</${list}>`;
  return out;
}

export function resizeImage(file, max = 896) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => reject(new Error("Couldn't read that image."));
    img.src = URL.createObjectURL(file);
  });
}
