# PDF Editor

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
| Select / Pan | Click an annotation to select it; drag to move; corner handles to resize; Delete key removes it |
| Text | Click to place an editable text box; font size, colour, bold/italic in the properties panel |
| Draw | Freehand pen (colour + width) |
| Highlight | Transparent yellow / green / pink / blue / orange |
| Shapes | Rectangle, ellipse, line, arrow — click-drag to draw |
| Image | Upload an image, place it, drag to move/resize |
| Signature | Draw on the signature pad; saved signatures are kept in the browser; click to place, drag to move/resize |
| Whiteout | Drag a white rectangle over anything to cover it |
| Eraser | Click an annotation to delete it |

### Pages
- Thumbnails sidebar (click to jump, drag to reorder, × to delete, Ctrl/Cmd-click to multi-select)
- Rotate left/right 90°, duplicate page, delete page, add blank page (A4 / Letter, before/after current or at end)
- Page navigation: prev/next, page-number input, arrow keys
- Zoom: fit-width, fit-page, 50–300% buttons + slider

### Document
- **Merge** another PDF's pages onto the end
- **Split / extract**: download a page range as one PDF, or each page as its own PDF; extract Ctrl/Cmd-selected pages as a new PDF
- **Page numbers**: position (top/bottom, left/center/right) + format (`1`, `Page 1`, `Page 1 of 5`, `— 1 —`), start page
- **Watermark**: text, opacity, size, angle, colour (diagonal by default)

### Editing support
- Undo / redo (Ctrl/⌘+Z, Ctrl/⌘+Y or Ctrl/⌘+Shift+Z), covering annotations and page operations
- Unsaved-changes dot in the header + a warning if you try to leave with unsaved edits
- Download: **Download PDF** (all edits applied, Ctrl/⌘+S) and **Download a copy** (the original file, untouched); the exported file size is shown after each export

### Layout & input
- **Desktop/laptop:** left thumbnails sidebar, top toolbar, right properties panel — all collapsible
- **Mobile (under ~768 px):** bottom tool bar, thumbnails as a collapsible horizontal strip, touch targets ≥ 44 px
- Pointer events (`pointerdown`/`move`/`up`) so mouse and touch both work for drawing; in Select mode touch scrolls the page, in drawing modes touch draws
- Dark / light theme toggle (remembered in the browser)
- Keyboard shortcuts: `V T D H R E L A I S W X` switch tools, `Delete` removes the selection, `←`/`→` change page, `Esc` deselects/closes dialogs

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

- **No OCR, and no reflowing or editing of existing PDF text.** To change existing text, cover it with Whiteout and type over it.
- **Form fields are mostly preserved.** Export modifies a fresh copy of your original PDF in place (reordering, rotating and annotating its own pages), so interactive form fields on the original document's pages — and their values — survive. Fields on pages merged in from *other* PDFs are best-effort and may be lost, because pdf-lib does not carry document-level AcroForm definitions across when pages are copied between documents. (Text you add yourself is always preserved.)
- **Annotations on rotated pages:** annotations rotate with the page when you rotate it in the editor. Pages whose source PDF already carries an intrinsic `/Rotate` value are handled on export (positions and text orientation are mapped), but very unusual rotations combined with user rotation are less tested.
- **Fonts:** added text uses the built-in Helvetica family (regular / bold / italic / bold-italic). Custom fonts and non-Latin scripts beyond what Helvetica covers are not embedded.
- **Very large PDFs** (hundreds of pages) render lazily as you scroll, but export can take a few seconds — keep the tab open until the download starts.
- **Split into separate files** triggers one download per page; browsers may ask you to allow multiple downloads.
- Signatures are stored in the browser's local storage on the same device only.
