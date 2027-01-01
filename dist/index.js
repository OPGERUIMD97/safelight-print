// ── Safelight Print Module ────────────────────────────────────────────────────
// Top-level Print tab (registerModule) with a page preview that uses the same
// page geometry as the print document. That document is the output: the OS
// dialog can send it to a printer or save it as a PDF.
// Photos are rendered through api.export.renderPhotos (develop pipeline).
// Falls back to Library thumbnails if export is unavailable.
// OS printing uses a hidden iframe (no window.open).

const PAPER_SIZES = [
  { id: "a3",     label: "A3",         w: 297,   h: 420,   group: "ISO" },
  { id: "a4",     label: "A4",         w: 210,   h: 297,   group: "ISO" },
  { id: "a5",     label: "A5",         w: 148,   h: 210,   group: "ISO" },
  { id: "a6",     label: "A6",         w: 105,   h: 148,   group: "ISO" },
  { id: "10x15",  label: "10 × 15 cm", w: 100,   h: 150,   group: "Photo" },
  { id: "13x18",  label: "13 × 18 cm", w: 130,   h: 180,   group: "Photo" },
  { id: "15x21",  label: "15 × 21 cm", w: 150,   h: 210,   group: "Photo" },
  { id: "20x30",  label: "20 × 30 cm", w: 200,   h: 300,   group: "Photo" },
  { id: "30x40",  label: "30 × 40 cm", w: 300,   h: 400,   group: "Photo" },
  { id: "15x15",  label: "15 × 15 cm", w: 150,   h: 150,   group: "Square" },
  { id: "20x20",  label: "20 × 20 cm", w: 200,   h: 200,   group: "Square" },
  { id: "30x30",  label: "30 × 30 cm", w: 300,   h: 300,   group: "Square" },
  { id: "letter", label: "Letter",     w: 215.9, h: 279.4, group: "US" },
  { id: "legal",  label: "Legal",      w: 215.9, h: 355.6, group: "US" },
  { id: "4x6",    label: "4 × 6 in",   w: 101.6, h: 152.4, group: "US" },
  { id: "5x7",    label: "5 × 7 in",   w: 127,   h: 177.8, group: "US" },
  { id: "8x10",   label: "8 × 10 in",  w: 203.2, h: 254,   group: "US" },
  { id: "custom", label: "Custom…",    w: 210,   h: 297,   group: "Custom" },
];

const LAYOUTS = [
  { id: "1x1", label: "1 photo per page", cols: 1, rows: 1 },
  { id: "2x1", label: "2 per page",       cols: 2, rows: 1 },
  { id: "2x2", label: "4 per page",       cols: 2, rows: 2 },
  { id: "3x2", label: "6 per page",       cols: 3, rows: 2 },
  { id: "4x3", label: "Contact sheet 4 × 3", cols: 4, rows: 3 },
  { id: "5x4", label: "Contact sheet 5 × 4", cols: 5, rows: 4 },
  { id: "6x2", label: "Contact sheet 6 × 2", cols: 6, rows: 2 },
  { id: "6x4", label: "Contact sheet 6 × 4", cols: 6, rows: 4 },
  { id: "contact-custom", label: "Contact sheet, custom", cols: 4, rows: 3 },
];

// Shared by the on-screen page and the print document so both outputs match.
const PRINT_LAYOUT = {
  captionFontPt: 9,
  captionLinePt: 12,
};

const PRINT_PPI = 300;
const PREVIEW_LONG_EDGE = 1600;
const CSS_PPI = 96;
const PRINT_FRAME_ID = "safelight-print-frame";
const MODULE_ID = "print";
const PANEL_ID = "safelight-print.settings";
const UNITS_KEY = "safelight-print-units";
const IMPERIAL_REGIONS = new Set(["US", "LR", "MM"]);

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function paperBase(paperId, customWmm, customHmm) {
  if (paperId === "custom") {
    const w = clamp(Number(customWmm) || 210, 20, 1000);
    const h = clamp(Number(customHmm) || 297, 20, 1000);
    return { id: "custom", label: "Custom", w, h, group: "Custom" };
  }
  return PAPER_SIZES.find(p => p.id === paperId) || PAPER_SIZES.find(p => p.id === "a4");
}

function paperDims(paperId, orientation, customWmm, customHmm) {
  const def = paperBase(paperId, customWmm, customHmm);
  const square = def.w === def.h;
  if (square || orientation === "portrait") return { w: def.w, h: def.h, def, square };
  return { w: def.h, h: def.w, def, square };
}

function resolveLayout(layoutId, contactCols, contactRows) {
  if (layoutId === "contact-custom") {
    return {
      id: "contact-custom",
      label: "Contact sheet, custom",
      cols: clamp(Math.round(Number(contactCols) || 4), 1, 8),
      rows: clamp(Math.round(Number(contactRows) || 3), 1, 8),
    };
  }
  return LAYOUTS.find(l => l.id === layoutId) || LAYOUTS[0];
}

function layoutOf(s) {
  return resolveLayout(s.layout, s.contactCols, s.contactRows);
}

function dimsOf(s) {
  return paperDims(s.paper, s.orientation, s.customWmm, s.customHmm);
}

function cellLongEdgeMm(pageW, pageH, marginMm, cols, rows, gapMm) {
  const gap = Number(gapMm) || 0;
  const innerW = Math.max(1, pageW - marginMm * 2 - gap * Math.max(0, cols - 1));
  const innerH = Math.max(1, pageH - marginMm * 2 - gap * Math.max(0, rows - 1));
  return Math.max(innerW / cols, innerH / rows);
}

function mmToPx(mm, ppi) {
  return Math.max(1, Math.round(mm * ppi / 25.4));
}

function mmToCssPx(mm) {
  return (mm / 25.4) * CSS_PPI;
}

function ptToMm(pt) {
  return pt * 25.4 / 72;
}

function preferredLengthUnit(locale) {
  const raw = String(locale || "en");
  const region = (raw.split("-")[1] || "").toUpperCase();
  return IMPERIAL_REGIONS.has(region) ? "inch" : "cm";
}

function resolveUnit(units, locale) {
  if (units === "cm" || units === "inch" || units === "mm") return units;
  return preferredLengthUnit(locale);
}

function formatLength(mm, unit, decimals) {
  const d = decimals == null ? 1 : decimals;
  if (unit === "inch") return `${(mm / 25.4).toFixed(d)} in`;
  if (unit === "mm") return `${Number(mm).toFixed(d)} mm`;
  return `${(mm / 10).toFixed(d)} cm`;
}

