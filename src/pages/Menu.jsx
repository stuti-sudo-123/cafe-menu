
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase.js";
import { THEMES, THEME_KEYS } from "../popularThemes.js";
import LOGO from "../logo.js";
import "@fontsource/fredoka/latin-600.css"; // the rounded, friendly font for the New Arrival headline
import Gallery from "../Gallery.jsx";
import DishReviews, { StarRow } from "../DishReviews.jsx";

// ---- Google Analytics tracking ----

const trackEvent = (eventName, parameters = {}) => {
  if (
    typeof window !== "undefined" &&
    typeof window.gtag === "function"
  ) {
    window.gtag("event", eventName, parameters);
  }
};

// prices are shown as plain amounts, with no currency sign
const rupee = (n) => `${n}`;

// Top-level parts, in display order. `id` must match the "section" column.
const SECTION_META = [
  { id: "beverages", label: "Beverages" },
  { id: "food", label: "Food" },
  { id: "desserts", label: "Desserts" },
  { id: "strawberry", label: "Strawberry" },
];

// A picture shown under a part's title.
const PART_ART = { strawberry: "/images/chente/strawberries.png" };

// The tortoise and hare shown in the highlighted boxes.
const SPECIAL_ART = "/images/chente/tortoise-hare.png";

const isSpecial = (label) =>
  /^(chente'?s?\s+)?specials?$/i.test(label.trim());

// Popular picks carousel limit.
const MAX_POPULAR = 6;

// Placeholder emoji for dishes without photos.
const EMOJI = {
  beverages: "☕",
  food: "🍽️",
  desserts: "🍰",
  strawberry: "🍓",
};

const emojiFor = (section) => EMOJI[section] || "🍽️";

// Small notes that aren't dishes.
const CATEGORY_NOTES = {
  coffee:
    "Where a coffee has two prices, the first is hot and the second is iced. Almond or oat milk +60.",
};

const GROUP_NOTES = {
  Frappe: "Add a flavour +40: vanilla, hazelnut, caramel, irish or mocha.",
  Croissant: "Choose chopped or whole.",
  "Manual Brew": "Hot or iced.",
};

// Colour worlds.
const COLOUR_WORLDS = true;

const NEUTRAL = {
  bg: "#fffffd",
  fg: "#456242",
  gold: "#6f9b65",
};

const MOMENTS = {
  bg: "#d0e2f3",
  fg: "#456242",
  gold: "#526847",
};

const COLOUR_RING = ["mist", "sky", "aqua", "mint", "lime", "paper"];

const CATEGORY_THEMES = {
  "strawberry/strawberry-specials": "berry",
};

const slug = (s) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// ---- saved copy on the phone ----

const MENU_CACHE = "chente-menu-v1";
const SPECIAL_CACHE = "chente-special-v1";
const REVIEWS_CACHE = "chente-reviews-v1";

const readCache = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeCache = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked.
  }
};

const MENU_COLUMNS =
  "id, section, category, grp, name, description, story, price, price_text, jain, spicy, premium, available, popular, image, pop_theme, new_arrival, video";

const LOAD_TIMEOUT_MS = 12000;

// Rows from menu_items -> section > category > group > items.
function buildSections(rows) {
  const result = SECTION_META.map((meta) => {
    const categories = [];

    rows
      .filter((r) => (r.section || "food") === meta.id)
      .forEach((r) => {
        let cat = categories.find((c) => c.label === r.category);

        if (!cat) {
          cat = {
            id: slug(r.category),
            label: r.category,
            note: CATEGORY_NOTES[slug(r.category)],
            groups: [],
          };

          categories.push(cat);
        }

        const groupName = r.grp || null;

        let group = cat.groups.find((g) => g.name === groupName);

        if (!group) {
          group = {
            name: groupName,
            note: groupName
              ? GROUP_NOTES[groupName]
              : undefined,
            items: [],
          };

          cat.groups.push(group);
        }

        group.items.push({
          id: r.id,
          name: r.name,
          price: r.price == null ? null : Number(r.price),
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
          isNew: !!r.new_arrival,
          video: r.video || "",
          story: r.story || "",
        });
      });

    categories.forEach((cat) => {
      const items = cat.groups.flatMap((g) => g.items);

      const first =
        items.find((i) => i.popular && i.image) ||
        items.find((i) => i.image);

      cat.img = first ? first.image : "";
    });

    return {
      ...meta,
      categories,
    };
  }).filter((s) => s.categories.length);

  let n = 0;

  result.forEach((s) =>
    s.categories.forEach((c) => {
      c.theme =
        CATEGORY_THEMES[`${s.id}/${c.id}`] ||
        CATEGORY_THEMES[c.id] ||
        COLOUR_RING[n % COLOUR_RING.length];

      n++;

      c.groups.forEach((g) =>
        g.items.forEach((i) => {
          i.world = c.theme;
          i.catLabel = c.label;
        })
      );
    })
  );

  return result;
}

