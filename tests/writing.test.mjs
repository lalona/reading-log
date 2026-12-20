import { countWords, wordsAdded, sourceLabel, makeSource, entryHeading, topicToMarkdown, markdownFileName } from "../src/writing.js";
let fails = 0;
const eq = (a, b, m) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) { fails++; console.log("FAIL", m, "\n got ", a, "\n want", b); } else console.log("ok  ", m); };

eq([countWords(""), countWords("  "), countWords("Hola mundo"), countWords("El bien-común, según §164 — es 2026."), countWords("... — !!"), countWords("línea\nnueva\tpalabra")], [0, 0, 2, 6, 0, 3], "word counts (accents, punctuation, numbers)");
eq([wordsAdded("uno dos", "uno dos tres cuatro"), wordsAdded("uno dos tres", "uno"), wordsAdded("", "a b c")], [2, 0, 3], "only growth counts");
eq([sourceLabel({ title: "Compendio", unit: "paragraph", pos: 164 }), sourceLabel({ title: "Charla", unit: "time", pos: 1530 }), sourceLabel({ title: "Libro", unit: "page", pos: null })], ["Compendio · §164", "Charla · 25:30", "Libro"], "source labels");
eq(makeSource({ id: "b1", title: "Compendio", unit: "paragraph" }, 164, "  cita  "), { bookId: "b1", title: "Compendio", unit: "paragraph", pos: 164, quote: "cita" }, "make source");
eq([entryHeading({ title: " Mi título ", text: "x" }), entryHeading({ text: "Primera línea\nsegunda" }), entryHeading({ text: "a".repeat(100) }).length], ["Mi título", "Primera línea", 78], "entry headings");
const md = topicToMarkdown({ title: "El bien común", description: "Notas sobre el tema." }, [
  { kind: "draft", title: "Ensayo", text: "Texto largo.", sources: [], createdAt: new Date(2026, 11, 19).getTime() },
  { kind: "thought", title: "", text: "Una idea.", sources: [{ title: "Compendio", unit: "paragraph", pos: 164, quote: "El principio del bien común" }, { title: "Charla", unit: "time", pos: 60, quote: "" }], createdAt: new Date(2026, 11, 18).getTime() },
]);
eq(md, "# El bien común\n\nNotas sobre el tema.\n\n## Thought · 2026-12-18\n\nUna idea.\n\n> El principio del bien común\n>\n> — Compendio · §164\n\nSource: Charla · 1:00\n\n## Ensayo\n\n*Draft · 2026-12-19*\n\nTexto largo.\n", "topic as Markdown, oldest first");
eq([markdownFileName("El bien común"), markdownFileName("¿Qué?"), markdownFileName("!!!")], ["el-bien-comun.md", "que.md", "topic.md"], "file names");
process.exit(fails ? 1 : 0);
