/* ============================================================
   PDF Editor — all client-side logic (no framework, no server)
   - pdf.js  renders pages to <canvas>
   - pdf-lib applies edits and exports the PDF
   - All coordinates are stored in PDF points, origin = top-left
     of the page as displayed with rotation 0 (the "A-space").
   ============================================================ */
'use strict';

/* Version marker — visible in the header and on window, so the deployed
   copy can be verified after upload. */
window.__PDF_EDITOR_VERSION = '1.5';

/* ---------------- 0. Library setup ---------------- */
if (typeof pdfjsLib === 'undefined') {
  alert('pdf.js failed to load from the CDN. Check your connection and reload.');
  throw new Error('pdfjsLib missing');
}
if (typeof PDFLib === 'undefined') {
  alert('pdf-lib failed to load from the CDN. Check your connection and reload.');
  throw new Error('PDFLib missing');
}
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js';
const { PDFDocument, StandardFonts, rgb, degrees, PDFTextField, PDFCheckBox, PDFDropdown, PDFName, PDFString, PDFHexString, PDFNumber } = PDFLib;

/* ---------------- 1. DOM refs ---------------- */
const $ = (id) => document.getElementById(id);
const els = {
  fileInput: $('fileInput'), mergeInput: $('mergeInput'), imageInput: $('imageInput'),
  docName: $('docName'), dirtyDot: $('dirtyDot'),
  btnOpen: $('btnOpen'), btnEmptyOpen: $('btnEmptyOpen'), btnDownload: $('btnDownload'),
  btnUndo: $('btnUndo'), btnRedo: $('btnRedo'), btnTheme: $('btnTheme'), btnMenu: $('btnMenu'),
  menu: $('menu'), toolbar: $('toolbar'), mobileBar: $('mobileBar'),
  pages: $('pages'), viewer: $('viewer'), emptyState: $('emptyState'),
  thumbs: $('thumbs'), thumbStrip: $('thumbStrip'), pageCountLabel: $('pageCountLabel'),
  sidebar: $('sidebar'), props: $('props'),
  btnCollapseSidebar: $('btnCollapseSidebar'), btnShowSidebar: $('btnShowSidebar'),
  btnCollapseProps: $('btnCollapseProps'), btnShowProps: $('btnShowProps'),
  pageInput: $('pageInput'), pageTotal: $('pageTotal'),
  btnPrevPage: $('btnPrevPage'), btnNextPage: $('btnNextPage'),
  btnZoomOut: $('btnZoomOut'), btnZoomIn: $('btnZoomIn'), zoomSlider: $('zoomSlider'),
  zoomLabel: $('zoomLabel'), btnFitWidth: $('btnFitWidth'), btnFitPage: $('btnFitPage'), btnSign: $('btnSign'),
  propColor: $('propColor'), colorSwatches: $('colorSwatches'), hlSwatches: $('hlSwatches'),
  propFontSize: $('propFontSize'), propBold: $('propBold'), propItalic: $('propItalic'),
  propWidth: $('propWidth'), propWidthVal: $('propWidthVal'),
  propFill: $('propFill'), propFillOpacity: $('propFillOpacity'), propFillOpacityVal: $('propFillOpacityVal'),
  btnDeleteSelection: $('btnDeleteSelection'), exportInfo: $('exportInfo'),
  btnRotateL: $('btnRotateL'), btnRotateR: $('btnRotateR'), btnDupPage: $('btnDupPage'), btnDelPage: $('btnDelPage'),
  btnMerge2: $('btnMerge2'), btnSplit2: $('btnSplit2'), btnPageNum2: $('btnPageNum2'), btnWatermark2: $('btnWatermark2'),
  modalBackdrop: $('modalBackdrop'), toast: $('toast'),
  sigPad: $('sigPad'), savedSigs: $('savedSigs'), digiName: $('digiName'), digiEmail: $('digiEmail'), digiReason: $('digiReason'), p12File: $('p12File'), p12Password: $('p12Password'), btnDigitalSign: $('btnDigitalSign'),
  hintText: $('hintText'), draftStatus: $('draftStatus'),
  sigBanner: $('sigBanner'), btnSigBannerClose: $('btnSigBannerClose'),
  findBar: $('findBar'), findInput: $('findInput'), findCount: $('findCount'),
  btnFind: $('btnFind'), btnFindPrev: $('btnFindPrev'), btnFindNext: $('btnFindNext'), btnFindClose: $('btnFindClose'),
  loadingOverlay: $('loadingOverlay'), loadingText: $('loadingText'), loadingFill: $('loadingFill'),
  tourOverlay: $('tourOverlay'), tourDots: $('tourDots'), tourTitle: $('tourTitle'), tourText: $('tourText'),
  tourDontShow: $('tourDontShow'), btnTourSkip: $('btnTourSkip'), btnTourNext: $('btnTourNext'),
  modalDraft: $('modalDraft'), draftInfo: $('draftInfo'), btnDraftResume: $('btnDraftResume'), btnDraftDiscard: $('btnDraftDiscard'),
  modalLink: $('modalLink'), linkUrl: $('linkUrl'), btnLinkAdd: $('btnLinkAdd'), btnLinkCancel: $('btnLinkCancel'),
  thumbMenu: $('thumbMenu'), thumbRotateL: $('thumbRotateL'), thumbRotateR: $('thumbRotateR'),
  thumbDuplicate: $('thumbDuplicate'), thumbDelete: $('thumbDelete'),
  btnHelp: $('btnHelp'), printArea: $('printArea'), tooltip: $('tooltip'), menuInstallApp: $('menuInstallApp'), menuFullscreen: $('menuFullscreen'), menuTheme: $('menuTheme'),
  btnMobileProps: $('btnMobileProps'), btnMobileUndo: $('btnMobileUndo'), btnMobileRedo: $('btnMobileRedo'),
  btnMobileZoomOut: $('btnMobileZoomOut'), btnMobileZoomIn: $('btnMobileZoomIn'), btnMobileFit: $('btnMobileFit'),
  stampPicker: $('stampPicker'), btnResetCrop: $('btnResetCrop'), formHint: $('formHint'),
};
const TOOL_BUTTONS = document.querySelectorAll('.tool-btn');

/* ---------------- 2. State ---------------- */
const state = {
  loaded: false,
  fileName: '',
  // sources: [{ bytes: Uint8Array, pdfjs: PDFDocumentProxy|null, label }]
  sources: [],
  // pages: [{ source, srcIndex, rotation, annotations, blank|null, w, h }]
  // w/h = page size in points, in A-space (rotation 0 display)
  pages: [],
  currentPage: 0,
  scale: 1,            // CSS px per PDF point (1.0 = 100%)
  tool: 'select',
  selection: null,     // { page, ann }
  selectedPages: new Set(), // for extraction (thumbnail multi-select)
  pageNumbers: null,   // { position, format, size, start }
  watermark: null,     // { text, opacity, size, angle, color }
  signatures: [],      // dataURLs
  signedDoc: false,    // true when the opened PDF carries a digital signature
  dirty: false,
  // current tool settings (also shown in the properties panel)
  settings: {
    color: '#ff0000', fontSize: 16, bold: false, italic: false,
    width: 2, fill: true, fillOpacity: 100,
    highlight: '#ffeb3b',
  },
  // transient interaction state
  gesture: null,       // { type, ... } while a pointer gesture is active
  pendingImagePoint: null, // { page } where an image should be placed
  pendingSigPoint: null,   // { page } where a signature should be placed
  // polish: new tools & features
  stamp: 'approved',   // selected stamp kind
  cropDraft: null,      // in-progress crop rect { page, x, y, w, h }
  pendingLinkRect: null, // { page, x, y, w, h } awaiting a URL
  formFields: [],       // detected AcroForm fields { name, kind, source, srcIndex, x, y, w, h, value, options }
  formFieldsVersion: 0, // bumped when fields are (re)detected
  formValues: {},       // field name -> filled value
  findQuery: '', findMatches: [], findIndex: -1, findActive: null,
  draftPending: null,   // draft found on disk, awaiting a matching file
};
const renderedPages = new Set();   // indices of pages already rendered at current scale
let pdfjsPageCache = new Map();    // "source:srcIndex" -> PDFPageProxy
const pageCanvasCache = new Map(); // render key -> rendered <canvas> (reused across re-renders)
const textContentCache = new Map(); // "source:srcIndex" -> pdf.js text content (find / edit-text)
let tapStart = null;               // in-progress tap in Select mode (tap-to-edit hit-testing)

/* Contextual hints shown under the toolbar, one per tool. */
const HINTS = {
  select: 'Tap any text to edit it, or tap a dotted blank to fill it in. Click an annotation to select it; drag to move it, drag a corner to resize.',
  text: 'Click anywhere to add text. Type, then click away to place it.',
  draw: 'Drag to draw a freehand stroke.',
  highlight: 'Drag over text to highlight it.',
  rect: 'Drag to draw a rectangle.',
  ellipse: 'Drag to draw an ellipse.',
  line: 'Drag to draw a line.',
  arrow: 'Drag to draw an arrow.',
  image: 'Click a page to place an image there.',
  signature: 'Click a page to place your signature there.',
  whiteout: 'Drag over content to cover it with white.',
  eraser: 'Click an annotation to delete it.',
  edittext: 'Click existing text to replace it — it is covered with white and you type the new text.',
  redact: 'Drag over content to cover it with a solid black bar. Redact covers content; it does not remove the underlying text.',
  stamp: 'Pick a stamp below, then click a page to place it. Stamps can be moved and resized.',
  crop: 'Drag a rectangle around the area to keep. Everything outside is cut on export.',
  link: 'Drag a rectangle on a page, then enter the URL. The link works in the downloaded PDF.',
};
function updateHintBar() {
  if (!els.hintText) return;
  els.hintText.textContent = state.loaded
    ? (HINTS[state.tool] || '')
    : 'Open a PDF to start editing.';
}
/* Redraw only the overlays of pages currently on screen (cheap canvas
   redraw — no PDF re-render). Used on tool change, find jumps, etc. */
function redrawVisibleOverlays() {
  if (!state.pages.length) return;
  const rect = els.viewer.getBoundingClientRect();
  state.pages.forEach((_, idx) => {
    const el = els.pages.children[idx];
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > rect.top - 400 && r.top < rect.bottom + 400) drawOverlay(idx);
  });
}
/* Loading overlay with progress (PDF parsing). */
function showLoading(text, frac) {
  els.loadingOverlay.classList.remove('hidden');
  if (text != null) els.loadingText.textContent = text;
  if (frac != null) els.loadingFill.style.width = Math.round(clamp(frac, 0, 1) * 100) + '%';
}
function hideLoading() {
  els.loadingOverlay.classList.add('hidden');
  els.loadingFill.style.width = '0';
}

/* ---------------- 3. Utilities ---------------- */
let uidCounter = 1;
const uid = () => 'a' + (uidCounter++) + Date.now().toString(36);

function toast(msg, ms = 3200) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.add('hidden'), ms);
}

async function downloadBlob(blob, filename) {
  if (window.AndroidBridge && window.AndroidBridge.saveFile) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
    window.AndroidBridge.saveFile(filename, blob.type || 'application/pdf', btoa(bin));
    return;
  }
  if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.saveFile) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
    window.webkit.messageHandlers.saveFile.postMessage({ filename, mime: blob.type || 'application/pdf', base64: btoa(bin) });
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 500);
}
function formatBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / (1024 * 1024)).toFixed(2) + ' MB';
}
function hexToRgb01(hex) {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return { r: parseInt(v.slice(0, 2), 16) / 255, g: parseInt(v.slice(2, 4), 16) / 255, b: parseInt(v.slice(4, 6), 16) / 255 };
}
function pdfRgb(hex) { const c = hexToRgb01(hex); return rgb(c.r, c.g, c.b); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

/* ---- Coordinate mapping (A-space <-> screen) ---- */
/* A-space: PDF points, origin top-left of the page displayed at rotation 0.
   Screen: CSS px inside the page element, origin top-left. */
function aToScreen(pg, x, y) {
  const s = state.scale, { w, h } = pg;
  switch (pg.rotation) {
    case 90:  return [(h - y) * s, x * s];
    case 180: return [(w - x) * s, (h - y) * s];
    case 270: return [y * s, (w - x) * s];
    default:  return [x * s, y * s];
  }
}
function screenToA(pg, sx, sy) {
  const s = state.scale, { w, h } = pg;
  const X = sx / s, Y = sy / s;
  switch (pg.rotation) {
    case 90:  return [Y, h - X];
    case 180: return [w - X, h - Y];
    case 270: return [w - Y, X];
    default:  return [X, Y];
  }
}
/* Display size of a page element in CSS px at the current scale. */
function displaySize(pg) {
  const s = state.scale;
  return (pg.rotation === 90 || pg.rotation === 270)
    ? { w: pg.h * s, h: pg.w * s }
    : { w: pg.w * s, h: pg.h * s };
}

/* ---------------- 4. History (undo / redo) ---------------- */
const history = { stack: [], redoStack: [], MAX: 60 };
function snapshot() {
  // JSON clone: structuredClone would throw on the cached HTMLImageElement
  // stored on image annotations (clonePlain drops the _img key).
  return clonePlain({
    pages: state.pages,
    pageNumbers: state.pageNumbers,
    watermark: state.watermark,
    formValues: state.formValues || {},
  });
}
/* Deep-clone plain data, dropping the non-serialisable _img cache. */
function clonePlain(obj) {
  return JSON.parse(JSON.stringify(obj, (k, v) => (k === '_img' ? undefined : v)));
}
/* Re-create Image objects for image annotations after a restore/clone. */
function rehydrateImages() {
  state.pages.forEach((pg, idx) => {
    pg.annotations.forEach((ann) => {
      if (ann.type === 'image' && ann.dataUrl && !ann._img) {
        const img = new Image();
        img.onload = () => drawOverlay(idx);
        img.src = ann.dataUrl;
        ann._img = img;
      }
    });
  });
}
function pushHistory() {
  history.stack.push(snapshot());
  if (history.stack.length > history.MAX) history.stack.shift();
  history.redoStack.length = 0;
  updateUndoButtons();
}
function applySnapshot(snap) {
  state.pages = snap.pages;
  state.pageNumbers = snap.pageNumbers;
  state.watermark = snap.watermark;
  if (snap.formValues) { state.formValues = snap.formValues; state.formFieldsVersion++; }
  state.selection = null;
  state.selectedPages = new Set();
  state.currentPage = clamp(state.currentPage, 0, Math.max(0, state.pages.length - 1));
  renderedPages.clear();
  rehydrateImages();
  rebuildPagesDOM();
  renderThumbs();
  setDirty(true);
  updateUndoButtons();
  updateDocInfo();
}
function undo() {
  if (!history.stack.length) return;
  history.redoStack.push(snapshot());
  applySnapshot(history.stack.pop());
  updateUndoButtons();
}
function redo() {
  if (!history.redoStack.length) return;
  history.stack.push(snapshot());
  applySnapshot(history.redoStack.pop());
  updateUndoButtons();
}
function updateUndoButtons() {
  els.btnUndo.disabled = history.stack.length === 0;
  els.btnRedo.disabled = history.redoStack.length === 0;
}

function setDirty(d) {
  state.dirty = d;
  els.dirtyDot.classList.toggle('hidden', !d);
  document.title = (d ? '● ' : '') + 'PDF Editor — Edit PDFs in your browser';
  if (d && state.loaded) scheduleDraftSave();
}
window.addEventListener('beforeunload', (e) => {
  if (state.dirty) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------------- 5. Theme ---------------- */
function setTheme(t) {
  document.body.dataset.theme = t;
  els.btnTheme.textContent = t === 'dark' ? '☀️' : '🌙';
  try { localStorage.setItem('pdf-editor-theme', t); } catch (_) { /* storage unavailable */ }
}
const toggleTheme = () => setTheme(document.body.dataset.theme === 'dark' ? 'light' : 'dark');
els.btnTheme.addEventListener('click', toggleTheme);
if (els.menuTheme) els.menuTheme.addEventListener('click', () => { els.menu.classList.add('hidden'); toggleTheme(); });
try {
  const saved = localStorage.getItem('pdf-editor-theme');
  if (saved) setTheme(saved);
  const sigs = JSON.parse(localStorage.getItem('pdf-editor-sigs') || '[]');
  if (Array.isArray(sigs)) state.signatures = sigs.slice(0, 8);
} catch (_) { /* storage unavailable */ }

/* ---------------- 6. Document loading ---------------- */
async function loadPdfBytes(bytes, fileName) {
  const pdfjsDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  const sourceIndex = state.sources.length;
  state.sources.push({ bytes, pdfjs: pdfjsDoc, label: fileName });
  const pages = [];
  for (let i = 1; i <= pdfjsDoc.numPages; i++) {
    showLoading(`Loading page ${i} of ${pdfjsDoc.numPages}…`, i / pdfjsDoc.numPages);
    const pg = await pdfjsDoc.getPage(i);
    const intrinsic = pg.rotate || 0;
    const vp = pg.getViewport({ scale: 1, rotation: intrinsic });
    pages.push({
      source: sourceIndex, srcIndex: i - 1, rotation: 0, intrinsic,
      annotations: [], blank: null, w: vp.width, h: vp.height,
    });
  }
  return pages;
}

async function openPdfFile(file) {
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    toast('Please choose a PDF file.');
    return;
  }
  if (state.loaded && state.dirty) {
    if (!confirm('You have unsaved changes. Open another PDF and discard them?')) return;
  }
  try {
    showLoading('Opening ' + file.name + '…', 0);
    const bytes = new Uint8Array(await file.arrayBuffer());
    await resetDocument();
    const pages = await loadPdfBytes(bytes, file.name);
    state.pages = pages;
    state.fileName = file.name;
    state.loaded = true; document.body.classList.add('doc-loaded');
    history.stack = []; history.redoStack = [];
    state.currentPage = 0;
    renderedPages.clear();
    setDirty(false);
    els.emptyState.classList.add('hidden');
    els.btnDownload.disabled = false;
    els.thumbStrip.classList.remove('hidden');
    rebuildPagesDOM();
    renderThumbs();
    updateDocInfo();
    setScale(fitScale('width'));
    scrollToPage(0, 'instant');
    await detectFormFields();
    await checkSignedDocument(); // /Sig fields were checked in detectFormFields; this scans page text for e-sign stamps
    hideLoading();
    updateHintBar();
    checkDraftResume();
    toast(`Opened ${file.name} — ${pages.length} page${pages.length === 1 ? '' : 's'}.`);
  } catch (err) {
    hideLoading();
    console.error(err);
    toast('Could not open that PDF: ' + (err && err.message ? err.message : err));
  }
}

async function resetDocument() {
  state.sources = [];
  state.pages = [];
  state.pageNumbers = null;
  state.watermark = null;
  state.selection = null;
  state.selectedPages = new Set();
  state.currentPage = 0;
  renderedPages.clear();
  pdfjsPageCache = new Map();
  pageCanvasCache.clear();
  textContentCache.clear();
  state.formFields = [];
  state.formValues = {};
  state.formFieldsVersion++;
  state.signedDoc = false;
  if (els.sigBanner) els.sigBanner.classList.add('hidden');
  state.findQuery = ''; state.findMatches = []; state.findIndex = -1; state.findActive = null;
  state.cropDraft = null; state.pendingLinkRect = null;
  els.findBar.classList.add('hidden');
  els.pages.innerHTML = '';
  els.thumbs.innerHTML = '';
  els.thumbStrip.innerHTML = '';
  updateHintBar();
  updateFindUI();
}

function updateDocInfo() {
  const n = state.pages.length;
  els.docName.textContent = state.loaded
    ? `${state.fileName} — ${n} page${n === 1 ? '' : 's'}`
    : 'No file open';
  els.pageTotal.textContent = n;
  els.pageInput.value = n ? state.currentPage + 1 : 1;
  els.pageInput.max = Math.max(1, n);
  els.pageCountLabel.textContent = n ? `${n} page${n === 1 ? '' : 's'}` : 'No pages';
}

/* ---------------- 7. Rendering: pages ---------------- */
function pageEl(pg, idx) {
  const el = document.createElement('div');
  el.className = 'page';
  el.dataset.index = idx;
  const d = displaySize(pg);
  el.style.width = d.w + 'px';
  el.style.height = d.h + 'px';
  const render = document.createElement('canvas');
  render.className = 'render';
  const annot = document.createElement('canvas');
  annot.className = 'annot';
  el.appendChild(render);
  el.appendChild(annot);
  return el;
}

function rebuildPagesDOM() {
  els.pages.innerHTML = '';
  state.pages.forEach((pg, idx) => els.pages.appendChild(pageEl(pg, idx)));
  if (state.pages.length) {
    els.emptyState.classList.add('hidden');
    els.thumbStrip.classList.remove('hidden');
  } else {
    els.emptyState.classList.remove('hidden');
    els.thumbStrip.classList.add('hidden');
  }
  observePages();
  updateDocInfo();
}

async function getPdfjsPage(pg) {
  const key = pg.source + ':' + pg.srcIndex;
  if (pdfjsPageCache.has(key)) return pdfjsPageCache.get(key);
  const src = state.sources[pg.source];
  if (!src || !src.pdfjs) return null;
  const page = await src.pdfjs.getPage(pg.srcIndex + 1);
  pdfjsPageCache.set(key, page);
  return page;
}

async function renderPage(idx) {
  const pg = state.pages[idx];
  if (!pg) return;
  const el = els.pages.children[idx];
  if (!el) return;
  const d = displaySize(pg);
  el.style.width = d.w + 'px';
  el.style.height = d.h + 'px';
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Cache the rendered page image: only re-render through pdf.js when the
  // page, rotation or zoom actually changed.
  const renderKey = [idx, pg.source, pg.srcIndex, pg.rotation, state.scale, pg.blank ? 'blank' : ''].join('|');
  const cached = pageCanvasCache.get(renderKey);
  let renderCanvas = el.querySelector('canvas.render');
  const annotCanvas = el.querySelector('canvas.annot');
  annotCanvas.width = Math.max(1, Math.round(d.w * dpr));
  annotCanvas.height = Math.max(1, Math.round(d.h * dpr));
  annotCanvas.style.width = d.w + 'px';
  annotCanvas.style.height = d.h + 'px';

  if (cached && cached.width === Math.max(1, Math.round(d.w * dpr)) && cached.height === Math.max(1, Math.round(d.h * dpr))) {
    cached.style.width = d.w + 'px';
    cached.style.height = d.h + 'px';
    if (renderCanvas !== cached) renderCanvas.replaceWith(cached);
  } else {
    renderCanvas.width = Math.max(1, Math.round(d.w * dpr));
    renderCanvas.height = Math.max(1, Math.round(d.h * dpr));
    renderCanvas.style.width = d.w + 'px';
    renderCanvas.style.height = d.h + 'px';
    if (pg.blank) {
      const ctx = renderCanvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, d.w, d.h);
    } else {
      const pdfPage = await getPdfjsPage(pg);
      if (!pdfPage) return;
      const viewport = pdfPage.getViewport({ scale: state.scale, rotation: ((pg.intrinsic || 0) + pg.rotation) % 360 });
      const ctx = renderCanvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      await pdfPage.render({ canvasContext: ctx, viewport }).promise;
    }
    pageCanvasCache.set(renderKey, renderCanvas);
    if (pageCanvasCache.size > 60) pageCanvasCache.delete(pageCanvasCache.keys().next().value);
  }
  drawOverlay(idx);
  renderedPages.add(idx);
  // Pre-warm the text layer so tap-to-edit can open the editor (and the
  // keyboard) synchronously inside the tap gesture.
  ensureTextContent(idx).catch(() => { /* text lookup failed — tap does nothing */ });
}

function drawOverlay(idx) {
  const pg = state.pages[idx];
  const el = els.pages.children[idx];
  if (!pg || !el) return;
  const annotCanvas = el.querySelector('canvas.annot');
  const d = displaySize(pg);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const ctx = annotCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, d.w, d.h);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  for (const ann of pg.annotations) drawAnnotation(ctx, pg, ann);
  if (state.pageNumbers) drawPageNumberPreview(ctx, pg, idx);
  if (state.watermark) drawWatermarkPreview(ctx, pg);

  // crop rectangle: dim everything outside the area to keep
  const cropRect = pg.crop || (state.cropDraft && state.cropDraft.page === idx ? state.cropDraft : null);
  if (cropRect && cropRect.w > 0 && cropRect.h > 0) {
    const [cx1, cy1] = aToScreen(pg, cropRect.x, cropRect.y);
    const [cx2, cy2] = aToScreen(pg, cropRect.x + cropRect.w, cropRect.y + cropRect.h);
    const rx = Math.min(cx1, cx2), ry = Math.min(cy1, cy2);
    const rw = Math.abs(cx2 - cx1), rh = Math.abs(cy2 - cy1);
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(0, 0, d.w, ry);
    ctx.fillRect(0, ry + rh, d.w, d.h - ry - rh);
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, d.w - rx - rw, rh);
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.restore();
  }

  // find matches on this page
  if (state.findQuery && state.findMatches.length) {
    for (const m of state.findMatches) {
      if (m.page !== idx) continue;
      const [hx1, hy1] = aToScreen(pg, m.x, m.y);
      const [hx2, hy2] = aToScreen(pg, m.x + m.w, m.y + m.h);
      const active = state.findActive === m;
      ctx.fillStyle = active ? 'rgba(255, 193, 7, 0.65)' : 'rgba(255, 235, 59, 0.45)';
      ctx.fillRect(Math.min(hx1, hx2), Math.min(hy1, hy2), Math.abs(hx2 - hx1), Math.abs(hy2 - hy1));
      if (active) {
        ctx.strokeStyle = '#e65100'; ctx.lineWidth = 1.5;
        ctx.strokeRect(Math.min(hx1, hx2), Math.min(hy1, hy2), Math.abs(hx2 - hx1), Math.abs(hy2 - hy1));
      }
    }
  }

  // form fields (DOM inputs, only in Select mode)
  renderFormFields(idx);

  // selection box
  if (state.selection && state.selection.page === idx) {
    const ann = state.selection.ann;
    const box = annotationBox(ann);
    if (box) {
      const [x1, y1] = aToScreen(pg, box.x, box.y);
      const [x2, y2] = aToScreen(pg, box.x + box.w, box.y + box.h);
      const sx = Math.min(x1, x2), sy = Math.min(y1, y2);
      const sw = Math.abs(x2 - x1), sh = Math.abs(y2 - y1);
      const boxEl = el.querySelector('.sel-box') || document.createElement('div');
      boxEl.className = 'sel-box';
      boxEl.style.left = sx + 'px'; boxEl.style.top = sy + 'px';
      boxEl.style.width = sw + 'px'; boxEl.style.height = sh + 'px';
      boxEl.innerHTML =
        '<div class="sel-handle se" data-handle="se"></div>' +
        '<div class="sel-handle e" data-handle="e"></div>' +
        '<div class="sel-handle s" data-handle="s"></div>';
      if (!boxEl.parentNode) el.appendChild(boxEl);
    }
  } else {
    const old = el.querySelector('.sel-box');
    if (old) old.remove();
  }
}

