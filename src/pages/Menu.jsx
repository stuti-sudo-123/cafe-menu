import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase.js";
import { THEMES, THEME_KEYS } from "../popularThemes.js";
import LOGO from "../logo.js";
import Gallery from "../Gallery.jsx";
import DishReviews, { StarRow } from "../DishReviews.jsx";

// prices are shown as plain amounts, with no currency sign
const rupee = (n) => `${n}`;

// Top-level parts, in display order. `id` must match the "section" column.
const SECTION_META = [
  { id: "beverages", label: "Beverages" },
  { id: "food", label: "Food" },
  { id: "desserts", label: "Desserts" },
  { id: "strawberry", label: "Strawberry" },
];

// A picture shown under a part's title (the strawberry art for the Strawberry menu).
const PART_ART = { strawberry: "/images/chente/strawberries.png" };

// The tortoise and hare shown in the highlighted "Chente Specials" boxes.
const SPECIAL_ART = "/images/chente/tortoise-hare.png";
// matches "Chente Specials" or "Specials", but not "Strawberry Specials" or "Ube Specials"
const isSpecial = (label) => /^(chente'?s?\s+)?specials?$/i.test(label.trim());

// The "Popular picks" carousel shows at most this many dishes (dishes with a photo come first).
// Other dishes can still have a photo: it shows when a guest taps the dish.
const MAX_POPULAR = 6;

// Placeholder face for a dish that has no photo yet.
const EMOJI = { beverages: "☕", food: "🍽️", desserts: "🍰", strawberry: "🍓" };
const emojiFor = (section) => EMOJI[section] || "🍽️";

// Small notes that aren't dishes. Keys: slug of the category / exact group name.
const CATEGORY_NOTES = {
  coffee: "Where a coffee has two prices, the first is hot and the second is iced. Almond or oat milk +60.",
};
const GROUP_NOTES = {
  Frappe: "Add a flavour +40: vanilla, hazelnut, caramel, irish or mocha.",
  Croissant: "Choose chopped or whole.",
  "Manual Brew": "Hot or iced.",
};

// Colour worlds: the whole page changes colour with the category on screen, like the welcome page.
// Set to false to go back to the plain cream menu.
const COLOUR_WORLDS = true;
const NEUTRAL = { bg: "#fffffd", fg: "#456242", gold: "#6f9b65" };
// The photo wall ("Moments") sits on the brand blue, the colour the manual uses behind its illustrations.
const MOMENTS = { bg: "#d0e2f3", fg: "#456242", gold: "#526847" };
// The page changes colour as you scroll, moving one small step at a time around the brand's light tints
// (pale blue, blue, aqua, light green, lime, cream) so neighbouring categories always look related.
// Strawberry keeps its own pink. To fix a colour for one category, add "part/category-name": "theme" below.
const COLOUR_RING = ["mist", "sky", "aqua", "mint", "lime", "paper"];
const CATEGORY_THEMES = { "strawberry/strawberry-specials": "berry" };

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// ---- saved copy on the phone: the menu opens instantly and still works on a weak or missing signal ----
// Bump the "v1" if the menu's columns ever change, so old saved copies are ignored.
const MENU_CACHE = "chente-menu-v1";
const SPECIAL_CACHE = "chente-special-v1";
const REVIEWS_CACHE = "chente-reviews-v1";
const readCache = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // storage blocked or the saved copy is damaged
  }
};
const writeCache = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: the menu still works, it just isn't saved */
  }
};
// only the columns the page actually shows (a smaller download than select("*"))
const MENU_COLUMNS =
  "id, section, category, grp, name, description, story, price, price_text, jain, spicy, premium, available, popular, image, pop_theme";
const LOAD_TIMEOUT_MS = 12000; // after this the request is dropped and we show saved data or a Try again button