// Price display.
const priceLabel = (item) =>
  item.priceText ? `${item.priceText}` : item.price == null ? "" : rupee(item.price);

// ---- Popular card ----

function PopularCard({ card, hidden, index, onOpen }) {
  const { item, stats } = card;

  return (
    <div
      className="popular-card"
      style={{
        "--card-bg": card.bg,
        "--card-fg": card.fg,
        "--i": index,
      }}
      aria-hidden={hidden || undefined}
      onClick={() => onOpen && onOpen(item)}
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
        <span
          className="popular-card-rating"
          aria-label={`Rated ${stats.avg} out of 5`}
        >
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
        <div className="popular-card-emoji" aria-hidden="true">
          {emojiFor(item.section)}
        </div>
      )}

      <strong>{item.name}</strong>

      <div className="popular-card-row">
        {item.available ? (
          <span className="popular-card-price">
            {priceLabel(item)}
          </span>
        ) : (
          <span className="popular-card-sold">
            Sold out
          </span>
        )}
      </div>
    </div>
  );
}

// ---- Popular carousel ----

function PopularStrip({ cards, onOpen }) {
  const trackRef = useRef(null);
  const paused = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    const el = trackRef.current;

    if (!el) return;

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let raf;
    let last = performance.now();
    let pos = el.scrollLeft;

    const SPEED = 0.03;

    const tick = (now) => {
      const dt = now - last;
      last = now;

      if (paused.current || reduce) {
        pos = el.scrollLeft;
      } else {
        pos += dt * SPEED;

        const half = el.scrollWidth / 2;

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

    timer.current = setTimeout(() => {
      paused.current = false;
    }, ms);
  };

  const repeat = Math.max(1, Math.ceil(4 / cards.length));

  const base = Array.from({ length: repeat }).flatMap(
    () => cards
  );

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
            <PopularCard
              key={`${card.key}-${copy}-${i}`}
              card={card}
              index={i}
              hidden={copy === 1 || i >= cards.length}
              onOpen={onOpen}
            />
          ))
        )}
      </div>
    </section>
  );
}

// ---- Hero section ----

function Hero({ special }) {
  const on =
    special &&
    special.active &&
    (special.title || special.details);

  return (
    <section className="hero">
      <div className="hero-text">
        {on ? (
          <>
            <p className="hero-kicker">Today's special</p>

            {special.title && (
              <h2 className="hero-title">
                {special.title}
              </h2>
            )}

            {special.details && (
              <p className="hero-details">
                {special.details}
              </p>
            )}

            {special.price != null && (
              <span className="hero-price">
                {rupee(special.price)}
              </span>
            )}
          </>
        ) : (
          <>
            <p className="hero-kicker">
              Welcome to Chente
            </p>

            <h2 className="hero-title">
              Sweet, savoury &amp; slow.
            </h2>

            <p className="hero-details">
              Scroll through, search, or tap any dish to read its story.
            </p>
          </>
        )}
      </div>

      <img
        className="hero-badge"
        src="/images/chente/badge.png"
        alt=""
        draggable="false"
      />
    </section>
  );
}

// ---- Dish details bottom sheet ----

