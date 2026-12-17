// New Arrival in the style of Instagram reels (tall cards, short looping videos or photos), and optional prices.
//
// Run the SQL (reels_setup.sql) in Supabase FIRST. Then, from the project folder (next to package.json):
//     node patch-menu-reels.mjs
// It makes a backup (src/pages/Menu.jsx.bak6). If a spot can't be found it says which one and changes nothing.

import { readFileSync, writeFileSync, existsSync, copyFileSync } from "fs";

const FILE = "src/pages/Menu.jsx";
if (!existsSync(FILE)) {
  console.log(`Can't find ${FILE}. Run this from the project folder (next to package.json).`);
  process.exit(1);
}
const raw = readFileSync(FILE, "utf8");
const crlf = raw.includes("\r\n");
let s = raw.replace(/\r\n/g, "\n");

if (s.includes("function ReelMedia")) {
  console.log("Menu.jsx already has the reel-style New Arrival. Nothing to do.");
  process.exit(0);
}
if (!s.includes("function NewArrivals")) {
  console.log("Run the New Arrival patches first (patch-menu-newarrival.mjs, then patch-menu-newarrival2.mjs).");
  process.exit(1);
}

const L = (...lines) => lines.join("\n");

const NEW_BLOCK = L(
  `// ---- New Arrival, in the style of Instagram reels: tall cards, a short looping video (or a photo), big captions ----`,
  ``,
  `const MAX_NEW = 8;`,
  ``,
  `// The video plays only while it is on screen (saves data and battery). With Data Saver on it stays a still picture.`,
  `function ReelMedia({ item }) {`,
  `  const ref = useRef(null);`,
  `  const saveData = typeof navigator !== "undefined" && navigator.connection && navigator.connection.saveData;`,
  ``,
  `  useEffect(() => {`,
  `    const el = ref.current;`,
  `    if (!el || saveData) return;`,
  `    const io = new IntersectionObserver(`,
  `      (entries) =>`,
  `        entries.forEach((en) => {`,
  `          if (en.isIntersecting) el.play().catch(() => {});`,
  `          else el.pause();`,
  `        }),`,
  `      { threshold: 0.6 }`,
  `    );`,
  `    io.observe(el);`,
  `    return () => io.disconnect();`,
  `  }, [item.video, saveData]);`,
  ``,
  `  if (item.video) {`,
  `    return (`,
  `      <video`,
  `        ref={ref}`,
  `        className="reel-media"`,
  `        src={item.video}`,
  `        poster={item.image || undefined}`,
  `        muted`,
  `        loop`,
  `        playsInline`,
  `        preload="none"`,
  `        disablePictureInPicture`,
  `      />`,
  `    );`,
  `  }`,
  ``,
  `  if (item.image) {`,
  `    return <img className="reel-media" src={item.image} alt="" loading="lazy" decoding="async" />;`,
  `  }`,
  ``,
  `  return <span className="reel-emoji" aria-hidden="true">{emojiFor(item.section)}</span>;`,
  `}`,
  ``,
  `function NewArrivals({ items, onOpen }) {`,
  `  if (!items.length) return null;`,
  ``,
  `  return (`,
  `    <section className="na" aria-label="New arrivals">`,
  `      <h2 className="na-title" aria-label="New Arrival">`,
  `        {["New", "Arrival"].map((word, w) => (`,
  `          <span className="na-word" key={word} aria-hidden="true">`,
  `            {word.split("").map((ch, i) => (`,
  `              <span key={i} style={{ "--i": i + w * 3 }}>{ch}</span>`,
  `            ))}`,
  `          </span>`,
  `        ))}`,
  `      </h2>`,
  ``,
  `      <img className="na-bunny" src="/images/chente/hare.png" alt="" draggable="false" />`,
  `      <i className="na-spark na-spark-1" aria-hidden="true">✦</i>`,
  `      <i className="na-spark na-spark-2" aria-hidden="true">✦</i>`,
  ``,
  `      <ul className="na-list">`,
  `        {items.map((item) => {`,
  `          const t = THEMES[item.theme] || THEMES[item.world] || THEMES[THEME_KEYS[0]];`,
  `          const price = priceLabel(item);`,
  ``,
  `          return (`,
  `            <li key={item.id} className="reel-wrap">`,
  `              <button`,
  `                type="button"`,
  `                className="reel"`,
  `                style={{ "--reel-bg": t.bg, "--reel-fg": t.fg }}`,
  `                onClick={() => onOpen(item)}`,
  `                aria-label={item.name + ": open details"}`,
  `              >`,
  `                <ReelMedia item={item} />`,
  `                <span className="reel-shade" aria-hidden="true" />`,
  `                <span className="reel-badge">New</span>`,
  `                {item.video && <span className="reel-play" aria-hidden="true">▶</span>}`,
  `                <span className="reel-caption">`,
  `                  <strong className="reel-name">{item.name}</strong>`,
  `                  {price && <span className="reel-price">{price}</span>}`,
  `                </span>`,
  `              </button>`,
  `            </li>`,
  `          );`,
  `        })}`,
  `      </ul>`,
  ``,
  `      {items.length > 1 && <p className="na-hint" aria-hidden="true">Swipe for more →</p>}`,
  `    </section>`,
  `  );`,
  `}`,
  ``
);

