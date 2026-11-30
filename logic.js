/* folio-scratch — pure logic. Shared by the browser UI (classic script, exposes window.FolioScratch) and the Node tests (CommonJS require). No dependencies. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.FolioScratch = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

// folio-scratch — logic.js
// Pure, testable logic for the offline Markdown scratchpad.
// No DOM, no localStorage here: the UI layer (app.js) owns persistence.
// ESM: importable from Node tests and from the browser page.

/**
 * Escape the five HTML-significant characters before any Markdown
 * inline transform runs, so raw HTML typed into a note can never
 * become markup in the preview.
 */
function escapeHtml(raw) {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Render inline Markdown (bold, italic, inline code, links) over
 * already-escaped text. Links are allowed only for http, https and
 * mailto schemes; anything else (javascript:, data:, ...) is rendered
 * as plain text, never as a live anchor.
 */
function renderInline(escaped) {
  let out = escaped;

  // Inline code first so its contents are not parsed as emphasis.
  const codeSpans = [];
  out = out.replace(/`([^`\n]+)`/g, (_m, code) => {
    codeSpans.push(code);
    return `\u0000${codeSpans.length - 1}\u0000`;
  });

  // Links: [label](url) — url must start with http://, https:// or mailto:
  out = out.replace(
    /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
    (_m, label, url) => {
      if (/^(https?:\/\/|mailto:)/i.test(url)) {
        const safeUrl = url.replace(/"/g, "&quot;");
        return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      }
      // Unsafe scheme: render as plain text, no anchor.
      return `${label} (${url})`;
    },
  );

  // Bold then italic. Bold uses **...**; italic uses *...* or _..._.
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/(^|[^_])_([^_]+)_/g, "$1<em>$2</em>");

  // Restore code spans.
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i) => `<code>${codeSpans[Number(i)]}</code>`);

  return out;
}

function isFenceStart(line) {
  return line.startsWith("```");
}

/**
 * Pure deterministic Markdown-to-sanitized-HTML renderer.
 * Supports: h1–h3, bold/italic/code, sanitized links, blockquotes,
 * unordered + ordered lists, horizontal rules, fenced code blocks.
 * All raw HTML is escaped first, so typed markup can never execute.
 */
function parseMarkdown(mdText) {
  const lines = String(mdText ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block: everything until the closing fence, escaped.
    if (isFenceStart(line)) {
      const lang = line.slice(3).trim();
      const buf = [];
      i += 1;
      while (i < lines.length && !isFenceStart(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing fence (or EOF)
      const langAttr = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      blocks.push(`<pre><code${langAttr}>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // Blank line: paragraph separator.
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Headings h1–h3.
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      blocks.push(`<h${level}>${renderInline(escapeHtml(heading[2].trim()))}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule.
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push("<hr>");
      i += 1;
      continue;
    }

    // Blockquote: consecutive > lines.
    if (/^\s*>/.test(line)) {
      const buf = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(`<blockquote>${renderInline(escapeHtml(buf.join(" ")))}</blockquote>`);
      continue;
    }

    // Unordered list: consecutive - / * / + items.
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ""));
        i += 1;
      }
      const lis = items.map((it) => `<li>${renderInline(escapeHtml(it))}</li>`).join("");
      blocks.push(`<ul>${lis}</ul>`);
      continue;
    }

    // Ordered list: consecutive "1. " items.
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i += 1;
      }
      const lis = items.map((it) => `<li>${renderInline(escapeHtml(it))}</li>`).join("");
      blocks.push(`<ol>${lis}</ol>`);
      continue;
    }

    // Paragraph: consecutive non-blank, non-special lines joined with <br>.
    const buf = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !isFenceStart(lines[i]) &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*([-*_])(\s*\1){2,}\s*$/.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      buf.push(lines[i]);
      i += 1;
    }
    const para = buf.map((l) => renderInline(escapeHtml(l))).join("<br>");
    blocks.push(`<p>${para}</p>`);
  }

  return blocks.join("\n");
}

/**
 * Document statistics: words, characters, lines and an estimated
 * reading time in minutes (200 words per minute, minimum 0).
 */
function computeDocumentStats(mdText) {
  const text = String(mdText ?? "");
  const lines = text === "" ? 0 : text.replace(/\r\n?/g, "\n").split("\n").length;
  const chars = [...text].length;
  const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;
  const readingTimeMin = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
  return { words, chars, lines, readingTimeMin };
}

/**
 * Case-insensitive note filter: matches the query against title or
 * body, returns matches sorted by updatedAt descending.
 * Notes are { id, title, body, updatedAt }.
 */
function filterNotes(notes, query) {
  const q = String(query ?? "").trim().toLowerCase();
  const list = Array.isArray(notes) ? [...notes] : [];
  const matched = q === ""
    ? list
    : list.filter(
        (n) =>
          String(n.title ?? "").toLowerCase().includes(q) ||
          String(n.body ?? "").toLowerCase().includes(q),
      );
  matched.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return matched;
}

/**
 * Wrap (or unwrap) the selected range with a prefix/suffix pair,
 * e.g. bold **...** or italic *...*. Returns the new text plus the
 * adjusted selection offsets. If the range is already wrapped with
 * the same pair, it unwraps instead (toggle behaviour).
 */
function applyWrapFormat(text, selectionStart, selectionEnd, prefix, suffix) {
  const src = String(text);
  const start = Math.max(0, Math.min(selectionStart, src.length));
  const end = Math.max(start, Math.min(selectionEnd, src.length));
  const before = src.slice(0, start);
  const selected = src.slice(start, end);
  const after = src.slice(end);

  // Toggle off: selection already wrapped with this exact pair.
  if (before.endsWith(prefix) && after.startsWith(suffix) && selected.length > 0) {
    const newBefore = before.slice(0, before.length - prefix.length);
    const newAfter = after.slice(suffix.length);
    return {
      text: newBefore + selected + newAfter,
      selectionStart: start - prefix.length,
      selectionEnd: end - prefix.length,
    };
  }

  // Wrap: insert prefix/suffix around the selection.
  return {
    text: before + prefix + selected + suffix + after,
    selectionStart: start + prefix.length,
    selectionEnd: end + prefix.length,
  };
}

  return { escapeHtml, parseMarkdown, computeDocumentStats, filterNotes, applyWrapFormat };
});