function unitToMm(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return NaN;
  if (unit === "inch") return n * 25.4;
  if (unit === "cm") return n * 10;
  return n;
}

function mmToUnit(mm, unit) {
  if (unit === "inch") return mm / 25.4;
  if (unit === "cm") return mm / 10;
  return mm;
}

function loadUnits() {
  try {
    const saved = localStorage.getItem(UNITS_KEY);
    if (saved === "auto" || saved === "cm" || saved === "inch" || saved === "mm") return saved;
  } catch {}
  return "auto";
}

function saveUnits(units) {
  try { localStorage.setItem(UNITS_KEY, units); } catch {}
}

function captionLines(photo, showFilename, showDate) {
  const lines = [];
  if (showFilename && photo && photo.filename) lines.push(photo.filename);
  if (showDate && photo && photo.dateCreated) {
    lines.push(new Date(photo.dateCreated).toLocaleDateString("en-US"));
  }
  return lines;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

function createStore(initial) {
  let state = { ...initial };
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      listeners.forEach(fn => fn(state));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Could not read image"));
    reader.readAsDataURL(blob);
  });
}

async function srcToDataUrl(src) {
  if (!src) return "";
  if (typeof src !== "string") {
    if (src instanceof Blob) return blobToDataUrl(src);
    return "";
  }
  if (src.startsWith("data:")) return src;
  try {
    const res = await fetch(src);
    if (!res.ok) return src;
    return blobToDataUrl(await res.blob());
  } catch {
    return src;
  }
}

function waitForImages(doc) {
  const imgs = Array.from(doc.images || []);
  return Promise.all(imgs.map(img => new Promise(resolve => {
    const done = () => resolve();
    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
      return;
    }
    img.addEventListener("load", () => {
      if (typeof img.decode === "function") img.decode().then(done, done);
      else done();
    }, { once: true });
    img.addEventListener("error", done, { once: true });
  })));
}

async function printHtmlInIframe(html, signal) {
  const stopped = () => {
    const err = new Error("Stopped");
    err.name = "AbortError";
    return err;
  };
  if (signal && signal.aborted) throw stopped();
  const existing = document.getElementById(PRINT_FRAME_ID);
  if (existing) existing.remove();

  const iframe = document.createElement("iframe");
  iframe.id = PRINT_FRAME_ID;
  iframe.setAttribute("aria-hidden", "true");
  // Must have a real layout box: 0×0 / visibility:hidden prints a blank page in Electron.
  iframe.style.cssText = [
    "position:fixed",
    "left:0",
    "top:0",
    "width:800px",
    "height:1100px",
    "border:0",
    "opacity:0",
    "pointer-events:none",
    "z-index:-1",
  ].join(";");
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument || (win && win.document);
  if (!win || !doc) {
    iframe.remove();
    throw new Error("Could not create a print frame.");
  }

  doc.open();
  doc.write(html);
  doc.close();

  await waitForImages(doc);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (signal && signal.aborted) {
    iframe.remove();
    throw stopped();
  }

  const cleanup = () => {
    const el = document.getElementById(PRINT_FRAME_ID);
    if (el) el.remove();
  };
  win.addEventListener("afterprint", cleanup, { once: true });
  setTimeout(cleanup, 120000);
  win.focus();
  win.print();
}