// Rows from menu_items -> section > category > group > items (rows arrive ordered by sort_order).
function buildSections(rows) {
  const result = SECTION_META.map((meta) => {
    const categories = [];
    rows
      .filter((r) => (r.section || "food") === meta.id)
      .forEach((r) => {
        let cat = categories.find((c) => c.label === r.category);
        if (!cat) {
          cat = { id: slug(r.category), label: r.category, note: CATEGORY_NOTES[slug(r.category)], groups: [] };
          categories.push(cat);
        }
        const groupName = r.grp || null;
        let group = cat.groups.find((g) => g.name === groupName);
        if (!group) {
          group = { name: groupName, note: groupName ? GROUP_NOTES[groupName] : undefined, items: [] };
          cat.groups.push(group);
        }
        group.items.push({
          id: r.id,
          name: r.name,
          price: Number(r.price),
          priceText: r.price_text || "",
          jain: !!r.jain,
          spicy: !!r.spicy,
          desc: r.description || "",
          chef: !!r.premium,
          available: r.available !== false,
          section: meta.id,
          popular: !!r.popular,
          image: r.image || "",
          theme: r.pop_theme || "",
          story: r.story || "",
        });
      });
    // a dish picture for the category heading: a popular dish's photo if there is one,
    // otherwise the first dish in the category that has a photo
    categories.forEach((cat) => {
      const items = cat.groups.flatMap((g) => g.items);
      const first = items.find((i) => i.popular && i.image) || items.find((i) => i.image);
      cat.img = first ? first.image : "";
    });
    return { ...meta, categories };
  }).filter((s) => s.categories.length);

  let n = 0;
  result.forEach((s) =>
    s.categories.forEach((c) => {
      c.theme = CATEGORY_THEMES[`${s.id}/${c.id}`] || CATEGORY_THEMES[c.id] || COLOUR_RING[n % COLOUR_RING.length];
      n++;
      c.groups.forEach((g) => g.items.forEach((i) => { i.world = c.theme; i.catLabel = c.label; }));
    })
  );
  return result;
}

// The carousel shows every dish the admin ticked as "Popular pick".
// two prices (hot / iced) are shown as typed in the admin; otherwise the single price
const priceLabel = (item) => (item.priceText ? `${item.priceText}` : rupee(item.price));

function PopularCard({ card, hidden, index, onOpen }) {
  const { item, stats } = card;
  return (
    <div
      className="popular-card"
      style={{ "--card-bg": card.bg, "--card-fg": card.fg, "--i": index }}
      aria-hidden={hidden || undefined}
      onClick={() => onOpen && onOpen(item)}
      // the visible copy is a real button for keyboards and screen readers; the hidden loop copy is tap-only
      {...(hidden
        ? {}
        : {
            role: "button",
            tabIndex: 0,
            "aria-label": `${item.name}: open details`,
            onKeyDown: (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen && onOpen(item);
              }
            },
          })}
    >
      {stats && (
        <span className="popular-card-rating" aria-label={`Rated ${stats.avg} out of 5`}>
          <span aria-hidden="true">★</span> {stats.avg}
        </span>
      )}
      {card.img ? (
        <img
          className="popular-card-img"
          src={card.img}
          alt={hidden ? "" : item.name}
          draggable="false"
          loading={!hidden && index < 4 ? "eager" : "lazy"}
          decoding="async"
        />
      ) : (
        <div className="popular-card-emoji" aria-hidden="true">{emojiFor(item.section)}</div>
      )}
      <strong>{item.name}</strong>
      <div className="popular-card-row">
        {item.available ? (
          <span className="popular-card-price">{priceLabel(item)}</span>
        ) : (
          <span className="popular-card-sold">Sold out</span>
        )}
      </div>
    </div>
  );
}

// Horizontal carousel: drifts left by itself, pauses while touched / hovered, and can be swiped.
function PopularStrip({ cards, onOpen }) {
  const trackRef = useRef(null);
  const paused = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf;
    let last = performance.now();
    let pos = el.scrollLeft;
    const SPEED = 0.03; // pixels per ms (about 30px a second)

    const tick = (now) => {
      const dt = now - last;
      last = now;
      if (paused.current || reduce) {
        pos = el.scrollLeft; // follow the user's own swiping
      } else {
        pos += dt * SPEED;
        const half = el.scrollWidth / 2; // the list is rendered twice for a seamless loop
        if (pos >= half) pos -= half;
        el.scrollLeft = pos;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer.current);
    };
  }, [cards.length]);

  const hold = () => {
    paused.current = true;
    clearTimeout(timer.current);
  };
  const release = (ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (paused.current = false), ms);
  };

  // With only a few picks, repeat them so the loop is always wider than the screen.
  const repeat = Math.max(1, Math.ceil(4 / cards.length));
  const base = Array.from({ length: repeat }).flatMap(() => cards);

  return (
    <section className="popular-strip">
      <h2 className="popular-title">Popular picks</h2>
      <div
        className="popular-track"
        ref={trackRef}
        onMouseEnter={hold}
        onMouseLeave={() => release(300)}
        onTouchStart={hold}
        onTouchEnd={() => release(1800)}
        onTouchCancel={() => release(1800)}
      >
        {[0, 1].flatMap((copy) =>
          base.map((card, i) => (
            <PopularCard key={`${card.key}-${copy}-${i}`} card={card} index={i} hidden={copy === 1 || i >= cards.length} onOpen={onOpen} />
          ))
        )}
      </div>
    </section>
  );
}

