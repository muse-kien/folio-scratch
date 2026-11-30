// folio-scratch — app.js
// UI layer: multi-note sidebar, view modes, formatting shortcuts,
// debounced localStorage autosave, .md export + drag-and-drop import.
// Pure logic lives in logic.js; this file owns the DOM and storage.
import {
  parseMarkdown,
  computeDocumentStats,
  filterNotes,
  applyWrapFormat,
} from "./logic.js";

const STORAGE_KEY = "folio-scratch:v1";
const SAVE_DEBOUNCE_MS = 300;
const UNDO_TIMEOUT_MS = 6000;

const $ = (id) => document.getElementById(id);
const els = {
  app: $("app"),
  rail: $("rail"),
  toggleRail: $("toggle-rail"),
  showRail: $("show-rail"),
  newNote: $("new-note"),
  search: $("search"),
  noteList: $("note-list"),
  railEmpty: $("rail-empty"),
  title: $("note-title"),
  exportBtn: $("export-md"),
  canvas: $("canvas"),
  editor: $("editor"),
  preview: $("preview"),
  statWords: $("stat-words"),
  statChars: $("stat-chars"),
  statLines: $("stat-lines"),
  statReading: $("stat-reading"),
  statSaved: $("stat-saved"),
  toast: $("toast"),
  toastText: $("toast-text"),
  toastUndo: $("toast-undo"),
};

let state = loadState();
let viewMode = "split";
let saveTimer = null;
let lastDeleted = null;
let undoTimer = null;

function defaultNote() {
  return {
    id: `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: "Untitled note",
    body: "# Welcome to folio-scratch\n\nType Markdown on the left — the preview updates live. Notes autosave to this browser.\n\n- **Bold** with Ctrl/Cmd+B\n- *Italic* with Ctrl/Cmd+I\n- [Links](https://example.com) are sanitized\n",
    updatedAt: Date.now(),
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.notes) && parsed.notes.length > 0) {
        return {
          notes: parsed.notes,
          selectedId: parsed.selectedId ?? parsed.notes[0].id,
        };
      }
    }
  } catch {
    // Corrupt storage: fall through to a fresh note.
  }
  const note = defaultNote();
  return { notes: [note], selectedId: note.id };
}

function persist() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ notes: state.notes, selectedId: state.selectedId }),
    );
    setSavedIndicator(new Date());
  } catch {
    els.statSaved.textContent = "Save failed (storage full?)";
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  els.statSaved.textContent = "Saving…";
  saveTimer = setTimeout(persist, SAVE_DEBOUNCE_MS);
}

function setSavedIndicator(date) {
  els.statSaved.textContent = `Saved ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
}

function currentNote() {
  return state.notes.find((n) => n.id === state.selectedId) ?? state.notes[0];
}

function deriveTitle(body) {
  const first = body.split("\n").find((l) => l.trim() !== "") ?? "";
  const clean = first.replace(/^#{1,6}\s+/, "").trim();
  return clean === "" ? "Untitled note" : clean.slice(0, 60);
}

function renderSidebar() {
  const query = els.search.value;
  const visible = filterNotes(state.notes, query);
  els.noteList.innerHTML = "";
  els.railEmpty.hidden = visible.length > 0;
  for (const note of visible) {
    const li = document.createElement("li");
    li.className = "note-item" + (note.id === state.selectedId ? " active" : "");
    li.dataset.id = note.id;

    const title = document.createElement("span");
    title.className = "note-title";
    title.textContent = note.title || "Untitled note";
    const meta = document.createElement("span");
    meta.className = "note-meta";
    const date = new Date(note.updatedAt);
    meta.textContent = `${date.toLocaleDateString()} · ${computeDocumentStats(note.body).words} words`;

    const del = document.createElement("button");
    del.className = "note-delete";
    del.textContent = "×";
    del.title = "Delete note";
    del.setAttribute("aria-label", `Delete ${note.title}`);
    del.addEventListener("click", (ev) => {
      ev.stopPropagation();
      deleteNote(note.id);
    });

    li.append(title, meta, del);
    li.addEventListener("click", () => selectNote(note.id));
    els.noteList.appendChild(li);
  }
}

function renderEditor() {
  const note = currentNote();
  if (document.activeElement !== els.title) els.title.value = note.title;
  if (document.activeElement !== els.editor) els.editor.value = note.body;
  renderPreview();
  renderStats();
}

function renderPreview() {
  const note = currentNote();
  const html = parseMarkdown(note.body);
  els.preview.innerHTML = html === "" ? '<p class="pane-empty">Nothing to preview yet — start writing.</p>' : html;
}

function renderStats() {
  const stats = computeDocumentStats(currentNote().body);
  els.statWords.textContent = `${stats.words} words`;
  els.statChars.textContent = `${stats.chars} chars`;
  els.statLines.textContent = `${stats.lines} lines`;
  els.statReading.textContent = `${stats.readingTimeMin} min read`;
}

function renderAll() {
  renderSidebar();
  renderEditor();
}

function selectNote(id) {
  state.selectedId = id;
  scheduleSave();
  renderAll();
  els.editor.focus();
}

function createNote() {
  const note = defaultNote();
  note.title = "Untitled note";
  note.body = "";
  state.notes.unshift(note);
  selectNote(note.id);
}

function deleteNote(id) {
  const idx = state.notes.findIndex((n) => n.id === id);
  if (idx === -1) return;
  const [removed] = state.notes.splice(idx, 1);
  lastDeleted = { note: removed, index: idx };
  if (state.notes.length === 0) {
    const fresh = defaultNote();
    fresh.body = "";
    state.notes.push(fresh);
  }
  if (state.selectedId === id) state.selectedId = state.notes[0].id;
  persist();
  renderAll();
  showToast("Note deleted.");
}

function showToast(text) {
  els.toastText.textContent = text;
  els.toast.classList.add("show");
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => els.toast.classList.remove("show"), UNDO_TIMEOUT_MS);
}

function undoDelete() {
  if (!lastDeleted) return;
  const { note, index } = lastDeleted;
  state.notes.splice(Math.min(index, state.notes.length), 0, note);
  state.selectedId = note.id;
  lastDeleted = null;
  els.toast.classList.remove("show");
  persist();
  renderAll();
}

function touchNote() {
  const note = currentNote();
  note.updatedAt = Date.now();
}

function onBodyInput() {
  const note = currentNote();
  note.body = els.editor.value;
  note.title = deriveTitle(note.body);
  els.title.value = note.title;
  touchNote();
  renderPreview();
  renderStats();
  scheduleSave();
}

function onTitleInput() {
  const note = currentNote();
  note.title = els.title.value.trim() === "" ? "Untitled note" : els.title.value;
  touchNote();
  renderSidebar();
  scheduleSave();
}

function wrapSelection(prefix, suffix) {
  const ed = els.editor;
  const result = applyWrapFormat(ed.value, ed.selectionStart, ed.selectionEnd, prefix, suffix);
  ed.value = result.text;
  ed.selectionStart = result.selectionStart;
  ed.selectionEnd = result.selectionEnd;
  ed.focus();
  onBodyInput();
}

function insertLink() {
  const ed = els.editor;
  const result = applyWrapFormat(ed.value, ed.selectionStart, ed.selectionEnd, "[", "](https://)");
  ed.value = result.text;
  // Place the caret inside the URL placeholder for quick typing.
  const urlStart = result.selectionEnd + 1;
  ed.selectionStart = urlStart;
  ed.selectionEnd = urlStart + "https://".length;
  ed.focus();
  onBodyInput();
}

function insertList() {
  const ed = els.editor;
  const start = ed.selectionStart;
  const before = ed.value.slice(0, start);
  const after = ed.value.slice(ed.selectionEnd);
  const needsNewline = before !== "" && !before.endsWith("\n");
  const insert = (needsNewline ? "\n" : "") + "- ";
  ed.value = before + insert + after;
  ed.selectionStart = ed.selectionEnd = start + insert.length;
  ed.focus();
  onBodyInput();
}

function setView(mode) {
  viewMode = mode;
  els.canvas.className = `mode-${mode}`;
  document.querySelectorAll(".view-switcher .btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.view === mode);
  });
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "note";
}