const edits = [
  {
    name: "ask the database for video",
    skipIf: `new_arrival, video"`,
    find: `pop_theme, new_arrival";`,
    replace: `pop_theme, new_arrival, video";`,
  },
  {
    name: "price can be empty",
    skipIf: `r.price == null ? null`,
    find: `          price: Number(r.price),`,
    replace: `          price: r.price == null ? null : Number(r.price),`,
  },
  {
    name: "remember the video",
    skipIf: `video: r.video || ""`,
    find: `          isNew: !!r.new_arrival,`,
    replace: `          isNew: !!r.new_arrival,
          video: r.video || "",`,
  },
  {
    name: "no price shown when empty",
    skipIf: `item.price == null ? ""`,
    find: L("const priceLabel = (item) =>", "  item.priceText ? `${item.priceText}` : rupee(item.price);"),
    replace: L(
      "const priceLabel = (item) =>",
      "  item.priceText ? `${item.priceText}` : item.price == null ? \"\" : rupee(item.price);"
    ),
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

const startMark = "// ---- New Arrival";
const endMark = "// ---- Individual dish ----";
const a = s.indexOf(startMark);
const b = s.indexOf(endMark);
if (a === -1 || b === -1 || b < a) {
  console.log("Could not find the New Arrival block in Menu.jsx. Nothing was changed.");
  process.exit(1);
}

copyFileSync(FILE, FILE + ".bak6");
for (const e of todo) s = s.replace(e.find, () => e.replace);

// "Add To Ticket" button in the dish sheet: hidden for dishes with no price.
// Written to cope with any formatting (VS Code often splits the button over several lines when you save).
let sheetNote = "";
if (!s.includes("item.price != null || item.priceText")) {
  const sheetButton = /\{item\.available && \(\s*<button[^>]*?className="tk-sheet-add"/;
  if (sheetButton.test(s)) {
    s = s.replace(sheetButton, (m) =>
      m.replace("{item.available && (", "{item.available && (item.price != null || item.priceText) && (")
    );
  } else {
    sheetNote =
      "\nNote: I could not find the \"Add To Ticket\" button in the dish sheet, so it is not hidden for dishes without a price.\n" +
      "Find the line  {item.available && (  just above  className=\"tk-sheet-add\"  and change it to\n" +
      "  {item.available && (item.price != null || item.priceText) && (";
  }
}
const a2 = s.indexOf(startMark);
const b2 = s.indexOf(endMark);
s = s.slice(0, a2) + NEW_BLOCK + s.slice(b2);
writeFileSync(FILE, crlf ? s.replace(/\n/g, "\r\n") : s, "utf8");
console.log(`Done: ${todo.length + 1} changes applied. A backup is in ${FILE}.bak6` + sheetNote);