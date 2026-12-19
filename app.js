/* TVA Identity Generator — vanilla JS + Canvas.
   All geometry below is in ORIGINAL TEMPLATE PIXELS (3030 x 4800).
   The uploaded PNGs are drawn untouched; only the designated areas are overlaid. */
(() => {
'use strict';

const CARD_W = 3030, CARD_H = 4800;
const PREVIEW_W = 1515, PREVIEW_H = 2400;           // preview source = exactly half resolution

/* ---- Designated areas measured from the front template ---- */
const PHOTO = { x: 733, y: 2196, w: 1565, h: 2018 };               // inside the thin photo frame
const STRIP = {                                                      // number strip
  patch: { x: 812, y: 628, w: 1438, h: 142 },                        // region that holds the original digits
  sampleTop: [612, 626], sampleBottom: [772, 784],                   // clean rows used to rebuild background
  cx: 1530, cy: 699, digitH: 122, maxW: 1420,                        // original digit height 122px, spans x 838-2221
  color: 'rgb(178,148,133)', dashY: 11
};
const PLATES = [ { cx: 1013, cy: 4610, w: 500, h: 230 }, { cx: 2015, cy: 4610, w: 500, h: 230 } ];
const BAND = { cx: 1515, cy: 4253, w: 1380, capH: 34 };              // dark band under the photo
const INK = 'rgb(24,17,13)';                                         // template's own black
const DEFAULT_NUMBER = '414-620701-401220';
const CONDENSED = "'Barlow Condensed','Arial Narrow','Helvetica Neue',Arial,sans-serif";

const $ = id => document.getElementById(id);
const el = {
  front: $('frontCanvas'), back: $('backCanvas'), hit: $('photoHit'), loading: $('loading'),
  drop: $('dropzone'), file: $('photoInput'), pStatus: $('photoStatus'), crop: $('cropTools'),
  zoom: $('zoom'), zoomOut: $('zoomOut'), name: $('nameInput'), nameCount: $('nameCount'),
  num: $('numInput'), eStatus: $('exportStatus'), local: $('localMode'), tpl: $('tplInput')
};

const state = { photo: null, zoom: 1, fx: 0, fy: 0, name: '', layout: 'plates', number: DEFAULT_NUMBER };
const tpl = { front: null, back: null, frontHalf: null, backHalf: null, patch: null };

/* ===================== Template loading ===================== */
function loadImage(src) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i); i.onerror = () => rej(new Error('Could not load ' + src));
    i.src = src;
  });
}
function isTainted(img) {
  try { const c = document.createElement('canvas'); c.width = c.height = 1;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, 1, 1); x.getImageData(0, 0, 1, 1); return false; }
  catch (e) { return true; }
}
function half(img) {
  const c = document.createElement('canvas'); c.width = PREVIEW_W; c.height = PREVIEW_H;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  x.drawImage(img, 0, 0, PREVIEW_W, PREVIEW_H); return c;
}
/* Rebuild the strip's own background (column-wise from clean rows above/below the digits)
   so the original digits can be replaced without redrawing the strip. */