// The green welcome card at the top of the menu: today's special (if set) or the café's tagline,
// with the tortoise-and-hare badge in the empty space on the right.
function Hero({ special }) {
  const on = special && special.active && (special.title || special.details);

  return (
    <section className="hero">
      <div className="hero-text">
        {on ? (
          <>
            <p className="hero-kicker">Today's special</p>
            {special.title && <h2 className="hero-title">{special.title}</h2>}
            {special.details && <p className="hero-details">{special.details}</p>}
            {special.price != null && <span className="hero-price">{rupee(special.price)}</span>}
          </>
        ) : (
          <>
            <p className="hero-kicker">welcome to chente</p>
            <h2 className="hero-title">Sweet, savoury &amp; slow.</h2>
            <p className="hero-details">Scroll through, search, or tap any dish to read its story.</p>
          </>
        )}
      </div>

      <img className="hero-badge" src="/images/chente/badge.png" alt="" draggable="false" />
    </section>
  );
}

// Tap a dish and this slides up from the bottom, in the colour of the dish's category.
function DishSheet({ item, stats, onClose }) {
  const t = THEMES[item.world] || THEMES[THEME_KEYS[0]];
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        onClick={(e) => e.stopPropagation()}
        style={{ "--sheet-bg": t.bg, "--sheet-fg": t.fg, "--sheet-gold": t.gold }}
      >
        <div className="sheet-grab" />
        <button type="button" className="sheet-x" onClick={onClose} aria-label="Close">×</button>
        <div className="sheet-pic">
          {item.image ? <img src={item.image} alt="" decoding="async" /> : <div className="sheet-emoji" aria-hidden="true">{emojiFor(item.section)}</div>}
        </div>
        {item.chef && <p className="sheet-pick">★ Chef's Choice</p>}
        <h3 className="sheet-title">{item.name}</h3>
        <div className="sheet-meta">
          <span className="sheet-price">{priceLabel(item)}</span>
          {item.catLabel && <span className="sheet-cat">{item.catLabel}</span>}
        </div>
        {item.story && <p className="sheet-text">{item.story}</p>}
        {item.desc && <p className={item.story ? "sheet-sub" : "sheet-text"}>{item.desc}</p>}
        {!item.available && <p className="sheet-sold">Sold out right now</p>}
        <DishReviews key={item.name} item={item} stats={stats} />
      </div>
    </div>
  );
}

// Guest reviews, shown after the Moments photos: the newest approved written reviews, a form to rate the visit
// (it works like the one on each dish and waits for the café's approval), and a link to the café's Google reviews.
const MAX_GUEST_REVIEWS = 6;
const CAFE_REVIEW_NAME = "Chente (the café)"; // reviews of the café itself are stored under this name
// Opens the café's Google listing. Trimmed from the longer link: only the search words (q) and the listing id (si) are kept;
// the rest of that link was temporary session data from one search.
const GOOGLE_REVIEWS_URL =
  "https://www.google.com/search?q=Chente+Surat&si=AE1YtOqiKPb2pdLXAi8quZ9vbH4aVq_aX8-3H9iFBLpRNK95c09hMhzZaTLg0VNt2DIsKOYA8VscM2txRYh00X83c6D5_ldTBGm-wNsfVSITK3MW7feBhPRXecTabWBcUIscSa1ZRPgH";