const STAMP_COLORS = { approved: '#15803d', confidential: '#b91c1c', draft: '#b45309', received: '#1d4ed8', date: '#475569' };

/* Draw one annotation onto an overlay canvas (screen space). */
function drawAnnotation(ctx, pg, ann) {
  if (ann._editing) return;
  const s = state.scale;
  const P = (x, y) => aToScreen(pg, x, y);
  switch (ann.type) {
    case 'text': {
      const [bx, by] = P(ann.x, ann.y + ann.size * 0.8);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate((pg.rotation * Math.PI) / 180);
      ctx.font = `${ann.italic ? 'italic ' : ''}${ann.bold ? 'bold ' : ''}${ann.size * s}px Helvetica, Arial, sans-serif`;
      ctx.fillStyle = ann.color;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < ann.lines.length; i++) {
        ctx.fillText(ann.lines[i], 0, i * ann.size * 1.2 * s);
      }
      ctx.restore();
      break;
    }
    case 'path': {
      if (ann.points.length < 2) break;
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.width * s;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ann.points.forEach(([x, y], i) => {
        const [sx, sy] = P(x, y);
        i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
      });
      ctx.stroke();
      break;
    }
    case 'highlight':
    case 'whiteout':
    case 'rect': {
      const corners = [[ann.x, ann.y], [ann.x + ann.w, ann.y], [ann.x + ann.w, ann.y + ann.h], [ann.x, ann.y + ann.h]]
        .map(([x, y]) => P(x, y));
      ctx.beginPath();
      corners.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      if (ann.type === 'highlight') {
        ctx.fillStyle = ann.color; ctx.globalAlpha = 0.45; ctx.fill(); ctx.globalAlpha = 1;
      } else if (ann.type === 'whiteout') {
        ctx.fillStyle = '#ffffff'; ctx.fill();
      } else {
        if (ann.fill) { ctx.globalAlpha = (ann.fillOpacity ?? 100) / 100; ctx.fillStyle = ann.color; ctx.fill(); ctx.globalAlpha = 1; }
        ctx.strokeStyle = ann.color; ctx.lineWidth = (ann.strokeWidth || 2) * s; ctx.stroke();
      }
      break;
    }
    case 'ellipse': {
      const [cx, cy] = P(ann.x + ann.rx, ann.y + ann.ry);
      const swapped = pg.rotation === 90 || pg.rotation === 270;
      const rx = (swapped ? ann.ry : ann.rx) * s;
      const ry = (swapped ? ann.rx : ann.ry) * s;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      if (ann.fill) { ctx.globalAlpha = (ann.fillOpacity ?? 100) / 100; ctx.fillStyle = ann.color; ctx.fill(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = ann.color; ctx.lineWidth = (ann.strokeWidth || 2) * s; ctx.stroke();
      break;
    }
    case 'line':
    case 'arrow': {
      const [x1, y1] = P(ann.x1, ann.y1);
      const [x2, y2] = P(ann.x2, ann.y2);
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.width * s;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (ann.type === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const head = Math.max(10, ann.width * 5) * s;
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
        ctx.stroke();
      }
      break;
    }
    case 'image': {
      const img = ann._img;
      if (!img) break;
      const corners = [[ann.x, ann.y], [ann.x + ann.w, ann.y], [ann.x + ann.w, ann.y + ann.h], [ann.x, ann.y + ann.h]]
        .map(([x, y]) => P(x, y));
      const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
      const sx = Math.min(...xs), sy = Math.min(...ys);
      const sw = Math.max(...xs) - sx, sh = Math.max(...ys) - sy;
      ctx.save();
      ctx.translate(sx + sw / 2, sy + sh / 2);
      ctx.rotate((pg.rotation * Math.PI) / 180);
      ctx.drawImage(img, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
      break;
    }
    case 'stamp': {
      const [bx, by] = P(ann.x, ann.y);
      const [ex, ey] = P(ann.x + ann.w, ann.y + ann.h);
      const bw = Math.abs(ex - bx), bh = Math.abs(ey - by);
      const sx = Math.min(bx, ex), sy = Math.min(by, ey);
      const color = STAMP_COLORS[ann.kind] || '#2563eb';
      ctx.save();
      ctx.translate(sx + bw / 2, sy + bh / 2);
      ctx.rotate((pg.rotation * Math.PI) / 180);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.5, 2 * s);
      if (ctx.roundRect) {
        ctx.beginPath();
        ctx.roundRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2, Math.min(6, bh / 2));
        ctx.stroke();
      } else {
        ctx.strokeRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2);
      }
      ctx.fillStyle = color;
      ctx.font = `bold ${Math.max(9, Math.min(bh * 0.42, 22) * s)}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ann.text, 0, 1);
      ctx.restore();
      break;
    }
    case 'redact': {
      const corners = [[ann.x, ann.y], [ann.x + ann.w, ann.y], [ann.x + ann.w, ann.y + ann.h], [ann.x, ann.y + ann.h]]
        .map(([x, y]) => P(x, y));
      ctx.beginPath();
      corners.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = '#000000';
      ctx.fill();
      break;
    }
    case 'link': {
      const [bx, by] = P(ann.x, ann.y);
      const [ex, ey] = P(ann.x + ann.w, ann.y + ann.h);
      ctx.save();
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(Math.min(bx, ex), Math.min(by, ey), Math.abs(ex - bx), Math.abs(ey - by));
      ctx.setLineDash([]);
      ctx.fillStyle = '#2563eb';
      ctx.font = `${Math.max(11, 13 * s)}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('🔗 ' + (ann.url || '').replace(/^https?:\/\//, '').slice(0, 40), Math.min(bx, ex) + 3, Math.min(by, ey) + 3);
      ctx.restore();
      break;
    }
  }
}

function drawPageNumberPreview(ctx, pg, idx) {
  const pn = state.pageNumbers;
  const n = state.pages.length;
  const num = pn.start + idx;
  if (num < pn.start) return;
  const text = pn.format === 'n' ? String(num)
    : pn.format === 'page-n' ? `Page ${num}`
    : pn.format === 'n-of-m' ? `Page ${num} of ${n}`
    : `— ${num} —`;
  const s = state.scale;
  const margin = 24;
  const w = pg.w, h = pg.h;
  let x, y;
  const [px, py] = { 'top-left': [margin, margin + pn.size], 'top-center': [w / 2, margin + pn.size], 'top-right': [w - margin, margin + pn.size],
    'bottom-left': [margin, h - margin], 'bottom-center': [w / 2, h - margin], 'bottom-right': [w - margin, h - margin] }[pn.position];
  x = px; y = py;
  ctx.save();
  ctx.font = `${pn.size * s}px Helvetica, Arial, sans-serif`;
  ctx.fillStyle = '#444444';
  ctx.textAlign = pn.position.includes('center') ? 'center' : pn.position.includes('right') ? 'right' : 'left';
  ctx.textBaseline = 'alphabetic';
  const [sx, sy] = aToScreen(pg, x, y);
  ctx.translate(sx, sy);
  ctx.rotate((pg.rotation * Math.PI) / 180);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawWatermarkPreview(ctx, pg) {
  const wm = state.watermark;
  const s = state.scale;
  const [cx, cy] = aToScreen(pg, pg.w / 2, pg.h / 2);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((pg.rotation + wm.angle) * Math.PI) / 180);
  ctx.globalAlpha = wm.opacity / 100;
  ctx.font = `bold ${wm.size * s}px Helvetica, Arial, sans-serif`;
  ctx.fillStyle = wm.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(wm.text, 0, 0);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/* Bounding box of an annotation in A-space (for selection / hit-testing). */
function annotationBox(ann) {
  switch (ann.type) {
    case 'text': return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
    case 'path': {
      const xs = ann.points.map((p) => p[0]), ys = ann.points.map((p) => p[1]);
      const pad = (ann.width || 2) / 2 + 3;
      return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
    }
    case 'highlight': case 'whiteout': case 'rect': case 'ellipse': case 'image': case 'stamp': case 'redact': case 'link':
      return { x: ann.x, y: ann.y, w: ann.w, h: ann.h };
    case 'line': case 'arrow': {
      const pad = (ann.width || 2) / 2 + 4;
      return { x: Math.min(ann.x1, ann.x2) - pad, y: Math.min(ann.y1, ann.y2) - pad,
               w: Math.abs(ann.x2 - ann.x1) + pad * 2, h: Math.abs(ann.y2 - ann.y1) + pad * 2 };
    }
  }
  return null;
}
function pointInAnn(ann, ax, ay) {
  const box = annotationBox(ann);
  if (!box) return false;
  if (ann.type === 'ellipse') {
    const cx = ann.x + ann.rx, cy = ann.y + ann.ry;
    const dx = (ax - cx) / ann.rx, dy = (ay - cy) / ann.ry;
    return dx * dx + dy * dy <= 1.15;
  }
  if (ann.type === 'path' || ann.type === 'line' || ann.type === 'arrow') {
    const pts = ann.type === 'path' ? ann.points : [[ann.x1, ann.y1], [ann.x2, ann.y2]];
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegment(ax, ay, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) < 7) return true;
    }
    return false;
  }
  return ax >= box.x && ax <= box.x + box.w && ay >= box.y && ay <= box.y + box.h;
}
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = clamp(t, 0, 1);
  const cx = x1 + t * dx, cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}
function hitTest(pg, ax, ay) {
  for (let i = pg.annotations.length - 1; i >= 0; i--) {
    if (pointInAnn(pg.annotations[i], ax, ay)) return pg.annotations[i];
  }
  return null;
}

/* ---------------- 8. Thumbnails ---------------- */
async function renderThumb(idx, canvas, size = 150) {
  const pg = state.pages[idx];
  if (!pg) return;
  const d = displaySize(pg);
  // thumbScale = CSS px per PDF point for the thumbnail
  const thumbScale = size / Math.max(d.w, d.h) * state.scale;
  const ctx = canvas.getContext('2d');
  canvas.width = Math.max(1, Math.round(d.w * thumbScale / state.scale));
  canvas.height = Math.max(1, Math.round(d.h * thumbScale / state.scale));
  if (pg.blank) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const pdfPage = await getPdfjsPage(pg);
  if (!pdfPage) return;
  const vp = pdfPage.getViewport({ scale: thumbScale, rotation: ((pg.intrinsic || 0) + pg.rotation) % 360 });
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  await pdfPage.render({ canvasContext: ctx, viewport: vp }).promise;
}

function thumbEl(idx, small = false) {
  const pg = state.pages[idx];
  const el = document.createElement('div');
  el.className = 'thumb' + (idx === state.currentPage ? ' active' : '');
  if (state.selectedPages.has(idx)) el.classList.add('selected');
  el.dataset.index = idx;
  el.draggable = true;
  const canvas = document.createElement('canvas');
  el.appendChild(canvas);
  const num = document.createElement('span');
  num.className = 'thumb-num';
  num.textContent = idx + 1;
  el.appendChild(num);
  const del = document.createElement('button');
  del.className = 'thumb-del';
  del.textContent = '×';
  del.title = 'Delete page ' + (idx + 1);
  del.addEventListener('click', (e) => { e.stopPropagation(); deletePage(idx); });
  el.appendChild(del);
  const more = document.createElement('button');
  more.className = 'thumb-more';
  more.textContent = '⋯';
  more.title = 'Page actions';
  more.setAttribute('aria-label', 'Page ' + (idx + 1) + ' actions');
  more.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = more.getBoundingClientRect();
    openThumbMenu(idx, r.left, r.bottom + 4);
  });
  el.appendChild(more);
  el.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey) {
      togglePageSelected(idx);
    } else {
      state.selectedPages.clear();
      scrollToPage(idx);
    }
    refreshThumbSelection();
  });
  el.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', String(idx));
    el.classList.add('dragging');
  });
  el.addEventListener('dragend', () => el.classList.remove('dragging'));
  el.addEventListener('dragover', (e) => e.preventDefault());
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    const from = parseInt(e.dataTransfer.getData('text/plain'), 10);
    if (!Number.isNaN(from) && from !== idx) reorderPage(from, idx);
  });
  renderThumb(idx, canvas, small ? 64 : 150);
  return el;
}

function renderThumbs() {
  els.thumbs.innerHTML = '';
  els.thumbStrip.innerHTML = '';
  state.pages.forEach((_, idx) => {
    els.thumbs.appendChild(thumbEl(idx));
    els.thumbStrip.appendChild(thumbEl(idx, true));
  });
  refreshThumbSelection();
}
function refreshThumbSelection() {
  document.querySelectorAll('.thumb').forEach((el) => {
    const idx = parseInt(el.dataset.index, 10);
    el.classList.toggle('active', idx === state.currentPage);
    el.classList.toggle('selected', state.selectedPages.has(idx));
  });
}
function togglePageSelected(idx) {
  if (state.selectedPages.has(idx)) state.selectedPages.delete(idx);
  else state.selectedPages.add(idx);
}

