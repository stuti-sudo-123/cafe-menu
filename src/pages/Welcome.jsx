import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import LOGO from "../logo.js";

const FOODS = [
  { name: "Avocado Toast", emoji: "🥑", bg: "#d6ebe6", fg: "#3d5e48", img: "/images/avocado-toast.png", desc: "Toasted bread piled with creamy avocado. A slow, easy start to the day." },
  { name: "Alfredo Pasta", emoji: "🍝", bg: "#d0e2f3", fg: "#456242", img: "/images/pasta.png", desc: "Creamy pasta served with garlic bread, made for sharing and taking your time." },
  { name: "Matcha Latte", emoji: "🍵", bg: "#d5e8c6", fg: "#3b5a37", img: "/images/Matcha.png", desc: "Smooth, earthy matcha with milk, hot or iced." },
  { name: "Peri Peri Fries", emoji: "🍟", bg: "#e7f5d1", fg: "#456242", img: "/images/french-fries.png", desc: "Crisp, golden fries with a peri peri kick and a squeeze of lime." },
  { name: "Mango Smoothie Bowl", emoji: "🥭", bg: "#fffffd", fg: "#456242", img: "/images/IMG_1868.png", desc: "A cool, fruity bowl topped with berries and crunch." },
  { name: "Savoury Croissant", emoji: "🥐", bg: "#e9f2f9", fg: "#456242", img: "/images/croisont.png", desc: "A flaky croissant filled and served with a fresh salad." },
];

// A dish picture, or a round emoji placeholder until the photo has been added.
function WheelPic({ food }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="welcome-emoji" aria-hidden="true">{food.emoji}</span>;
  return <img src={food.img} alt={food.name} onError={() => setBroken(true)} />;
}

const INTERVAL = 1800; // ms between slides

export default function Welcome() {
  const menuLink = "/";
  const navigate = useNavigate();

  const n = FOODS.length;
  const step = 360 / n;

  // `tick` keeps increasing so the wheel always spins forward (no rewind at the end)
  const [tick, setTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false); // true while the "View menu" animation plays
  const [origin, setOrigin] = useState({ x: "50%", y: "90%" });
  const active = tick % n;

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

  return (
    <div
      className={`welcome${leaving ? " is-leaving" : ""}`}
      style={{ "--bg": FOODS[active].bg, "--fg": FOODS[active].fg }}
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
          <h2 key={`t-${active}`} className="welcome-info-title">{FOODS[active].name}</h2>
          <p key={`d-${active}`} className="welcome-info-desc">{FOODS[active].desc}</p>
        </div>

        <div className="welcome-wrap">
          <div className="welcome-wheel">
            <div className="welcome-ring" />
            <div className="welcome-orbit" style={{ "--rot": `${rot}deg` }}>
              {FOODS.map((f, i) => (
                <div key={f.name} className="welcome-slot" style={{ "--a": `${i * step}deg` }}>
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