function buildStripPatch(img) {
  const P = STRIP.patch, y0 = STRIP.sampleTop[0], y1 = STRIP.sampleBottom[1];
  const src = document.createElement('canvas'); src.width = P.w; src.height = y1 - y0 + 1;
  const sx = src.getContext('2d', { willReadFrequently: true });
  sx.drawImage(img, P.x, y0, P.w, src.height, 0, 0, P.w, src.height);
  const d = sx.getImageData(0, 0, P.w, src.height).data;
  const out = document.createElement('canvas'); out.width = P.w; out.height = P.h;
  const ox = out.getContext('2d'); const od = ox.createImageData(P.w, P.h);
  const avg = (x, a, b) => { const r = [0, 0, 0]; let n = 0;
    for (let y = a; y <= b; y++) for (let k = -3; k <= 3; k++) { const xx = Math.min(P.w - 1, Math.max(0, x + k)); const i = ((y - y0) * P.w + xx) * 4; r[0] += d[i]; r[1] += d[i + 1]; r[2] += d[i + 2]; n++; }
    return r.map(v => v / n); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = 0; x < P.w; x++) {
    const t = avg(x, STRIP.sampleTop[0], STRIP.sampleTop[1]), b = avg(x, STRIP.sampleBottom[0], STRIP.sampleBottom[1]);
    for (let y = 0; y < P.h; y++) {
      const k = y / (P.h - 1), n = (rnd() - 0.5) * 3, i = (y * P.w + x) * 4;
      od.data[i] = t[0] + (b[0] - t[0]) * k + n; od.data[i + 1] = t[1] + (b[1] - t[1]) * k + n;
      od.data[i + 2] = t[2] + (b[2] - t[2]) * k + n;
      const e = Math.min(1, x / 16, (P.w - 1 - x) / 16, y / 8, (P.h - 1 - y) / 8);   // feather edges so the patch blends in
      od.data[i + 3] = 255 * Math.max(0, e);
    }
  }
  ox.putImageData(od, 0, 0); return out;
}
function setTemplates(f, b) {
  tpl.front = f; tpl.back = b; tpl.frontHalf = half(f); tpl.backHalf = half(b); tpl.patch = buildStripPatch(f);
  el.loading.classList.add('hide'); renderPreview();
}
async function init() {
  const fontsReady = Promise.race([
    Promise.all([document.fonts.load("300 100px 'Barlow Condensed'"), document.fonts.load("500 100px 'Barlow Condensed'")]).catch(() => {}),
    new Promise(r => setTimeout(r, 2500))]);
  try {
    const [f, b] = await Promise.all([loadImage('assets/loki_tva_custom_id_front.png'), loadImage('assets/loki_tva_custom_id_back.png')]);
    if (isTainted(f) || isTainted(b)) { el.local.hidden = false; el.loading.textContent = 'Select the template files to begin'; }
    else setTemplates(f, b);
  } catch (e) { el.local.hidden = false; el.loading.textContent = 'Select the template files to begin'; }
  fontsReady.then(renderPreview);
}
el.tpl.addEventListener('change', async () => {
  const files = [...el.tpl.files]; if (files.length < 2) { alert('Please select both template PNGs (front and back).'); return; }
  files.sort((a, b) => (/back/i.test(a.name) ? 1 : 0) - (/back/i.test(b.name) ? 1 : 0));
  try { const [f, b] = await Promise.all(files.slice(0, 2).map(f => loadImage(URL.createObjectURL(f))));
        el.local.hidden = true; setTemplates(f, b); } catch (e) { alert('Could not read those images.'); }
});

/* ===================== Text helpers ===================== */
function setFont(ctx, size, weight) { ctx.font = `${weight} ${size}px ${CONDENSED}`; }
function capAscent(ctx, size, weight, probe = '0') { setFont(ctx, size, weight); const m = ctx.measureText(probe); return m.actualBoundingBoxAscent || size * 0.7; }
/* Tokens: '-' is drawn as a short bar like the original strip; everything else is glyphs. */
function layoutRun(ctx, text, size, weight, spacing, dashW) {
  setFont(ctx, size, weight);
  const items = []; let w = 0;
  for (const ch of text) {
    const cw = ch === '-' ? dashW : ctx.measureText(ch).width;
    items.push({ ch, w: cw, x: w }); w += cw + spacing;
  }
  return { items, width: w - spacing };
}
function drawRun(ctx, run, left, baseline, dashY, dashH) {
  for (const it of run.items) {
    if (it.ch === '-') ctx.fillRect(left + it.x, dashY, it.w, dashH);
    else if (it.ch !== ' ') ctx.fillText(it.ch, left + it.x, baseline);
  }
}