/* ---------------- 9. Zoom / navigation ---------------- */
function setScale(newScale, centerOnCurrent = true) {
  state.scale = clamp(newScale, 0.5, 3);
  els.zoomSlider.value = Math.round(state.scale * 100);
  els.zoomLabel.textContent = Math.round(state.scale * 100) + '%';
  renderedPages.clear();
  state.pages.forEach((pg, idx) => {
    const el = els.pages.children[idx];
    if (el) {
      const d = displaySize(pg);
      el.style.width = d.w + 'px';
      el.style.height = d.h + 'px';
    }
  });
  rerenderVisible();
  if (centerOnCurrent) scrollToPage(state.currentPage, 'instant');
}
const rerenderVisible = debounce(() => {
  const rect = els.viewer.getBoundingClientRect();
  state.pages.forEach((_, idx) => {
    const el = els.pages.children[idx];
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > rect.top - 800 && r.top < rect.bottom + 800) renderPage(idx);
  });
}, 120);

function fitScale(mode) {
  if (!state.pages.length) return 1;
  const pg = state.pages[state.currentPage];
  // display size in points (rotation swaps w/h)
  const dw = (pg.rotation === 90 || pg.rotation === 270) ? pg.h : pg.w;
  const dh = (pg.rotation === 90 || pg.rotation === 270) ? pg.w : pg.h;
  const availW = els.viewer.clientWidth - 48;
  const availH = els.viewer.clientHeight - 60;
  if (mode === 'width') return clamp(availW / dw, 0.5, 3);
  return clamp(Math.min(availW / dw, availH / dh), 0.5, 3);
}
function scrollToPage(idx, behavior = 'smooth') {
  if (!state.pages.length) return;
  idx = clamp(idx, 0, state.pages.length - 1);
  state.currentPage = idx;
  const el = els.pages.children[idx];
  if (el) {
    el.scrollIntoView({ behavior: behavior === 'instant' ? 'auto' : behavior, block: 'start' });
    if (!renderedPages.has(idx)) renderPage(idx);
  }
  updateDocInfo();
  refreshThumbSelection();
}

/* Lazy rendering via IntersectionObserver */
let pageObserver = null;
function observePages() {
  if (pageObserver) pageObserver.disconnect();
  pageObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        const idx = parseInt(entry.target.dataset.index, 10);
        if (!renderedPages.has(idx)) renderPage(idx);
        // track current page from the most visible page
        const r = entry.target.getBoundingClientRect();
        const vr = els.viewer.getBoundingClientRect();
        if (r.top <= vr.top + 120 && r.bottom > vr.top + 120) {
          if (state.currentPage !== idx) {
            state.currentPage = idx;
            updateDocInfo();
            refreshThumbSelection();
          }
        }
      }
    }
  }, { root: els.viewer, rootMargin: '600px 0px' });
  document.querySelectorAll('.page').forEach((el) => pageObserver.observe(el));
}
els.viewer.addEventListener('scroll', debounce(() => {
  const vr = els.viewer.getBoundingClientRect();
  let best = state.currentPage, bestTop = Infinity;
  document.querySelectorAll('.page').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.top <= vr.top + 140 && r.bottom > vr.top) {
      const idx = parseInt(el.dataset.index, 10);
      if (r.top < bestTop) { bestTop = r.top; best = idx; }
    }
  });
  if (best !== state.currentPage) {
    state.currentPage = best;
    updateDocInfo();
    refreshThumbSelection();
  }
}, 120));

/* ---------------- 10. Tools & pointer interaction ---------------- */
const TOOL_KEYS = { v: 'select', t: 'text', d: 'draw', h: 'highlight', r: 'rect', e: 'ellipse', l: 'line', a: 'arrow', i: 'image', s: 'signature', w: 'whiteout', x: 'eraser', g: 'edittext', k: 'redact', m: 'stamp', c: 'crop', n: 'link' };

function setTool(tool) {
  state.tool = tool;
  state.selection = null;
  state.cropDraft = null;
  TOOL_BUTTONS.forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
  document.querySelectorAll('.prop-group[data-for]').forEach((g) => {
    const tools = g.dataset.for.split(' ');
    g.style.display = tools.includes(tool) ? '' : 'none';
  });
  els.viewer.style.cursor = tool === 'select' ? 'default' : 'crosshair';
  // Drawing tools must not let the browser scroll the page mid-stroke;
  // Select mode keeps pan-y so the document still scrolls.
  // (.pages.draw-mode .page { touch-action: none; } in style.css)
  els.pages.classList.toggle('draw-mode', tool !== 'select');
  updateHintBar();
  // Instant switching: no PDF re-render. Only redraw the visible overlays
  // (cheap canvas redraw) so form fields show/hide and crop dims appear.
  redrawVisibleOverlays();
  updateDeleteButton();
}

function pagePointFromEvent(e, pageEl) {
  const rect = pageEl.getBoundingClientRect();
  return { sx: e.clientX - rect.left, sy: e.clientY - rect.top, pageEl };
}

function beginMutation() {
  if (!state.gesture || !state.gesture.historyPushed) {
    pushHistory();
    if (state.gesture) state.gesture.historyPushed = true;
  }
}

els.pages.addEventListener('pointerdown', (e) => {
  if (!state.loaded) return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const idx = parseInt(pageEl.dataset.index, 10);
  const pg = state.pages[idx];
  if (!pg) return;
  // Let form-field inputs handle their own clicks/typing.
  if (e.target.closest('.form-field, .form-check')) return;
  // A text editor is open: let blur commit it. Don't start a gesture or
  // record a tap while it is open (a tap elsewhere just commits it).
  if (document.querySelector('.text-editor-wrap')) return;
  tapStart = null;
  state.currentPage = idx;
  updateDocInfo();
  refreshThumbSelection();

  const { sx, sy } = pagePointFromEvent(e, pageEl);
  const [ax, ay] = screenToA(pg, sx, sy);

  // resize handle?
  const handle = e.target.closest('.sel-handle');
  if (handle && state.selection && state.selection.page === idx) {
    const ann = state.selection.ann;
    state.gesture = {
      type: 'resize', handle: handle.dataset.handle, page: idx, ann,
      historyPushed: false,
      startBox: { ...annotationBox(ann) },
      startSize: ann.size || null,
      startPt: { x: ax, y: ay },
      orig: clonePlain(ann),
      origPoints: ann.type === 'path' ? ann.points.map((p) => [...p]) : null,
    };
    pageEl.setPointerCapture(e.pointerId);
    pageEl.style.touchAction = 'none'; // don't let the browser scroll mid-resize
    e.preventDefault();
    return;
  }

  switch (state.tool) {
    case 'select': {
      const hit = hitTest(pg, ax, ay);
      if (hit) {
        state.selection = { page: idx, ann: hit };
        state.gesture = { type: 'move', page: idx, ann: hit, startX: ax, startY: ay, orig: clonePlain(hit), historyPushed: false, moved: false };
        pageEl.setPointerCapture(e.pointerId);
        pageEl.style.touchAction = 'none'; // don't let the browser scroll mid-drag
        syncPropsFromSelection();
        drawOverlay(idx);
        updateDeleteButton();
      } else {
        state.selection = null;
        drawOverlay(idx);
        updateDeleteButton();
        // Record the tap: if pointerup follows quickly with almost no
        // movement, it's a tap — tap-to-edit checks the rendered text
        // under it (pointercancel clears this when the browser scrolls).
        tapStart = { page: idx, ax, ay, clientX: e.clientX, clientY: e.clientY, time: Date.now(), pointerId: e.pointerId };
      }
      break;
    }
    case 'eraser': {
      const hit = hitTest(pg, ax, ay);
      if (hit) {
        pushHistory();
        pg.annotations = pg.annotations.filter((a) => a !== hit);
        state.selection = null;
        setDirty(true);
        drawOverlay(idx);
        toast('Annotation deleted.');
      }
      break;
    }
    case 'text': {
      openTextEditor(idx, ax, ay, null);
      break;
    }
    case 'draw': {
      state.gesture = { type: 'draw', page: idx, points: [[ax, ay]], color: state.settings.color, width: state.settings.width, historyPushed: false };
      pageEl.setPointerCapture(e.pointerId);
      break;
    }
    case 'highlight': case 'whiteout': case 'rect': case 'ellipse': case 'line': case 'arrow': {
      state.gesture = { type: 'shape', shape: state.tool, page: idx, startX: ax, startY: ay, curX: ax, curY: ay, historyPushed: false };
      pageEl.setPointerCapture(e.pointerId);
      break;
    }
    case 'image': {
      state.pendingImagePoint = { page: idx, x: ax, y: ay };
      els.imageInput.click();
      break;
    }
    case 'signature': {
      state.pendingSigPoint = { page: idx, x: ax, y: ay };
      openModal('modalSignature');
      renderSavedSigs();
      break;
    }
    case 'edittext': {
      openEditTextAt(idx, ax, ay);
      break;
    }
    case 'redact': {
      state.gesture = { type: 'shape', shape: 'redact', page: idx, startX: ax, startY: ay, curX: ax, curY: ay, historyPushed: false };
      pageEl.setPointerCapture(e.pointerId);
      break;
    }
    case 'stamp': {
      placeStamp(idx, ax, ay);
      break;
    }
    case 'crop': {
      state.gesture = { type: 'crop', page: idx, startX: ax, startY: ay, curX: ax, curY: ay, historyPushed: false };
      pageEl.setPointerCapture(e.pointerId);
      break;
    }
    case 'link': {
      state.gesture = { type: 'link', page: idx, startX: ax, startY: ay, curX: ax, curY: ay, historyPushed: false };
      pageEl.setPointerCapture(e.pointerId);
      break;
    }
  }
  e.preventDefault();
});

/* Pointer moves are coalesced through requestAnimationFrame so drawing
   stays fluid even when the browser fires many events per frame. */
let moveRaf = 0, moveEvt = null;
els.pages.addEventListener('pointermove', (e) => {
  if (!state.gesture) return;
  moveEvt = e;
  if (moveRaf) return;
  moveRaf = requestAnimationFrame(() => {
    moveRaf = 0;
    const ev = moveEvt;
    moveEvt = null;
    if (!ev) return;
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
    handlePointerMove(evs[evs.length - 1] || ev);
  });
});