function GuestReviews({ reviews, onOpenDish }) {
  const cards = reviews
    .filter((r) => r.comment && r.comment.trim())
    .slice(0, MAX_GUEST_REVIEWS)
    .map((r, i) => ({
      key: `${r.dish_name}-${r.created_at}-${i}`,
      rating: r.rating,
      text: r.comment,
      by: r.name || "A Chente guest",
      dish: r.dish_name === CAFE_REVIEW_NAME ? "" : r.dish_name,
    }));

  const count = reviews.length;
  const avg = count ? (reviews.reduce((sum, r) => sum + r.rating, 0) / count).toFixed(1) : null;

  return (
    <section className="guest-reviews" aria-labelledby="guest-reviews-title">
      <h2 id="guest-reviews-title" className="gr-title">Reviews</h2>
      <p className="gr-sub">{cards.length ? "kind words from our guests" : "be the first to tell us about your visit"}</p>
      {avg && (
        <p className="gr-summary">
          <StarRow value={avg} />
          <strong>{avg}</strong>
          <span>from {count} {count === 1 ? "rating" : "ratings"} on this menu</span>
        </p>
      )}
      {cards.length > 0 && (
        <ul className="gr-list">
          {cards.map((c) => (
            <li className="gr-card" key={c.key}>
              <StarRow value={c.rating} />
              <p className="gr-text">{c.text}</p>
              <p className="gr-by">
                {c.by}
                {c.dish && (
                  <>
                    {" · "}
                    <button type="button" className="gr-dish" onClick={() => onOpenDish(c.dish)}>{c.dish}</button>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}

      <DishReviews item={{ name: CAFE_REVIEW_NAME }} formOnly label="Rate your visit" />

      <p className="gr-actions">
        <a className="gr-google" href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer">Read our reviews on Google</a>
      </p>
    </section>
  );
}

// Website credits: development by Stuti Gupta; client communication and coordination by Bazaar Branding.
const CREDIT_URL = "https://www.instagram.com/bazaar.branding/";

function Credit() {
  return (
    <section className="menu-credit" aria-label="Website credits">
      <p className="credit-kicker">website credits</p>

      <div className="credit-developer">
        <span className="credit-label">Designed &amp; Developed by</span>
        <strong>Stuti Gupta</strong>
      </div>

      <div className="credit-divider" aria-hidden="true" />

      <div className="credit-agency">
        <span className="credit-label">Client Communication &amp; Coordination</span>
        <a
          href={CREDIT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="credit-brand"
          aria-label="Bazaar Branding on Instagram"
        >
          <img src="/images/bazaar/bazaar-mark.png" alt="Bazaar Branding logo" loading="lazy" />
          <strong>Bazaar Branding</strong>
        </a>
      </div>

      <p className="credit-love">Made with care ♡</p>
    </section>
  );
}

function Dish({ item, where, stats, onOpen }) {
  return (
    <li className={`dish reveal ${item.available ? "" : "dish-soldout"}`}>
      <div className="dish-main">
        {item.chef && <p className="dish-pick">★ Chef's Choice</p>}
        <div className="dish-line">
          <span className="dish-name">
            {item.name}
            {item.jain && <span className="tag" title="Available in Jain">J</span>}
            {item.spicy && <span className="tag" title="Spicy">S</span>}
          </span>
          {stats && (
            <span className="dish-rating" aria-label={`Rated ${stats.avg} out of 5`}>
              <span aria-hidden="true">★</span> {stats.avg}
            </span>
          )}
          <span className="dish-dots" aria-hidden="true" />
          <span className="dish-price">{priceLabel(item)}</span>
        </div>
        {item.desc && <p className="dish-desc">{item.desc}</p>}
        {!item.available && <p className="dish-sold">Sold out</p>}
        {where && <p className="dish-where">{where}</p>}
      </div>
      <button type="button" className="dish-hit" onClick={() => onOpen(item)} aria-label={`${item.name}: open details`} />
    </li>
  );
}

export default function Menu() {
  const [rows, setRows] = useState(() => readCache(MENU_CACHE) || []); // starts from the saved copy, if there is one
  const [loading, setLoading] = useState(() => !(readCache(MENU_CACHE) || []).length);
  const [loadError, setLoadError] = useState(false);
  const [stale, setStale] = useState(false); // true when we are showing the saved copy because the fresh one didn't arrive
  const [attempt, setAttempt] = useState(0); // goes up when the guest taps "Try again"
  const [search, setSearch] = useState("");
  const [special, setSpecial] = useState(() => readCache(SPECIAL_CACHE)); // Today's special, set from the admin page
  const [sheetItem, setSheetItem] = useState(null); // the dish whose details are open
  const [reviews, setReviews] = useState(() => readCache(REVIEWS_CACHE) || []); // approved customer ratings (table: dish_reviews)
  const openSheet = useCallback((item) => setSheetItem(item), []);
  const closeSheet = useCallback(() => setSheetItem(null), []);
  const [active, setActive] = useState({ part: "", cat: "" }); // what is on screen right now
  const [inMoments, setInMoments] = useState(false); // true once the photo wall reaches the top
  const [neutral, setNeutral] = useState(true); // true while the header / popular strip is still on screen
  const [navH, setNavH] = useState(120); // height of the sticky bar, so jumps stop just below it

  const navRef = useRef(null);
  const tabsRef = useRef(null);

  // ---- load the menu ----
  useEffect(() => {
    const hasSaved = (readCache(MENU_CACHE) || []).length > 0;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), LOAD_TIMEOUT_MS); // don't wait forever on a bad signal
    let gone = false;

    supabase
      .from("menu_items")
      .select(MENU_COLUMNS)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .abortSignal(ctrl.signal)
      .then(({ data, error }) => {
        clearTimeout(timer);
        if (gone) return;
        if (error || !data) {
          if (hasSaved) setStale(true); // keep showing the saved menu
          else setLoadError(true);
        } else {
          setRows(data);
          writeCache(MENU_CACHE, data);
          setStale(false);
          setLoadError(false);
        }
        setLoading(false);
      });

    return () => {
      gone = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [attempt]);

  const retry = () => {
    setLoadError(false);
    setLoading(true);
    setAttempt((a) => a + 1);
  };

  useEffect(() => {
    supabase
      .from("todays_special")
      .select("active, title, details, price")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return; // keep whatever was saved
        setSpecial(data || null);
        writeCache(SPECIAL_CACHE, data || null);
      });
  }, []);

  // approved reviews only (the database hides pending ones); if the table doesn't exist yet this just stays empty
  useEffect(() => {
    supabase
      .from("dish_reviews")
      .select("dish_name, rating, name, comment, created_at")
      .eq("approved", true)
      .order("created_at", { ascending: false })
      .limit(2000)
      .then(({ data }) => {
        if (!data) return; // table missing or no signal: keep what was saved
        setReviews(data);
        writeCache(REVIEWS_CACHE, data);
      });
  }, []);

  const sections = useMemo(() => buildSections(rows), [rows]);

  // dish name -> { avg: "4.6", count: 12, list: [newest first] }
  const reviewStats = useMemo(() => {
    const map = {};
    reviews.forEach((r) => {
      if (!map[r.dish_name]) map[r.dish_name] = { sum: 0, count: 0, list: [] };
      map[r.dish_name].sum += r.rating;
      map[r.dish_name].count += 1;
      map[r.dish_name].list.push(r);
    });
    Object.values(map).forEach((m) => { m.avg = (m.sum / m.count).toFixed(1); });
    return map;
  }, [reviews]);

  // ---- search across the whole menu ----
  const everything = useMemo(
    () =>
      sections.flatMap((s) =>
        s.categories.flatMap((c) =>
          c.groups.flatMap((g) => g.items.map((item) => ({ item, where: `${s.label} · ${g.name || c.label}` })))
        )
      ),
    [sections]
  );
  const q = search.trim().toLowerCase();
  const results = q
    ? everything.filter(({ item }) => item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q))
    : [];

  const popularCards = everything
    .map((e) => e.item)
    .filter((i) => i.popular)
    .sort((a, b) => Number(!!b.image) - Number(!!a.image)) // dishes with a photo first; menu order is kept otherwise
    .slice(0, MAX_POPULAR)
    .map((item, i) => {
      const theme = THEMES[item.theme] || THEMES[THEME_KEYS[i % THEME_KEYS.length]];
      return { key: item.id, item, img: item.image, bg: theme.bg, fg: theme.fg, stats: reviewStats[item.name] };
    });

  // ---- things glide in as they scroll into view ----
  useEffect(() => {
    const items = Array.from(document.querySelectorAll(".reveal:not(.in)"));
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        let k = 0; // dishes that appear together glide in one after another
        entries.forEach((en) => {
          if (!en.isIntersecting) return;
          en.target.style.setProperty("--rd", `${Math.min(k++, 7) * 50}ms`);
          en.target.classList.add("in");
          io.unobserve(en.target);
        });
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.1 }
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections, q, results.length]);

  // ---- jumping around the long page ----
  const goTo = (id) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  // measure the sticky bar
  useEffect(() => {
    const measure = () => navRef.current && setNavH(navRef.current.offsetHeight);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [sections.length, q]);

  // scroll-spy: work out which part and category is under the sticky bar
  useEffect(() => {
    if (q || !sections.length) return;
    let ticking = false;

    const update = () => {
      ticking = false;
      // only sections that are actually on the page (the photo wall is hidden until it has photos)
      const marks = Array.from(document.querySelectorAll("[data-spy]")).filter((el) => el.getClientRects().length > 0);
      if (!marks.length) return;
      const line = navH + 24;
      // every heading, Moments included, switches the page colour as soon as it rises into the
      // upper-middle of the screen (about 60% down), so the colour is already changing while the
      // heading is still clearly visible. Raise TRIGGER (e.g. 0.75) for earlier, lower it for later.
      const TRIGGER = 0.6;
      const lineFor = () => Math.max(line + 40, window.innerHeight * TRIGGER);
      let current = marks[0];
      for (const el of marks) {
        if (el.getBoundingClientRect().top <= lineFor(el)) current = el;
        else break;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = marks[marks.length - 1]; // very bottom of the page = last section
      }
      setNeutral(marks[0].getBoundingClientRect().top > lineFor(marks[0]));
      const isMoments = current.dataset.part === "moments";
      setInMoments(isMoments);
      if (!isMoments) {
        const next = { part: current.dataset.part, cat: current.dataset.cat };
        setActive((prev) => (prev.part === next.part && prev.cat === next.cat ? prev : next));
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [sections, navH, q]);

  const activePart = sections.find((s) => s.id === active.part) ?? sections[0];
  const activeCat = active.cat || activePart?.categories[0]?.id;

  // paint the page in the colour of the category on screen
  const activeTheme = THEMES[activePart?.categories.find((c) => c.id === activeCat)?.theme];
  useEffect(() => {
    const t = !COLOUR_WORLDS || q || neutral ? NEUTRAL : inMoments ? MOMENTS : activeTheme || NEUTRAL;
    const style = document.documentElement.style;
    style.setProperty("--page-bg", t.bg);
    style.setProperty("--page-fg", t.fg);
    style.setProperty("--page-gold", t.gold || NEUTRAL.gold);
  }, [q, neutral, inMoments, activeTheme]);
  useEffect(
    () => () => {
      const style = document.documentElement.style;
      ["--page-bg", "--page-fg", "--page-gold"].forEach((k) => style.removeProperty(k));
    },
    []
  );

  // keep the highlighted tab in the middle of the tab row
  useEffect(() => {
    const box = tabsRef.current;
    const tab = box?.querySelector('[aria-current="true"]');
    if (box && tab) {
      box.scrollTo({ left: tab.offsetLeft - box.clientWidth / 2 + tab.clientWidth / 2, behavior: "smooth" });
    }
  }, [activeCat, activePart?.id]);

  return (
    <div className="menu-page" style={{ "--nav-h": `${navH}px` }}>
      <header className="header">
        <img src={LOGO} alt="Chente" className="header-logo-img" />
      </header>

      <div className="search-bar">
        <svg className="search-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
          strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          placeholder="Search the menu"
          aria-label="Search the menu"
          enterKeyHint="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search && (
          <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search">
            ×
          </button>
        )}
      </div>

      {/* GST notice at the top, where guests will actually see it (it is also repeated in the footer) */}
      <p className="gst-note" role="note">All prices are exclusive of applicable GST</p>

      {loading && <p className="loading">Loading menu...</p>}
      {loadError && (
        <div className="error menu-retry">
          <p>Couldn't load the menu. Please check your connection.</p>
          <button type="button" className="btn-secondary" onClick={retry}>Try again</button>
        </div>
      )}
      {stale && !loadError && (
        <p className="menu-offline">Showing the last saved menu. It will refresh when your connection is back.</p>
      )}

      {!q && !loading && !loadError && <Hero special={special} />}

      {!q && popularCards.length > 0 && <PopularStrip cards={popularCards} onOpen={openSheet} />}

      {activePart && (
        <>
          {/* Sticky shortcuts: they jump to a place on the page and follow you as you scroll */}
          {!q && (
            <nav className="menu-nav" ref={navRef}>
              <div className="menu-switch">
                {sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={s.id === activePart.id}
                    onClick={() => goTo(`part-${s.id}`)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="menu-tabs" ref={tabsRef}>
                {activePart.categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="menu-tab"
                    aria-current={c.id === activeCat ? "true" : undefined}
                    onClick={() => goTo(`cat-${activePart.id}-${c.id}`)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </nav>
          )}

          <main className="menu-body">
            {q ? (
              results.length ? (
                <ul className="dish-list">
                  {results.map(({ item, where }) => (
                    <Dish key={item.id} item={item} where={where} stats={reviewStats[item.name]} onOpen={openSheet} />
                  ))}
                </ul>
              ) : (
                <p className="menu-empty">Nothing matches “{search}”.</p>
              )
            ) : (
              sections.map((s) => (
                <div className="menu-part" key={s.id}>
                  <h1
                    className="menu-part-title reveal"
                    id={`part-${s.id}`}
                    data-spy
                    data-part={s.id}
                    data-cat={s.categories[0].id}
                  >
                    {s.label}
                  </h1>
                  {s.id === "food" && (
                    <div className="menu-legend">
                      <span><i className="tag">J</i> available in Jain</span>
                      <span><i className="tag">S</i> spicy</span>
                    </div>
                  )}
                  {PART_ART[s.id] && <img className="part-art" src={PART_ART[s.id]} alt="" loading="lazy" />}
                  {s.categories.map((c) => {
                    const special = isSpecial(c.label);
                    return (
                      <section
                        className={`menu-cat${special ? " menu-cat-special" : ""}`}
                        id={`cat-${s.id}-${c.id}`}
                        key={c.id}
                        data-spy
                        data-part={s.id}
                        data-cat={c.id}
                      >
                        <div className="menu-cat-head">
                          <h2 className="menu-cat-title reveal">{c.label}</h2>
                          {special ? (
                            <img
                              className="special-art reveal"
                              src={SPECIAL_ART}
                              alt=""
                              loading="lazy"
                              onError={(e) => (e.currentTarget.style.display = "none")}
                            />
                          ) : (
                            c.img && (
                              <div className="menu-cat-img reveal" aria-hidden="true">
                                <img src={c.img} alt="" loading="lazy" onError={(e) => (e.currentTarget.parentNode.style.display = "none")} />
                              </div>
                            )
                          )}
                        </div>
                        {c.note && <p className="menu-note">{c.note}</p>}
                        {c.groups.map((g, gi) => (
                          <div className="menu-group" key={gi}>
                            {g.name && g.name.toLowerCase() !== c.label.toLowerCase() && <h3 className="menu-group-title reveal">{g.name}</h3>}
                            {g.note && <p className="menu-group-note">{g.note}</p>}
                            <ul className="dish-list">
                              {g.items.map((item) => (
                                <Dish key={item.id} item={item} stats={reviewStats[item.name]} onOpen={openSheet} />
                              ))}
                            </ul>
                          </div>
                        ))}
                      </section>
                    );
                  })}
                </div>
              ))
            )}
          </main>

        </>
      )}

      {!q && <Gallery />}

      {/* guest reviews come right after the Moments photos */}
      {!q && (
        <GuestReviews
          reviews={reviews}
          onOpenDish={(name) => {
            const hit = everything.find((e) => e.item.name === name);
            if (hit) openSheet(hit.item);
          }}
        />
      )}

      {/* website credits appear after Reviews */}
      {!q && <Credit />}

      {/* the race strip and GST note close the page */}
      {!q && activePart && (
        <footer className="menu-foot">
          <img src="/images/chente/race-strip.png" alt="" loading="lazy" />
          <p>All prices are exclusive of applicable GST.</p>
        </footer>
      )}

      {sheetItem && <DishSheet item={sheetItem} stats={reviewStats[sheetItem.name]} onClose={closeSheet} />}
    </div>
  );
}