/* ===================== Drawing ===================== */
function drawNumber(ctx) {
  const text = state.number; if (!text) return;
  const weight = 300, probe = capAscent(ctx, 200, weight);
  let size = 200 * STRIP.digitH / probe;                           // match original digit height
  const build = s => layoutRun(ctx, text, s, weight, s * 0.075, s * 0.32);
  let run = build(size);
  if (run.width > STRIP.maxW) { size *= STRIP.maxW / run.width; run = build(size); }
  const asc = capAscent(ctx, size, weight);
  const baseline = STRIP.cy + asc / 2;
  ctx.save(); ctx.fillStyle = STRIP.color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const dashH = Math.max(5, size * 0.055);
  drawRun(ctx, run, STRIP.cx - run.width / 2, baseline, STRIP.cy + STRIP.dashY * (size / 174) - dashH / 2, dashH);
  ctx.restore();
}
function drawPhoto(ctx, tplSrc) {
  const ph = state.photo; if (!ph) return;
  const s = coverScale() * state.zoom, sw = PHOTO.w / s, sh = PHOTO.h / s;
  ctx.save(); ctx.beginPath(); ctx.rect(PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h); ctx.clip();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(ph.src, state.fx - sw / 2, state.fy - sh / 2, sw, sh, PHOTO.x, PHOTO.y, PHOTO.w, PHOTO.h);
  ctx.restore();
}
function fitPlate(ctx, text, box, maxCap) {
  const weight = 500; let cap = maxCap, run;
  const probe = capAscent(ctx, 200, weight, 'H');
  for (;;) {
    const size = 200 * cap / probe;
    for (const k of [0.09, 0.06, 0.03]) {                           // tighten tracking before shrinking the letters
      run = layoutRun(ctx, text, size, weight, size * k, size * 0.3);
      if (run.width <= box.w) { run.size = size; run.cap = cap; return run; }
    }
    if (cap <= 24) { run.size = size; run.cap = cap; return run; }
    cap = Math.max(24, cap * Math.min(0.97, box.w / run.width));
  }
}
function drawEngraved(ctx, run, cx, cy, color, light) {
  const left = cx - run.width / 2, base = cy + run.cap / 2;
  ctx.save(); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  if (light) { ctx.fillStyle = light; drawRun(ctx, run, left, base + 2.5, base + 2.5 - run.cap * 0.4, 3); }
  ctx.fillStyle = color; drawRun(ctx, run, left, base, base - run.cap * 0.4, 3);
  ctx.restore();
}
function splitName(name) {
  const w = name.trim().split(/\s+/).filter(Boolean); if (w.length <= 1) return [w.join(' '), ''];
  let best = 1, diff = Infinity;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' ').length, b = w.slice(i).join(' ').length; if (Math.abs(a - b) < diff) { diff = Math.abs(a - b); best = i; } }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
}
function drawName(ctx) {
  const name = state.name.trim().toUpperCase(); if (!name) return;
  if (state.layout === 'strip') {
    const probe = capAscent(ctx, 200, 400, 'H'); let cap = BAND.capH, run;
    for (;;) { const size = 200 * cap / probe; run = layoutRun(ctx, name, size, 400, size * 0.16, size * 0.3);
      if (run.width <= BAND.w || cap <= 16) { run.cap = cap; break; } cap = Math.max(16, cap * BAND.w / run.width * 0.98); }
    drawEngraved(ctx, run, BAND.cx, BAND.cy, STRIP.color, null);
    return;
  }
  const parts = splitName(name);
  const fits = parts.map((t, i) => t ? fitPlate(ctx, t, PLATES[i], 150) : null);
  const cap = Math.min(...fits.filter(Boolean).map(r => r.cap));                    // same letter height on both plates
  parts.forEach((t, i) => { if (!t) return;
    const run = fitPlate(ctx, t, PLATES[i], cap);
    drawEngraved(ctx, run, PLATES[i].cx, PLATES[i].cy, INK, 'rgba(255,200,140,.28)'); });
}
/* Renders the front onto ctx at scale s (1 = full template resolution). */
function renderFront(canvas, tplSrc, s) {
  const ctx = canvas.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(s, 0, 0, s, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tplSrc, 0, 0, CARD_W, CARD_H);
  if (state.number !== DEFAULT_NUMBER) { ctx.drawImage(tpl.patch, STRIP.patch.x, STRIP.patch.y); drawNumber(ctx); }
  drawPhoto(ctx, tplSrc);
  drawName(ctx);
}
function renderBack(canvas, tplSrc) {
  const ctx = canvas.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tplSrc, 0, 0, canvas.width, canvas.height);
}
let raf = 0;
/* Preview canvas is sized to its on-screen size (x device pixel ratio) so downscaling is crisp.
   It runs the very same renderFront/renderBack code as the export, just at a smaller scale. */
function renderPreview() {
  if (!tpl.front) return; cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    const css = el.front.clientWidth || 400;
    const pw = Math.max(320, Math.min(PREVIEW_W, Math.round(css * Math.min(2, window.devicePixelRatio || 1)))), ph = Math.round(pw * CARD_H / CARD_W);
    if (el.front.width !== pw) { el.front.width = el.back.width = pw; el.front.height = el.back.height = ph; renderBack(el.back, tpl.backHalf); }
    renderFront(el.front, tpl.frontHalf, pw / CARD_W);
  });
}
if ('ResizeObserver' in window) new ResizeObserver(() => renderPreview()).observe($('frontStage'));

