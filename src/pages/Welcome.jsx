import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../supabase.js";
import LOGO from "../logo.js";

// Built-in list: used until the dishes arrive from the admin page, and if they can't be loaded at all.
// The real list is edited in /admin > "Welcome page dishes".
const DEFAULT_FOODS = [
  { name: "Avocado Toast", emoji: "🥑", bg: "#b7d59e", fg: "#456242", img: "/images/avocado-toast.png", desc: "Toasted bread piled with creamy avocado. A slow, easy start to the day." },
  { name: "Alfredo Pasta", emoji: "🍝", bg: "#fffffd", fg: "#456242", img: "/images/pasta.png", desc: "Creamy pasta served with garlic bread, made for sharing and taking your time." },
  { name: "Matcha Latte", emoji: "🍵", bg: "#d5e8c6", fg: "#3b5a37", img: "/images/Matcha.png", desc: "Smooth, earthy matcha with milk, hot or iced." },
  { name: "Peri Peri Fries", emoji: "🍟", bg: "#d0e2f3", fg: "#456242", img: "/images/french-fries.png", desc: "Crisp, golden fries with a peri peri kick and a squeeze of lime." },
  { name: "Mango Smoothie Bowl", emoji: "🥭", bg: "#e7f5d1", fg: "#456242", img: "/images/IMG_1868.png", desc: "A cool, fruity bowl topped with berries and crunch." },
  { name: "Croissant Sandwich", emoji: "🥐", bg: "#e9f2f9", fg: "#456242", img: "/images/croisont.png", desc: "Fresh sandwich on a flaky croissant, served with a crisp salad." },
];

// A saved copy on the phone, so the wheel appears instantly on the next visit and works on a weak signal.
const CACHE = "chente-welcome-v1";
const readCache = () => {
  try {
    const list = JSON.parse(localStorage.getItem(CACHE));
    return Array.isArray(list) && list.length >= 3 ? list : null;
  } catch {
    return null;
  }
};
const writeCache = (list) => {
  try {
    localStorage.setItem(CACHE, JSON.stringify(list));
  } catch {
    /* storage blocked or full: fine */
  }
};

// A dish picture, or a round emoji placeholder if the photo is missing.
function WheelPic({ food }) {
  const [broken, setBroken] = useState(false);
  if (broken || !food.img) return <span className="welcome-emoji" aria-hidden="true">{food.emoji}</span>;
  return <img src={food.img} alt={food.name} decoding="async" draggable="false" onError={() => setBroken(true)} />;
}

const INTERVAL = 1800; // ms between slides

export default function Welcome() {
  const menuLink = "/";
  const navigate = useNavigate();

  const [foods, setFoods] = useState(() => readCache() || DEFAULT_FOODS);
  const n = foods.length;
  const step = 360 / n;

  // `tick` keeps increasing so the wheel always spins forward (no rewind at the end)
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false); // true while the "View menu" animation plays
  const [origin, setOrigin] = useState({ x: "50%", y: "90%" });
  const active = tick % n;

  // The dish name never breaks inside a word: if its longest word is wider than the column,
  // the text shrinks a little until every word fits (the CSS only allows line breaks between words).
  const titleRef = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = titleRef.current;
      if (!el) return;
      el.style.fontSize = ""; // start from the size set in the CSS
      let size = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 1 && size > 16) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    window.addEventListener("resize", fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    return () => window.removeEventListener("resize", fit);
  }, [tick % foods.length, foods]);

  // the dishes come from the admin page (table: welcome_items); fewer than 3 = keep the built-in list
  useEffect(() => {
    supabase
      .from("welcome_items")
      .select("name, description, image, bg, fg")
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .then(({ data, error }) => {
        if (error || !data) return; // no signal or table missing: keep what we have
        if (data.length < 3) return;
        const list = data.map((d) => ({
          name: d.name,
          emoji: "🍽️",
          bg: d.bg,
          fg: d.fg,
          img: d.image,
          desc: d.description || "",
        }));
        setFoods(list);
        writeCache(list);
      });
  }, []);

  // load every wheel photo at once, so none pops in while the wheel is turning
  useEffect(() => {
    foods.forEach((f) => {
      if (!f.img) return;
      const im = new Image();
      im.src = f.img;
      im.decode?.().catch(() => {});
    });
  }, [foods]);

  useEffect(() => {
    if (paused || leaving) return;
    const id = setInterval(() => setTick((t) => t + 1), INTERVAL);
    return () => clearInterval(id);
  }, [paused, leaving]);

  // Tapping an item brings it to the center (spinning forward)
  const goTo = (i) => setTick((t) => t + ((i - (t % n) + n) % n));

  // "View menu": the wheel flies away, the text slides out, and a cream circle grows from the
  // button until it fills the screen; then we open the menu, which fades in on the same cream.
  const openMenu = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let "open in new tab" work
    e.preventDefault();
    if (leaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      navigate(menuLink);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    setOrigin({ x: `${r.left + r.width / 2}px`, y: `${r.top + r.height / 2}px` });
    setLeaving(true);
    setTimeout(() => navigate(menuLink), 900);
  };

  // Item i sits at angle i*step. We want the active one at 180deg (left side of the wheel).
  const rot = 180 - tick * step;
  const current = foods[active] || foods[0];

  return (
    <div
      className={`welcome${leaving ? " is-leaving" : ""}`}
      style={{ "--bg": current.bg, "--fg": current.fg }}
    >
      <header className="welcome-header">
        <img src={LOGO} alt="Chente" className="welcome-logo-img" />
      </header>

      <div
        className="welcome-stage"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {/* Name + description of the item that is currently in the center */}
        <div className="welcome-info" aria-live="polite">
          <h2 key={`t-${active}`} ref={titleRef} className="welcome-info-title">{current.name}</h2>
          <p key={`d-${active}`} className="welcome-info-desc">{current.desc}</p>
        </div>

        <img
          className="welcome-scene"
          src="/images/chente/tortoise-hare-scene.webp"
          alt=""
          draggable="false"
        />

        <div className="welcome-wrap">
          <div className="welcome-wheel">
            <div className="welcome-ring" />
            <div className="welcome-orbit" style={{ "--rot": `${rot}deg` }}>
              {foods.map((f, i) => (
                <div key={`${i}-${f.name}`} className="welcome-slot" style={{ "--a": `${i * step}deg` }}>
                  <button
                    type="button"
                    className={`welcome-food ${i === active ? "is-active" : ""}`}
                    onClick={() => goTo(i)}
                    aria-label={f.name}
                  >
                    <WheelPic food={f} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="welcome-cta">
        <Link to={menuLink} onClick={openMenu}>View menu</Link>
      </div>

      {leaving && <div className="welcome-wipe" style={{ "--ox": origin.x, "--oy": origin.y }} aria-hidden="true" />}
    </div>
  );
}
