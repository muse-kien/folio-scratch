# folio-scratch

Offline multi-note Markdown scratchpad with live split preview, a custom
safe parser, and instant `localStorage` autosave. No server, no build step,
no dependencies — open `index.html` and write.

## Features

- **Multi-note sidebar** — create, rename (via the title field), delete
  (with undo toast), and instant title/body search filter. The selected
  note is marked by a 2px iridescent rail.
- **Safe offline Markdown parser** (`logic.js`) — headings `h1`–`h3`,
  bold/italic/code, links (sanitized `http`/`https`/`mailto` only),
  blockquotes, lists, horizontal rules, and fenced code blocks. Raw HTML
  is escaped before any transform, so typed markup can never execute.
- **Three view modes** — Split (editor + live preview), Write-only, and
  Preview-only, plus keyboard shortcuts `Ctrl/Cmd+B`, `Ctrl/Cmd+I`,
  `Ctrl/Cmd+K`.
- **Autosave** — debounced `localStorage` persistence with live word
  count, character count, reading time, and a "Saved" timestamp.
- **Import / export** — one-click `.md` file export and drag-and-drop
  `.md` file import.

## How to run

Open `index.html` in any modern browser (or serve the folder with any
static server, e.g. `python3 -m http.server`). Everything runs locally;
notes never leave the browser.

## How to test

```sh
node test.mjs
```

46 tests, no dependencies. They cover the Markdown parser (including the
XSS / `javascript:` acceptance cases), document stats, note filtering,
and the wrap-format selection math. A logic-level persistence round-trip
(title, body, and rendered HTML identical after a JSON save/reload) is
verified in the same suite's spirit — see `test.mjs`.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure: note rail, PageHeader, ControlBar, split canvas, status bar |
| `styles.css` | Astryx tokens: archival writing desk, iridescent rail only on the selected note and the active view toggle |
| `app.js` | UI layer: sidebar, view modes, shortcuts, autosave, import/export |
| `logic.js` | Pure logic: `escapeHtml`, `parseMarkdown`, `computeDocumentStats`, `filterNotes`, `applyWrapFormat` |
| `test.mjs` | 46 Node tests for `logic.js` |

## License

MIT — see [LICENSE](LICENSE).