/* ===================== Photo handling ===================== */
const coverScale = () => Math.max(PHOTO.w / state.photo.w, PHOTO.h / state.photo.h);
function clampFocus() {
  const s = coverScale() * state.zoom, hw = PHOTO.w / s / 2, hh = PHOTO.h / s / 2;
  state.fx = Math.min(state.photo.w - hw, Math.max(hw, state.fx));
  state.fy = Math.min(state.photo.h - hh, Math.max(hh, state.fy));
}
function resetCrop() { if (!state.photo) return; state.zoom = 1; state.fx = state.photo.w / 2; state.fy = state.photo.h / 2; el.zoom.value = 100; el.zoomOut.textContent = '100%'; clampFocus(); renderPreview(); }
function setZoom(z, anchor) {
  if (!state.photo) return; const old = coverScale() * state.zoom;
  state.zoom = Math.min(5, Math.max(1, z));
  if (anchor) { const n = coverScale() * state.zoom;                 // keep the point under the cursor fixed
    state.fx += (anchor.x - 0.5) * PHOTO.w * (1 / old - 1 / n); state.fy += (anchor.y - 0.5) * PHOTO.h * (1 / old - 1 / n); }
  clampFocus(); el.zoom.value = Math.round(state.zoom * 100); el.zoomOut.textContent = Math.round(state.zoom * 100) + '%'; renderPreview();
}
function msg(node, text, err) { node.textContent = text; node.classList.toggle('err', !!err); }
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
async function handleFile(file) {
  if (!file) return;
  const okExt = /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!OK_TYPES.includes(file.type) && !(file.type === '' && okExt)) { msg(el.pStatus, 'Unsupported file. Please use JPG, PNG or WebP.', true); return; }
  if (file.size > 40 * 1024 * 1024) { msg(el.pStatus, 'That file is too large (max 40 MB).', true); return; }
  msg(el.pStatus, 'Processing\u2026');
  try {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { const u = URL.createObjectURL(file); bmp = await loadImage(u); URL.revokeObjectURL(u); }
    const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
    if (!w || !h) throw new Error('empty');
    const k = Math.min(1, 4096 / Math.max(w, h));                   // cap working size to protect memory
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    state.photo = { src: c, w: c.width, h: c.height };
    el.crop.hidden = false; resetCrop(); msg(el.pStatus, `Loaded ${file.name}`);
    if (Math.min(c.width, c.height) < 600) msg(el.pStatus, 'Loaded, but this image is small and may look soft on the card.');
  } catch (e) { msg(el.pStatus, 'Could not read that image. Try a different file.', true); }
}
el.drop.addEventListener('click', () => el.file.click());
el.drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.file.click(); } });
el.file.addEventListener('change', () => { handleFile(el.file.files[0]); el.file.value = ''; });
['dragenter', 'dragover'].forEach(t => { el.drop.addEventListener(t, e => { e.preventDefault(); el.drop.classList.add('over'); }); el.hit.addEventListener(t, e => e.preventDefault()); });
['dragleave', 'drop'].forEach(t => el.drop.addEventListener(t, e => { e.preventDefault(); el.drop.classList.remove('over'); }));
el.drop.addEventListener('drop', e => handleFile(e.dataTransfer.files[0]));
el.hit.addEventListener('drop', e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); });
el.zoom.addEventListener('input', () => setZoom(el.zoom.value / 100));
$('resetCrop').addEventListener('click', resetCrop);
$('removePhoto').addEventListener('click', () => { state.photo = null; el.crop.hidden = true; msg(el.pStatus, 'Photo removed. The template\u2019s original image is shown.'); renderPreview(); });

