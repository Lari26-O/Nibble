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

// Nib, the mascot: a little round peach with a leaf
export function mascot(mood = "happy", cls = "") {
  const mouths = {
    happy: `<path d="M44 66 Q50 72 56 66" stroke="#5b3b45" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    wow: `<ellipse cx="50" cy="68" rx="4" ry="5" fill="#5b3b45"/>`,
    calm: `<path d="M45 67 Q50 69 55 67" stroke="#5b3b45" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    sleepy: `<path d="M45 68 Q50 70 55 68" stroke="#5b3b45" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  };
  const eyes = mood === "sleepy"
    ? `<path d="M36 56 Q40 59 44 56 M56 56 Q60 59 64 56" stroke="#5b3b45" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : `<circle cx="40" cy="56" r="4.5" fill="#5b3b45"/><circle cx="60" cy="56" r="4.5" fill="#5b3b45"/><circle cx="41.5" cy="54.5" r="1.5" fill="#fff"/><circle cx="61.5" cy="54.5" r="1.5" fill="#fff"/>`;
  return `<svg class="mascot ${cls}" viewBox="0 0 100 100" aria-hidden="true">
    <defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffc2a0"/><stop offset="1" stop-color="#ff8fab"/></linearGradient></defs>
    <path d="M50 22 C 50 14, 56 8, 64 8 C 64 16, 58 22, 50 22 Z" fill="#7fd6a0"/>
    <path d="M50 24 L50 18" stroke="#8a5a44" stroke-width="3" stroke-linecap="round"/>
    <path d="M50 24 C 24 20, 12 44, 16 62 C 20 82, 38 92, 50 90 C 62 92, 80 82, 84 62 C 88 44, 76 20, 50 24 Z" fill="url(#pg)"/>
    <path d="M50 26 C 46 40, 46 52, 50 64" stroke="#ff7a96" stroke-width="2" fill="none" opacity=".35"/>
    <ellipse cx="32" cy="66" rx="6" ry="4" fill="#ff6f8f" opacity=".45"/><ellipse cx="68" cy="66" rx="6" ry="4" fill="#ff6f8f" opacity=".45"/>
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
