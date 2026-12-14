// Barcode scanning that works on every phone.
// Android/Chrome has a built-in BarcodeDetector; iPhone/Safari doesn't, so we load
// a small open-source reader (ZXing, served from this site) only when it's needed.
import { modal, toast } from "./ui.js";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
let detectorPromise = null;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Couldn't load the barcode reader"));
    document.head.appendChild(s);
  });
}

export function getDetector() {
  if (detectorPromise) return detectorPromise;
  detectorPromise = (async () => {
    try {
      if ("BarcodeDetector" in window) {
        const ok = await window.BarcodeDetector.getSupportedFormats();
        if (FORMATS.some((f) => ok.includes(f))) return new window.BarcodeDetector({ formats: FORMATS.filter((f) => ok.includes(f)) });
      }
    } catch { /* use the fallback below */ }
    if (!window.BarcodeDetectionAPI) await loadScript(new URL("./vendor/barcode-detector.js", import.meta.url).href);
    const api = window.BarcodeDetectionAPI;
    const wasm = new URL("./vendor/zxing_reader.wasm", import.meta.url).href;
    api.prepareZXingModule({ overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? wasm : prefix + path) }, fireImmediately: true });
    return new api.BarcodeDetector({ formats: FORMATS });
  })();
  detectorPromise.catch(() => { detectorPromise = null; });
  return detectorPromise;
}

const clean = (v) => String(v || "").replace(/\D/g, "");

// Read a barcode from a photo (File/Blob). Returns the digits or null.
export async function readBarcodeFromImage(file) {
  const det = await getDetector();
  const bmp = await createImageBitmap(file);
  try {
    let codes = await det.detect(bmp);
    if (!codes.length) {
      // Try again on a smaller copy — helps with huge, slightly blurry phone photos
      const c = document.createElement("canvas"), s = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      codes = await det.detect(c);
    }
    return codes.length ? clean(codes[0].rawValue) : null;
  } finally { bmp.close?.(); }
}

// Live camera scanner in a pop-up. Resolves with the digits, or null if closed.
export function scanBarcodeLive() {
  return new Promise((resolve) => {
    let stream = null, timer = null, done = false, found = null;
    const finish = () => { done = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
    modal(`
      <h2>📦 Scan a barcode</h2>
      <p class="muted" style="margin-top:-4px">Hold the barcode inside the box. It scans by itself.</p>
      <div class="bc-cam"><video id="bcVideo" playsinline muted autoplay></video><div class="bc-box"><i></i></div></div>
      <p class="muted center" id="bcMsg" style="min-height:1.4em;margin:10px 0">Starting camera…</p>
      <label class="btn ghost block" style="text-align:center">📷 Take a photo of the barcode instead<input type="file" accept="image/*" capture="environment" id="bcPhoto" hidden></label>`,
    (m, close) => {
      const video = m.querySelector("#bcVideo"), msg = m.querySelector("#bcMsg");
      const got = (code) => { found = code; if (navigator.vibrate) navigator.vibrate(60); close(); };
      m.querySelector("#bcPhoto").onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        msg.textContent = "Reading the photo…";
        try { const code = await readBarcodeFromImage(f); if (code) return got(code); msg.textContent = "Couldn't read a barcode in that photo — get closer, with good light."; }
        catch (err) { msg.textContent = err.message; }
      };
      (async () => {
        let det;
        try { det = await getDetector(); } catch (err) { msg.textContent = err.message; return; }
        if (!navigator.mediaDevices?.getUserMedia) { msg.textContent = "This browser can't open the camera here — take a photo instead 👇"; return; }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        } catch { msg.textContent = "Camera not allowed — take a photo instead 👇 (or allow the camera in your settings)"; return; }
        if (done) return finish();
        video.srcObject = stream; await video.play().catch(() => {});
        msg.textContent = "Looking for a barcode…";
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
        const tick = async () => {
          if (done) return;
          try {
            if (video.videoWidth) {
              // Scan the middle band of the picture, where the box is
              const w = video.videoWidth, h = video.videoHeight, ch = Math.round(h * 0.6);
              canvas.width = w; canvas.height = ch;
              ctx.drawImage(video, 0, (h - ch) / 2, w, ch, 0, 0, w, ch);
              const codes = await det.detect(canvas);
              const code = codes.length && clean(codes[0].rawValue);
              if (code && code.length >= 6) return got(code);
            }
          } catch { /* keep trying */ }
          timer = setTimeout(tick, 220);
        };
        tick();
      })();
    },
    () => { finish(); resolve(found); });
  });
}

export function warmUpScanner() { getDetector().catch(() => {}); }
export { toast };