function exportMarkdown() {
  const note = currentNote();
  const blob = new Blob([note.body], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugify(note.title)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function importMarkdownFile(file) {
  if (!/\.md$/i.test(file.name) && file.type !== "text/markdown") return;
  const reader = new FileReader();
  reader.onload = () => {
    const note = defaultNote();
    note.title = file.name.replace(/\.md$/i, "") || "Imported note";
    note.body = String(reader.result ?? "");
    note.updatedAt = Date.now();
    state.notes.unshift(note);
    selectNote(note.id);
    showToast(`Imported ${file.name}.`);
  };
  reader.readAsText(file);
}

// --- events ---
els.editor.addEventListener("input", onBodyInput);
els.title.addEventListener("input", onTitleInput);
els.search.addEventListener("input", renderSidebar);
els.newNote.addEventListener("click", createNote);
els.exportBtn.addEventListener("click", exportMarkdown);
els.toastUndo.addEventListener("click", undoDelete);
els.toggleRail.addEventListener("click", () => {
  els.app.classList.add("rail-collapsed");
  els.showRail.hidden = false;
});
els.showRail.addEventListener("click", () => {
  els.app.classList.remove("rail-collapsed");
  els.showRail.hidden = true;
});
$("fmt-bold").addEventListener("click", () => wrapSelection("**", "**"));
$("fmt-italic").addEventListener("click", () => wrapSelection("*", "*"));
$("fmt-code").addEventListener("click", () => wrapSelection("`", "`"));
$("fmt-link").addEventListener("click", insertLink);
$("fmt-list").addEventListener("click", insertList);
document.querySelectorAll(".view-switcher .btn").forEach((b) => {
  b.addEventListener("click", () => setView(b.dataset.view));
});

document.addEventListener("keydown", (ev) => {
  const mod = ev.ctrlKey || ev.metaKey;
  if (!mod) return;
  const key = ev.key.toLowerCase();
  if (key === "b" && document.activeElement === els.editor) {
    ev.preventDefault();
    wrapSelection("**", "**");
  } else if (key === "i" && document.activeElement === els.editor) {
    ev.preventDefault();
    wrapSelection("*", "*");
  } else if (key === "k" && document.activeElement === els.editor) {
    ev.preventDefault();
    insertLink();
  }
});

// Drag-and-drop .md import anywhere on the page.
document.addEventListener("dragover", (ev) => ev.preventDefault());
document.addEventListener("drop", (ev) => {
  ev.preventDefault();
  const file = ev.dataTransfer?.files?.[0];
  if (file) importMarkdownFile(file);
});

renderAll();
setSavedIndicator(new Date());
