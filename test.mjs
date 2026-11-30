// folio-scratch — tests (Node, no dependencies).
// Run: node test.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { escapeHtml, parseMarkdown, computeDocumentStats, filterNotes, applyWrapFormat } = require('./logic.js');

let passed = 0;
let failed = 0;
const failures = [];

function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(`${name}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  }
}

function checkIncludes(name, haystack, needle) {
  if (String(haystack).includes(needle)) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(`${name}\n  expected to include: ${needle}\n  actual: ${haystack}`);
  }
}

function checkNotIncludes(name, haystack, needle) {
  if (!String(haystack).includes(needle)) {
    passed += 1;
  } else {
    failed += 1;
    failures.push(`${name}\n  expected NOT to include: ${needle}\n  actual: ${haystack}`);
  }
}

// --- escapeHtml ---
check("escapeHtml escapes all five characters",
  escapeHtml(`a & b <c> "d" 'e'`), "a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;");
check("escapeHtml leaves plain text alone", escapeHtml("hello world"), "hello world");
check("escapeHtml coerces non-strings", escapeHtml(42), "42");

// --- parseMarkdown: headings, rules, paragraphs ---
check("parseMarkdown h1", parseMarkdown("# Title"), "<h1>Title</h1>");
check("parseMarkdown h2+h3", parseMarkdown("## Two\n### Three"),
  "<h2>Two</h2>\n<h3>Three</h3>");
check("parseMarkdown heading needs a space", parseMarkdown("#NoSpace"), "<p>#NoSpace</p>");
check("parseMarkdown hr", parseMarkdown("a\n\n---\n\nb"), "<p>a</p>\n<hr>\n<p>b</p>");
check("parseMarkdown paragraph joins lines with br",
  parseMarkdown("line one\nline two"), "<p>line one<br>line two</p>");

// --- parseMarkdown: inline formatting ---
check("parseMarkdown bold+italic",
  parseMarkdown("**bold** and *italic* and _also_"),
  "<p><strong>bold</strong> and <em>italic</em> and <em>also</em></p>");
check("parseMarkdown inline code",
  parseMarkdown("run `npm test` now"), "<p>run <code>npm test</code> now</p>");
check("parseMarkdown code span ignores emphasis",
  parseMarkdown("`**not bold**`"), "<p><code>**not bold**</code></p>");
check("parseMarkdown safe link",
  parseMarkdown("[docs](https://example.com)"),
  '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">docs</a></p>');
check("parseMarkdown mailto link allowed",
  parseMarkdown("[mail](mailto:a@b.c)").includes('href="mailto:a@b.c"'), true);

// --- Acceptance 1: XSS + javascript: neutralized, safe links kept ---
{
  const html = parseMarkdown('<script>alert(1)</script> [click](javascript:evil())');
  checkNotIncludes("acceptance 1: no raw script tag", html, "<script>");
  checkIncludes("acceptance 1: script text escaped", html, "&lt;script&gt;alert(1)&lt;/script&gt;");
  checkNotIncludes("acceptance 1: no javascript: href", html, 'href="javascript:');
  checkNotIncludes("acceptance 1: no anchor for evil link", html, "<a href");
  checkIncludes("acceptance 1: evil link rendered as plain text", html, "click (javascript:evil())");
  const safe = parseMarkdown("[docs](https://example.com)");
  checkIncludes("acceptance 1: valid https link renders", safe, '<a href="https://example.com"');
}
check("parseMarkdown data: link neutralized",
  parseMarkdown("[x](data:text/html;base64,PHNjcmlwdD4)").includes("<a href"), false);

// --- parseMarkdown: blockquote, lists, code fences ---
check("parseMarkdown blockquote",
  parseMarkdown("> quoted **text**"), "<blockquote>quoted <strong>text</strong></blockquote>");
check("parseMarkdown unordered list",
  parseMarkdown("- one\n- two\n- three"),
  "<ul><li>one</li><li>two</li><li>three</li></ul>");
check("parseMarkdown ordered list",
  parseMarkdown("1. first\n2. second"),
  "<ol><li>first</li><li>second</li></ol>");
check("parseMarkdown fenced code block",
  parseMarkdown("```js\nconst x = 1 < 2;\n```"),
  '<pre><code class="language-js">const x = 1 &lt; 2;</code></pre>');
check("parseMarkdown fenced code without language",
  parseMarkdown("```\nplain\n```"), "<pre><code>plain</code></pre>");
check("parseMarkdown deterministic (same input, same output)",
  parseMarkdown("# A\n\n- x\n- y") === parseMarkdown("# A\n\n- x\n- y"), true);
check("parseMarkdown empty input", parseMarkdown(""), "");
check("parseMarkdown heading + list acceptance shape",
  parseMarkdown("# Notes\n\n- a\n- b"),
  "<h1>Notes</h1>\n<ul><li>a</li><li>b</li></ul>");

// --- computeDocumentStats ---
check("computeDocumentStats basic",
  computeDocumentStats("hello world\nsecond line"),
  { words: 4, chars: 23, lines: 2, readingTimeMin: 1 });
check("computeDocumentStats empty",
  computeDocumentStats(""), { words: 0, chars: 0, lines: 0, readingTimeMin: 0 });
check("computeDocumentStats whitespace only",
  computeDocumentStats("   \n  "), { words: 0, chars: 6, lines: 2, readingTimeMin: 0 });
check("computeDocumentStats reading time rounds up",
  computeDocumentStats("word ".repeat(450).trim()).readingTimeMin, 3);
check("computeDocumentStats counts unicode code points",
  computeDocumentStats("héllo 🌍").chars, 7);

// --- filterNotes ---
{
  const notes = [
    { id: "a", title: "Shopping", body: "buy milk", updatedAt: 100 },
    { id: "b", title: "Ideas", body: "markdown parser", updatedAt: 300 },
    { id: "c", title: "Todo", body: "MARKDOWN notes", updatedAt: 200 },
  ];
  check("filterNotes empty query sorts by updatedAt desc",
    filterNotes(notes, "").map((n) => n.id), ["b", "c", "a"]);
  check("filterNotes matches title case-insensitively",
    filterNotes(notes, "SHOP").map((n) => n.id), ["a"]);
  check("filterNotes matches body case-insensitively",
    filterNotes(notes, "markdown").map((n) => n.id), ["b", "c"]);
  check("filterNotes no match", filterNotes(notes, "zzz"), []);
  check("filterNotes does not mutate input",
    notes.map((n) => n.id), ["a", "b", "c"]);
}

// --- applyWrapFormat ---
// Acceptance 3: Bold wraps only the selected range, offsets stay accurate.
{
  const text = "hello world";
  const r = applyWrapFormat(text, 6, 11, "**", "**");
  check("acceptance 3: bold wraps selection", r.text, "hello **world**");
  check("acceptance 3: selection offsets accurate", [r.selectionStart, r.selectionEnd], [8, 13]);
  check("acceptance 3: word count updates",
    computeDocumentStats(r.text).words, 2);
}
check("applyWrapFormat toggles off when already wrapped",
  applyWrapFormat("hello **world**", 8, 13, "**", "**"),
  { text: "hello world", selectionStart: 6, selectionEnd: 11 });
check("applyWrapFormat empty selection inserts pair",
  applyWrapFormat("hello", 5, 5, "**", "**"),
  { text: "hello****", selectionStart: 7, selectionEnd: 7 });
check("applyWrapFormat italic wrap",
  applyWrapFormat("some text", 0, 4, "*", "*"),
  { text: "*some* text", selectionStart: 1, selectionEnd: 5 });
check("applyWrapFormat link wrap",
  applyWrapFormat("click here", 0, 5, "[", "](https://example.com)"),
  { text: "[click](https://example.com) here", selectionStart: 1, selectionEnd: 6 });
check("applyWrapFormat clamps out-of-range offsets",
  applyWrapFormat("abc", 99, 99, "**", "**"),
  { text: "abc****", selectionStart: 5, selectionEnd: 5 });

// --- report ---
console.log(`\n${passed} passed, ${failed} failed`);
if (failures.length > 0) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`- ${f}`);
  process.exit(1);
}
