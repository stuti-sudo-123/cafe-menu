// Makes the New Arrival headline cuter: stacked words ("New" above "Arrival"), the Fredoka font,
// bouncing letters, twinkling sparkles and the hare.
//
// 1. In the terminal, install the font once:   npm i @fontsource/fredoka
// 2. Run (from the project folder, next to package.json):   node patch-menu-newarrival2.mjs
// It makes a backup (src/pages/Menu.jsx.bak5). If a spot can't be found it says which one and changes nothing.

import { readFileSync, writeFileSync, existsSync, copyFileSync } from "fs";

const FILE = "src/pages/Menu.jsx";
if (!existsSync(FILE)) {
  console.log(`Can't find ${FILE}. Run this from the project folder (next to package.json).`);
  process.exit(1);
}
const raw = readFileSync(FILE, "utf8");
const crlf = raw.includes("\r\n");
let s = raw.replace(/\r\n/g, "\n");

if (s.includes("na-bunny")) {
  console.log("Menu.jsx already has the cute New Arrival headline. Nothing to do.");
  process.exit(0);
}
if (!s.includes("function NewArrivals")) {
  console.log("Run the New Arrival patch first:  node patch-menu-newarrival.mjs");
  process.exit(1);
}

const edits = [
  {
    name: "font",
    skipIf: `@fontsource/fredoka`,
    find: `import LOGO from "../logo.js";`,
    replace: `import LOGO from "../logo.js";
import "@fontsource/fredoka/latin-600.css"; // the rounded, friendly font for the New Arrival headline`,
  },
  {
    name: "headline",
    find: `      <h2 className="na-title">New Arrival</h2>`,
    replace: `      <h2 className="na-title" aria-label="New Arrival">
        {["New", "Arrival"].map((word, w) => (
          <span className="na-word" key={word} aria-hidden="true">
            {word.split("").map((ch, i) => (
              <span key={i} style={{ "--i": i + w * 3 }}>{ch}</span>
            ))}
          </span>
        ))}
      </h2>

      <img className="na-bunny" src="/images/chente/hare.png" alt="" draggable="false" />
      <i className="na-spark na-spark-1" aria-hidden="true">✦</i>
      <i className="na-spark na-spark-2" aria-hidden="true">✦</i>`,
  },
];

const todo = edits.filter((e) => !(e.skipIf && s.includes(e.skipIf)));
for (const e of todo) {
  const hits = s.split(e.find).length - 1;
  if (hits !== 1) {
    console.log(`Could not apply "${e.name}": found ${hits} matching spots (expected 1).`);
    console.log("Nothing was changed. Send me this message and the lines around that spot in Menu.jsx.");
    process.exit(1);
  }
}

copyFileSync(FILE, FILE + ".bak5");
for (const e of todo) s = s.replace(e.find, () => e.replace);
writeFileSync(FILE, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
console.log(`Done: ${todo.length} changes applied. A backup is in ${FILE}.bak5`);