/* Direct manipulation on the card: drag to pan, wheel / pinch to zoom */
const pointers = new Map(); let pinch0 = 0, zoom0 = 1, moved = false;
el.hit.addEventListener('pointerdown', e => {
  moved = false; el.hit.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = state.zoom; }
  el.hit.classList.add('dragging');
});
el.hit.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return; const p = pointers.get(e.pointerId);
  if (!state.photo) return;
  const rect = el.hit.getBoundingClientRect(), k = PHOTO.w / rect.width;   // screen px -> template px
  if (pointers.size === 1) { const s = coverScale() * state.zoom; state.fx -= (e.clientX - p.x) * k / s; state.fy -= (e.clientY - p.y) * k / s; clampFocus(); renderPreview(); }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (Math.abs(e.movementX) + Math.abs(e.movementY) > 0) moved = true;
  if (pointers.size === 2) { const [a, b] = [...pointers.values()]; setZoom(zoom0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch0); }
});
const endPtr = e => { pointers.delete(e.pointerId); if (!pointers.size) el.hit.classList.remove('dragging'); };
el.hit.addEventListener('pointerup', e => { if (!state.photo && !moved) el.file.click(); endPtr(e); });
el.hit.addEventListener('pointercancel', endPtr);
el.hit.addEventListener('wheel', e => {
  if (!state.photo) return; e.preventDefault(); const r = el.hit.getBoundingClientRect();
  setZoom(state.zoom * Math.exp(-e.deltaY * 0.0015), { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
}, { passive: false });
el.hit.addEventListener('keydown', e => {
  if (!state.photo) { if (e.key === 'Enter') el.file.click(); return; }
  const step = 40 / (coverScale() * state.zoom), m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (m) { e.preventDefault(); state.fx += m[0] * step; state.fy += m[1] * step; clampFocus(); renderPreview(); }
  else if (e.key === '+' || e.key === '=') setZoom(state.zoom * 1.1); else if (e.key === '-') setZoom(state.zoom / 1.1);
});

/* ===================== Name & number ===================== */
el.name.addEventListener('input', () => {
  el.name.value = el.name.value.replace(/[\u0000-\u001f]/g, '').replace(/\s{2,}/g, ' ');
  state.name = el.name.value; el.nameCount.textContent = state.name.length; renderPreview();
});
document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.seg button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
  state.layout = b.dataset.layout; renderPreview();
}));
el.num.value = DEFAULT_NUMBER;
el.num.addEventListener('input', () => {
  const caret = el.num.selectionStart;
  el.num.value = el.num.value.toUpperCase().replace(/[^A-Z0-9\- ]/g, '').replace(/ +/g, ' ');
  el.num.setSelectionRange(caret, caret);
  const v = el.num.value.trim();
  el.num.classList.toggle('invalid', v.length === 0);
  state.number = v.length ? v : DEFAULT_NUMBER;                       // empty input falls back to original
  renderPreview();
});
$('origNum').addEventListener('click', () => { el.num.value = DEFAULT_NUMBER; el.num.classList.remove('invalid'); state.number = DEFAULT_NUMBER; renderPreview(); });
$('randNum').addEventListener('click', () => {
  const d = n => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
  const v = `${d(3)}-${d(6)}-${d(6)}`; el.num.value = v; el.num.classList.remove('invalid'); state.number = v; renderPreview();
});

/* ===================== Export ===================== */
function canvasBlob(c) { return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('toBlob failed')), 'image/png')); }
async function exportSide(side) {
  const c = document.createElement('canvas'); c.width = CARD_W; c.height = CARD_H;
  if (side === 'front') renderFront(c, tpl.front, 1); else renderBack(c, tpl.back);
  return canvasBlob(c);
}
function slug() { return (state.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tva-identity'); }
function save(blob, filename) {
  const a = document.createElement('a'), u = URL.createObjectURL(blob);
  a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
/* Minimal store-only ZIP writer */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let offset = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, time, true); h.setUint16(12, date, true);
    h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, nm, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, time, true); c.setUint16(14, date, true);
    c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, offset, true);
    central.push(c.buffer, nm); offset += 30 + nm.length + f.data.length;
  }
  const cs = central.reduce((n, b) => n + b.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}
async function run(btnIds, label, fn) {
  if (!tpl.front) { msg(el.eStatus, 'Templates are not loaded yet.', true); return; }
  btnIds.forEach(i => $(i).disabled = true); msg(el.eStatus, label);
  try { await new Promise(r => setTimeout(r, 30)); await fn(); msg(el.eStatus, 'Done. Check your downloads.'); }
  catch (e) { console.error(e); msg(el.eStatus, 'Export failed. Your browser may have blocked the canvas. Try a smaller photo or another browser.', true); }
  finally { btnIds.forEach(i => $(i).disabled = false); }
}
const ALL = ['dlFront', 'dlBack', 'dlBoth'];
$('dlFront').addEventListener('click', () => run(ALL, 'Rendering front\u2026', async () => save(await exportSide('front'), `${slug()}-tva-front.png`)));
$('dlBack').addEventListener('click', () => run(ALL, 'Rendering back\u2026', async () => save(await exportSide('back'), `${slug()}-tva-back.png`)));
$('dlBoth').addEventListener('click', () => run(ALL, 'Rendering both cards\u2026', async () => {
  const f = await exportSide('front'), b = await exportSide('back');
  const [fa, ba] = await Promise.all([f.arrayBuffer(), b.arrayBuffer()]);
  save(makeZip([{ name: `${slug()}-tva-front.png`, data: new Uint8Array(fa) }, { name: `${slug()}-tva-back.png`, data: new Uint8Array(ba) }]), `${slug()}-tva-identity-cards.zip`);
}));

init();
})();
