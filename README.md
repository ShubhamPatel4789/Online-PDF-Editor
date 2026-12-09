# PDF Editor

**Version 1.5** — one-line tap-to-edit without wrapping over the next row, dotted blanks fill only the blank, two-finger pinch zoom, labelled **✍ Sign** button, and certificate-based digital signing (self-signed or .p12/.pfx, PKCS#7 detached, entirely in-browser). In Select mode, tap any rendered text to edit it, or tap an empty dotted blank line to fill it in.

A free, static, single-page PDF editor that runs entirely in the browser. Open a PDF, add text, draw, highlight, sign, insert images, rearrange pages, merge and split files — then download the edited PDF.

**Live demo:** enable GitHub Pages on this repo (Settings → Pages → Deploy from branch → `main` / root) and open `https://<username>.github.io/<repo>/`.

## Privacy

Your files never leave your device. There is no server and no upload: PDFs are opened with the File API, rendered with pdf.js, and edited/exported with pdf-lib — all locally in your browser. Works offline after the first load (CDN libraries are cached by the browser).

## Features

### Open
- File picker or drag & drop a PDF anywhere on the page
- "Open another" replaces the document (asks first if you have unsaved edits)
- File name and page count shown in the header

### Annotate (toolbar, one tool at a time)
| Tool | What it does |
|---|---|
| Select / Pan | **Tap any text to edit it, or tap a dotted blank to fill it in** — the text is covered with white and a keyboard opens on mobile (Done / Enter saves, Cancel / Esc restores the original, one undo step). Click an annotation to select it; drag to move; corner handles to resize; Delete key removes it |
| Text | Click to place an editable text box; font size, colour, bold/italic in the properties panel |
| Draw | Freehand pen (colour + width) |
| Highlight | Transparent yellow / green / pink / blue / orange |
| Shapes | Rectangle, ellipse, line, arrow — click-drag to draw |
| Image | Upload an image, place it, drag to move/resize |
| Signature | Tap the labelled **✍ Sign** button (page bar, toolbar, or first items in the mobile bar); draw on the signature pad; saved signatures are kept in the browser; click to place, drag to move/resize |
| Whiteout | Drag a white rectangle over anything to cover it |
| Eraser | Click an annotation to delete it |
| Edit text | Click existing text to replace it — covers it with white and opens a text box in one step (same as tapping in Select mode) |
| Redact | Drag a solid black bar over content (covers it; does not remove the underlying text from the file) |
| Stamp | Place an Approved / Confidential / Draft / Received / date stamp; movable and resizable like other annotations |
| Crop page | Drag the area to keep; the rest is cut on export (Reset crop in the properties panel) |
| Add link | Drag a rectangle, enter a URL — the link works in the downloaded PDF |
| Fill forms | PDFs with AcroForm fields show fillable inputs in Select mode; text fields, checkboxes and dropdowns; values are baked into the downloaded PDF. Flattened forms (values baked in as plain text, e.g. digitally-signed forms) are filled by tapping the text or the dotted blank instead |

A one-line hint under the toolbar always explains what the active tool does.

### Pages
- Thumbnails sidebar (click to jump, drag to reorder, × to delete, Ctrl/Cmd-click to multi-select)
- Per-thumbnail menu (⋯ on hover): rotate left/right, duplicate, delete
- Rotate left/right 90°, rotate **all** pages, duplicate page, delete page or all selected pages, add blank page (A4 / Letter, before/after current or at end)
- Page navigation: prev/next, page-number input, arrow keys
- Zoom: two-finger pinch on mobile, Ctrl/⌘ + wheel on desktop, fit-width, fit-page, 50–300% buttons + slider

### Document
- **Merge** another PDF's pages onto the end
- **Split / extract**: download a page range as one PDF, or each page as its own PDF; extract Ctrl/Cmd-selected pages as a new PDF
- **Page numbers**: position (top/bottom, left/center/right) + format (`1`, `Page 1`, `Page 1 of 5`, `— 1 —`), start page
- **Watermark**: text, opacity, size, angle, colour (diagonal by default)
- **Find text** (Ctrl/⌘+F): search the whole document, jump between matches, matches highlighted on the page
- **Export pages as PNG**: current page or all pages, rendered at 2×
- **Print** (Ctrl/⌘+P): renders all pages with annotations and opens the print dialog

### Editing support
- Undo / redo (Ctrl/⌘+Z, Ctrl/⌘+Y or Ctrl/⌘+Shift+Z), covering annotations and page operations
- **Autosave drafts**: every change is saved to a draft on this device (IndexedDB, localStorage fallback). Re-open the same PDF later and you are offered "Resume your last edit?" — your annotations, page order, rotations, crops and form entries are restored. The PDF itself is never stored; only your edits are.
- **First-run tour**: a short 3-step overlay on first load, dismissable with a "Don't show again" option
- **Toasts** confirm every action ("Page rotated", "Signature added", "PDF downloaded — 1.2 MB"); the hint bar also shows when a draft was last saved
- Unsaved-changes dot in the header + a warning if you try to leave with unsaved edits
- Download: **Download PDF** (all edits applied, Ctrl/⌘+S) and **Download a copy** (the original file, untouched); the exported file size is shown after each export

### Layout & input
- **Desktop/laptop:** left thumbnails sidebar, top toolbar, right properties panel — all collapsible
- **Mobile (under ~768 px):** bottom tool bar (with undo/redo and zoom controls), thumbnails as a swipeable horizontal strip, properties panel as a bottom sheet (⚙ button), touch targets ≥ 44 px
- Pointer events (`pointerdown`/`move`/`up`) so mouse and touch both work for drawing; strokes are coalesced through `requestAnimationFrame` and canvases use `touch-action: none`, so drawing on mobile never scrolls the page
- Rendered pages are cached and only re-rendered when zoom, rotation or content actually changes; zoom-slider re-renders are debounced; pages still render lazily as you scroll
- Dark / light theme toggle (remembered in the browser)
- Keyboard shortcuts: `V T D H R E L A I S W X` switch tools, `G K M C N` switch to Edit text / Redact / Stamp / Crop / Link, `Ctrl/⌘+F` find, `Ctrl/⌘+P` print, `Delete` removes the selection, `←`/`→` change page, `Esc` deselects/closes dialogs
- Accessibility: visible focus outlines, `aria-label`s on icon buttons, tooltips on hover/focus for every toolbar button, and a "?" button that opens the shortcuts help

## Browser support

Any modern browser with JavaScript enabled: Chrome, Edge, Firefox, Safari (desktop and mobile). No build step, no bundler, no server — just static files.

Libraries (pinned, loaded from the jsDelivr CDN):
- [pdf.js 3.11.174](https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.min.js) (legacy build — rendering)
- [pdf-lib 1.17.1](https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js) (editing / export)

## File structure

```
index.html        page structure + CDN script tags (relative paths only)
css/style.css     responsive styles, dark/light themes via CSS variables
js/app.js         all logic: rendering, tools, page ops, export (no framework)
.nojekyll         empty — lets GitHub Pages serve underscore-prefixed files
README.md         this file
```

## How it works

- pdf.js renders each page to a `<canvas>`; annotations live in an in-memory model (one list per page) and are drawn on an overlay `<canvas>` that scales with zoom.
- Annotation coordinates are stored in PDF points, origin at the top-left of the page as displayed with rotation 0. Page rotation is applied on export with pdf-lib (`setRotation`), so annotations rotate together with the page content.
- Export loads a fresh copy of the original PDF bytes with pdf-lib and edits it in place — reordering its pages, rotating them, drawing annotations onto them, and applying page numbers / watermark if enabled — then saves a new file. Pages merged in from other PDFs are copied in. This keeps the original document's form fields, metadata and other document-level data intact.

## Known limits

- **No OCR, and no reflowing of existing PDF text.** Tap-to-edit covers the tapped text with white and lets you type a replacement in one step; Whiteout + retype is the manual equivalent. Tap-to-edit reads the page's rendered text, so it works on flattened / signed forms too — but it needs the text to be real text in the file (a scanned image of a page has no text to tap; use Add text on top instead).
- **Digitally signed documents:** if the opened PDF carries a signature field or e-sign stamp text, a one-line banner says editing may invalidate the signature. The editor never blocks editing — it only warns.
- **Tap-to-edit limits:** it matches text in the page's unrotated coordinate space, so it is exact on ordinary pages; pages whose source PDF already carries an intrinsic `/Rotate` value may misalign the tap target. A tap is a quick touch with almost no movement — dragging still scrolls the page. Cancelling a replacement restores the original text; committing empty deletes it (whiteout stays).
- **Redact covers content; it does not remove it.** The black bar is drawn over the content in the exported PDF, but the underlying text is still in the file. Do not use it for legally sensitive redaction.
- **Form filling:** text fields, checkboxes and dropdowns on the original document's pages can be filled in and are baked into the downloaded PDF. Radio groups and buttons are not supported, and fields on pages whose source PDF already carries an intrinsic `/Rotate` value are skipped. Fields on pages merged in from *other* PDFs are best-effort and may be lost, because pdf-lib does not carry document-level AcroForm definitions across when pages are copied between documents. (Text you add yourself is always preserved.)
- **Annotations on rotated pages:** annotations rotate with the page when you rotate it in the editor. Pages whose source PDF already carries an intrinsic `/Rotate` value are handled on export (positions and text orientation are mapped), but very unusual rotations combined with user rotation are less tested.
- **Fonts:** added text uses the built-in Helvetica family (regular / bold / italic / bold-italic). Custom fonts and non-Latin scripts beyond what Helvetica covers are not embedded.
- **Very large PDFs** (hundreds of pages) render lazily as you scroll, but export can take a few seconds — keep the tab open until the download starts.
- **Split into separate files** and **Export all pages as PNG** trigger one download per page; browsers may ask you to allow multiple downloads.
- Signatures are stored in the browser's local storage on the same device only.
- Drafts are stored on the same device/browser only, and only the edits are stored — you must re-open the same PDF file to resume a draft.