function buildPrintDocument({ pageW, pageH, marginMm, gapMm, cols, rows, pages, fitMode, showCaptions }) {
  const fit = fitMode === "cover" ? "cover" : "contain";
  const gap = clamp(Number(gapMm) || 2, 0, 10);
  let body = "";
  for (let p = 0; p < pages.length; p++) {
    const cells = pages[p].map(item => {
      const lines = showCaptions ? (item.captionLines || []) : [];
      const cap = showCaptions
        ? `<div class="sl-caption">${lines.map(line => `<div>${escapeHtml(line)}</div>`).join("")}</div>`
        : "";
      const img = item.src
        ? `<img src="${item.src}" alt="" />`
        : `<div class="sl-placeholder">No preview</div>`;
      return `<div class="sl-cell"><div class="sl-photo">${img}</div>${cap}</div>`;
    }).join("");
    const empties = cols * rows - pages[p].length;
    const pad = Array.from({ length: Math.max(0, empties) }, () =>
      `<div class="sl-cell sl-empty"></div>`).join("");
    body += `<div class="sl-page"><div class="sl-grid">${cells}${pad}</div></div>`;
  }

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>Safelight Print</title>
  <style>
    @page { size: ${pageW}mm ${pageH}mm; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: #fff; }
    .sl-page {
      width: ${pageW}mm;
      height: ${pageH}mm;
      padding: ${marginMm}mm;
      page-break-after: always;
    }
    .sl-page:last-child { page-break-after: auto; }
    .sl-grid {
      width: 100%;
      height: 100%;
      display: grid;
      grid-template-columns: repeat(${cols}, 1fr);
      grid-template-rows: repeat(${rows}, 1fr);
      gap: ${gap}mm;
    }
    .sl-cell {
      display: flex;
      flex-direction: column;
      min-width: 0; min-height: 0;
      overflow: hidden;
    }
    .sl-photo {
      position: relative;
      flex: 1 1 auto;
      min-height: 0;
    }
    .sl-photo img, .sl-placeholder {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: ${fit};
      display: block;
    }
    .sl-placeholder {
      background: #eee; color: #999;
      display: flex; align-items: center; justify-content: center;
      font: 10pt system-ui, sans-serif;
    }
    .sl-caption {
      flex: 0 0 auto;
      padding-top: 1.2mm;
      font: ${PRINT_LAYOUT.captionFontPt}pt/${PRINT_LAYOUT.captionLinePt}pt system-ui, sans-serif;
      color: #222;
      text-align: center;
    }
    .sl-caption div {
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sl-empty { visibility: hidden; }
  </style>
</head>
<body>${body}</body>
</html>`;
}

function pagesFromRendered(rendered, perPage, showFilename, showDate) {
  const pages = [];
  for (let i = 0; i < rendered.length; i += perPage) {
    pages.push(rendered.slice(i, i + perPage).map(item => ({
      src: item.src,
      captionLines: captionLines(item.photo, showFilename, showDate),
    })));
  }
  return pages;
}

export function activate(api) {
  const React = api.react;
  const { useState, useEffect, useMemo, useRef, useCallback } = React;
  const useLayout = React.useLayoutEffect || useEffect;
  const ce = (type, props, ...ch) => React.createElement(type, props, ...ch);
  const EN_ONE = {
    "{count} photos": "{count} photo",
    "{count} pages": "{count} page",
    "Skipped {count} photos because the original file is missing.": "Skipped {count} photo because the original file is missing.",
  };
  function fillText(message, vars) {
    const text = vars && vars.count === 1 && EN_ONE[message] ? EN_ONE[message] : message;
    return String(text || "").replace(/\{([A-Za-z0-9_]+)\}/g, (all, key) => (
      vars && vars[key] != null ? String(vars[key]) : all
    ));
  }
  function i18nApi() {
    try { return api.i18n || null; } catch { return null; }
  }
  function withEnglish(translate) {
    return (message, vars) => {
      const out = translate ? translate(message, vars) : null;
      if (out == null || (EN_ONE[message] && out === String(message).replace(/\{([A-Za-z0-9_]+)\}/g, (all, key) => (
        vars && vars[key] != null ? String(vars[key]) : all)))) return fillText(message, vars);
      return out;
    };
  }
  const i18nHost = i18nApi();
  const tr = withEnglish(i18nHost && typeof i18nHost.t === "function" ? i18nHost.t : null);
  const wrapped = new WeakMap();
  function useTr() {
    if (!i18nHost || typeof i18nHost.useT !== "function") return tr;
    const host = i18nHost.useT();
    if (!wrapped.has(host)) wrapped.set(host, withEnglish(host));
    return wrapped.get(host);
  }

  // Keep the typed text until Enter or blur. Number("-") and Number("1,") are
  // not a value yet, and writing them back emptied the field.
  function NumberField({ value, min, max, step, onChange, style, disabled }) {
    const [text, setText] = useState(null);
    const shown = text == null ? String(value) : text;
    function commit(raw) {
      const cleaned = String(raw).trim().replace(",", ".");
      if (cleaned === "" || cleaned === "-" || cleaned === "." || cleaned === "-.") {
        setText(null);
        return;
      }
      let n = Number(cleaned);
      if (!Number.isFinite(n)) { setText(null); return; }
      if (typeof min === "number") n = Math.max(min, n);
      if (typeof max === "number") n = Math.min(max, n);
      if (typeof step === "number" && step > 0) {
        const base = typeof min === "number" ? min : 0;
        const decimals = (String(step).split(".")[1] || "").length;
        n = Number((Math.round((n - base) / step) * step + base).toFixed(decimals));
        if (typeof min === "number") n = Math.max(min, n);
        if (typeof max === "number") n = Math.min(max, n);
      }
      setText(null);
      if (n !== Number(value)) onChange(n);
    }
    return ce("input", {
      type: "text", inputMode: "decimal", autoComplete: "off", spellCheck: false,
      style, value: shown, disabled,
      onFocus: () => setText(String(value)),
      onChange: e => setText(e.target.value),
      onBlur: e => commit(e.target.value),
      onKeyDown: e => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") { setText(null); e.currentTarget.blur(); }
      },
    });
  }

  const ui = api.ui || {};
  const tokens = ui.tokens || {};
  const t = (key, fallback) => tokens[key] || fallback;

  const settings = createStore({
    paper: "a4",
    layout: "1x1",
    orientation: "portrait",
    marginMm: 10,
    gapMm: 2,
    fitMode: "contain",
    showFilename: false,
    showDate: false,
    customWmm: 210,
    customHmm: 297,
    contactCols: 4,
    contactRows: 3,
    units: loadUnits(),
    showRulers: true,
    showMarginGuides: true,
  });

  const previewStatus = createStore({
    rendering: false, done: 0, total: 0, source: "thumb",
  });

  function useSettings() {
    const [s, setS] = useState(() => settings.get());
    useEffect(() => settings.subscribe(setS), []);
    const patch = useCallback(p => {
      if (p && Object.prototype.hasOwnProperty.call(p, "units")) saveUnits(p.units);
      settings.set(p);
    }, []);
    return [s, patch];
  }

  function useSelectedPhotos() {
    const [photos, setPhotos] = useState([]);
    useEffect(() => {
      const store = api.stores.useCatalogStore;
      const sync = state => {
        const ids = state.selectedIds ? [...state.selectedIds] : [];
        const list = state.photos || [];
        const byId = new Map(list.map(p => [p.id, p]));
        setPhotos(ids.map(id => byId.get(id)).filter(Boolean));
      };
      const unsub = store.subscribe(sync);
      sync(store.getState());
      return unsub;
    }, []);
    return photos;
  }

  function usePreviewUrls(photos, longEdge) {
    const [urls, setUrls] = useState({});
    const [status, setStatus] = useState({ rendering: false, done: 0, total: 0, source: "thumb" });
    const urlsRef = useRef({});
    const genRef = useRef(0);

    useEffect(() => {
      const prev = urlsRef.current;
      Object.values(prev).forEach(entry => {
        if (entry && entry.revoke) URL.revokeObjectURL(entry.url);
      });
      urlsRef.current = {};
      setUrls({});

      if (!photos.length) {
        const idle = { rendering: false, done: 0, total: 0, source: "thumb" };
        setStatus(idle);
        previewStatus.set(idle);
        return;
      }

      const thumbs = {};
      const present = [];
      for (const photo of photos) {
        if (photo.missing) {
          thumbs[photo.id] = { url: "", revoke: false, missing: true };
          continue;
        }
        present.push(photo);
        if (api.catalog && api.catalog.requestThumbnail) {
          api.catalog.requestThumbnail(photo.id);
        }
        if (photo.thumbnailUrl) {
          thumbs[photo.id] = { url: photo.thumbnailUrl, revoke: false };
        }
      }
      urlsRef.current = thumbs;
      setUrls({ ...thumbs });

      const exportApi = api.export;
      if (!present.length || !exportApi || typeof exportApi.renderPhotos !== "function") {
        const st = {
          rendering: false,
          done: photos.length,
          total: photos.length,
          source: present.length ? "thumb" : "missing",
        };
        setStatus(st);
        previewStatus.set(st);
        return;
      }

      const gen = ++genRef.current;
      let cancelled = false;
      const ac = new AbortController();
      previewAbort = ac;
      const start = { rendering: true, done: 0, total: present.length, source: "export" };
      setStatus(start);
      previewStatus.set(start);

      exportApi.renderPhotos(
        present,
        { format: "image/jpeg", quality: 0.85, longEdge },
        ({ done, total }) => {
          if (!cancelled && gen === genRef.current) {
            const st = { rendering: true, done, total, source: "export" };
            setStatus(st);
            previewStatus.set(st);
          }
        },
        { signal: ac.signal }
      ).then(results => {
        if (cancelled || gen !== genRef.current) {
          results.forEach(r => { if (r.blob) {/* ignore */} });
          return;
        }
        const next = { ...urlsRef.current };
        for (const r of results) {
          const photo = r.photo;
          if (!photo) continue;
          if (photo.missing) {
            const oldMissing = next[photo.id];
            if (oldMissing && oldMissing.revoke) URL.revokeObjectURL(oldMissing.url);
            next[photo.id] = { url: "", revoke: false, missing: true };
          } else if (r.blob) {
            const url = URL.createObjectURL(r.blob);
            const old = next[photo.id];
            if (old && old.revoke) URL.revokeObjectURL(old.url);
            next[photo.id] = { url, revoke: true };
          } else if (photo.thumbnailUrl) {
            next[photo.id] = { url: photo.thumbnailUrl, revoke: false };
          }
        }
        urlsRef.current = next;
        setUrls({ ...next });
        const done = { rendering: false, done: results.length, total: results.length, source: "export" };
        setStatus(done);
        previewStatus.set(done);
      }).catch(err => {
        if (cancelled || (err && err.name === "AbortError")) {
          if (gen === genRef.current) {
            const st = { rendering: false, done: 0, total: photos.length, source: "thumb" };
            setStatus(st);
            previewStatus.set(st);
          }
          return;
        }
        console.error("[safelight-print] preview render", err);
        if (gen === genRef.current) {
          const st = { rendering: false, done: 0, total: photos.length, source: "thumb" };
          setStatus(st);
          previewStatus.set(st);
        }
      });

      return () => {
        cancelled = true;
        ac.abort();
      };
    }, [photos.map(p => p.id).join("|"), longEdge]);

    useEffect(() => () => {
      Object.values(urlsRef.current).forEach(entry => {
        if (entry && entry.revoke) URL.revokeObjectURL(entry.url);
      });
    }, []);

    return [urls, status];
  }

  let previewAbort = null;

  function stopPreviewRender() {
    if (previewAbort) previewAbort.abort();
  }

  async function renderForPrint(photos, longEdge, onProgress, signal) {
    const missing = photos.filter(p => p && p.missing);
    const present = photos.filter(p => p && !p.missing);
    if (!present.length) {
      throw new Error(missing.length === 1
        ? tr("The original file is missing.")
        : tr("The original files are missing."));
    }
    const exportApi = api.export;
    let rendered;
    if (exportApi && typeof exportApi.renderPhotos === "function") {
      const results = await exportApi.renderPhotos(
        present,
        { format: "image/jpeg", quality: 0.92, longEdge },
        onProgress,
        signal ? { signal } : undefined
      );
      if (signal && signal.aborted) {
        const err = new Error("Stopped");
        err.name = "AbortError";
        throw err;
      }
      rendered = await Promise.all(results.map(async r => {
        if (signal && signal.aborted) {
          const err = new Error("Stopped");
          err.name = "AbortError";
          throw err;
        }
        const photoMissing = !!(r.photo && r.photo.missing);
        const raw = photoMissing ? "" : (r.blob || (r.photo && r.photo.thumbnailUrl) || "");
        const src = await srcToDataUrl(raw);
        return { photo: r.photo, src, missing: photoMissing };
      }));
    } else {
      rendered = await Promise.all(present.map(async photo => ({
        photo,
        src: await srcToDataUrl(photo.thumbnailUrl || ""),
      })));
    }
    rendered.skippedMissing = missing.length;
    return rendered;
  }

  const printJob = createStore({ running: false, controller: null });

  function stopOutput() {
    const controller = printJob.get().controller;
    if (controller) controller.abort();
    stopPreviewRender();
  }

  async function sendToOutput(photos, s, signal) {
    const { w: pageW, h: pageH } = dimsOf(s);
    const lay = layoutOf(s);
    const printEdge = mmToPx(
      cellLongEdgeMm(pageW, pageH, s.marginMm, lay.cols, lay.rows, s.gapMm),
      PRINT_PPI
    );
    const rendered = await renderForPrint(photos, printEdge, undefined, signal);
    if (signal && signal.aborted) {
      const err = new Error("Stopped");
      err.name = "AbortError";
      throw err;
    }
    if (rendered.skippedMissing) {
      alert(tr("Skipped {count} photos because the original file is missing.", { count: rendered.skippedMissing }));
    }
    const showCaptions = s.showFilename || s.showDate;
    if (signal && signal.aborted) {
      const err = new Error("Stopped");
      err.name = "AbortError";
      throw err;
    }
    await printHtmlInIframe(buildPrintDocument({
      pageW, pageH,
      marginMm: s.marginMm,
      gapMm: s.gapMm,
      cols: lay.cols,
      rows: lay.rows,
      pages: pagesFromRendered(rendered, lay.cols * lay.rows, s.showFilename, s.showDate),
      fitMode: s.fitMode,
      showCaptions,
    }), signal);
  }

  function Field({ label, children }) {
    const tr = useTr();
    const shown = tr(label);
    if (ui.Field) return ce(ui.Field, { label: shown }, children);
    return ce("label", {
      style: {
        display: "flex", flexDirection: "column", gap: 4,
        fontSize: 11, color: t("textSecondary", "var(--color-text-secondary)"),
      },
    }, shown, children);
  }

  function SettingsForm({ s, patch, photos, pageCount, perPage, status, printing, onPrint, onStop }) {
    const tr = useTr();
    const nativeSelect = (value, onChange, options, disabled) => {
      if (ui.Select && !disabled) {
        return ce(ui.Select, { value, onChange, options });
      }
      return ce("select", {
        value,
        disabled: !!disabled,
        onChange: e => onChange(e.target.value),
        style: {
          width: "100%", padding: "4px 6px",
          background: t("surface3", "var(--color-surface-3)"),
          color: t("textPrimary", "var(--color-text-primary)"),
          border: `1px solid ${t("border", "var(--color-border)")}`,
          borderRadius: 4, fontSize: 11,
          opacity: disabled ? 0.5 : 1,
        },
      }, ...options.map(o => ce("option", { key: o.value, value: o.value }, o.label)));
    };

    const unit = resolveUnit(s.units, typeof navigator !== "undefined" ? navigator.language : "en");
    const { w: pageW, h: pageH, square } = dimsOf(s);
    const lay = layoutOf(s);
    const cellMm = cellLongEdgeMm(pageW, pageH, s.marginMm, lay.cols, lay.rows, s.gapMm);
    const unitStep = unit === "inch" ? 0.1 : unit === "cm" ? 0.1 : 1;

    const busy = printing || status.rendering;
    const printBtn = ui.Button
      ? ce(ui.Button, {
          variant: "primary",
          full: true,
          disabled: busy || photos.length === 0,
          onClick: onPrint,
        }, printing ? tr("Printing…") : tr("Print"))
      : ce("button", {
          type: "button",
          disabled: busy || photos.length === 0,
          onClick: onPrint,
          style: {
            width: "100%", padding: "9px 0", marginTop: 8,
            background: t("accent", "var(--color-accent)"),
            color: t("textPrimary", "var(--color-text-primary)"),
            border: "none", borderRadius: 4, fontSize: 12, fontWeight: 600,
            cursor: busy || photos.length === 0 ? "not-allowed" : "pointer",
            opacity: busy || photos.length === 0 ? 0.5 : 1,
          },
        }, printing ? tr("Printing…") : tr("Print"));
    const stopBtn = !busy ? null : (ui.Button
      ? ce(ui.Button, { full: true, onClick: onStop }, tr("Stop"))
      : ce("button", {
          type: "button",
          onClick: onStop,
          style: { width: "100%", padding: "8px 0", marginTop: 6, fontSize: 12 },
        }, tr("Stop")));

    const Section = ui.Section || (({ title, children }) => ce("div", { style: { marginBottom: 16 } },
      ce("div", {
        style: {
          fontSize: 10, fontWeight: 600, letterSpacing: "0.06em",
          textTransform: "uppercase", marginBottom: 8,
          color: t("textMuted", "var(--color-text-muted)"),
        },
      }, title),
      children
    ));

    const hint = photos.length === 0
      ? tr("Select photos in the Library, then open this tab.")
      : `${tr("{count} photos", { count: photos.length })} · ${tr("{count} pages", { count: pageCount })}`;

    const renderHint = status.rendering
      ? tr("Rendering {done}/{total} via develop pipeline…", { done: status.done, total: status.total })
      : status.source === "export"
        ? tr("Preview from develop pipeline (export render).")
        : tr("Preview from Library thumbnails (export API unavailable).");

    const numberBox = (value, min, max, step, onChange, disabled) => ui.NumberInput && !disabled
      ? ce(ui.NumberInput, { value, min, max, step, onChange })
      : ce(NumberField, {
          min, max, step, value, disabled,
          onChange,
          style: { width: 72, padding: "4px 6px" },
        });

    return ce("div", {
      style: {
        padding: 12, height: "100%", overflowY: "auto", boxSizing: "border-box",
        color: t("textPrimary", "var(--color-text-primary)"),
        fontFamily: t("fontMono", "system-ui, sans-serif"),
        fontSize: 12,
      },
    },
      ce(Section, { title: tr("Paper") },
        ce("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
          ce(Field, { label: "Size" },
            nativeSelect(s.paper, v => patch({ paper: v }),
              PAPER_SIZES.map(p => ({ value: p.id, label: `${tr(p.group)} · ${tr(p.label)}` })))
          ),
          s.paper === "custom" && ce("div", { style: { display: "flex", gap: 8 } },
            ce(Field, { label: `Width (${unit})` },
              numberBox(
                Number(mmToUnit(s.customWmm, unit).toFixed(unit === "mm" ? 0 : 2)),
                mmToUnit(20, unit), mmToUnit(1000, unit), unitStep,
                n => patch({ customWmm: clamp(unitToMm(n, unit), 20, 1000) })
              )
            ),
            ce(Field, { label: `Height (${unit})` },
              numberBox(
                Number(mmToUnit(s.customHmm, unit).toFixed(unit === "mm" ? 0 : 2)),
                mmToUnit(20, unit), mmToUnit(1000, unit), unitStep,
                n => patch({ customHmm: clamp(unitToMm(n, unit), 20, 1000) })
              )
            )
          ),
          ce(Field, { label: "Orientation" },
            ui.SegmentedControl && !square
              ? ce(ui.SegmentedControl, {
                  value: s.orientation,
                  onChange: v => patch({ orientation: v }),
                  options: [
                    { value: "portrait", label: tr("Portrait") },
                    { value: "landscape", label: tr("Landscape") },
                  ],
                })
              : nativeSelect(s.orientation, v => patch({ orientation: v }), [
                  { value: "portrait", label: tr("Portrait") },
                  { value: "landscape", label: tr("Landscape") },
                ], square)
          ),
          ce(Field, { label: "Margin (mm)" },
            numberBox(s.marginMm, 0, 50, 1, n => patch({ marginMm: clamp(n, 0, 50) }))
          ),
          ce(Field, { label: "Units" },
            nativeSelect(s.units, v => patch({ units: v }), [
              { value: "auto", label: tr("Auto") },
              { value: "cm", label: tr("Centimetres") },
              { value: "inch", label: tr("Inches") },
              { value: "mm", label: tr("Millimetres") },
            ])
          )
        )
      ),
      ce(Section, { title: tr("Layout") },
        ce("div", { style: { display: "flex", flexDirection: "column", gap: 10 } },
          ce(Field, { label: "Arrangement" },
            nativeSelect(s.layout, v => patch({ layout: v }),
              LAYOUTS.map(l => ({ value: l.id, label: tr(l.label) })))
          ),
          s.layout === "contact-custom" && ce("div", { style: { display: "flex", gap: 8 } },
            ce(Field, { label: "Columns" },
              numberBox(s.contactCols, 1, 8, 1, n => patch({ contactCols: clamp(Math.round(n), 1, 8) }))
            ),
            ce(Field, { label: "Rows" },
              numberBox(s.contactRows, 1, 8, 1, n => patch({ contactRows: clamp(Math.round(n), 1, 8) }))
            )
          ),
          ce(Field, { label: "Gap (mm)" },
            numberBox(s.gapMm, 0, 5, 0.5, n => patch({ gapMm: clamp(n, 0, 5) }))
          ),
          ce(Field, { label: "Photo fit" },
            ui.SegmentedControl
              ? ce(ui.SegmentedControl, {
                  value: s.fitMode,
                  onChange: v => patch({ fitMode: v }),
                  options: [
                    { value: "contain", label: tr("Fit") },
                    { value: "cover", label: tr("Fill") },
                  ],
                })
              : nativeSelect(s.fitMode, v => patch({ fitMode: v }), [
                  { value: "contain", label: tr("Fit") },
                  { value: "cover", label: tr("Fill") },
                ])
          ),
          cellMm < 25 && ce("div", {
            style: { fontSize: 11, color: t("textMuted", "var(--color-text-muted)"), lineHeight: 1.4 },
          }, tr("Cells are smaller than 25 mm. Fine for a contact sheet, soft for a sharp print."))
        )
      ),
      ce(Section, { title: tr("Preview") },
        ce("div", { style: { display: "flex", flexDirection: "column", gap: 8 } },
          ui.Toggle
            ? ce(ui.Toggle, {
                checked: s.showRulers,
                label: tr("Rulers"),
                onChange: v => patch({ showRulers: v }),
              })
            : ce("label", { style: { display: "flex", gap: 6, alignItems: "center" } },
                ce("input", {
                  type: "checkbox", checked: s.showRulers,
                  onChange: e => patch({ showRulers: e.target.checked }),
                }),
                tr("Rulers")
              ),
          ui.Toggle
            ? ce(ui.Toggle, {
                checked: s.showMarginGuides,
                label: tr("Margin guides"),
                onChange: v => patch({ showMarginGuides: v }),
              })
            : ce("label", { style: { display: "flex", gap: 6, alignItems: "center" } },
                ce("input", {
                  type: "checkbox", checked: s.showMarginGuides,
                  onChange: e => patch({ showMarginGuides: e.target.checked }),
                }),
                tr("Margin guides")
              )
        )
      ),
      ce(Section, { title: tr("Captions") },
        ce("div", { style: { display: "flex", flexDirection: "column", gap: 8 } },
          ui.Toggle
            ? ce(ui.Toggle, {
                checked: s.showFilename,
                label: tr("Filename"),
                onChange: v => patch({ showFilename: v }),
              })
            : ce("label", { style: { display: "flex", gap: 6, alignItems: "center" } },
                ce("input", {
                  type: "checkbox", checked: s.showFilename,
                  onChange: e => patch({ showFilename: e.target.checked }),
                }),
                tr("Filename")
              ),
          ui.Toggle
            ? ce(ui.Toggle, {
                checked: s.showDate,
                label: tr("Capture date"),
                onChange: v => patch({ showDate: v }),
              })
            : ce("label", { style: { display: "flex", gap: 6, alignItems: "center" } },
                ce("input", {
                  type: "checkbox", checked: s.showDate,
                  onChange: e => patch({ showDate: e.target.checked }),
                }),
                tr("Capture date")
              )
        )
      ),
      ce("div", {
        style: {
          fontSize: 11, lineHeight: 1.45, margin: "12px 0",
          color: t("textMuted", "var(--color-text-muted)"),
        },
      }, hint, ce("br"), renderHint, ce("br"),
        tr("{count} per page · {size} · {ppi} ppi on output", { count: perPage, size: `${formatLength(pageW, unit)} × ${formatLength(pageH, unit)}`, ppi: PRINT_PPI })
      ),
      status.rendering && ui.ProgressBar && ce(ui.ProgressBar, {
        value: status.total ? status.done / status.total : 0,
      }),
      printBtn,
      stopBtn
    );
  }

  function Ruler({ orientation, lengthMm, unit, scale }) {
    const horizontal = orientation === "horizontal";
    const thickness = 22;
    const px = mmToCssPx(lengthMm) * scale;
    const majorMm = unit === "inch" ? 25.4 : 10;
    const minorMm = unit === "inch" ? 12.7 : 5;
    const ticks = [];
    for (let mm = 0; mm <= lengthMm + 0.01; mm += minorMm) {
      const major = Math.abs(mm / majorMm - Math.round(mm / majorMm)) < 0.001 || mm === 0;
      const pos = mmToCssPx(mm) * scale;
      const label = unit === "inch"
        ? String(Math.round((mm / 25.4) * 10) / 10)
        : unit === "mm"
          ? String(Math.round(mm))
          : String(Math.round(mm / 10));
      ticks.push(ce("div", {
        key: mm,
        style: horizontal
          ? { position: "absolute", left: pos, top: 0, width: 1, height: major ? 10 : 6, background: "#8a8a8a" }
          : { position: "absolute", top: pos, left: 0, height: 1, width: major ? 10 : 6, background: "#8a8a8a" },
      }));
      if (major && mm > 0) {
        ticks.push(ce("div", {
          key: "l" + mm,
          style: horizontal
            ? { position: "absolute", left: pos + 2, top: 9, fontSize: 9, color: "#666", lineHeight: 1 }
            : { position: "absolute", top: pos + 2, left: 11, fontSize: 9, color: "#666", lineHeight: 1 },
        }, label));
      }
    }
    return ce("div", {
      style: {
        position: "relative",
        width: horizontal ? px : thickness,
        height: horizontal ? thickness : px,
        flexShrink: 0,
        background: "#f4f4f4",
      },
    }, ...ticks);
  }

  function PagePreview({ s, pagePhotos, urls }) {
    const tr = useTr();
    const { w: pageW, h: pageH } = dimsOf(s);
    const lay = layoutOf(s);
    const showCaptions = s.showFilename || s.showDate;
    const empties = Math.max(0, lay.cols * lay.rows - pagePhotos.length);
    const unit = resolveUnit(s.units, typeof navigator !== "undefined" ? navigator.language : "en");
    const wPx = mmToCssPx(pageW);
    const hPx = mmToCssPx(pageH);
    const viewportRef = useRef(null);
    const [scale, setScale] = useState(1);

    useLayout(() => {
      const el = viewportRef.current;
      if (!el) return;
      const measure = () => {
        const ruler = s.showRulers ? 22 : 0;
        const availW = Math.max(1, el.clientWidth - ruler);
        const availH = Math.max(1, el.clientHeight - ruler);
        setScale(Math.min(availW / wPx, availH / hPx, 1));
      };
      measure();
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }, [wPx, hPx, s.showRulers]);

    const fit = s.fitMode === "cover" ? "cover" : "contain";
    const page = ce("div", {
      style: {
        width: wPx,
        height: hPx,
        transform: `scale(${scale})`,
        transformOrigin: "top left",
        background: "#fff",
        color: "#111",
        boxShadow: "0 12px 40px rgba(0,0,0,.45)",
        position: "relative",
        flexShrink: 0,
      },
    },
      ce("div", {
        style: {
          position: "absolute",
          inset: mmToCssPx(s.marginMm),
          display: "grid",
          gridTemplateColumns: `repeat(${lay.cols}, 1fr)`,
          gridTemplateRows: `repeat(${lay.rows}, 1fr)`,
          gap: mmToCssPx(s.gapMm),
        },
      },
        ...pagePhotos.map(photo => {
          const entry = urls[photo.id];
          const missing = !!(photo.missing || (entry && entry.missing));
          const src = missing ? "" : ((entry && entry.url) || photo.thumbnailUrl);
          const lines = captionLines(photo, s.showFilename, s.showDate);
          return ce("div", {
            key: photo.id,
            style: {
              display: "flex", flexDirection: "column",
              minWidth: 0, minHeight: 0, overflow: "hidden",
            },
          },
            ce("div", {
              style: {
                position: "relative", flex: "1 1 auto", minHeight: 0,
                background: "#f2f2f2", overflow: "hidden",
              },
            },
              src
                ? ce("img", {
                    src,
                    alt: photo.filename || "",
                    style: {
                      position: "absolute", inset: 0,
                      width: "100%", height: "100%",
                      objectFit: fit, display: "block",
                    },
                  })
                : ce("div", {
                    style: {
                      position: "absolute", inset: 0,
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: "#999", fontSize: 11,
                    },
                  }, missing ? tr("Original file is missing") : tr("No preview"))
            ),
            showCaptions && ce("div", {
              style: {
                flex: "0 0 auto",
                paddingTop: "1.2mm",
                font: `${PRINT_LAYOUT.captionFontPt}pt/${PRINT_LAYOUT.captionLinePt}pt system-ui, sans-serif`,
                color: "#222", textAlign: "center",
              },
            }, ...lines.map((line, i) => ce("div", {
              key: i,
              style: { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
            }, line)))
          );
        }),
        ...Array.from({ length: empties }, (_, i) =>
          ce("div", { key: "empty-" + i })
        )
      ),
      s.showMarginGuides && ce("div", {
        style: {
          position: "absolute",
          inset: mmToCssPx(s.marginMm),
          border: "1px dashed rgba(0,0,0,.35)",
          pointerEvents: "none",
        },
      })
    );

    return ce("div", {
      ref: viewportRef,
      style: {
        width: "100%", height: "100%", minHeight: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
        overflow: "hidden",
      },
    },
      ce("div", {
        style: { display: "flex", flexDirection: "column", alignItems: "flex-start" },
      },
        s.showRulers && ce("div", { style: { display: "flex" } },
          ce("div", { style: { width: 22, height: 22, flexShrink: 0, background: "#f4f4f4" } }),
          ce(Ruler, { orientation: "horizontal", lengthMm: pageW, unit, scale })
        ),
        ce("div", { style: { display: "flex", alignItems: "flex-start" } },
          s.showRulers && ce(Ruler, { orientation: "vertical", lengthMm: pageH, unit, scale }),
          ce("div", {
            style: {
              width: wPx * scale,
              height: hPx * scale,
              position: "relative",
              overflow: "hidden",
            },
          }, page)
        )
      )
    );
  }

  function PrintModule() {
    const tr = useTr();
    const [s, patch] = useSettings();
    const photos = useSelectedPhotos();
    const [pageIndex, setPageIndex] = useState(0);
    const [printing, setPrinting] = useState(() => printJob.get().running);
    useEffect(() => printJob.subscribe(job => setPrinting(job.running)), []);

    const { w: pageW, h: pageH } = dimsOf(s);
    const lay = layoutOf(s);
    const perPage = lay.cols * lay.rows;
    const pageCount = Math.max(1, Math.ceil(photos.length / perPage) || 1);
    const safePage = Math.min(pageIndex, pageCount - 1);
    const pagePhotos = photos.slice(safePage * perPage, safePage * perPage + perPage);

    const previewEdge = useMemo(() => {
      const cellMm = cellLongEdgeMm(pageW, pageH, s.marginMm, lay.cols, lay.rows, s.gapMm);
      return Math.min(PREVIEW_LONG_EDGE, mmToPx(cellMm, 150));
    }, [pageW, pageH, s.marginMm, s.gapMm, lay.cols, lay.rows]);

    const photoKey = photos.map(p => p.id).join("|");
    const [urls, status] = usePreviewUrls(photos, previewEdge);

    useEffect(() => { setPageIndex(0); }, [photoKey, s.layout, s.contactCols, s.contactRows]);

    const doPrint = useCallback(async () => {
      if (!photos.length || printJob.get().running) return;
      const controller = new AbortController();
      printJob.set({ running: true, controller });
      try {
        await sendToOutput(photos, s, controller.signal);
      } catch (err) {
        if (!(controller.signal.aborted || (err && err.name === "AbortError"))) {
          console.error("[safelight-print]", err);
          alert(tr("Print error: {message}", { message: tr(String(err.message || err)) }));
        }
      } finally {
        printJob.set({ running: false, controller: null });
      }
    }, [photos, s]);

    const go = dir => setPageIndex(i => Math.max(0, Math.min(pageCount - 1, i + dir)));

    const navBtn = (label, enabled, fn) => ui.Button
      ? ce(ui.Button, { size: "sm", disabled: !enabled, onClick: fn }, label)
      : ce("button", {
          type: "button", disabled: !enabled, onClick: fn,
          style: { padding: "4px 8px", fontSize: 11 },
        }, label);

    return ce("div", {
      style: {
        display: "flex", flexDirection: "column",
        height: "100%", width: "100%", minHeight: 0,
        background: t("surface0", "var(--color-surface-0)"),
        color: t("textPrimary", "var(--color-text-primary)"),
        boxSizing: "border-box",
      },
    },
      ce("div", {
        style: {
          display: "flex", alignItems: "center", gap: 8,
          padding: "8px 12px",
          borderBottom: `1px solid ${t("borderSubtle", "var(--color-border-subtle)")}`,
          flexShrink: 0,
        },
      },
        navBtn("‹", safePage > 0, () => go(-1)),
        ce("span", {
          style: { fontSize: 11, color: t("textSecondary", "var(--color-text-secondary)") },
        }, photos.length
          ? tr("Page {page} of {count}", { page: safePage + 1, count: pageCount })
          : tr("No photos selected")),
        navBtn("›", safePage < pageCount - 1, () => go(1)),
        ce("span", { style: { flex: 1 } }),
        status.rendering && ce("span", {
          style: { fontSize: 11, color: t("textMuted", "var(--color-text-muted)") },
        }, tr("Rendering {done}/{total}…", { done: status.done, total: status.total })),
        (printing || status.rendering) && (ui.Button
          ? ce(ui.Button, { size: "sm", onClick: stopOutput }, tr("Stop"))
          : ce("button", {
              type: "button",
              onClick: stopOutput,
              style: { padding: "4px 10px", fontSize: 11 },
            }, tr("Stop"))),
        ui.Button
          ? ce(ui.Button, {
              variant: "primary", size: "sm",
              disabled: printing || status.rendering || photos.length === 0,
              onClick: doPrint,
            }, printing ? tr("Printing…") : tr("Print"))
          : ce("button", {
              type: "button",
              disabled: printing || status.rendering || photos.length === 0,
              onClick: doPrint,
              style: { padding: "4px 12px", fontSize: 11, fontWeight: 600 },
            }, printing ? tr("Printing…") : tr("Print"))
      ),
      ce("div", {
        style: {
          flex: 1, minHeight: 0, display: "flex",
          alignItems: "center", justifyContent: "center",
          padding: 16, overflow: "hidden",
        },
      },
        photos.length === 0
          ? ce("div", {
              style: {
                color: t("textMuted", "var(--color-text-muted)"),
                fontSize: 13, textAlign: "center", lineHeight: 1.5,
              },
            }, tr("Select one or more photos in the Library,"), ce("br"),
              tr("then return here to lay out the page."))
          : ce(PagePreview, { s, pagePhotos, urls })
      ),
      photos.length > 0 && ce("div", {
        style: {
          flexShrink: 0, height: 76, display: "flex", gap: 6,
          padding: "8px 12px", overflowX: "auto",
          borderTop: `1px solid ${t("borderSubtle", "var(--color-border-subtle)")}`,
          background: t("surface1", "var(--color-surface-1)"),
        },
      },
        ...photos.map((photo, i) => {
          const onPage = Math.floor(i / perPage) === safePage;
          const src = photo.missing ? "" : ((urls[photo.id] && urls[photo.id].url) || photo.thumbnailUrl);
          return ce("button", {
            key: photo.id,
            type: "button",
            title: photo.filename || "",
            onClick: () => setPageIndex(Math.floor(i / perPage)),
            style: {
              padding: 0, border: onPage
                ? `2px solid ${t("accent", "var(--color-accent)")}`
                : `1px solid ${t("border", "var(--color-border)")}`,
              borderRadius: 3, background: "transparent", cursor: "pointer",
              width: 56, height: 56, overflow: "hidden", flexShrink: 0,
            },
          },
            src
              ? ce("img", {
                  src, alt: "",
                  style: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
                })
              : null
          );
        })
      )
    );
  }

  function PrintSettingsPanel() {
    const tr = useTr();
    const [s, patch] = useSettings();
    const photos = useSelectedPhotos();
    const [printing, setPrinting] = useState(() => printJob.get().running);
    useEffect(() => printJob.subscribe(job => setPrinting(job.running)), []);
    const lay = layoutOf(s);
    const perPage = lay.cols * lay.rows;
    const pageCount = Math.max(1, Math.ceil((photos.length || 1) / perPage));
    const [status, setStatus] = useState(() => previewStatus.get());
    useEffect(() => previewStatus.subscribe(setStatus), []);

    const onPrint = useCallback(async () => {
      if (!photos.length || printJob.get().running) return;
      const controller = new AbortController();
      printJob.set({ running: true, controller });
      try {
        await sendToOutput(photos, s, controller.signal);
      } catch (err) {
        if (!(controller.signal.aborted || (err && err.name === "AbortError"))) {
          console.error("[safelight-print]", err);
          alert(tr("Print error: {message}", { message: tr(String(err.message || err)) }));
        }
      } finally {
        printJob.set({ running: false, controller: null });
      }
    }, [photos, s]);

    return ce(SettingsForm, {
      s, patch, photos, pageCount, perPage, status, printing, onPrint, onStop: stopOutput,
    });
  }

  function LibraryPrintButton() {
    const tr = useTr();
    const go = () => {
      if (api.navigation && typeof api.navigation.goTo === "function") {
        api.navigation.goTo(MODULE_ID);
      }
    };
    if (ui.Button) {
      return ce(ui.Button, { size: "sm", onClick: go, title: tr("Open Print module") }, tr("Print"));
    }
    return ce("button", { type: "button", onClick: go, style: { fontSize: 11, padding: "4px 8px" } }, tr("Print"));
  }

  if (typeof api.registerModule === "function") {
    api.registerModule({
      id: MODULE_ID,
      label: "Print",
      component: PrintModule,
      order: 40,
      defaultLayout: {
        rails: [
          { side: "right", width: 280, panels: [PANEL_ID] },
        ],
      },
    });
  }

  api.registerPanel({
    id: PANEL_ID,
    title: "Print settings",
    component: PrintSettingsPanel,
    modules: [MODULE_ID],
    fill: true,
    defaultDock: {
      module: typeof api.registerModule === "function" ? MODULE_ID : "library",
      direction: "right",
      order: 1,
      width: 280,
    },
  });

  if (typeof api.registerSlot === "function") {
    api.registerSlot({
      id: "safelight-print.library-toolbar",
      slot: "library-toolbar",
      order: 80,
      component: LibraryPrintButton,
    });
  }

  if (typeof api.registerKeybinding === "function" && api.navigation) {
    api.registerKeybinding({
      id: "safelight-print.open",
      label: "Switch to Print module",
      category: "General",
      defaultCombo: "Ctrl+Shift+P",
      handler: () => api.navigation.goTo(MODULE_ID),
    });
  }
}

export function deactivate() {
  const el = document.getElementById(PRINT_FRAME_ID);
  if (el) el.remove();
}

export {
  paperDims,
  resolveLayout,
  cellLongEdgeMm,
  preferredLengthUnit,
  resolveUnit,
  formatLength,
  unitToMm,
  mmToUnit,
  buildPrintDocument,
  PRINT_LAYOUT,
};
