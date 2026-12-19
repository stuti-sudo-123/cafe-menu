// Search also finds CATEGORIES: typing coffee, pizza, dessert, jain, spicy... lists everything in it.
// Words are forgiving ("cookies" finds "cookie") and results are ordered: dish name first, then category, then description.
//
// Run from the project folder (next to package.json):   node patch-menu-search.mjs
// It makes a backup (src/pages/Menu.jsx.bak7). If a spot can't be found it says which one and changes nothing.

import { readFileSync, writeFileSync, existsSync, copyFileSync } from "fs";

const FILE = "src/pages/Menu.jsx";
if (!existsSync(FILE)) {
  console.log(`Can't find ${FILE}. Run this from the project folder (next to package.json).`);
  process.exit(1);
}
const raw = readFileSync(FILE, "utf8");
const crlf = raw.includes("\r\n");
let s = raw.replace(/\r\n/g, "\n");

if (s.includes("function searchMenu")) {
  console.log("Menu.jsx already has the category search. Nothing to do.");
  process.exit(0);
}

const SEARCH_CODE = "// ---- Search: dish names, descriptions AND category / group / section names ----\n// (guests often don't know the dish names, but they know they want \"coffee\", \"pizza\" or \"dessert\")\n\n// Words guests use that the menu calls something else. Add more here whenever the caf\u00e9 hears one.\nconst SEARCH_ALIASES = {\n  drink: \"beverages\",\n  drinks: \"beverages\",\n  beverage: \"beverages\",\n  sweet: \"desserts\",\n  sweets: \"desserts\",\n  dessert: \"desserts\",\n  snack: \"bites\",\n  snacks: \"bites\",\n  starter: \"bites\",\n  starters: \"bites\",\n};\n\n// \"cookies\" also finds \"cookie\", \"sandwiches\" also finds \"sandwich\", and so on\nconst wordForms = (w) => {\n  const forms = new Set([w]);\n  if (SEARCH_ALIASES[w]) forms.add(SEARCH_ALIASES[w]);\n  if (w.length > 3 && w.endsWith(\"ies\")) forms.add(w.slice(0, -3) + \"y\");\n  if (w.length > 3 && w.endsWith(\"es\")) forms.add(w.slice(0, -2));\n  if (w.length > 3 && w.endsWith(\"s\")) forms.add(w.slice(0, -1));\n  return [...forms];\n};\n\nfunction searchMenu(everything, q) {\n  const words = q.split(/\\s+/).filter(Boolean);\n  const strict = []; // dishes where EVERY word typed was found\n  const loose = [];  // dishes where at least one word was found (used only if nothing matches every word)\n\n  everything.forEach((entry) => {\n    const { item, where } = entry;\n    const name = item.name.toLowerCase();\n    const place = (where + \" \" + (item.catLabel || \"\") + \" \" + (item.groupName || \"\")).toLowerCase();\n    const extra = [\n      item.desc,\n      item.jain ? \"jain\" : \"\",\n      item.spicy ? \"spicy\" : \"\",\n      item.chef ? \"chef recommendation chef's choice\" : \"\",\n      item.isNew ? \"new arrival\" : \"\",\n      item.popular ? \"popular\" : \"\",\n    ]\n      .join(\" \")\n      .toLowerCase();\n\n    let score = 0;\n    let found = 0;\n    for (const w of words) {\n      const forms = wordForms(w);\n      const inName = forms.some((f) => name.includes(f));\n      const inPlace = forms.some((f) => place.includes(f));\n      const inExtra = forms.some((f) => extra.includes(f));\n      if (!inName && !inPlace && !inExtra) continue;\n      found++;\n      // best first: name starts with it, then name contains it, then category / section, then description\n      score += inName ? (forms.some((f) => name.startsWith(f)) ? 0 : 1) : inPlace ? 2 : 3;\n    }\n    if (found === 0) return;\n    const row = { entry, score, found, order: strict.length + loose.length };\n    (found === words.length ? strict : loose).push(row);\n  });\n\n  // \"iced coffee\" finds no dish with both words, so it falls back to dishes with either word (coffee first)\n  const list = strict.length ? strict : loose;\n  return list\n    .sort((a, b) => b.found - a.found || a.score - b.score || a.order - b.order)\n    .map((r) => r.entry);\n}\n\n";

// 1. the search itself (must succeed)
const resultsRe = /const results = q\s*\?\s*everything\.filter\([\s\S]*?\)\s*:\s*\[\];/;
const menuStart = "export default function Menu() {";
if (!resultsRe.test(s)) {
  console.log("Could not find the search results code (const results = q ? everything.filter(...)).");
  console.log("Nothing was changed. Send me the lines around 'const results' in Menu.jsx.");
  process.exit(1);
}
if (s.split(menuStart).length - 1 !== 1) {
  console.log("Could not find 'export default function Menu() {' exactly once. Nothing was changed.");
  process.exit(1);
}

copyFileSync(FILE, FILE + ".bak7");
s = s.replace(resultsRe, () => "const results = q ? searchMenu(everything, q) : [];");
s = s.replace(menuStart, () => SEARCH_CODE + menuStart);

// 2. nicer texts (skipped quietly if your wording is different)
const soft = [
  { find: 'placeholder="Search the menu"', replace: 'placeholder="Search dishes or categories"' },
  { find: "Nothing matches \u201c{search}\u201d.", replace: "Nothing matches \u201c{search}\u201d. Try a category, like coffee, pizza or desserts." },
];
let softDone = 0;
for (const e of soft) {
  if (s.split(e.find).length - 1 === 1) {
    s = s.replace(e.find, () => e.replace);
    softDone++;
  }
}

writeFileSync(FILE, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
console.log(`Done: search updated, ${softDone} of ${soft.length} text changes applied. A backup is in ${FILE}.bak7`);