function handlePointerMove(e) {
  const g = state.gesture;
  if (!g) return;
  const pageEl = els.pages.children[g.page];
  if (!pageEl) return;
  const pg = state.pages[g.page];
  const { sx, sy } = pagePointFromEvent(e, pageEl);
  const [ax, ay] = screenToA(pg, sx, sy);

  if (g.type === 'move') {
    const dx = ax - g.startX, dy = ay - g.startY;
    if (!g.moved && Math.hypot(dx, dy) > 2) { beginMutation(); g.moved = true; }
    if (g.moved) {
      const ann = g.ann;
      const ox = g.orig;
      moveAnnotationTo(ann, ox, dx, dy);
      drawOverlay(g.page);
    }
  } else if (g.type === 'resize') {
    if (!g.historyPushed) { beginMutation(); }
    resizeAnnotation(g, ax, ay);
    drawOverlay(g.page);
  } else if (g.type === 'draw') {
    g.points.push([ax, ay]);
    drawOverlay(g.page);
    // live preview: draw the in-progress stroke on top
    const el = els.pages.children[g.page];
    const ctx = el.querySelector('canvas.annot').getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = g.color; ctx.lineWidth = g.width * state.scale;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    g.points.forEach(([x, y], i) => {
      const [px, py] = aToScreen(pg, x, y);
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  } else if (g.type === 'shape') {
    g.curX = ax; g.curY = ay;
    drawOverlay(g.page);
    drawShapePreview(g);
  } else if (g.type === 'crop') {
    g.curX = ax; g.curY = ay;
    state.cropDraft = { page: g.page, x: Math.min(g.startX, ax), y: Math.min(g.startY, ay), w: Math.abs(ax - g.startX), h: Math.abs(ay - g.startY) };
    drawOverlay(g.page);
  } else if (g.type === 'link') {
    g.curX = ax; g.curY = ay;
    drawOverlay(g.page);
    drawShapePreview({ ...g, shape: 'link' });
  }
}

els.pages.addEventListener('pointerup', (e) => {
  const g = state.gesture;
  // Restore touch scrolling after a move/resize gesture.
  if (g && (g.type === 'move' || g.type === 'resize')) {
    const pel = els.pages.children[g.page];
    if (pel) pel.style.touchAction = '';
  }
  if (!g) {
    // No gesture: maybe a tap in Select mode (tap-to-edit).
    if (tapStart && e.pointerId === tapStart.pointerId) {
      const moved = Math.hypot(e.clientX - tapStart.clientX, e.clientY - tapStart.clientY);
      const dt = Date.now() - tapStart.time;
      const t = tapStart;
      tapStart = null;
      if (moved < 12 && dt < 700) handleTap(t);
    } else {
      tapStart = null;
    }
    return;
  }
  state.gesture = null;
  const pg = state.pages[g.page];
  if (!pg) return;

  if (g.type === 'draw') {
    if (g.points.length >= 2) {
      pushHistory();
      pg.annotations.push({ id: uid(), type: 'path', points: g.points, color: g.color, width: g.width });
      setDirty(true);
    }
    drawOverlay(g.page);
  } else if (g.type === 'shape') {
    const x = Math.min(g.startX, g.curX), y = Math.min(g.startY, g.curY);
    const w = Math.abs(g.curX - g.startX), h = Math.abs(g.curY - g.startY);
    const minSize = g.shape === 'line' || g.shape === 'arrow' ? 4 : 6;
    if (Math.max(w, h) < minSize) { drawOverlay(g.page); return; }
    pushHistory();
    const s = state.settings;
    if (g.shape === 'highlight') {
      pg.annotations.push({ id: uid(), type: 'highlight', x, y, w, h, color: s.highlight });
    } else if (g.shape === 'whiteout') {
      pg.annotations.push({ id: uid(), type: 'whiteout', x, y, w, h });
    } else if (g.shape === 'rect') {
      pg.annotations.push({ id: uid(), type: 'rect', x, y, w, h, color: s.color, fill: s.fill, fillOpacity: s.fillOpacity, strokeWidth: s.width });
    } else if (g.shape === 'ellipse') {
      pg.annotations.push({ id: uid(), type: 'ellipse', x, y, w, h, rx: w / 2, ry: h / 2, color: s.color, fill: s.fill, fillOpacity: s.fillOpacity, strokeWidth: s.width });
    } else if (g.shape === 'line') {
      pg.annotations.push({ id: uid(), type: 'line', x1: g.startX, y1: g.startY, x2: g.curX, y2: g.curY, color: s.color, width: s.width });
    } else if (g.shape === 'arrow') {
      pg.annotations.push({ id: uid(), type: 'arrow', x1: g.startX, y1: g.startY, x2: g.curX, y2: g.curY, color: s.color, width: s.width });
    } else if (g.shape === 'redact') {
      pg.annotations.push({ id: uid(), type: 'redact', x, y, w, h });
    }
    setDirty(true);
    drawOverlay(g.page);
    if (g.shape === 'redact') toast('Redacted — the area is covered with a solid black bar.');
  } else if (g.type === 'crop') {
    const x = Math.min(g.startX, g.curX), y = Math.min(g.startY, g.curY);
    const w = Math.abs(g.curX - g.startX), h = Math.abs(g.curY - g.startY);
    state.cropDraft = null;
    if (Math.max(w, h) < 10) { drawOverlay(g.page); return; }
    pushHistory();
    pg.crop = { x, y, w, h };
    setDirty(true);
    drawOverlay(g.page);
    toast('Crop set — applied when you download the PDF.');
  } else if (g.type === 'link') {
    const x = Math.min(g.startX, g.curX), y = Math.min(g.startY, g.curY);
    const w = Math.abs(g.curX - g.startX), h = Math.abs(g.curY - g.startY);
    if (Math.max(w, h) < 10) { drawOverlay(g.page); return; }
    state.pendingLinkRect = { page: g.page, x, y, w, h };
    els.linkUrl.value = '';
    openModal('modalLink');
    setTimeout(() => els.linkUrl.focus(), 50);
    drawOverlay(g.page);
  } else if (g.type === 'move' || g.type === 'resize') {
    if (g.moved || g.historyPushed) setDirty(true);
    drawOverlay(g.page);
  }
});

// If the browser takes over the gesture (e.g. touch scroll in Select mode),
// drop the in-progress gesture instead of leaving it half-finished.
els.pages.addEventListener('pointercancel', () => {
  const g = state.gesture;
  state.gesture = null;
  tapStart = null; // it was a scroll, not a tap
  if (g && (g.type === 'move' || g.type === 'resize')) {
    const pel = els.pages.children[g.page];
    if (pel) pel.style.touchAction = '';
  }
  if (g && (g.type === 'draw' || g.type === 'shape')) drawOverlay(g.page);
});

/* Two-finger pinch zoom (mobile). Pointer events are tracked in the
   capture phase on the viewer so the second finger cannot start a draw /
   move / tap gesture. The PDF point under the pinch midpoint stays under
   the fingers while the app scale changes. */
const pinchPointers = new Map();
let pinchState = null;
let pinchSuppressUntilAllUp = false;
function pinchPair() {
  const pts = [...pinchPointers.values()];
  if (pts.length < 2) return null;
  const [a, b] = pts;
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}
els.viewer.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || !state.loaded) return;
  pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinchPointers.size === 2) {
    const pair = pinchPair();
    // Find the page / PDF point under the midpoint for anchoring.
    let anchor = null;
    for (let i = 0; i < state.pages.length; i++) {
      const el = els.pages.children[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (pair.midX >= r.left && pair.midX <= r.right && pair.midY >= r.top && pair.midY <= r.bottom) {
        const [ax, ay] = screenToA(state.pages[i], pair.midX - r.left, pair.midY - r.top);
        anchor = { page: i, ax, ay };
        break;
      }
    }
    pinchState = { startDist: Math.max(1, pair.dist), startScale: state.scale, anchor };
    pinchSuppressUntilAllUp = true;
    tapStart = null;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (state.gesture) {
      const g = state.gesture;
      state.gesture = null;
      const pel = els.pages.children[g.page];
      if (pel) pel.style.touchAction = '';
      if ((g.type === 'move' || g.type === 'resize') && g.orig) {
        Object.assign(g.ann, clonePlain(g.orig));
        if (g.historyPushed) { history.stack.pop(); updateUndoButtons(); }
      }
      drawOverlay(g.page);
    }
    e.preventDefault();
    e.stopPropagation();
  } else if (pinchSuppressUntilAllUp) {
    e.preventDefault();
    e.stopPropagation();
  }
}, true);
els.viewer.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch' || !pinchPointers.has(e.pointerId)) return;
  pinchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinchState || pinchPointers.size < 2) return;
  const pair = pinchPair();
  if (!pair || pair.dist < 1) return;
  e.preventDefault();
  e.stopPropagation();
  const newScale = clamp(pinchState.startScale * (pair.dist / pinchState.startDist), 0.5, 3);
  if (Math.abs(newScale - state.scale) < 0.001) return;
  setScale(newScale, false);
  if (pinchState.anchor) {
    const { page, ax, ay } = pinchState.anchor;
    const el = els.pages.children[page];
    const pg = state.pages[page];
    if (el && pg) {
      const r = el.getBoundingClientRect();
      const [sx, sy] = aToScreen(pg, ax, ay);
      els.viewer.scrollLeft += (r.left + sx) - pair.midX;
      els.viewer.scrollTop += (r.top + sy) - pair.midY;
      state.currentPage = page;
      updateDocInfo();
      refreshThumbSelection();
    }
  }
}, true);
function pinchPointerEnd(e) {
  if (e.pointerType !== 'touch') return;
  const wasPinching = !!pinchState;
  pinchPointers.delete(e.pointerId);
  if (pinchPointers.size < 2) pinchState = null;
  if (pinchPointers.size === 0) pinchSuppressUntilAllUp = false;
  if (wasPinching || pinchSuppressUntilAllUp) {
    e.preventDefault();
    e.stopPropagation();
  }
}
els.viewer.addEventListener('pointerup', pinchPointerEnd, true);
els.viewer.addEventListener('pointercancel', pinchPointerEnd, true);
/* Desktop trackpads: Ctrl/⌘ + wheel zooms the PDF, anchored at cursor. */
els.viewer.addEventListener('wheel', (e) => {
  if (!state.loaded || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  setScale(state.scale * (e.deltaY < 0 ? 1.1 : 1 / 1.1), false);
}, { passive: false });

function moveAnnotationTo(ann, orig, dx, dy) {
  switch (ann.type) {
    case 'path':
      ann.points = orig.points.map(([x, y]) => [x + dx, y + dy]);
      break;
    case 'line': case 'arrow':
      ann.x1 = orig.x1 + dx; ann.y1 = orig.y1 + dy;
      ann.x2 = orig.x2 + dx; ann.y2 = orig.y2 + dy;
      break;
    case 'ellipse':
      ann.x = orig.x + dx; ann.y = orig.y + dy;
      break;
    default:
      ann.x = orig.x + dx; ann.y = orig.y + dy;
  }
}

function resizeAnnotation(g, ax, ay) {
  const ann = g.ann;
  const box = g.startBox;
  const ddx = ax - g.startPt.x, ddy = ay - g.startPt.y;
  const handle = g.handle;
  let nw = box.w, nh = box.h;
  if (handle === 'se' || handle === 'e') nw = Math.max(8, box.w + ddx);
  if (handle === 'se' || handle === 's') nh = Math.max(8, box.h + ddy);
  if (ann.type === 'text') {
    const ratio = nh / box.h;
    ann.size = clamp(Math.round((g.startSize || ann.size) * ratio), 6, 200);
    ann.lines = ann.content.split('\n');
    const m = measureText(ann);
    ann.w = m.w; ann.h = m.h;
  } else if (ann.type === 'ellipse') {
    ann.w = nw; ann.h = nh; ann.rx = nw / 2; ann.ry = nh / 2;
  } else if (ann.type === 'line' || ann.type === 'arrow') {
    if (handle === 'se' || handle === 'e') { ann.x2 = ann.x1 + nw; }
    if (handle === 'se' || handle === 's') { ann.y2 = ann.y1 + nh; }
  } else if (ann.type === 'path' && g.origPoints) {
    const sx = nw / box.w, sy = nh / box.h;
    ann.points = g.origPoints.map(([x, y]) => [box.x + (x - box.x) * sx, box.y + (y - box.y) * sy]);
  } else {
    ann.w = nw; ann.h = nh;
  }
}

function drawShapePreview(g) {
  const pg = state.pages[g.page];
  const el = els.pages.children[g.page];
  const ctx = el.querySelector('canvas.annot').getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const s = state.settings;
  const [x1, y1] = aToScreen(pg, g.startX, g.startY);
  const [x2, y2] = aToScreen(pg, g.curX, g.curY);
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = Math.max(1.5, s.width * state.scale);
  if (g.shape === 'highlight') {
    ctx.globalAlpha = 0.45;
    ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    ctx.globalAlpha = 1;
  } else if (g.shape === 'whiteout') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (g.shape === 'redact') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (g.shape === 'link') {
    ctx.save();
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    ctx.restore();
  } else if (g.shape === 'rect') {
    ctx.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  } else if (g.shape === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (g.shape === 'arrow') {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = Math.max(10, s.width * 5) * state.scale;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------------- 11. Text editing ---------------- */
function measureText(ann) {
  const size = ann.size;
  const lines = ann.content.split('\n');
  const maxLen = Math.max(...lines.map((l) => l.length), 1);
  return { w: Math.max(20, maxLen * size * 0.55), h: lines.length * size * 1.25 };
}

/* Open an editable text box at an A-space point.
   opts: { noHistory, onCancel, onCommit(content), widthPx, initialValue,
           singleLine } — singleLine makes plain Enter commit (form blanks);
   otherwise Enter inserts a newline and Done / tapping away commits.
   The editing font is at least 16 CSS px so mobile browsers don't zoom
   in when the keyboard opens. Done/Cancel use pointerdown (with
   preventDefault) so the textarea's blur can't commit before Cancel. */
function openTextEditor(pageIdx, ax, ay, existingAnn, fontSizeOverride, opts = {}) {
  const pg = state.pages[pageIdx];
  const el = els.pages.children[pageIdx];
  if (!pg || !el) return;
  // close any open editor
  const old = document.querySelector('.text-editor-wrap');
  if (old) old.remove();

  const ann = existingAnn || null;
  const size = ann ? ann.size : (fontSizeOverride || state.settings.fontSize);
  if (ann) { ann._editing = true; drawOverlay(pageIdx); }
  const [sx, sy] = aToScreen(pg, ax, ay);
  const wrap = document.createElement('div');
  wrap.className = 'text-editor-wrap';
  wrap.style.left = sx + 'px';
  wrap.style.top = sy + 'px';
  const ta = document.createElement('textarea');
  ta.className = 'text-input';
  ta.value = ann ? ann.content : (opts.initialValue || '');
  // Replacement/blank editors match the PDF text size exactly. The old
  // 16px minimum made the editor much larger than the underlying text at
  // fit-width zoom, so it wrapped and overlapped neighbouring lines.
  let editorFontPx = opts.exactSize ? size * state.scale : Math.max(16, size * state.scale);
  let editorWidthPx = opts.widthPx || Math.max(140, 220 * state.scale);
  if (opts.exactSize && ta.value) {
    // Show the WHOLE line: widen the box to the measured text (up to the
    // page edge), then shrink the font only if it still would not fit.
    const meas = document.createElement('canvas').getContext('2d');
    meas.font = editorFontPx + 'px Helvetica, Arial, sans-serif';
    const textW = meas.measureText(ta.value).width;
    const maxW = Math.max(80, el.clientWidth - sx - 4);
    editorWidthPx = Math.min(maxW, Math.max(editorWidthPx, textW + 20));
    if (textW > editorWidthPx - 20) editorFontPx *= (editorWidthPx - 20) / textW;
  }
  ta.style.fontSize = editorFontPx + 'px';
  ta.style.color = ann ? ann.color : (opts.color || state.settings.color);
  if (opts.singleLine) { ta.wrap = 'off'; ta.rows = 1; ta.style.whiteSpace = 'pre'; ta.style.overflowX = 'auto'; }
  ta.style.fontWeight = (ann ? ann.bold : state.settings.bold) ? 'bold' : 'normal';
  ta.style.fontStyle = (ann ? ann.italic : state.settings.italic) ? 'italic' : 'normal';
  ta.style.width = editorWidthPx + 'px';
  ta.style.height = (opts.exactSize
    ? Math.max(18, size * 1.18 * state.scale)
    : Math.max(36, size * 1.4 * state.scale)) + 'px';
  ta.placeholder = 'Type here…';
  ta.setAttribute('aria-label', 'Edit text');
  const actions = document.createElement('div');
  actions.className = 'text-editor-actions';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn primary';
  doneBtn.textContent = 'Done';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn';
  cancelBtn.textContent = 'Cancel';
  if (sy > 46) actions.classList.add('above');
  actions.appendChild(doneBtn);
  actions.appendChild(cancelBtn);
  wrap.appendChild(ta);
  wrap.appendChild(actions);
  el.appendChild(wrap);
  ta.focus();
  try { ta.setSelectionRange(0, 0); } catch (_) { /* ignore */ }
  ta.scrollLeft = 0; ta.scrollTop = 0;

  let done = false;
  const commit = (save) => {
    if (done) return;
    done = true;
    const content = ta.value;
    wrap.remove();
    if (ann) delete ann._editing;
    if (!save) {
      opts.onCancel && opts.onCancel();
      if (!ann) drawOverlay(pageIdx);
      return;
    }
    if (!content.trim()) {
      if (ann) { /* emptied an existing text: delete it */ deleteAnnotation(pageIdx, ann); }
      opts.onCommit && opts.onCommit('');
      drawOverlay(pageIdx);
      return;
    }
    if (!opts.noHistory) pushHistory();
    if (ann) {
      ann.content = content;
      ann.lines = content.split('\n');
      const m = measureText(ann);
      ann.w = m.w; ann.h = m.h;
    } else {
      const newAnn = {
        id: uid(), type: 'text', x: ax, y: ay, size,
        color: opts.color || state.settings.color,
        bold: state.settings.bold, italic: state.settings.italic,
        content, lines: content.split('\n'),
      };
      const m = measureText(newAnn);
      newAnn.w = m.w; newAnn.h = m.h;
      pg.annotations.push(newAnn);
    }
    setDirty(true);
    drawOverlay(pageIdx);
    opts.onCommit && opts.onCommit(content);
  };
  ta.addEventListener('blur', () => commit(true));
  ta.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { commit(false); }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { commit(true); ta.blur(); }
    if (opts.singleLine && e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      commit(true);
    }
  });
  ta.addEventListener('input', () => {
    if (opts.singleLine) return; // never grow over the next row
    ta.style.height = 'auto';
    ta.style.height = Math.max(36, ta.scrollHeight) + 'px';
  });
  const btnCommit = (save) => (e) => {
    e.preventDefault(); // keep focus so blur can't commit before Cancel
    e.stopPropagation();
    commit(save);
  };
  doneBtn.addEventListener('pointerdown', btnCommit(true));
  cancelBtn.addEventListener('pointerdown', btnCommit(false));
}

/* ---------------- 11b. New tools: edit-text, stamps, forms, find, PNG, print ---------------- */

/* pdf.js text content for a page, cached by source page (kept outside the
   page model so history snapshots stay small). */
async function ensureTextContent(pageIdx) {
  const pg = state.pages[pageIdx];
  if (!pg || pg.blank) return null;
  const key = pg.source + ':' + pg.srcIndex;
  if (textContentCache.has(key)) return textContentCache.get(key);
  const pdfPage = await getPdfjsPage(pg);
  if (!pdfPage) return null;
  const tc = await pdfPage.getTextContent();
  textContentCache.set(key, tc);
  return tc;
}

/* ---------------- Tap-to-edit (Select mode) ---------------- */
/* Tap-to-edit works on the RENDERED text of the page (pdf.js text items),
   so it works on flattened / digitally-signed forms whose filled values
   are baked into the page content, not only on live AcroForm fields.
   Coordinates are A-space (PDF points, origin top-left, rotation 0).
   NOTE on the pdf.js convention (verified by smoke test): a text item's
   transform[5] is the BASELINE measured from the BOTTOM of the page
   (PDF user space, y-up) — so the top of the item in A-space is
   pageHeight - transform[5] - height. Treating transform[5] as a
   top-down y mirrors every hit test vertically (the old code did that,
   which is why taps on text never matched). */

/* Normalise pdf.js text items to { str, x, y, w, h } in A-space. */
function normalizeTextItems(tc, pageHeight) {
  return (tc.items || []).map((item) => {
    const tr = item.transform || [12, 0, 0, 12, 0, 0];
    // item.height is unreliable on some flattened forms (it can be far
    // smaller than the glyphs), which put the whiteout/editor below the
    // visible line and left the original showing. The transform's
    // vertical scale is the actual font size; transform[5] is baseline.
    const fontSize = Math.hypot(tr[2] || 0, tr[3] || 0) || item.height || 12;
    const baselineY = pageHeight - (tr[5] || 0);
    const h = fontSize * 1.15;
    return {
      str: item.str || '', x: tr[4] || 0,
      y: baselineY - fontSize * 0.85,
      w: item.width || 0, h, fontSize, baselineY,
    };
  }).filter((it) => it.str.length > 0);
}

/* Pure geometry: which rendered text item (if any) is under an A-space
   point? Hit area is padded for finger taps; closest centre wins. */
function findTextItemInItems(items, ax, ay) {
  let best = null, bestScore = Infinity;
  for (const it of items) {
    if (!it.str.trim()) continue;
    const padX = 6, padY = 5;
    if (ax < it.x - padX || ax > it.x + it.w + padX || ay < it.y - padY || ay > it.y + it.h + padY) continue;
    const score = Math.hypot(ax - (it.x + it.w / 2), ay - (it.y + it.h / 2));
    if (score < bestScore) { bestScore = score; best = it; }
  }
  return best;
}

/* A dotted/underscore blank is a run of at least 6 dots or underscores. */
function blankRunsIn(str) {
  const runs = [];
  const re = /[._]{6,}/g;
  let m;
  while ((m = re.exec(str)) !== null) runs.push({ index: m.index, len: m[0].length });
  return runs;
}

/* Pure geometry: which empty dotted blank (or wide same-line gap) is under
   an A-space point? Returns { x, y, w, h, kind } or null. */
function findBlankInItems(items, ax, ay) {
  const cands = [];
  // 1) dotted / underscore runs — whole items, or runs inside longer items
  //    (character positions are estimated by uniform char width).
  const meas = document.createElement('canvas').getContext('2d');
  meas.font = '100px Helvetica, Arial, sans-serif';
  const widthOf = (t) => meas.measureText(t).width || 1;
  for (const it of items) {
    for (const run of blankRunsIn(it.str)) {
      // Measure prefix/run widths — uniform char width puts the blank too
      // far left when the label has wide letters and the dots are narrow.
      const total = widthOf(it.str);
      const rx = it.x + it.w * (widthOf(it.str.slice(0, run.index)) / total);
      const rw = it.w * (widthOf(it.str.slice(run.index, run.index + run.len)) / total);
      if (rw < 25) continue;
      cands.push({ x: rx + 3, y: it.y, w: Math.max(20, rw - 3), h: it.h, kind: 'dots' });
    }
  }
  // 2) wide gaps (>= 60 pt) between consecutive items on the same text line.
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const row = rows.find((r) => Math.abs(r.y - it.y) <= 4);
    if (row) row.items.push(it);
    else rows.push({ y: it.y, items: [it] });
  }
  for (const row of rows) {
    const xs = row.items.slice().sort((a, b) => a.x - b.x);
    for (let i = 0; i < xs.length - 1; i++) {
      const gap = xs[i + 1].x - (xs[i].x + xs[i].w);
      if (gap >= 60) {
        cands.push({
          x: xs[i].x + xs[i].w,
          y: Math.min(xs[i].y, xs[i + 1].y),
          w: gap,
          h: Math.max(xs[i].h, xs[i + 1].h),
          kind: 'gap',
        });
      }
    }
  }
  // 3) a wide whitespace-only text item is itself an empty stretch on a
  //    line (pdf.js emits the gap between two words as a " " item).
  for (const it of items) {
    if (/^\s+$/.test(it.str) && it.w >= 60) {
      cands.push({ x: it.x, y: it.y, w: it.w, h: it.h, kind: 'gap' });
    }
  }
  let best = null, bestScore = Infinity;
  for (const c of cands) {
    const padX = 4, padY = 8;
    if (ax < c.x - padX || ax > c.x + c.w + padX || ay < c.y - padY || ay > c.y + c.h + padY) continue;
    const score = Math.hypot(ax - (c.x + c.w / 2), ay - (c.y + c.h / 2));
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return best;
}

async function findTextItemAt(pageIdx, ax, ay) {
  const tc = await ensureTextContent(pageIdx);
  if (!tc) return null;
  return findTextItemInItems(normalizeTextItems(tc, state.pages[pageIdx].h), ax, ay);
}
async function findBlankAt(pageIdx, ax, ay) {
  const tc = await ensureTextContent(pageIdx);
  if (!tc) return null;
  return findBlankInItems(normalizeTextItems(tc, state.pages[pageIdx].h), ax, ay);
}

/* Replace rendered text: ONE history step covers whiteout + new text.
   Cancel (Esc / Cancel button) removes the whiteout and pops the history
   entry, restoring the original. Committing empty keeps the whiteout
   (the text is deleted) — still one undo step. */
function beginTextReplacement(pageIdx, hit) {
  const pg = state.pages[pageIdx];
  if (!pg) return;
  const wasDirty = state.dirty;
  pushHistory();
  const whiteout = { id: uid(), type: 'whiteout', x: hit.x - 3, y: hit.y - 3, w: hit.w + 6, h: hit.h + 6 };
  pg.annotations.push(whiteout);
  setDirty(true);
  drawOverlay(pageIdx);
  const size = clamp(Math.round(hit.fontSize || hit.h), 8, 48);
  openTextEditor(pageIdx, hit.x, hit.y, null, size, {
    noHistory: true,
    singleLine: true,
    initialValue: hit.str,
    exactSize: true,
    color: '#000000',
    widthPx: Math.max(80, (hit.w + 6) * state.scale),
    onCancel: () => {
      pg.annotations = pg.annotations.filter((a) => a !== whiteout);
      history.stack.pop(); // nothing changed — drop the entry we pushed
      updateUndoButtons();
      setDirty(wasDirty);
      scheduleDraftSave(); // correct any draft already saved with the whiteout
      drawOverlay(pageIdx);
    },
  });
  toast('Text covered — type the replacement, then Done.');
}

/* Fill an empty dotted blank: one history step, empty text box sized to
   the blank. Cancel pops the history entry (nothing changed). */
function beginBlankFill(pageIdx, blank) {
  const pg = state.pages[pageIdx];
  if (!pg) return;
  const wasDirty = state.dirty;
  pushHistory();
  // Cover only the dotted/underscore run, not the label before it.
  const whiteout = { id: uid(), type: 'whiteout', x: blank.x - 2, y: blank.y - 2, w: blank.w + 4, h: blank.h + 4 };
  pg.annotations.push(whiteout);
  setDirty(true);
  drawOverlay(pageIdx);
  const size = clamp(Math.round(blank.h / 1.15), 8, 48);
  const restore = () => {
    pg.annotations = pg.annotations.filter((a) => a !== whiteout);
    history.stack.pop();
    updateUndoButtons();
    setDirty(wasDirty);
    scheduleDraftSave();
    drawOverlay(pageIdx);
  };
  openTextEditor(pageIdx, blank.x, blank.y, null, size, {
    noHistory: true,
    singleLine: true,
    exactSize: true,
    color: '#000000',
    widthPx: Math.max(80, (blank.w + 4) * state.scale),
    onCancel: restore,
    onCommit: (content) => { if (!content.trim()) restore(); },
  });
  toast('Type to fill in this blank, then Done.');
}

/* Tap handling for Select mode. Runs synchronously when the page's text
   content is already cached (pre-warmed on render), so the editor opens
   and focuses inside the tap gesture and the keyboard opens on mobile.
   Falls back to an async lookup on the first tap of an unwarmed page. */
function handleTap(t) {
  if (state.tool !== 'select' || !state.loaded) return;
  if (document.querySelector('.text-editor-wrap')) return;
  const pg = state.pages[t.page];
  if (!pg || pg.blank) return;
  const key = pg.source + ':' + pg.srcIndex;
  const lookup = (items) => {
    // Dotted blank first: the dots are often part of the same text item as
    // the label, and tapping them must fill only the blank.
    const blank = findBlankInItems(items, t.ax, t.ay);
    if (blank) { beginBlankFill(t.page, blank); return; }
    const hit = findTextItemInItems(items, t.ax, t.ay);
    if (hit) beginTextReplacement(t.page, hit);
  };
  if (textContentCache.has(key)) {
    lookup(normalizeTextItems(textContentCache.get(key), pg.h));
  } else {
    ensureTextContent(t.page).then((tc) => {
      if (!tc || document.querySelector('.text-editor-wrap')) return;
      lookup(normalizeTextItems(tc, pg.h));
    }).catch(() => { /* text lookup failed — tap does nothing */ });
  }
}

/* Edit-text tool (G): click existing text to replace it, or a dotted blank
   to fill it. Falls back to a plain text box when nothing is under the click. */
async function openEditTextAt(pageIdx, ax, ay) {
  const pg = state.pages[pageIdx];
  if (!pg) return;
  if (pg.blank) { openTextEditor(pageIdx, ax, ay, null); return; }
  const blank = await findBlankAt(pageIdx, ax, ay);
  if (blank) { beginBlankFill(pageIdx, blank); return; }
  const hit = await findTextItemAt(pageIdx, ax, ay);
  if (hit) { beginTextReplacement(pageIdx, hit); return; }
  openTextEditor(pageIdx, ax, ay, null);
}

/* ---------------- Signed-document detection ---------------- */
/* Does a pdf-lib document carry a /Sig (digital signature) field? */
function docHasSignatureField(doc) {
  try {
    const acroFormRef = doc.catalog.get(PDFName.of('AcroForm'));
    if (!acroFormRef) return false;
    const acroForm = doc.context.lookup(acroFormRef);
    if (!acroForm || typeof acroForm.get !== 'function') return false;
    const fieldsRef = acroForm.get(PDFName.of('Fields'));
    const arr = fieldsRef ? doc.context.lookup(fieldsRef) : null;
    if (!arr || typeof arr.size !== 'function') return false;
    for (let i = 0; i < arr.size(); i++) {
      const f = doc.context.lookup(arr.get(i));
      if (!f || typeof f.get !== 'function') continue;
      const ft = f.get(PDFName.of('FT'));
      if (ft && ft.toString() === '/Sig') return true;
    }
  } catch (_) { /* ignore — treat as unsigned */ }
  return false;
}

/* E-sign marker text (DigiSign / DocuSign / Adobe Sign stamps are baked
   into the page as ordinary text on flattened signed documents). */
const SIGN_MARKER_RE = /sign verified|digitally signed|docusign|adobe sign|digisign|signed by|electronic signature/i;
async function checkSignedDocument() {
  if (state.signedDoc) { showSigBanner(); return; }
  for (let i = 0; i < state.pages.length && i < 50; i++) {
    const tc = await ensureTextContent(i);
    if (!tc) continue;
    const text = tc.items.map((it) => it.str || '').join(' ');
    if (SIGN_MARKER_RE.test(text)) {
      state.signedDoc = true;
      showSigBanner();
      return;
    }
  }
}
function showSigBanner() {
  if (els.sigBanner) els.sigBanner.classList.remove('hidden');
}

/* Stamp tool: place the selected stamp centred on the click. */
function placeStamp(pageIdx, ax, ay) {
  const pg = state.pages[pageIdx];
  if (!pg) return;
  const kind = state.stamp;
  const text = kind === 'date'
    ? new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).toUpperCase()
    : kind.toUpperCase();
  const w = kind === 'date' ? 170 : 190, h = 46;
  pushHistory();
  pg.annotations.push({ id: uid(), type: 'stamp', kind, text, x: ax - w / 2, y: ay - h / 2, w, h });
  setDirty(true);
  drawOverlay(pageIdx);
  toast(`Stamp “${text}” added.`);
}

/* ---------------- Forms ---------------- */
/* Detect AcroForm fields in the ORIGINAL document (source 0). Only pages
   with no intrinsic rotation are mapped — rotated-intrinsic pages are
   rare and the mapping would be wrong. */
async function detectFormFields() {
  state.formFields = [];
  state.formValues = {};
  els.formHint.classList.add('hidden');
  try {
    if (!state.sources[0]) return;
    const doc = await PDFDocument.load(state.sources[0].bytes);
    const form = doc.getForm();
    const fields = form.getFields();
    // Digital signature? Show the signed-document notice.
    if (docHasSignatureField(doc)) {
      state.signedDoc = true;
      showSigBanner();
    }
    const srcPages = doc.getPages();
    for (const f of fields) {
      const name = f.getName();
      let kind = 'text';
      if (f instanceof PDFCheckBox) kind = 'checkbox';
      else if (f instanceof PDFDropdown) kind = 'dropdown';
      else if (!(f instanceof PDFTextField)) continue; // radio groups & buttons: not supported
      let value = '';
      try {
        if (kind === 'checkbox') value = f.isChecked();
        else if (kind === 'dropdown') value = (f.getSelected() || [])[0] || '';
        else value = f.getText() || '';
      } catch (_) { /* leave default */ }
      const widgets = f.acroField.getWidgets();
      for (const w of widgets) {
        const pageRef = w.P();
        const srcIdx = srcPages.findIndex((p) => p.ref === pageRef);
        if (srcIdx < 0) continue;
        const srcPage = srcPages[srcIdx];
        const intrinsic = srcPage.getRotation().angle || 0;
        if (intrinsic !== 0) continue;
        const userH = srcPage.getHeight();
        const r = w.getRectangle();
        state.formFields.push({
          name, kind, source: 0, srcIndex: srcIdx,
          x: r.x, y: userH - r.y - r.height, w: r.width, h: r.height,
          value,
          options: kind === 'dropdown' ? (f.getOptions() || []) : [],
        });
        state.formValues[name] = value;
      }
    }
    state.formFieldsVersion++;
    if (state.formFields.length) {
      els.formHint.classList.remove('hidden');
      toast(`Found ${state.formFields.length} form field${state.formFields.length === 1 ? '' : 's'} — switch to Select and click a field to fill it in.`);
      redrawVisibleOverlays();
    }
  } catch (err) {
    console.warn('Form detection failed:', err);
  }
}

/* Overlay DOM inputs for the form fields on one page. Rebuilds only when
   the tool, zoom, rotation or field set changed, so typing is never
   interrupted by a redraw. */
function renderFormFields(idx) {
  const pg = state.pages[idx];
  const el = els.pages.children[idx];
  if (!pg || !el) return;
  const fields = state.formFields.filter((f) => f.source === pg.source && f.srcIndex === pg.srcIndex);
  const key = state.tool + '|' + state.scale + '|' + pg.rotation + '|' + fields.length + '|' + state.formFieldsVersion;
  if (el._formKey === key) return;
  el._formKey = key;
  el.querySelectorAll('.form-field, .form-check').forEach((n) => n.remove());
  if (state.tool !== 'select' || !fields.length) return;
  for (const f of fields) {
    const [sx, sy] = aToScreen(pg, f.x, f.y);
    const [ex, ey] = aToScreen(pg, f.x + f.w, f.y + f.h);
    // Exact field size, invisible until focused: the page must look like
    // the normal PDF, not a grid of highlighted boxes.
    const w = Math.abs(ex - sx), h = Math.abs(ey - sy);
    const onChange = (value) => {
      state.formValues[f.name] = value;
      setDirty(true);
      scheduleDraftSave();
    };
    if (f.kind === 'checkbox') {
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.className = 'form-check';
      cb.style.left = sx + 'px'; cb.style.top = sy + 'px';
      cb.checked = !!state.formValues[f.name];
      cb.title = f.name; cb.setAttribute('aria-label', 'Form field ' + f.name);
      cb.addEventListener('change', () => { pushHistory(); onChange(cb.checked); toast(cb.checked ? 'Checkbox checked.' : 'Checkbox unchecked.'); });
      el.appendChild(cb);
    } else if (f.kind === 'dropdown') {
      const sel = document.createElement('select');
      sel.className = 'form-field';
      sel.style.left = sx + 'px'; sel.style.top = sy + 'px';
      sel.style.width = w + 'px'; sel.style.height = h + 'px';
      for (const opt of f.options) {
        const o = document.createElement('option');
        o.value = opt; o.textContent = opt;
        sel.appendChild(o);
      }
      sel.value = state.formValues[f.name] ?? f.value ?? '';
      if (sel.value !== (f.value ?? '')) sel.classList.add('edited');
      sel.title = f.name; sel.setAttribute('aria-label', 'Form field ' + f.name);
      sel.addEventListener('change', () => { pushHistory(); sel.classList.toggle('edited', sel.value !== (f.value ?? '')); onChange(sel.value); toast('Field updated — saved into the PDF on download.'); });
      el.appendChild(sel);
    } else {
      const inp = document.createElement('input');
      inp.type = 'text'; inp.className = 'form-field';
      inp.style.left = sx + 'px'; inp.style.top = sy + 'px';
      inp.style.width = w + 'px'; inp.style.height = h + 'px';
      inp.style.fontSize = Math.max(6, h * 0.55) + 'px';
      inp.value = state.formValues[f.name] ?? f.value ?? '';
      if (inp.value !== (f.value ?? '')) inp.classList.add('edited');
      inp.title = f.name; inp.placeholder = '';
      inp.setAttribute('aria-label', 'Form field ' + f.name);
      // Save on every keystroke too, so a draft or an immediate Download
      // never misses a value that hasn't blurred yet.
      let focusValue = inp.value;
      inp.addEventListener('focus', () => { focusValue = inp.value; pushHistory(); });
      inp.addEventListener('blur', () => {
        if (inp.value === focusValue && history.stack.length) { history.stack.pop(); updateUndoButtons(); }
      });
      inp.addEventListener('input', () => { inp.classList.toggle('edited', inp.value !== (f.value ?? '')); state.formValues[f.name] = inp.value; setDirty(true); scheduleDraftSave(); });
      inp.addEventListener('change', () => { onChange(inp.value); toast('Field updated — saved into the PDF on download.'); });
      el.appendChild(inp);
    }
  }
}

/* ---------------- Find text ---------------- */
async function runFind(query) {
  state.findQuery = query;
  state.findMatches = [];
  state.findIndex = -1;
  state.findActive = null;
  if (!query.trim()) { updateFindUI(); redrawVisibleOverlays(); return; }
  const q = query.toLowerCase();
  for (let i = 0; i < state.pages.length; i++) {
    const tc = await ensureTextContent(i);
    if (!tc) continue;
    const pageH = state.pages[i].h;
    for (const item of tc.items) {
      const str = item.str || '';
      if (!str.toLowerCase().includes(q)) continue;
      const h = item.height || 12;
      state.findMatches.push({ page: i, x: item.transform[4], y: pageH - item.transform[5] - h, w: item.width || 0, h, str });
    }
  }
  if (state.findMatches.length) jumpToFindMatch(0);
  else updateFindUI();
  redrawVisibleOverlays();
}
function jumpToFindMatch(i) {
  if (!state.findMatches.length) return;
  state.findIndex = ((i % state.findMatches.length) + state.findMatches.length) % state.findMatches.length;
  const m = state.findMatches[state.findIndex];
  state.findActive = m;
  scrollToPage(m.page, 'smooth');
  redrawVisibleOverlays();
  updateFindUI();
}
function updateFindUI() {
  if (!els.findCount) return;
  els.findCount.textContent = state.findQuery
    ? (state.findMatches.length ? `${state.findIndex + 1} of ${state.findMatches.length}` : 'No matches')
    : '';
}
function toggleFindBar(show) {
  const open = show != null ? show : els.findBar.classList.contains('hidden');
  els.findBar.classList.toggle('hidden', !open);
  if (open) { els.findInput.focus(); els.findInput.select(); }
  else {
    state.findQuery = ''; state.findMatches = []; state.findActive = null;
    updateFindUI(); redrawVisibleOverlays();
  }
}

/* ---------------- PNG export & print ---------------- */
async function exportPngPage(idx) {
  const pg = state.pages[idx];
  if (!pg) return false;
  if (pg.blank) { toast('Blank pages cannot be exported as PNG.'); return false; }
  const pdfPage = await getPdfjsPage(pg);
  if (!pdfPage) { toast('Could not render that page.'); return false; }
  const vp = pdfPage.getViewport({ scale: 2, rotation: ((pg.intrinsic || 0) + pg.rotation) % 360 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  await pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  if (!blob) { toast('PNG export failed.'); return false; }
  const base = (state.fileName || 'page').replace(/\.pdf$/i, '');
  downloadBlob(blob, `${base}-page-${idx + 1}.png`);
  toast(`Page ${idx + 1} exported as PNG (${formatBytes(blob.size)}).`);
  return true;
}
async function exportPngAll() {
  if (!state.pages.length) return;
  toast(`Exporting ${state.pages.length} pages as PNG… (your browser may ask to allow multiple downloads)`);
  let n = 0;
  for (let i = 0; i < state.pages.length; i++) {
    if (await exportPngPage(i)) n++;
    await new Promise((r) => setTimeout(r, 350));
  }
  toast(`Exported ${n} of ${state.pages.length} pages as PNG.`);
}
async function printDocument() {
  if (!state.pages.length) return;
  showLoading('Preparing pages for printing…', 0);
  els.printArea.innerHTML = '';
  const prevScale = state.scale;
  try {
    for (let i = 0; i < state.pages.length; i++) {
      showLoading(`Preparing page ${i + 1} of ${state.pages.length}…`, (i + 1) / state.pages.length);
      const pg = state.pages[i];
      const canvas = document.createElement('canvas');
      if (pg.blank) {
        canvas.width = 900; canvas.height = Math.round(900 * pg.h / pg.w);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else {
        const pdfPage = await getPdfjsPage(pg);
        if (!pdfPage) continue;
        const vp = pdfPage.getViewport({ scale: 1.5, rotation: ((pg.intrinsic || 0) + pg.rotation) % 360 });
        canvas.width = Math.max(1, Math.round(vp.width));
        canvas.height = Math.max(1, Math.round(vp.height));
        await pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
      }
      // Draw annotations at the same 1.5x scale.
      const ctx = canvas.getContext('2d');
      state.scale = 1.5;
      try {
        for (const ann of pg.annotations) drawAnnotation(ctx, pg, ann);
        if (state.pageNumbers) drawPageNumberPreview(ctx, pg, i);
        if (state.watermark) drawWatermarkPreview(ctx, pg);
      } finally {
        state.scale = prevScale;
      }
      const img = document.createElement('img');
      img.src = canvas.toDataURL('image/png');
      els.printArea.appendChild(img);
    }
  } finally {
    state.scale = prevScale;
    hideLoading();
  }
  toast('Opening the print dialog…');
  window.print();
}

/* ---------------- Page ops: rotate all / delete selected ---------------- */
function rotateAllPages(dir) {
  if (!state.pages.length) return;
  pushHistory();
  state.pages.forEach((pg) => { pg.rotation = (pg.rotation + (dir === 'right' ? 90 : 270)) % 360; });
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  toast(dir === 'right' ? 'All pages rotated right.' : 'All pages rotated left.');
}
function deleteSelectedPages() {
  if (!state.selectedPages.size) { toast('No pages selected — Ctrl/Cmd-click thumbnails to select pages.'); return; }
  if (state.selectedPages.size >= state.pages.length) { toast('A PDF needs at least one page.'); return; }
  if (!confirm(`Delete ${state.selectedPages.size} selected page${state.selectedPages.size === 1 ? '' : 's'}?`)) return;
  pushHistory();
  state.pages = state.pages.filter((_, i) => !state.selectedPages.has(i));
  state.selectedPages = new Set();
  state.selection = null;
  state.currentPage = clamp(state.currentPage, 0, state.pages.length - 1);
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  updateDocInfo();
  toast('Selected pages deleted.');
}

/* ---------------- Thumbnail context menu ---------------- */
let thumbMenuPage = null;
function openThumbMenu(idx, x, y) {
  thumbMenuPage = idx;
  const menu = els.thumbMenu;
  menu.classList.remove('hidden');
  menu.style.left = Math.min(x, window.innerWidth - 190) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - 180) + 'px';
}
function closeThumbMenu() {
  els.thumbMenu.classList.add('hidden');
  thumbMenuPage = null;
}

/* ---------------- Autosave drafts (IndexedDB, localStorage fallback) ---------------- */
const DRAFT_STORE = 'pdf-editor-draft-v1';
let draftDbPromise = null;
function openDraftDb() {
  if (draftDbPromise) return draftDbPromise;
  draftDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open('pdf-editor', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('drafts', { keyPath: 'id' }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  return draftDbPromise;
}
function draftPayload() {
  return {
    id: 'draft',
    fileName: state.fileName,
    pageCount: state.pages.length,
    savedAt: Date.now(),
    snap: snapshot(),
    formValues: { ...state.formValues },
  };
}
async function saveDraft() {
  if (!state.loaded || !state.fileName) return;
  const draft = draftPayload();
  let saved = false;
  try {
    const db = await openDraftDb();
    if (db) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').put(draft);
        tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
      });
      saved = true;
    }
  } catch (_) { /* fall through to localStorage */ }
  if (!saved) {
    try { localStorage.setItem(DRAFT_STORE, JSON.stringify(draft)); saved = true; } catch (_) { /* quota — draft not saved */ }
  }
  if (saved && els.draftStatus) {
    els.draftStatus.textContent = 'Draft saved ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}
const scheduleDraftSave = debounce(() => { saveDraft(); }, 1000);
async function loadDraft() {
  try {
    const db = await openDraftDb();
    if (db) {
      const draft = await new Promise((resolve) => {
        const tx = db.transaction('drafts', 'readonly');
        const req = tx.objectStore('drafts').get('draft');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
      if (draft) return draft;
    }
  } catch (_) { /* fall through */ }
  try {
    const raw = localStorage.getItem(DRAFT_STORE);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}
function checkDraftResume() {
  const draft = state.draftPending;
  if (!draft || !state.loaded) return;
  if (draft.fileName !== state.fileName || draft.pageCount !== state.pages.length) return;
  els.draftInfo.textContent = `${draft.fileName} — ${draft.pageCount} page${draft.pageCount === 1 ? '' : 's'}, last edited ${new Date(draft.savedAt).toLocaleString()}.`;
  openModal('modalDraft');
}
async function restoreDraft() {
  const draft = state.draftPending;
  if (!draft) return;
  applySnapshot(draft.snap);
  state.formValues = { ...(draft.formValues || {}) };
  state.draftPending = null;
  setDirty(true);
  redrawVisibleOverlays();
  toast('Draft restored.');
}
async function deleteDraft() {
  state.draftPending = null;
  try {
    const db = await openDraftDb();
    if (db) {
      await new Promise((resolve) => {
        const tx = db.transaction('drafts', 'readwrite');
        tx.objectStore('drafts').delete('draft');
        tx.oncomplete = resolve; tx.onerror = () => resolve();
      });
    }
  } catch (_) { /* ignore */ }
  try { localStorage.removeItem(DRAFT_STORE); } catch (_) { /* ignore */ }
  if (els.draftStatus) els.draftStatus.textContent = '';
}

/* Signed-document banner */
els.btnSigBannerClose.addEventListener('click', () => els.sigBanner.classList.add('hidden'));

/* ---------------- First-run tour ---------------- */
const TOUR_STEPS = [
  { title: 'Welcome to PDF Editor', text: 'Open any PDF and edit it right in your browser — text, drawings, highlights, shapes, signatures and more. Your files never leave your device. Tap any text to edit it, or tap a dotted blank line to fill it in.' },
  { title: 'Tools are one click away', text: 'Pick a tool from the toolbar — or press its shortcut key. The hint bar under the toolbar always tells you what to do next, and the “?” button lists every shortcut.' },
  { title: 'Your work is autosaved', text: 'Every change is saved to a draft on this device, and undo (Ctrl+Z) works for everything. When you’re done, hit Download to save the edited PDF.' },
];
let tourStep = 0;
function showTourStep(i) {
  tourStep = i;
  const step = TOUR_STEPS[i];
  els.tourTitle.textContent = step.title;
  els.tourText.textContent = step.text;
  els.tourDots.innerHTML = TOUR_STEPS.map((_, j) => `<span class="${j === i ? 'on' : ''}"></span>`).join('');
  els.btnTourNext.textContent = i === TOUR_STEPS.length - 1 ? 'Start editing' : 'Next';
  els.tourOverlay.classList.remove('hidden');
}
function closeTour() {
  els.tourOverlay.classList.add('hidden');
  if (els.tourDontShow.checked) {
    try { localStorage.setItem('pdf-editor-tour-hide', '1'); } catch (_) { /* ignore */ }
  }
}
function maybeShowTour() {
  try {
    if (localStorage.getItem('pdf-editor-tour-hide') === '1') return;
  } catch (_) { /* ignore */ }
  showTourStep(0);
}

/* ---------------- Custom tooltips ---------------- */
function initTooltips() {
  const tip = els.tooltip;
  const hide = () => tip.classList.add('hidden');
  const show = (e) => {
    const el = e.currentTarget;
    const text = el.dataset.tip;
    if (!text) return;
    tip.textContent = text;
    tip.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = clamp(r.left + r.width / 2 - tw / 2, 4, window.innerWidth - tw - 4);
    let y = r.bottom + 8;
    if (y + th > window.innerHeight - 4) y = r.top - th - 8;
    tip.style.left = Math.max(4, x) + 'px';
    tip.style.top = Math.max(4, y) + 'px';
  };
  document.querySelectorAll('.tool-btn, .page-bar .btn, .top-actions .btn, #mobileBar .btn, .props .btn').forEach((el) => {
    if (!el.title) return;
    el.dataset.tip = el.title;
    el.removeAttribute('title');
    el.addEventListener('mouseenter', show);
    el.addEventListener('mouseleave', hide);
    el.addEventListener('focus', show);
    el.addEventListener('blur', hide);
  });
}

els.pages.addEventListener('dblclick', (e) => {
  if (state.tool !== 'select' || !state.loaded) return;
  const pageEl = e.target.closest('.page');
  if (!pageEl) return;
  const idx = parseInt(pageEl.dataset.index, 10);
  const pg = state.pages[idx];
  const { sx, sy } = pagePointFromEvent(e, pageEl);
  const [ax, ay] = screenToA(pg, sx, sy);
  const hit = hitTest(pg, ax, ay);
  if (hit && hit.type === 'text') openTextEditor(idx, hit.x, hit.y, hit);
});

function deleteAnnotation(pageIdx, ann) {
  pushHistory();
  state.pages[pageIdx].annotations = state.pages[pageIdx].annotations.filter((a) => a !== ann);
  if (state.selection && state.selection.ann === ann) state.selection = null;
  setDirty(true);
  drawOverlay(pageIdx);
  updateDeleteButton();
}
function updateDeleteButton() {
  els.btnDeleteSelection.disabled = !state.selection;
}
els.btnDeleteSelection.addEventListener('click', () => {
  if (state.selection) deleteAnnotation(state.selection.page, state.selection.ann);
});

/* ---------------- 12. Properties panel ---------------- */
const SWATCH_COLORS = ['#000000', '#ff0000', '#ff6b00', '#ffeb3b', '#00c853', '#2563eb', '#7c3aed', '#ec4899', '#ffffff'];
const HL_COLORS = ['#ffeb3b', '#a5d6a7', '#f8bbd0', '#90caf9', '#ffcc80'];
function buildSwatches(container, colors, get, set) {
  container.innerHTML = '';
  for (const c of colors) {
    const b = document.createElement('button');
    b.className = 'swatch' + (get() === c ? ' on' : '');
    b.style.background = c;
    b.title = c;
    b.addEventListener('click', () => { set(c); buildSwatches(container, colors, get, set); });
    container.appendChild(b);
  }
}
buildSwatches(els.colorSwatches, SWATCH_COLORS, () => state.settings.color, (c) => {
  state.settings.color = c; els.propColor.value = c; applyColorToSelection(c);
});
buildSwatches(els.hlSwatches, HL_COLORS, () => state.settings.highlight, (c) => {
  state.settings.highlight = c; applyColorToSelection(c);
});
els.propColor.addEventListener('input', () => {
  state.settings.color = els.propColor.value;
  applyColorToSelection(els.propColor.value);
  buildSwatches(els.colorSwatches, SWATCH_COLORS, () => state.settings.color, (c) => { state.settings.color = c; els.propColor.value = c; applyColorToSelection(c); });
});
function applyColorToSelection(color) {
  const sel = state.selection;
  if (!sel) return;
  const ann = sel.ann;
  if (ann.type === 'highlight') ann.color = state.settings.highlight;
  else if ('color' in ann) ann.color = color;
  pushHistoryQuiet();
  setDirty(true);
  drawOverlay(sel.page);
}
let quietHistoryTimer = null;
function pushHistoryQuiet() {
  // coalesce rapid color/size changes into a single undo step
  clearTimeout(quietHistoryTimer);
  quietHistoryTimer = setTimeout(() => pushHistory(), 400);
}
els.propFontSize.addEventListener('change', () => {
  const v = clamp(parseInt(els.propFontSize.value, 10) || 16, 6, 120);
  state.settings.fontSize = v;
  const sel = state.selection;
  if (sel && sel.ann.type === 'text') {
    pushHistory();
    sel.ann.size = v;
    const m = measureText(sel.ann);
    sel.ann.w = m.w; sel.ann.h = m.h;
    setDirty(true);
    drawOverlay(sel.page);
  }
});
els.propBold.addEventListener('click', () => {
  state.settings.bold = !state.settings.bold;
  els.propBold.classList.toggle('on', state.settings.bold);
  const sel = state.selection;
  if (sel && sel.ann.type === 'text') { pushHistory(); sel.ann.bold = state.settings.bold; setDirty(true); drawOverlay(sel.page); }
});
els.propItalic.addEventListener('click', () => {
  state.settings.italic = !state.settings.italic;
  els.propItalic.classList.toggle('on', state.settings.italic);
  const sel = state.selection;
  if (sel && sel.ann.type === 'text') { pushHistory(); sel.ann.italic = state.settings.italic; setDirty(true); drawOverlay(sel.page); }
});
els.propWidth.addEventListener('input', () => {
  const v = parseInt(els.propWidth.value, 10);
  state.settings.width = v;
  els.propWidthVal.textContent = v + ' px';
  const sel = state.selection;
  if (sel && (sel.ann.type === 'draw' || sel.ann.type === 'path' || sel.ann.type === 'line' || sel.ann.type === 'arrow')) {
    sel.ann.width = v; drawOverlay(sel.page);
  }
  if (sel && (sel.ann.type === 'rect' || sel.ann.type === 'ellipse')) {
    sel.ann.strokeWidth = v; drawOverlay(sel.page);
  }
});
els.propFill.addEventListener('change', () => {
  state.settings.fill = els.propFill.checked;
  const sel = state.selection;
  if (sel && (sel.ann.type === 'rect' || sel.ann.type === 'ellipse')) {
    pushHistory(); sel.ann.fill = state.settings.fill; setDirty(true); drawOverlay(sel.page);
  }
});
els.propFillOpacity.addEventListener('input', () => {
  const v = parseInt(els.propFillOpacity.value, 10);
  state.settings.fillOpacity = v;
  els.propFillOpacityVal.textContent = v + '%';
  const sel = state.selection;
  if (sel && (sel.ann.type === 'rect' || sel.ann.type === 'ellipse')) {
    sel.ann.fillOpacity = v; drawOverlay(sel.page);
  }
});
function syncPropsFromSelection() {
  const sel = state.selection;
  if (!sel) return;
  const ann = sel.ann;
  if ('color' in ann) { state.settings.color = ann.color; els.propColor.value = ann.color; }
  if (ann.type === 'text') {
    state.settings.fontSize = ann.size;
    els.propFontSize.value = ann.size;
    state.settings.bold = !!ann.bold; state.settings.italic = !!ann.italic;
    els.propBold.classList.toggle('on', state.settings.bold);
    els.propItalic.classList.toggle('on', state.settings.italic);
  }
  if ('width' in ann) { state.settings.width = ann.width; els.propWidth.value = ann.width; els.propWidthVal.textContent = ann.width + ' px'; }
  if ('strokeWidth' in ann) { state.settings.width = ann.strokeWidth; els.propWidth.value = ann.strokeWidth; els.propWidthVal.textContent = ann.strokeWidth + ' px'; }
  if ('fill' in ann) els.propFill.checked = ann.fill;
  if ('fillOpacity' in ann) { state.settings.fillOpacity = ann.fillOpacity; els.propFillOpacity.value = ann.fillOpacity; els.propFillOpacityVal.textContent = ann.fillOpacity + '%'; }
}

/* ---------------- 13. Page operations ---------------- */
function rotatePage(idx, dir) {
  const pg = state.pages[idx];
  if (!pg) return;
  pushHistory();
  pg.rotation = (pg.rotation + (dir === 'right' ? 90 : 270)) % 360;
  renderedPages.delete(idx);
  const el = els.pages.children[idx];
  if (el) { const d = displaySize(pg); el.style.width = d.w + 'px'; el.style.height = d.h + 'px'; }
  setDirty(true);
  renderPage(idx);
  renderThumbs();
}
function deletePage(idx) {
  if (!state.pages.length) return;
  if (state.pages.length === 1) { toast('A PDF needs at least one page.'); return; }
  if (!confirm(`Delete page ${idx + 1}?`)) return;
  pushHistory();
  state.pages.splice(idx, 1);
  state.selection = null;
  state.currentPage = clamp(state.currentPage, 0, state.pages.length - 1);
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  updateDocInfo();
}
function duplicatePage(idx) {
  const pg = state.pages[idx];
  if (!pg) return;
  pushHistory();
  const copy = clonePlain(pg);
  state.pages.splice(idx + 1, 0, copy);
  rehydrateImages();
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  scrollToPage(idx + 1);
}
function reorderPage(from, to) {
  if (from === to) return;
  pushHistory();
  const [pg] = state.pages.splice(from, 1);
  state.pages.splice(to, 0, pg);
  state.currentPage = to;
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  scrollToPage(to, 'instant');
}
function addBlankPage(size, where) {
  const dims = size === 'letter' ? { w: 612, h: 792 } : { w: 595, h: 842 };
  pushHistory();
  const pg = { source: -1, srcIndex: -1, rotation: 0, annotations: [], blank: dims, w: dims.w, h: dims.h };
  let at = state.pages.length;
  if (where === 'after-current') at = state.currentPage + 1;
  if (where === 'before-current') at = state.currentPage;
  state.pages.splice(at, 0, pg);
  renderedPages.clear();
  setDirty(true);
  rebuildPagesDOM();
  renderThumbs();
  scrollToPage(at);
  toast(`Blank ${size.toUpperCase()} page added.`);
}

/* ---------------- 14. Document operations ---------------- */
async function mergePdfFile(file) {
  if (!file) return;
  try {
    toast('Merging ' + file.name + '…');
    const bytes = new Uint8Array(await file.arrayBuffer());
    pushHistory();
    const pages = await loadPdfBytes(bytes, file.name);
    state.pages.push(...pages);
    renderedPages.clear();
    setDirty(true);
    rebuildPagesDOM();
    renderThumbs();
    updateDocInfo();
    toast(`Merged ${pages.length} page${pages.length === 1 ? '' : 's'} from ${file.name}.`);
  } catch (err) {
    console.error(err);
    toast('Could not merge that PDF: ' + (err && err.message ? err.message : err));
  }
}

function parsePageRange(str, total) {
  const out = new Set();
  if (!str.trim()) return [];
  for (const part of str.split(',')) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      const a = parseInt(m[1], 10), b = parseInt(m[2], 10);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= total) out.add(i - 1);
    } else {
      const n = parseInt(p, 10);
      if (n >= 1 && n <= total) out.add(n - 1);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/* ---------------- 15. Export (pdf-lib) ---------------- */
/* Map an A-space point to pdf-lib user space (bottom-left origin),
   using the SOURCE page's intrinsic rotation.
   Display->user inverses (verified against the PDF /Rotate semantics):
   0: (u,v) = (X, Hu-Y) | 90: (Y, X) | 180: (Wu-X, Y) | 270: (Wu-Y, Hu-X) */
function aToUser(pg, x, y, userW, userH, intrinsic) {
  switch (intrinsic) {
    case 90:  return [y, x];
    case 180: return [userW - x, y];
    case 270: return [userW - y, userH - x];
    default:  return [x, userH - y];
  }
}

function sanitizePdfText(t) {
  return String(t ?? '')
    .replace(/[\u2713\u2714\u2611]/g, 'Yes')
    .replace(/[\u2717\u2718\u00d7]/g, 'x')
    .replace(/[^\x00-\xFF]/g, '?');
}
async function buildPdfDoc(pageIndices) {
  // Strategy: modify a fresh copy of the ORIGINAL document in place
  // (reorder via remove/insert, rotate, draw annotations). This preserves
  // the original's AcroForm fields, metadata and other document-level
  // data — pdf-lib's copyPages into a brand-new document does NOT carry
  // form fields across. Pages merged in from other PDFs are copied in
  // (their form fields are best-effort and may be lost).
  const out = await PDFDocument.load(state.sources[0].bytes);
  let font = await out.embedFont(StandardFonts.Helvetica);
  let fontBold = await out.embedFont(StandardFonts.HelveticaBold);
  let fontItalic = await out.embedFont(StandardFonts.HelveticaOblique);
  let fontBoldItalic = await out.embedFont(StandardFonts.HelveticaBoldOblique);
  // Unicode font so checkmarks and other symbols export instead of
  // failing with WinAnsi encoding errors.
  try {
    if (window.fontkit) {
      out.registerFontkit(window.fontkit);
      const [reg, bold] = await Promise.all([
        fetch('fonts/DejaVuSans.ttf').then((r)=>{if(!r.ok)throw 0;return r;}).catch(()=>fetch('https://unpkg.com/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans.ttf')).then((r) => r.arrayBuffer()),
        fetch('fonts/DejaVuSans-Bold.ttf').then((r)=>{if(!r.ok)throw 0;return r;}).catch(()=>fetch('https://unpkg.com/dejavu-fonts-ttf@2.37.3/ttf/DejaVuSans-Bold.ttf')).then((r) => r.arrayBuffer()),
      ]);
      font = await out.embedFont(reg, { subset: true });
      fontBold = await out.embedFont(bold, { subset: true });
      fontItalic = font;
      fontBoldItalic = fontBold;
    }
  } catch (_) { /* standard fonts + sanitize fallback */ }
  const fonts = { font, fontBold, fontItalic, fontBoldItalic };
  const pdfText = (t) => (font === fontItalic && fontBold === fontBoldItalic) ? String(t ?? '') : sanitizePdfText(t);

  // Load merged sources once.
  const srcDocs = new Map();
  async function getSrcDoc(source) {
    if (!srcDocs.has(source)) {
      srcDocs.set(source, await PDFDocument.load(state.sources[source].bytes));
    }
    return srcDocs.get(source);
  }

  const imageCache = new Map(); // dataUrl -> embedded image
  async function embedImage(dataUrl) {
    if (imageCache.has(dataUrl)) return imageCache.get(dataUrl);
    const res = await fetch(dataUrl);
    const bytes = await res.arrayBuffer();
    const img = dataUrl.startsWith('data:image/png')
      ? await out.embedPng(bytes)
      : await out.embedJpg(bytes);
    imageCache.set(dataUrl, img);
    return img;
  }

  // Collect the page objects for the export order FIRST (indices shift
  // once pages are removed). Items: {page} original, {copy} duplicated /
  // merged, {blank} new blank page. `intrinsic` = the page's /Rotate
  // before we apply the user's rotation.
  const used = new Set();
  const items = [];
  for (const idx of pageIndices) {
    const pg = state.pages[idx];
    if (pg.blank) {
      items.push({ blank: pg.blank, intrinsic: 0, pg });
      continue;
    }
    if (pg.source === 0) {
      const key = '0:' + pg.srcIndex;
      if (!used.has(key)) {
        used.add(key);
        const page = out.getPage(pg.srcIndex);
        items.push({ page, intrinsic: page.getRotation().angle || 0, pg });
      } else {
        const [copy] = await out.copyPages(out, [pg.srcIndex]);
        items.push({ copy, intrinsic: copy.getRotation().angle || 0, pg });
      }
    } else {
      const srcDoc = await getSrcDoc(pg.source);
      const [copy] = await out.copyPages(srcDoc, [pg.srcIndex]);
      items.push({ copy, intrinsic: copy.getRotation().angle || 0, pg });
    }
  }

  // Rebuild the page tree in the export order.
  const n = out.getPageCount();
  for (let i = n - 1; i >= 0; i--) out.removePage(i);
  for (const item of items) {
    if (item.blank) out.addPage([item.blank.w, item.blank.h]);
    else if (item.page) out.insertPage(out.getPageCount(), item.page);
    else out.addPage(item.copy);
  }

  // Apply rotations, annotations, page numbers and watermark.
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const outPage = out.getPage(i);
    const total = (item.intrinsic + item.pg.rotation) % 360;
    if (item.pg.rotation) outPage.setRotation(degrees(total));
    const userW = outPage.getWidth(), userH = outPage.getHeight();
    await drawAnnotationsOnPdfPage(outPage, item.pg, fonts, embedImage, item.intrinsic, userW, userH);
    if (item.pg.crop) {
      const c = item.pg.crop;
      const a = aToUser(item.pg, c.x, c.y + c.h, userW, userH, item.intrinsic);
      const b = aToUser(item.pg, c.x + c.w, c.y, userW, userH, item.intrinsic);
      outPage.setCropBox(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    }
    if (state.pageNumbers) drawPageNumberOnPdfPage(outPage, item.pg, state.pageNumbers.start + i, pageIndices.length, fonts, userW, userH, item.intrinsic);
    if (state.watermark) drawWatermarkOnPdfPage(outPage, fonts, userW, userH, item.intrinsic, item.pg);
  }

  // Fill AcroForm fields from the values the user typed.
  if (Object.keys(state.formValues).length) {
    try {
      const form = out.getForm();
      const originals = {};
      for (const f of state.formFields) originals[f.name] = f.value;
      for (const [name, value] of Object.entries(state.formValues)) {
        // Never touch unchanged fields: their original appearance,
        // font and size stay exactly as the document had them.
        if (String(value ?? '') === String(originals[name] ?? '')) continue;
        try {
          const field = form.getField(name);
          if (field instanceof PDFTextField) {
            let size = 0;
            try { size = field.getFontSize() || 0; } catch (_) {}
            if (!size || size > 14) {
              const w = field.acroField.getWidgets()[0];
              const h = w ? w.getRectangle().height : 14;
              size = Math.max(8, Math.min(12, h * 0.55));
            }
            try { field.setText(String(value ?? '')); } catch (_) { field.setText(sanitizePdfText(value)); }
            try { field.setFontSize(size); } catch (_) {}
            try { field.updateAppearances(font); } catch (_) {}
          }
          else if (field instanceof PDFCheckBox) { if (value) field.check(); else field.uncheck(); }
          else if (field instanceof PDFDropdown) field.select(String(value));
        } catch (err) { console.warn('Could not set form field', name, err); }
      }
    } catch (err) { console.warn('Form fill on export failed:', err); }
  }
  return out;
}

async function drawAnnotationsOnPdfPage(outPage, pg, fonts, embedImage, intrinsic, userW, userH) {
  // A-space point -> pdf-lib user space (bottom-left origin).
  const P = (x, y) => {
    switch (intrinsic) {
      case 90:  return { x: y, y: x };
      case 180: return { x: userW - x, y };
      case 270: return { x: userW - y, y: userH - x };
      default:  return { x, y: userH - y };
    }
  };
  // Text drawn in user space must be rotated so it reads horizontally on
  // screen once the viewer applies the page's intrinsic rotation.
  // (pdf-lib rotate is counter-clockwise in y-up space; the viewer applies
  // the intrinsic rotation clockwise, so net rotation is zero with these.)
  const textRot = intrinsic === 90 ? 90 : intrinsic === 180 ? 180 : intrinsic === 270 ? -90 : 0;
  // For intrinsic 90/270 the user-space width/height of a box swap.
  const swapped = intrinsic === 90 || intrinsic === 270;
  const boxWH = (w, h) => (swapped ? { w: h, h: w } : { w, h });
  for (const ann of pg.annotations) {
    try {
      switch (ann.type) {
        case 'text': {
          const f = ann.bold && ann.italic ? fonts.fontBoldItalic : ann.bold ? fonts.fontBold : ann.italic ? fonts.fontItalic : fonts.font;
          ann.lines.forEach((line, i) => {
            const p = P(ann.x, ann.y + ann.size * 0.8 + i * ann.size * 1.2);
            outPage.drawText(pdfText(line), { x: p.x, y: p.y, size: ann.size, font: f, color: pdfRgb(ann.color), rotate: degrees(textRot) });
          });
          break;
        }
        case 'path': {
          for (let i = 0; i < ann.points.length - 1; i++) {
            const a = P(ann.points[i][0], ann.points[i][1]);
            const b = P(ann.points[i + 1][0], ann.points[i + 1][1]);
            outPage.drawLine({ start: a, end: b, thickness: ann.width, color: pdfRgb(ann.color) });
          }
          break;
        }
        case 'highlight':
        case 'whiteout':
        case 'rect': {
          // opposite A-space corners map to opposite user-space corners
          const a = P(ann.x, ann.y + ann.h), b = P(ann.x + ann.w, ann.y);
          const { w: uw, h: uh } = boxWH(ann.w, ann.h);
          const opts = {
            x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: uw, height: uh,
          };
          if (ann.type === 'highlight') {
            outPage.drawRectangle({ ...opts, color: pdfRgb(ann.color), opacity: 0.45 });
          } else if (ann.type === 'whiteout') {
            outPage.drawRectangle({ ...opts, color: rgb(1, 1, 1) });
          } else {
            outPage.drawRectangle({
              ...opts,
              color: ann.fill ? pdfRgb(ann.color) : undefined,
              opacity: ann.fill ? (ann.fillOpacity ?? 100) / 100 : 1,
              borderColor: pdfRgb(ann.color), borderWidth: ann.strokeWidth || 2,
            });
          }
          break;
        }
        case 'ellipse': {
          const c = P(ann.x + ann.rx, ann.y + ann.ry);
          outPage.drawEllipse({
            x: c.x, y: c.y,
            xScale: swapped ? ann.ry : ann.rx,
            yScale: swapped ? ann.rx : ann.ry,
            color: ann.fill ? pdfRgb(ann.color) : undefined,
            opacity: ann.fill ? (ann.fillOpacity ?? 100) / 100 : 1,
            borderColor: pdfRgb(ann.color), borderWidth: ann.strokeWidth || 2,
          });
          break;
        }
        case 'line':
        case 'arrow': {
          const a = P(ann.x1, ann.y1), b = P(ann.x2, ann.y2);
          outPage.drawLine({ start: a, end: b, thickness: ann.width, color: pdfRgb(ann.color) });
          if (ann.type === 'arrow') {
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            const head = Math.max(10, ann.width * 5);
            const h1 = { x: b.x - head * Math.cos(ang - 0.45), y: b.y - head * Math.sin(ang - 0.45) };
            const h2 = { x: b.x - head * Math.cos(ang + 0.45), y: b.y - head * Math.sin(ang + 0.45) };
            outPage.drawLine({ start: b, end: h1, thickness: ann.width, color: pdfRgb(ann.color) });
            outPage.drawLine({ start: b, end: h2, thickness: ann.width, color: pdfRgb(ann.color) });
          }
          break;
        }
        case 'image': {
          const img = await embedImage(ann.dataUrl);
          // opposite A-space corners -> user-space box (bottom-left corner)
          const a = P(ann.x, ann.y + ann.h), b = P(ann.x + ann.w, ann.y);
          const { w: uw, h: uh } = boxWH(ann.w, ann.h);
          outPage.drawImage(img, { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: uw, height: uh });
          break;
        }
        case 'stamp': {
          const a = P(ann.x, ann.y + ann.h), b = P(ann.x + ann.w, ann.y);
          const { w: uw, h: uh } = boxWH(ann.w, ann.h);
          const color = pdfRgb(STAMP_COLORS[ann.kind] || '#2563eb');
          outPage.drawRectangle({
            x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: uw, height: uh,
            borderColor: color, borderWidth: 2,
          });
          const fontSize = Math.min(ann.h * 0.42, 22);
          const textW = fonts.fontBold.widthOfTextAtSize(pdfText(ann.text), fontSize);
          const cx = (Math.min(a.x, b.x) + Math.max(a.x, b.x)) / 2;
          const cy = (Math.min(a.y, b.y) + Math.max(a.y, b.y)) / 2;
          outPage.drawText(pdfText(ann.text), {
            x: cx - textW / 2, y: cy - fontSize * 0.35,
            size: fontSize, font: fonts.fontBold, color, rotate: degrees(textRot),
          });
          break;
        }
        case 'redact': {
          const a = P(ann.x, ann.y + ann.h), b = P(ann.x + ann.w, ann.y);
          const { w: uw, h: uh } = boxWH(ann.w, ann.h);
          outPage.drawRectangle({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: uw, height: uh, color: rgb(0, 0, 0) });
          break;
        }
        case 'link': {
          const a = P(ann.x, ann.y + ann.h), b = P(ann.x + ann.w, ann.y);
          const doc = outPage.doc;
          const linkAnnot = doc.context.obj({
            Type: PDFName.of('Annot'),
            Subtype: PDFName.of('Link'),
            Rect: [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)],
            Border: [0, 0, 0],
            A: { S: PDFName.of('URI'), URI: PDFString.of(ann.url) },
          });
          const annots = outPage.node.Annots();
          if (annots) annots.push(linkAnnot);
          else outPage.node.set(PDFName.of('Annots'), doc.context.obj([linkAnnot]));
          break;
        }
      }
    } catch (err) {
      console.warn('Skipping annotation that failed to export:', ann.type, err);
    }
  }
}

function drawPageNumberOnPdfPage(outPage, pg, num, total, fonts, userW, userH, intrinsic) {
  const pn = state.pageNumbers;
  const text = pn.format === 'n' ? String(num)
    : pn.format === 'page-n' ? `Page ${num}`
    : pn.format === 'n-of-m' ? `Page ${num} of ${total}`
    : `— ${num} —`;
  const width = fonts.font.widthOfTextAtSize(text, pn.size);
  const margin = 24;
  // Anchor (baseline start) in A-space, then map to user space.
  let ax, ay;
  const topY = margin + pn.size, botY = pg.h - margin;
  switch (pn.position) {
    case 'top-left': ax = margin; ay = topY; break;
    case 'top-center': ax = pg.w / 2 - width / 2; ay = topY; break;
    case 'top-right': ax = pg.w - margin - width; ay = topY; break;
    case 'bottom-left': ax = margin; ay = botY; break;
    case 'bottom-center': ax = pg.w / 2 - width / 2; ay = botY; break;
    default: ax = pg.w - margin - width; ay = botY;
  }
  const [ux, uy] = aToUser(pg, ax, ay, userW, userH, intrinsic);
  const textRot = intrinsic === 90 ? 90 : intrinsic === 180 ? 180 : intrinsic === 270 ? -90 : 0;
  outPage.drawText(text, { x: ux, y: uy, size: pn.size, font: fonts.font, color: rgb(0.27, 0.27, 0.27), rotate: degrees(textRot) });
}

function drawWatermarkOnPdfPage(outPage, fonts, userW, userH, intrinsic, pg) {
  const wm = state.watermark;
  const size = wm.size;
  const width = fonts.fontBold.widthOfTextAtSize(pdfText(wm.text), size);
  // Pivot: page centre in A-space -> user space.
  const [px, py] = aToUser(pg, pg.w / 2, pg.h / 2, userW, userH, intrinsic);
  // Net screen rotation should equal wm.angle. pdf-lib rotate is CCW in
  // y-up space and the viewer applies the intrinsic rotation clockwise,
  // so the user-space rotation is (intrinsic - wm.angle).
  const d = intrinsic - wm.angle;
  const rad = (d * Math.PI) / 180;
  const ax = px - (width / 2) * Math.cos(rad);
  const ay = py - (width / 2) * Math.sin(rad);
  outPage.drawText(pdfText(wm.text), {
    x: ax, y: ay,
    size, font: fonts.fontBold, color: pdfRgb(wm.color),
    opacity: wm.opacity / 100, rotate: degrees(d),
  });
}

async function exportPdf(pageIndices, filename) {
  const doc = await buildPdfDoc(pageIndices);
  const bytes = await doc.save();
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), filename);
  return bytes.length;
}

async function downloadEdited() {
  if (!state.loaded) return;
  try {
    toast('Building your PDF…');
    const indices = state.pages.map((_, i) => i);
    const base = state.fileName.replace(/\.pdf$/i, '') || 'edited';
    const size = await exportPdf(indices, base + '-edited.pdf');
    els.exportInfo.textContent = `Last export: ${formatBytes(size)} — ${state.pages.length} pages.`;
    setDirty(false);
    toast(`Downloaded ${base}-edited.pdf (${formatBytes(size)}).`);
  } catch (err) {
    console.error(err);
    toast('Export failed: ' + (err && err.message ? err.message : err));
  }
}

function downloadOriginalCopy() {
  if (!state.loaded || !state.sources[0]) return;
  const blob = new Blob([state.sources[0].bytes], { type: 'application/pdf' });
  downloadBlob(blob, state.fileName.replace(/\.pdf$/i, '') + '-original.pdf');
  toast('Original file downloaded (untouched).');
}

/* ---------------- 16. Signature pad ---------------- */
let sigCtx = null, sigDrawing = false, sigHasInk = false;
function initSigPad() {
  const pad = els.sigPad;
  sigCtx = pad.getContext('2d');
  sigCtx.lineWidth = 2.5;
  sigCtx.lineCap = 'round';
  sigCtx.lineJoin = 'round';
  sigCtx.strokeStyle = '#111';
  const pos = (e) => {
    const r = pad.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (pad.width / r.width), y: (e.clientY - r.top) * (pad.height / r.height) };
  };
  pad.addEventListener('pointerdown', (e) => {
    sigDrawing = true;
    const p = pos(e);
    sigCtx.beginPath(); sigCtx.moveTo(p.x, p.y);
    pad.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  pad.addEventListener('pointermove', (e) => {
    if (!sigDrawing) return;
    const p = pos(e);
    sigCtx.lineTo(p.x, p.y); sigCtx.stroke();
    sigHasInk = true;
  });
  pad.addEventListener('pointerup', () => { sigDrawing = false; });
  $('btnSigClear').addEventListener('click', () => {
    sigCtx.clearRect(0, 0, pad.width, pad.height);
    sigHasInk = false;
  });
  $('btnSigUse').addEventListener('click', () => {
    if (!sigHasInk) { toast('Draw your signature first.'); return; }
    placeSignature(pad.toDataURL('image/png'));
  });
  $('btnSigCancel').addEventListener('click', closeModal);
  els.btnDigitalSign.addEventListener('click', digitalSignAndDownload);
}
function renderSavedSigs() {
  els.savedSigs.innerHTML = '';
  state.signatures.forEach((url) => {
    const img = document.createElement('img');
    img.src = url;
    img.title = 'Click to place this signature';
    img.addEventListener('click', () => placeSignature(url));
    els.savedSigs.appendChild(img);
  });
}
function placeSignature(dataUrl) {
  const pt = state.pendingSigPoint || { page: state.currentPage, x: 60, y: 60 };
  const pg = state.pages[pt.page];
  if (!pg) { closeModal(); return; }
  if (!state.signatures.includes(dataUrl)) {
    state.signatures.unshift(dataUrl);
    state.signatures = state.signatures.slice(0, 8);
    try { localStorage.setItem('pdf-editor-sigs', JSON.stringify(state.signatures)); } catch (_) { /* ignore */ }
  }
  const img = new Image();
  img.onload = () => {
    pushHistory();
    const w = 180;
    const h = (img.naturalHeight / img.naturalWidth) * w;
    pg.annotations.push({ id: uid(), type: 'image', dataUrl, _img: img, x: pt.x, y: pt.y, w, h, signature: true });
    setDirty(true);
    closeModal();
    setTool('select');
    state.selection = { page: pt.page, ann: pg.annotations[pg.annotations.length - 1] };
    drawOverlay(pt.page);
    updateDeleteButton();
    toast('Signature placed — drag to move, drag a corner to resize.');
  };
  img.src = dataUrl;
}

/* ---------------- Digital (certificate) signature ----------------
   Real PKCS#7 detached signature embedded in the PDF (/Sig field,
   /ByteRange + /Contents), created entirely in the browser with
   node-forge (loaded on demand). Self-signed or user .p12/.pfx. */
let forgeLoadPromise = null;
function loadForge() {
  if (window.forge) return Promise.resolve(window.forge);
  if (!forgeLoadPromise) {
    forgeLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/node-forge@1.3.1/dist/forge.min.js';
      script.onload = () => resolve(window.forge);
      script.onerror = () => reject(new Error('Could not load the signing library. Check your connection.'));
      document.head.appendChild(script);
    });
  }
  return forgeLoadPromise;
}
function bytesToBinary(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  }
  return out;
}
function makeSelfSignedCert(forge, name, email) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01' + forge.util.bytesToHex(forge.random.getBytesSync(8));
  cert.validity.notBefore = new Date(Date.now() - 60000);
  cert.validity.notAfter = new Date(Date.now() + 5 * 365 * 24 * 3600 * 1000);
  const attrs = [{ name: 'commonName', value: name }];
  if (email) attrs.push({ name: 'emailAddress', value: email });
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
    { name: 'extKeyUsage', emailProtection: true },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert, key: keys.privateKey };
}
async function certFromP12(forge, file, password) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(bytesToBinary(bytes)));
  const p12 = forge.pkcs12.pkcs12FromAsn1(asn1, password || '');
  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || [];
  const keyBags = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [];
  if (!certBags.length || !keyBags.length) throw new Error('No certificate/key pair found in that .p12 file.');
  return { cert: certBags[0].cert, key: keyBags[0].key };
}
/* Add a /Sig placeholder to exported bytes, then fill it with PKCS#7. */
async function signPdfBytes(forge, pdfBytes, cert, key, name, reason) {
  const doc = await PDFDocument.load(pdfBytes);
  const page = doc.getPage(doc.getPageCount() - 1);
  const { width, height } = page.getSize();
  const rect = [Math.max(36, width - 256), 36, Math.max(216, width - 36), 86];
  const ctx = doc.context;
  const placeholderHex = '0'.repeat(32768);
  const sigDict = ctx.obj({
    Type: PDFName.of('Sig'),
    Filter: PDFName.of('Adobe.PPKLite'),
    SubFilter: PDFName.of('adbe.pkcs7.detached'),
    ByteRange: [PDFNumber.of(0), PDFNumber.of(1000000000), PDFNumber.of(1000000000), PDFNumber.of(1000000000)],
    Contents: PDFHexString.of(placeholderHex),
    Name: PDFString.of(name),
    Reason: PDFString.of(reason || 'Digitally signed'),
    M: PDFString.of(pdfDateString(new Date())),
  });
  const sigRef = ctx.register(sigDict);
  const widget = ctx.obj({
    Type: PDFName.of('Annot'), Subtype: PDFName.of('Widget'),
    FT: PDFName.of('Sig'), Rect: rect, P: page.ref, F: 4,
    V: sigRef, T: PDFString.of('DigitalSignature'),
  });
  const widgetRef = ctx.register(widget);
  const annots = page.node.Annots();
  if (annots) annots.push(widgetRef);
  else page.node.set(PDFName.of('Annots'), ctx.obj([widgetRef]));
  let acroForm = null;
  try { acroForm = ctx.lookup(doc.catalog.get(PDFName.of('AcroForm'))); } catch (_) { /* none */ }
  if (!acroForm) {
    acroForm = ctx.obj({ Fields: [widgetRef], SigFlags: 3 });
    doc.catalog.set(PDFName.of('AcroForm'), ctx.register(acroForm));
  } else {
    const fields = acroForm.get(PDFName.of('Fields'));
    const arr = fields ? ctx.lookup(fields) : null;
    if (arr && typeof arr.push === 'function') arr.push(widgetRef);
    else acroForm.set(PDFName.of('Fields'), ctx.obj([widgetRef]));
    acroForm.set(PDFName.of('SigFlags'), PDFNumber.of(3));
  }
  let bytes = await doc.save({ useObjectStreams: false });
  const text = bytesToBinary(bytes);
  const contentsMatch = /\/Contents\s*<0{1000,}>/.exec(text);
  const rangeMatch = /\/ByteRange\s*\[\s*0\s+1000000000\s+1000000000\s+1000000000\s*\]/.exec(text);
  if (!contentsMatch || !rangeMatch) throw new Error('Could not prepare the signature placeholder.');
  const hexStart = contentsMatch.index + contentsMatch[0].indexOf('<') + 1;
  const hexEnd = hexStart + placeholderHex.length;
  const byteRange = [0, hexStart - 1, hexEnd + 1, bytes.length - (hexEnd + 1)];
  let rangeIdx = 0;
  const paddedRange = rangeMatch[0].replace(/1000000000/g, () => String(byteRange[++rangeIdx]).padEnd(10, ' '));
  if (paddedRange.length !== rangeMatch[0].length) throw new Error('Signature byte range overflow.');
  bytes = bytes.slice();
  for (let i = 0; i < paddedRange.length; i++) bytes[rangeMatch.index + i] = paddedRange.charCodeAt(i);
  const signed = new Uint8Array(byteRange[1] + byteRange[3]);
  signed.set(bytes.subarray(0, byteRange[1]), 0);
  signed.set(bytes.subarray(byteRange[2]), byteRange[1]);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bytesToBinary(signed));
  p7.addCertificate(cert);
  p7.addSigner({
    key, certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.signingTime, value: new Date() },
      { type: forge.pki.oids.messageDigest },
    ],
  });
  p7.sign({ detached: true });
  const der = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const hex = forge.util.bytesToHex(der);
  if (hex.length > placeholderHex.length) throw new Error('Signature is too large for the placeholder.');
  const paddedHex = hex.padEnd(placeholderHex.length, '0');
  for (let i = 0; i < paddedHex.length; i++) bytes[hexStart + i] = paddedHex.charCodeAt(i);
  return bytes;
}
function pdfDateString(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `D:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}
async function digitalSignAndDownload() {
  if (!state.loaded) { toast('Open a PDF first.'); return; }
  const name = els.digiName.value.trim();
  const email = els.digiEmail.value.trim();
  const reason = els.digiReason.value.trim();
  const p12 = els.p12File.files && els.p12File.files[0];
  if (!p12 && !name) { toast('Enter your name for the self-signed certificate.'); els.digiName.focus(); return; }
  const btn = els.btnDigitalSign;
  btn.disabled = true;
  btn.textContent = 'Signing…';
  let appearance = null, appearancePage = null;
  try {
    const forge = await loadForge();
    const identity = p12
      ? await certFromP12(forge, p12, els.p12Password.value)
      : makeSelfSignedCert(forge, name, email);
    const signerName = name || 'Digital signer';
    // Visible appearance on the current page (temporary annotation).
    appearancePage = state.pages[state.currentPage];
    const pt = state.pendingSigPoint || { page: state.currentPage, x: 60, y: Math.max(36, appearancePage.h - 150) };
    appearancePage = state.pages[pt.page];
    appearance = {
      id: uid(), type: 'text', x: pt.x, y: pt.y, size: 10, color: '#111111',
      bold: false, italic: false,
      content: `Digitally signed by ${signerName}\n${new Date().toLocaleString()}`,
      lines: [`Digitally signed by ${signerName}`, new Date().toLocaleString()],
      w: 220, h: 25,
    };
    appearancePage.annotations.push(appearance);
    const doc = await buildPdfDoc(state.pages.map((_, i) => i));
    const unsigned = await doc.save({ useObjectStreams: false });
    const signed = await signPdfBytes(forge, unsigned, identity.cert, identity.key, signerName, reason);
    const base = state.fileName.replace(/\.pdf$/i, '') || 'document';
    downloadBlob(new Blob([signed], { type: 'application/pdf' }), base + '-signed.pdf');
    closeModal();
    toast('Digitally signed PDF downloaded.');
  } catch (err) {
    console.error(err);
    toast('Digital signing failed: ' + (err && err.message ? err.message : err));
  } finally {
    if (appearance && appearancePage) {
      appearancePage.annotations = appearancePage.annotations.filter((a) => a !== appearance);
      drawOverlay(state.pages.indexOf(appearancePage));
    }
    btn.disabled = false;
    btn.textContent = 'Digitally sign & download';
  }
}

/* Image upload */
els.imageInput.addEventListener('change', () => {
  const file = els.imageInput.files[0];
  els.imageInput.value = '';
  if (!file || !state.pendingImagePoint) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = reader.result;
    const img = new Image();
    img.onload = () => {
      const pt = state.pendingImagePoint;
      const pg = state.pages[pt.page];
      pushHistory();
      const w = 200;
      const h = (img.naturalHeight / img.naturalWidth) * w;
      pg.annotations.push({ id: uid(), type: 'image', dataUrl, _img: img, x: pt.x, y: pt.y, w, h });
      setDirty(true);
      setTool('select');
      state.selection = { page: pt.page, ann: pg.annotations[pg.annotations.length - 1] };
      drawOverlay(pt.page);
      updateDeleteButton();
      toast('Image placed — drag to move, drag a corner to resize.');
    };
    img.src = dataUrl;
  };
  reader.readAsDataURL(file);
});

/* ---------------- 17. Modals ---------------- */
let openModalId = null;
function openModal(id) {
  els.modalBackdrop.classList.remove('hidden');
  document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
  $(id).classList.remove('hidden');
  openModalId = id;
}
function closeModal() {
  if (openModalId === 'modalLink') state.pendingLinkRect = null;
  els.modalBackdrop.classList.add('hidden');
  document.querySelectorAll('.modal').forEach((m) => m.classList.add('hidden'));
  openModalId = null;
}
els.modalBackdrop.addEventListener('click', (e) => { if (e.target === els.modalBackdrop) closeModal(); });

/* Page numbers modal */
function openPageNumModal() {
  if (state.pageNumbers) {
    $('pnPosition').value = state.pageNumbers.position;
    $('pnFormat').value = state.pageNumbers.format;
    $('pnSize').value = state.pageNumbers.size;
    $('pnStart').value = state.pageNumbers.start;
  }
  openModal('modalPageNum');
}
$('btnPnApply').addEventListener('click', () => {
  pushHistory();
  state.pageNumbers = {
    position: $('pnPosition').value,
    format: $('pnFormat').value,
    size: clamp(parseInt($('pnSize').value, 10) || 11, 6, 48),
    start: Math.max(1, parseInt($('pnStart').value, 10) || 1),
  };
  setDirty(true);
  closeModal();
  state.pages.forEach((_, i) => drawOverlay(i));
  toast('Page numbers will be added on download.');
});
$('btnPnRemove').addEventListener('click', () => {
  if (!state.pageNumbers) { closeModal(); return; }
  pushHistory();
  state.pageNumbers = null;
  setDirty(true);
  closeModal();
  state.pages.forEach((_, i) => drawOverlay(i));
});
$('btnPnCancel').addEventListener('click', closeModal);

/* Watermark modal */
$('wmOpacity').addEventListener('input', () => { $('wmOpacityVal').textContent = $('wmOpacity').value + '%'; });
function openWatermarkModal() {
  if (state.watermark) {
    $('wmText').value = state.watermark.text;
    $('wmOpacity').value = state.watermark.opacity;
    $('wmOpacityVal').textContent = state.watermark.opacity + '%';
    $('wmSize').value = state.watermark.size;
    $('wmAngle').value = state.watermark.angle;
    $('wmColor').value = state.watermark.color;
  }
  openModal('modalWatermark');
}
$('btnWmApply').addEventListener('click', () => {
  const text = $('wmText').value.trim();
  if (!text) { toast('Enter watermark text.'); return; }
  pushHistory();
  state.watermark = {
    text,
    opacity: clamp(parseInt($('wmOpacity').value, 10) || 25, 5, 80),
    size: clamp(parseInt($('wmSize').value, 10) || 72, 12, 200),
    angle: clamp(parseInt($('wmAngle').value, 10) || 0, -90, 90),
    color: $('wmColor').value,
  };
  setDirty(true);
  closeModal();
  state.pages.forEach((_, i) => drawOverlay(i));
  toast('Watermark will be added on download.');
});
$('btnWmRemove').addEventListener('click', () => {
  if (!state.watermark) { closeModal(); return; }
  pushHistory();
  state.watermark = null;
  setDirty(true);
  closeModal();
  state.pages.forEach((_, i) => drawOverlay(i));
});
$('btnWmCancel').addEventListener('click', closeModal);

/* Split modal */
function openSplitModal() {
  $('splitPageInfo').textContent = `${state.pages.length} pages`;
  $('splitRange').value = `1-${state.pages.length}`;
  openModal('modalSplit');
}
$('btnSplitExtract').addEventListener('click', async () => {
  const indices = parsePageRange($('splitRange').value, state.pages.length);
  if (!indices.length) { toast('No valid pages in that range.'); return; }
  closeModal();
  try {
    toast('Extracting pages…');
    const size = await exportPdf(indices, `pages-${indices[0] + 1}-to-${indices[indices.length - 1] + 1}.pdf`);
    toast(`Downloaded ${indices.length} page${indices.length === 1 ? '' : 's'} (${formatBytes(size)}).`);
  } catch (err) { console.error(err); toast('Extract failed: ' + (err && err.message ? err.message : err)); }
});
$('btnSplitEach').addEventListener('click', async () => {
  const indices = parsePageRange($('splitRange').value, state.pages.length);
  if (!indices.length) { toast('No valid pages in that range.'); return; }
  closeModal();
  try {
    toast(`Splitting into ${indices.length} file${indices.length === 1 ? '' : 's'} — keep this tab open…`);
    for (const idx of indices) {
      await exportPdf([idx], `page-${idx + 1}.pdf`);
      await new Promise((r) => setTimeout(r, 350)); // let the browser accept each download
    }
    toast('Done — check your downloads folder.');
  } catch (err) { console.error(err); toast('Split failed: ' + (err && err.message ? err.message : err)); }
});
$('btnSplitCancel').addEventListener('click', closeModal);

/* Extract selected pages modal */
function openExtractModal() {
  const sel = [...state.selectedPages].sort((a, b) => a - b).map((i) => i + 1);
  $('extractSelected').textContent = sel.length ? sel.join(', ') : 'none — Ctrl/Cmd-click thumbnails to select pages';
  openModal('modalExtract');
}
$('btnExtractGo').addEventListener('click', async () => {
  const indices = [...state.selectedPages].sort((a, b) => a - b);
  if (!indices.length) { toast('Select pages first (Ctrl/Cmd-click thumbnails).'); return; }
  closeModal();
  try {
    const size = await exportPdf(indices, `extracted-${indices.length}-pages.pdf`);
    toast(`Downloaded ${indices.length} extracted page${indices.length === 1 ? '' : 's'} (${formatBytes(size)}).`);
  } catch (err) { console.error(err); toast('Extract failed: ' + (err && err.message ? err.message : err)); }
});
$('btnExtractCancel').addEventListener('click', closeModal);

/* Blank page modal */
$('btnBlankAdd').addEventListener('click', () => {
  addBlankPage($('blankSize').value, $('blankWhere').value);
  closeModal();
});
$('btnBlankCancel').addEventListener('click', closeModal);
$('btnShortcutsClose').addEventListener('click', closeModal);

/* ---------------- 18. Menu ---------------- */
function toggleMenu(show) {
  els.menu.classList.toggle('hidden', !show);
}
els.btnMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleMenu(els.menu.classList.contains('hidden'));
});
document.addEventListener('click', (e) => {
  if (!els.menu.contains(e.target) && e.target !== els.btnMenu) toggleMenu(false);
});
const menuAction = (id, fn) => $(id).addEventListener('click', () => { toggleMenu(false); fn(); });
menuAction('menuOpenAnother', () => els.fileInput.click());
menuAction('menuDownloadCopy', downloadOriginalCopy);
menuAction('menuMerge', () => els.mergeInput.click());
menuAction('menuSplit', openSplitModal);
menuAction('menuExtract', openExtractModal);
menuAction('menuPageNumbers', openPageNumModal);
menuAction('menuWatermark', openWatermarkModal);
menuAction('menuAddBlank', () => openModal('modalBlank'));
menuAction('menuDuplicatePage', () => duplicatePage(state.currentPage));
menuAction('menuRotateLeft', () => rotatePage(state.currentPage, 'left'));
menuAction('menuRotateRight', () => rotatePage(state.currentPage, 'right'));
menuAction('menuDeletePage', () => deletePage(state.currentPage));
menuAction('menuShortcuts', () => openModal('modalShortcuts'));
menuAction('menuRotateAllL', () => rotateAllPages('left'));
menuAction('menuRotateAllR', () => rotateAllPages('right'));
menuAction('menuDeleteSelected', deleteSelectedPages);
menuAction('menuExportPng', () => exportPngPage(state.currentPage));
menuAction('menuExportPngAll', exportPngAll);
menuAction('menuPrint', printDocument);
menuAction('menuFind', () => toggleFindBar(true));

/* Thumbnail context menu */
els.thumbRotateL.addEventListener('click', () => { if (thumbMenuPage != null) rotatePage(thumbMenuPage, 'left'); closeThumbMenu(); });
els.thumbRotateR.addEventListener('click', () => { if (thumbMenuPage != null) rotatePage(thumbMenuPage, 'right'); closeThumbMenu(); });
els.thumbDuplicate.addEventListener('click', () => { if (thumbMenuPage != null) duplicatePage(thumbMenuPage); closeThumbMenu(); });
els.thumbDelete.addEventListener('click', () => { if (thumbMenuPage != null) deletePage(thumbMenuPage); closeThumbMenu(); });
document.addEventListener('click', (e) => {
  if (!els.thumbMenu.classList.contains('hidden') && !e.target.closest('#thumbMenu') && !e.target.closest('.thumb-more')) closeThumbMenu();
});

/* ---------------- 19. Toolbar / nav / zoom wiring ---------------- */
TOOL_BUTTONS.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
els.btnOpen.addEventListener('click', () => els.fileInput.click());
els.btnEmptyOpen.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', () => { openPdfFile(els.fileInput.files[0]); els.fileInput.value = ''; });
els.mergeInput.addEventListener('change', () => { mergePdfFile(els.mergeInput.files[0]); els.mergeInput.value = ''; });
els.btnDownload.addEventListener('click', downloadEdited);
els.btnUndo.addEventListener('click', undo);
els.btnRedo.addEventListener('click', redo);
els.btnPrevPage.addEventListener('click', () => scrollToPage(state.currentPage - 1));
els.btnNextPage.addEventListener('click', () => scrollToPage(state.currentPage + 1));
els.pageInput.addEventListener('change', () => {
  const n = clamp(parseInt(els.pageInput.value, 10) || 1, 1, state.pages.length);
  scrollToPage(n - 1);
});
els.btnZoomIn.addEventListener('click', () => setScale(state.scale * 1.25));
els.btnZoomOut.addEventListener('click', () => setScale(state.scale / 1.25));
els.zoomSlider.addEventListener('input', () => {
  els.zoomLabel.textContent = els.zoomSlider.value + '%';
  debouncedZoom(parseInt(els.zoomSlider.value, 10));
});
const debouncedZoom = debounce((v) => setScale(v / 100), 120);
els.btnFitWidth.addEventListener('click', () => setScale(fitScale('width')));
els.btnFitPage.addEventListener('click', () => setScale(fitScale('page')));
els.btnSign.addEventListener('click', () => {
  if (!state.loaded) { toast('Open a PDF first, then tap Sign.'); return; }
  const pg = state.pages[state.currentPage];
  state.pendingSigPoint = { page: state.currentPage, x: Math.max(36, pg.w / 2 - 90), y: Math.max(36, pg.h - 150) };
  openModal('modalSignature');
  renderSavedSigs();
});
els.btnRotateL.addEventListener('click', () => rotatePage(state.currentPage, 'left'));
els.btnRotateR.addEventListener('click', () => rotatePage(state.currentPage, 'right'));
els.btnDupPage.addEventListener('click', () => duplicatePage(state.currentPage));
els.btnDelPage.addEventListener('click', () => deletePage(state.currentPage));
els.btnMerge2.addEventListener('click', () => els.mergeInput.click());
els.btnSplit2.addEventListener('click', openSplitModal);
els.btnPageNum2.addEventListener('click', openPageNumModal);
els.btnWatermark2.addEventListener('click', openWatermarkModal);
els.btnHelp.addEventListener('click', () => openModal('modalShortcuts'));

/* Mobile bottom bar: undo/redo/zoom + properties bottom sheet */
els.btnMobileProps.addEventListener('click', () => {
  els.props.classList.remove('collapsed');
  els.props.classList.toggle('open');
});
els.btnMobileUndo.addEventListener('click', undo);
els.btnMobileRedo.addEventListener('click', redo);
els.btnMobileZoomOut.addEventListener('click', () => setScale(state.scale / 1.25));
els.btnMobileZoomIn.addEventListener('click', () => setScale(state.scale * 1.25));
els.btnMobileFit.addEventListener('click', () => setScale(fitScale('width')));

/* Stamp picker */
els.stampPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('.stamp-btn');
  if (!btn) return;
  state.stamp = btn.dataset.stamp;
  els.stampPicker.querySelectorAll('.stamp-btn').forEach((b) => b.classList.toggle('on', b === btn));
  setTool('stamp');
});

/* Crop: reset */
els.btnResetCrop.addEventListener('click', () => {
  const pg = state.pages[state.currentPage];
  if (!pg || !pg.crop) { toast('No crop set on this page.'); return; }
  pushHistory();
  pg.crop = null;
  setDirty(true);
  drawOverlay(state.currentPage);
  toast('Crop reset.');
});

/* Link modal */
els.btnLinkAdd.addEventListener('click', () => {
  const rect = state.pendingLinkRect;
  let url = els.linkUrl.value.trim();
  if (!rect) { closeModal(); return; }
  if (!url) { toast('Enter a URL for the link.'); return; }
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  pushHistory();
  state.pages[rect.page].annotations.push({ id: uid(), type: 'link', x: rect.x, y: rect.y, w: rect.w, h: rect.h, url });
  state.pendingLinkRect = null;
  setDirty(true);
  closeModal();
  drawOverlay(rect.page);
  toast('Link added — it works in the downloaded PDF.');
});
els.btnLinkCancel.addEventListener('click', () => { state.pendingLinkRect = null; closeModal(); });
els.linkUrl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); els.btnLinkAdd.click(); }
});

/* Draft resume modal */
els.btnDraftResume.addEventListener('click', () => { closeModal(); restoreDraft(); });
els.btnDraftDiscard.addEventListener('click', () => { closeModal(); deleteDraft(); toast('Draft discarded.'); });

/* First-run tour */
els.btnTourNext.addEventListener('click', () => {
  if (tourStep < TOUR_STEPS.length - 1) showTourStep(tourStep + 1);
  else closeTour();
});
els.btnTourSkip.addEventListener('click', closeTour);

/* Find bar */
els.btnFind.addEventListener('click', () => toggleFindBar());
els.btnFindClose.addEventListener('click', () => toggleFindBar(false));
els.btnFindPrev.addEventListener('click', () => jumpToFindMatch(state.findIndex - 1));
els.btnFindNext.addEventListener('click', () => jumpToFindMatch(state.findIndex + 1));
const debouncedFind = debounce((q) => runFind(q), 300);
els.findInput.addEventListener('input', () => debouncedFind(els.findInput.value));
els.findInput.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Enter') { e.preventDefault(); jumpToFindMatch(state.findIndex + 1); }
  if (e.key === 'Escape') { toggleFindBar(false); }
});

/* Sidebar / props collapse */
els.btnCollapseSidebar.addEventListener('click', () => {
  els.sidebar.classList.add('collapsed');
  els.btnShowSidebar.classList.remove('hidden');
});
els.btnShowSidebar.addEventListener('click', () => {
  els.sidebar.classList.remove('collapsed');
  els.btnShowSidebar.classList.add('hidden');
});
els.btnCollapseProps.addEventListener('click', () => {
  els.props.classList.add('collapsed');
  els.btnShowProps.classList.remove('hidden');
});
els.btnShowProps.addEventListener('click', () => {
  els.props.classList.remove('collapsed');
  els.btnShowProps.classList.add('hidden');
});

/* Drag & drop */
['dragenter', 'dragover'].forEach((ev) => window.addEventListener(ev, (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
}));
['dragleave', 'drop'].forEach((ev) => window.addEventListener(ev, (e) => {
  e.preventDefault();
  if (ev === 'dragleave' && e.relatedTarget) return;
  document.body.classList.remove('dragging');
}));
window.addEventListener('drop', (e) => {
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (file) openPdfFile(file);
});

/* ---------------- 20. Keyboard shortcuts ---------------- */
document.addEventListener('keydown', (e) => {
  const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName || '');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z')) { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); downloadEdited(); return; }
  if (mod && e.key.toLowerCase() === 'f') { e.preventDefault(); if (state.loaded) toggleFindBar(true); return; }
  if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); if (state.loaded) printDocument(); return; }
  if (inField) return;
  if (e.key === 'Escape') {
    if (openModalId) closeModal();
    else if (!els.thumbMenu.classList.contains('hidden')) closeThumbMenu();
    else if (!els.findBar.classList.contains('hidden')) toggleFindBar(false);
    else if (els.props.classList.contains('open')) els.props.classList.remove('open');
    else { state.selection = null; state.pages.forEach((_, i) => drawOverlay(i)); updateDeleteButton(); }
    return;
  }
  if (!state.loaded) return;
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (state.selection) { e.preventDefault(); deleteAnnotation(state.selection.page, state.selection.ann); }
    return;
  }
  if (e.key === 'ArrowLeft') { scrollToPage(state.currentPage - 1); return; }
  if (e.key === 'ArrowRight') { scrollToPage(state.currentPage + 1); return; }
  const tool = TOOL_KEYS[e.key.toLowerCase()];
  if (tool) setTool(tool);
});

/* ---------------- 21. Init ---------------- */
setTool('select');
initSigPad();
updateUndoButtons();
updateHintBar();
initTooltips();
maybeShowTour();
loadDraft().then((d) => { state.draftPending = d; });
window.addEventListener('resize', debounce(() => { if (state.loaded) rerenderVisible(); }, 200));

/* ---------------- PWA install (Android / iOS home-screen app) ---------------- */
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});
if (els.menuInstallApp) {
  els.menuInstallApp.addEventListener('click', async () => {
    els.menu.classList.add('hidden');
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => null);
      deferredInstallPrompt = null;
    } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      toast('On iPhone/iPad: tap Share, then “Add to Home Screen”.');
    } else {
      toast('On Android: open the browser menu (⋮), then “Install app” / “Add to Home screen”.');
    }
  });
}
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support unavailable */ });
  });
}

if (els.menuFullscreen) {
  els.menuFullscreen.addEventListener('click', async () => {
    els.menu.classList.add('hidden');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (_) {
      toast('Full screen is available after installing the app to your home screen.');
    }
  });
}