function DishSheet({ item, stats, onClose }) {
  const t =
    THEMES[item.world] || THEMES[THEME_KEYS[0]];

  useEffect(() => {
    const onKey = (e) =>
      e.key === "Escape" && onClose();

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
        style={{
          "--sheet-bg": t.bg,
          "--sheet-fg": t.fg,
          "--sheet-gold": t.gold,
        }}
      >
        <div className="sheet-grab" />

        <button
          type="button"
          className="sheet-x"
          onClick={onClose}
          aria-label="Close"
        >
          ×
        </button>

        <div className="sheet-pic">
          {item.image ? (
            <img
              src={item.image}
              alt=""
              decoding="async"
            />
          ) : (
            <div className="sheet-emoji" aria-hidden="true">
              {emojiFor(item.section)}
            </div>
          )}
        </div>

        {item.chef && (
          <p className="sheet-pick">
            ★ Chef's Choice
          </p>
        )}

        <h3 className="sheet-title">
          {item.name}
        </h3>

        <div className="sheet-meta">
          <span className="sheet-price">
            {priceLabel(item)}
          </span>

          {item.catLabel && (
            <span className="sheet-cat">
              {item.catLabel}
            </span>
          )}
        </div>

        {item.story && (
          <p className="sheet-text">
            {item.story}
          </p>
        )}

        {item.desc && (
          <p className={item.story ? "sheet-sub" : "sheet-text"}>
            {item.desc}
          </p>
        )}

        {!item.available && (
          <p className="sheet-sold">
            Sold out right now
          </p>
        )}

        <DishReviews
          key={item.name}
          item={item}
          stats={stats}
        />
      </div>
    </div>
  );
}

// ---- Guest reviews ----

const CAFE_REVIEW_NAME = "Chente (the café)";

const GOOGLE_REVIEWS_URL =
  "https://www.google.com/search?q=Chente+Surat&si=AE1YtOqiKPb2pdLXAi8quZ9vbH4aVq_aX8-3H9iFBLpRNK95c09hMhzZaTLg0VNt2DIsKOYA8VscM2txRYh00X83c6D5_ldTBGm-wNsfVSITK3MW7feBhPRXecTabWBcUIscSa1ZRPgH";

function GuestReviews({ reviews, onOpenDish }) {
  // Initially show only two reviews.
  const [showAll, setShowAll] = useState(false);

  const allCards = reviews
    .filter((r) => r.comment && r.comment.trim())
    .map((r, i) => ({
      key: `${r.dish_name}-${r.created_at}-${i}`,
      rating: r.rating,
      text: r.comment,
      by: r.name || "A Chente guest",
      dish:
        r.dish_name === CAFE_REVIEW_NAME
          ? ""
          : r.dish_name,
    }));

  // Show two reviews initially, or all when expanded.
  const visibleCards = showAll
    ? allCards
    : allCards.slice(0, 2);

  const count = reviews.length;

  const avg = count
    ? (
        reviews.reduce(
          (sum, r) => sum + r.rating,
          0
        ) / count
      ).toFixed(1)
    : null;

  return (
    <section
      className="guest-reviews"
      aria-labelledby="guest-reviews-title"
    >
      <h2
        id="guest-reviews-title"
        className="gr-title"
      >
        Reviews
      </h2>

      <p className="gr-sub">
        {allCards.length
          ? "Kind words from our guests"
          : "Be the first to tell us about your visit"}
      </p>

      {avg && (
        <p className="gr-summary">
          <StarRow value={avg} />

          <strong>{avg}</strong>

          <span>
            from {count}{" "}
            {count === 1 ? "rating" : "ratings"} on this menu
          </span>
        </p>
      )}

      {visibleCards.length > 0 && (
        <ul className="gr-list">
          {visibleCards.map((c) => (
            <li className="gr-card" key={c.key}>
              <StarRow value={c.rating} />

              <p className="gr-text">
                {c.text}
              </p>

              <p className="gr-by">
                {c.by}

                {c.dish && (
                  <>
                    {" · "}

                    <button
                      type="button"
                      className="gr-dish"
                      onClick={() => onOpenDish(c.dish)}
                    >
                      {c.dish}
                    </button>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}

      {/* Show all / Show less button */}
      {allCards.length > 2 && (
        <button
          type="button"
          className="gr-toggle"
          onClick={() =>
            setShowAll((prev) => !prev)
          }
          aria-expanded={showAll}
        >
          {showAll
            ? "Show less ↑"
            : `Show all ${allCards.length} reviews ↓`}
        </button>
      )}

      <DishReviews
        item={{ name: CAFE_REVIEW_NAME }}
        formOnly
        label="Rate your visit"
      />

      <p className="gr-actions">
<a
  className="gr-google"
  href={GOOGLE_REVIEWS_URL}
  target="_blank"
  rel="noopener noreferrer"
  onClick={() => {
    trackEvent("google_reviews_click", {
      source: "menu_reviews",
    });
  }}
>
  Read our reviews on Google
</a>
      </p>
    </section>
  );
}

// ---- Website credit ----

function Credit() {
  return (
    <section
      className="menu-credit"
      aria-label="Website credits and contact information"
    >
      <img
        className="credit-logo"
        src="/images/bazaar/bazaar-mark.png"
        alt="Bazaar Branding"
        loading="lazy"
      />

      <p className="credit-tagline">
        Every Dish Has A Story.
      </p>

      <p className="credit-description">
        Built by <strong>Bazaar Branding Team</strong>

        <span className="credit-expert">
          (Tech: Stuti Gupta)
        </span>
      </p>

      <div
        className="credit-divider"
        aria-hidden="true"
      />

      <div className="credit-contact">
        <strong>Get in touch</strong>

        <a href="tel:9630903282">
          9630903282
        </a>

        <a href="mailto:bazaarbranding471201@gmail.com">
          bazaarbranding471201@gmail.com
        </a>
      </div>

      <p className="credit-made-with-care">
        Made with <span aria-label="love">♥</span>
      </p>
    </section>
  );
}

// ---- New Arrival, in the style of Instagram reels: tall cards, a short looping video (or a photo), big captions ----

const MAX_NEW = 8;

// The video plays only while it is on screen (saves data and battery). With Data Saver on it stays a still picture.
function ReelMedia({ item }) {
  const ref = useRef(null);
  const saveData = typeof navigator !== "undefined" && navigator.connection && navigator.connection.saveData;

  useEffect(() => {
    const el = ref.current;
    if (!el || saveData) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (en.isIntersecting) el.play().catch(() => {});
          else el.pause();
        }),
      { threshold: 0.6 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [item.video, saveData]);

  if (item.video) {
    return (
      <video
        ref={ref}
        className="reel-media"
        src={item.video}
        poster={item.image || undefined}
        muted
        loop
        playsInline
        preload="none"
        disablePictureInPicture
      />
    );
  }

  if (item.image) {
    return <img className="reel-media" src={item.image} alt="" loading="lazy" decoding="async" />;
  }

  return <span className="reel-emoji" aria-hidden="true">{emojiFor(item.section)}</span>;
}

function NewArrivals({ items, onOpen }) {
  if (!items.length) return null;

  return (
    <section className="na" aria-label="New arrivals">
      <h2 className="na-title" aria-label="New Arrival">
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
      <i className="na-spark na-spark-2" aria-hidden="true">✦</i>

      <ul className="na-list">
        {items.map((item) => {
          const t = THEMES[item.theme] || THEMES[item.world] || THEMES[THEME_KEYS[0]];
          const price = priceLabel(item);

          return (
            <li key={item.id} className="reel-wrap">
              <button
                type="button"
                className="reel"
                style={{ "--reel-bg": t.bg, "--reel-fg": t.fg }}
                onClick={() => onOpen(item)}
                aria-label={item.name + ": open details"}
              >
                <ReelMedia item={item} />
                <span className="reel-shade" aria-hidden="true" />
                <span className="reel-badge">New</span>
                {item.video && <span className="reel-play" aria-hidden="true">▶</span>}
                <span className="reel-caption">
                  <strong className="reel-name">{item.name}</strong>
                  {price && <span className="reel-price">{price}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {items.length > 1 && <p className="na-hint" aria-hidden="true">Swipe for more →</p>}
    </section>
  );
}
// ---- Individual dish ----

function Dish({ item, where, stats, onOpen }) {
  return (
    <li
      className={`dish reveal ${
        item.available ? "" : "dish-soldout"
      }`}
    >
      <div className="dish-main">
        {item.chef && (
          <p className="dish-pick">
            ★ Chef's Choice
          </p>
        )}

        <div className="dish-line">
          <span className="dish-name">
            {item.name}

            {item.jain && (
              <span className="tag" title="Available in Jain">
                J
              </span>
            )}

            {item.spicy && (
              <span className="tag" title="Spicy">
                S
              </span>
            )}
          </span>

          {stats && (
            <span
              className="dish-rating"
              aria-label={`Rated ${stats.avg} out of 5`}
            >
              <span aria-hidden="true">★</span>{" "}
              {stats.avg}
            </span>
          )}

          <span
            className="dish-dots"
            aria-hidden="true"
          />

          <span className="dish-price">
            {priceLabel(item)}
          </span>
        </div>

        {item.desc && (
          <p className="dish-desc">
            {item.desc}
          </p>
        )}

        {!item.available && (
          <p className="dish-sold">
            Sold out
          </p>
        )}

        {where && (
          <p className="dish-where">
            {where}
          </p>
        )}
      </div>

      <button
        type="button"
        className="dish-hit"
        onClick={() => onOpen(item)}
        aria-label={`${item.name}: open details`}
      />
    </li>
  );
}

// ============================================================
// MAIN MENU COMPONENT
// ============================================================

// ---- Search: dish names, descriptions AND category / group / section names ----
// (guests often don't know the dish names, but they know they want "coffee", "pizza" or "dessert")

// Words guests use that the menu calls something else. Add more here whenever the café hears one.
const SEARCH_ALIASES = {
  drink: "beverages",
  drinks: "beverages",
  beverage: "beverages",
  sweet: "desserts",
  sweets: "desserts",
  dessert: "desserts",
  snack: "bites",
  snacks: "bites",
  starter: "bites",
  starters: "bites",
};

// "cookies" also finds "cookie", "sandwiches" also finds "sandwich", and so on
const wordForms = (w) => {
  const forms = new Set([w]);
  if (SEARCH_ALIASES[w]) forms.add(SEARCH_ALIASES[w]);
  if (w.length > 3 && w.endsWith("ies")) forms.add(w.slice(0, -3) + "y");
  if (w.length > 3 && w.endsWith("es")) forms.add(w.slice(0, -2));
  if (w.length > 3 && w.endsWith("s")) forms.add(w.slice(0, -1));
  return [...forms];
};

function searchMenu(everything, q) {
  const words = q.split(/\s+/).filter(Boolean);
  const strict = []; // dishes where EVERY word typed was found
  const loose = [];  // dishes where at least one word was found (used only if nothing matches every word)

  everything.forEach((entry) => {
    const { item, where } = entry;
    const name = item.name.toLowerCase();
    const place = (where + " " + (item.catLabel || "") + " " + (item.groupName || "")).toLowerCase();
    const extra = [
      item.desc,
      item.jain ? "jain" : "",
      item.spicy ? "spicy" : "",
      item.chef ? "chef recommendation chef's choice" : "",
      item.isNew ? "new arrival" : "",
      item.popular ? "popular" : "",
    ]
      .join(" ")
      .toLowerCase();

    let score = 0;
    let found = 0;
    for (const w of words) {
      const forms = wordForms(w);
      const inName = forms.some((f) => name.includes(f));
      const inPlace = forms.some((f) => place.includes(f));
      const inExtra = forms.some((f) => extra.includes(f));
      if (!inName && !inPlace && !inExtra) continue;
      found++;
      // best first: name starts with it, then name contains it, then category / section, then description
      score += inName ? (forms.some((f) => name.startsWith(f)) ? 0 : 1) : inPlace ? 2 : 3;
    }
    if (found === 0) return;
    const row = { entry, score, found, order: strict.length + loose.length };
    (found === words.length ? strict : loose).push(row);
  });

  // "iced coffee" finds no dish with both words, so it falls back to dishes with either word (coffee first)
  const list = strict.length ? strict : loose;
  return list
    .sort((a, b) => b.found - a.found || a.score - b.score || a.order - b.order)
    .map((r) => r.entry);
}

export default function Menu() {
  const [rows, setRows] = useState(
    () => readCache(MENU_CACHE) || []
  );

  const [loading, setLoading] = useState(
    () => !(readCache(MENU_CACHE) || []).length
  );

  const [loadError, setLoadError] = useState(false);
  const [stale, setStale] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [search, setSearch] = useState("");
  // ---- Track menu searches ----

useEffect(() => {
  const query = search.trim();

  if (query.length < 2) return;

  const timer = setTimeout(() => {
    trackEvent("menu_search", {
      search_term: query,
    });
  }, 800);

  return () => clearTimeout(timer);
}, [search]);

  const [special, setSpecial] = useState(
    () => readCache(SPECIAL_CACHE)
  );

  const [sheetItem, setSheetItem] = useState(null);

  const [reviews, setReviews] = useState(
    () => readCache(REVIEWS_CACHE) || []
  );

const openSheet = useCallback((item) => {
  trackEvent("dish_view", {
    dish_name: item.name,
    section: item.section || "",
    category: item.catLabel || "",
    price: item.price ?? null,
  });

  setSheetItem(item);
}, []);

  const closeSheet = useCallback(
    () => setSheetItem(null),
    []
  );

  const [active, setActive] = useState({
    part: "",
    cat: "",
  });

  const [inMoments, setInMoments] = useState(false);
  const [neutral, setNeutral] = useState(true);
  const [navH, setNavH] = useState(120);

  const navRef = useRef(null);
  const tabsRef = useRef(null);

  // ---- Load the menu ----

  useEffect(() => {
    const hasSaved =
      (readCache(MENU_CACHE) || []).length > 0;

    const ctrl = new AbortController();

    const timer = setTimeout(
      () => ctrl.abort(),
      LOAD_TIMEOUT_MS
    );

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
          if (hasSaved) {
            setStale(true);
          } else {
            setLoadError(true);
          }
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

  // ---- Today's special ----

  useEffect(() => {
    supabase
      .from("todays_special")
      .select("active, title, details, price")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) return;

        setSpecial(data || null);

        writeCache(
          SPECIAL_CACHE,
          data || null
        );
      });
  }, []);

  // ---- Approved reviews ----

  useEffect(() => {
    supabase
      .from("dish_reviews")
      .select("dish_name, rating, name, comment, created_at")
      .eq("approved", true)
      .order("created_at", { ascending: false })
      .limit(2000)
      .then(({ data }) => {
        if (!data) return;

        setReviews(data);
        writeCache(REVIEWS_CACHE, data);
      });
  }, []);

  // ---- Build sections ----

  const sections = useMemo(
    () => buildSections(rows),
    [rows]
  );

  // ---- Review statistics ----

  const reviewStats = useMemo(() => {
    const map = {};

    reviews.forEach((r) => {
      if (!map[r.dish_name]) {
        map[r.dish_name] = {
          sum: 0,
          count: 0,
          list: [],
        };
      }

      map[r.dish_name].sum += r.rating;
      map[r.dish_name].count += 1;
      map[r.dish_name].list.push(r);
    });

    Object.values(map).forEach((m) => {
      m.avg = (m.sum / m.count).toFixed(1);
    });

    return map;
  }, [reviews]);

  // ---- Search across the whole menu ----

  const everything = useMemo(
    () =>
      sections.flatMap((s) =>
        s.categories.flatMap((c) =>
          c.groups.flatMap((g) =>
            g.items.map((item) => ({
              item,
              where: `${s.label} · ${g.name || c.label}`,
            }))
          )
        )
      ),
    [sections]
  );

  const q = search.trim().toLowerCase();

  const results = q ? searchMenu(everything, q) : [];

  // ---- Popular picks ----

  const popularCards = everything
    .map((e) => e.item)
    .filter((i) => i.popular)
    .sort(
      (a, b) =>
        Number(!!b.image) - Number(!!a.image)
    )
    .slice(0, MAX_POPULAR)
    .map((item, i) => {
      const theme =
        THEMES[item.theme] ||
        THEMES[THEME_KEYS[i % THEME_KEYS.length]];

      return {
        key: item.id,
        item,
        img: item.image,
        bg: theme.bg,
        fg: theme.fg,
        stats: reviewStats[item.name],
      };
    });

  // ---- Scroll reveal animations ----

  useEffect(() => {
    const items = Array.from(
      document.querySelectorAll(".reveal:not(.in)")
    );

    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (
      reduce ||
      !("IntersectionObserver" in window)
    ) {
      items.forEach((el) =>
        el.classList.add("in")
      );

      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        let k = 0;

        entries.forEach((en) => {
          if (!en.isIntersecting) return;

          en.target.style.setProperty(
            "--rd",
            `${Math.min(k++, 7) * 50}ms`
          );

          en.target.classList.add("in");
          io.unobserve(en.target);
        });
      },
      {
        rootMargin: "0px 0px -6% 0px",
        threshold: 0.1,
      }
    );

    items.forEach((el) => io.observe(el));

    return () => io.disconnect();
  }, [sections, q, results.length]);

  // ---- Jumping around the page ----

  const goTo = (id) => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    document.getElementById(id)?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "start",
    });
  };

  // ---- Measure sticky navigation ----

  useEffect(() => {
    const measure = () => {
      if (navRef.current) {
        setNavH(navRef.current.offsetHeight);
      }
    };

    measure();

    window.addEventListener("resize", measure);

    return () =>
      window.removeEventListener("resize", measure);
  }, [sections.length, q]);

  // ---- Scroll spy ----

  useEffect(() => {
    if (q || !sections.length) return;

    let ticking = false;

    const update = () => {
      ticking = false;

      const marks = Array.from(
        document.querySelectorAll("[data-spy]")
      ).filter(
        (el) => el.getClientRects().length > 0
      );

      if (!marks.length) return;

      const line = navH + 24;
      const TRIGGER = 0.6;

      const lineFor = () =>
        Math.max(
          line + 40,
          window.innerHeight * TRIGGER
        );

      let current = marks[0];

      for (const el of marks) {
        if (
          el.getBoundingClientRect().top <=
          lineFor(el)
        ) {
          current = el;
        } else {
          break;
        }
      }

      if (
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4
      ) {
        current = marks[marks.length - 1];
      }

      setNeutral(
        marks[0].getBoundingClientRect().top >
          lineFor(marks[0])
      );

      const isMoments =
        current.dataset.part === "moments";

      setInMoments(isMoments);

      if (!isMoments) {
        const next = {
          part: current.dataset.part,
          cat: current.dataset.cat,
        };

        setActive((prev) =>
          prev.part === next.part &&
          prev.cat === next.cat
            ? prev
            : next
        );
      }
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    update();

    window.addEventListener(
      "scroll",
      onScroll,
      { passive: true }
    );

    return () =>
      window.removeEventListener(
        "scroll",
        onScroll
      );
  }, [sections, navH, q]);

  const activePart =
    sections.find(
      (s) => s.id === active.part
    ) ?? sections[0];

  const activeCat =
    active.cat ||
    activePart?.categories[0]?.id;

  // ---- Change page colours ----

  const activeTheme =
    THEMES[
      activePart?.categories.find(
        (c) => c.id === activeCat
      )?.theme
    ];

  useEffect(() => {
    const t =
      !COLOUR_WORLDS || q || neutral
        ? NEUTRAL
        : inMoments
          ? MOMENTS
          : activeTheme || NEUTRAL;

    const style = document.documentElement.style;

    style.setProperty("--page-bg", t.bg);
    style.setProperty("--page-fg", t.fg);
    style.setProperty(
      "--page-gold",
      t.gold || NEUTRAL.gold
    );
  }, [q, neutral, inMoments, activeTheme]);

  useEffect(
    () => () => {
      const style =
        document.documentElement.style;

      [
        "--page-bg",
        "--page-fg",
        "--page-gold",
      ].forEach((k) =>
        style.removeProperty(k)
      );
    },
    []
  );

  // ---- Keep active tab centred ----

  useEffect(() => {
    const box = tabsRef.current;

    const tab = box?.querySelector(
      '[aria-current="true"]'
    );

    if (box && tab) {
      box.scrollTo({
        left:
          tab.offsetLeft -
          box.clientWidth / 2 +
          tab.clientWidth / 2,
        behavior: "smooth",
      });
    }
  }, [activeCat, activePart?.id]);

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div
      className="menu-page"
      style={{
        "--nav-h": `${navH}px`,
      }}
    >
      <header className="header">
        <img
          src={LOGO}
          alt="Chente"
          className="header-logo-img"
        />
      </header>

      {/* Search */}
      <div className="search-bar">
        <svg
          className="search-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>

        <input
          placeholder="Search dishes or categories"
          aria-label="Search the menu"
          enterKeyHint="search"
          value={search}
          onChange={(e) =>
            setSearch(e.target.value)
          }
        />

        {search && (
          <button
            type="button"
            className="search-clear"
            onClick={() => setSearch("")}
            aria-label="Clear search"
          >
            ×
          </button>
        )}
      </div>

      {/* GST notice */}
      <p className="gst-note" role="note">
        All prices are exclusive of applicable GST
      </p>

      {loading && (
        <p className="loading">
          Loading menu...
        </p>
      )}

      {loadError && (
        <div className="error menu-retry">
          <p>
            Couldn't load the menu. Please check your connection.
          </p>

          <button
            type="button"
            className="btn-secondary"
            onClick={retry}
          >
            Try again
          </button>
        </div>
      )}

      {stale && !loadError && (
        <p className="menu-offline">
          Showing the last saved menu. It will refresh when your connection is back.
        </p>
      )}

      {!q && !loading && !loadError && (
        <Hero special={special} />
      )}

      {!q && (
        <NewArrivals
          items={everything.map((e) => e.item).filter((i) => i.isNew && i.available).slice(0, MAX_NEW)}
          onOpen={openSheet}
        />
      )}

      {!q && popularCards.length > 0 && (
        <PopularStrip
          cards={popularCards}
          onOpen={openSheet}
        />
      )}

      {activePart && (
        <>
          {/* Sticky navigation */}
          {!q && (
            <nav
              className="menu-nav"
              ref={navRef}
            >
              <div className="menu-switch">
                {sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={
                      s.id === activePart.id
                    }
onClick={() => {
  trackEvent("section_click", {
    section_name: s.label,
  });

  goTo(`part-${s.id}`);
}}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div
                className="menu-tabs"
                ref={tabsRef}
              >
                {activePart.categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="menu-tab"
                    aria-current={
                      c.id === activeCat
                        ? "true"
                        : undefined
                    }
onClick={() => {
  trackEvent("category_click", {
    section_name: activePart.label,
    category_name: c.label,
  });

  goTo(`cat-${activePart.id}-${c.id}`);
}}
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
                  {results.map(
                    ({ item, where }) => (
                      <Dish
                        key={item.id}
                        item={item}
                        where={where}
                        stats={reviewStats[item.name]}
                        onOpen={openSheet}
                      />
                    )
                  )}
                </ul>
              ) : (
                <p className="menu-empty">
                  Nothing matches “{search}”. Try a category, like coffee, pizza or desserts.
                </p>
              )
            ) : (
              sections.map((s) => (
                <div
                  className="menu-part"
                  key={s.id}
                >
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
                      <span>
                        <i className="tag">J</i>
                        Available in Jain
                      </span>

                      <span>
                        <i className="tag">S</i>
                        Spicy
                      </span>
                    </div>
                  )}

                  {PART_ART[s.id] && (
                    <img
                      className="part-art"
                      src={PART_ART[s.id]}
                      alt=""
                      loading="lazy"
                    />
                  )}

                  {s.categories.map((c) => {
                    const special =
                      isSpecial(c.label);

                    return (
                      <section
                        className={`menu-cat${
                          special
                            ? " menu-cat-special"
                            : ""
                        }`}
                        id={`cat-${s.id}-${c.id}`}
                        key={c.id}
                        data-spy
                        data-part={s.id}
                        data-cat={c.id}
                      >
                        <div className="menu-cat-head">
                          <h2 className="menu-cat-title reveal">
                            {c.label}
                          </h2>

                          {special ? (
                            <img
                              className="special-art reveal"
                              src={SPECIAL_ART}
                              alt=""
                              loading="lazy"
                              onError={(e) =>
                                (e.currentTarget.style.display =
                                  "none")
                              }
                            />
                          ) : (
                            c.img && (
                              <div
                                className="menu-cat-img reveal"
                                aria-hidden="true"
                              >
                                <img
                                  src={c.img}
                                  alt=""
                                  loading="lazy"
                                  onError={(e) =>
                                    (e.currentTarget.parentNode.style.display =
                                      "none")
                                  }
                                />
                              </div>
                            )
                          )}
                        </div>

                        {c.note && (
                          <p className="menu-note">
                            {c.note}
                          </p>
                        )}

                        {c.groups.map((g, gi) => (
                          <div
                            className="menu-group"
                            key={gi}
                          >
                            {g.name &&
                              g.name.toLowerCase() !==
                                c.label.toLowerCase() && (
                                <h3 className="menu-group-title reveal">
                                  {g.name}
                                </h3>
                              )}

                            {g.note && (
                              <p className="menu-group-note">
                                {g.note}
                              </p>
                            )}

                            <ul className="dish-list">
                              {g.items.map((item) => (
                                <Dish
                                  key={item.id}
                                  item={item}
                                  stats={
                                    reviewStats[item.name]
                                  }
                                  onOpen={openSheet}
                                />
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

      {/* Moments gallery */}
      {!q && <Gallery />}

      {/* Guest reviews */}
      {!q && (
        <GuestReviews
          reviews={reviews}
          onOpenDish={(name) => {
            const hit = everything.find(
              (e) => e.item.name === name
            );

            if (hit) openSheet(hit.item);
          }}
        />
      )}

      {/* Website credits */}
      {!q && <Credit />}

      {/* Footer */}
      {!q && activePart && (
        <footer className="menu-foot">
          <img
            src="/images/chente/race-strip.png"
            alt=""
            loading="lazy"
          />

          <p>
            All prices are exclusive of applicable GST.
          </p>
        </footer>
      )}

      {/* Dish details */}
      {sheetItem && (
        <DishSheet
          item={sheetItem}
          stats={reviewStats[sheetItem.name]}
          onClose={closeSheet}
        />
      )}
    </div>
  );
}
