import { useEffect, useMemo, useState } from "react";
import LOGO from "./logo.js";   // this file lives in src/, next to logo.js and Gallery.jsx

// ---------------------------------------------------------------------------------------------
// The "ticket": guests tap + on the dishes they like, answer the few questions a dish needs
// (hot or iced, Jain, spice level, "choose one"), see a running total, and show the ticket to
// their server. Nothing is sent anywhere: it only lives on the guest's phone.
// ---------------------------------------------------------------------------------------------

const SAVED_KEY = "chente-ticket-v2"; // new format, so old saved tickets are simply ignored
const TEMP = ["Hot", "Iced"];         // a price like "160 / 170" means hot / iced (see the note under Coffee)
const JAIN = ["Regular", "Jain"];
const SPICE = ["Mild", "Regular", "Extra Spicy"];

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// One price, or two when the dish has price text like "160 / 170"
export function priceOptions(item) {
  const nums = String(item.priceText || "")
    .split("/")
    .map((p) => Number(p.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 2) return nums.map((price, i) => ({ label: TEMP[i], price }));
  return [{ label: "", price: item.price }];
}

// "Choose rum or whiskey." / "Choose bread: croissant or country loaf." -> { title, options }
function parseChoose(desc) {
  const m = /choose\s+(?:([a-z ]+):\s*)?([^.]+)\./i.exec(desc || "");
  if (!m) return null;
  const options = m[2]
    .split(/,|\s+or\s+/i)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(cap);
  if (options.length < 2) return null;
  return { title: m[1] ? `Choose ${cap(m[1].trim())}` : "Choose One", options };
}

// The questions a dish needs answered before it goes on the ticket
export function questionsFor(item) {
  const qs = [];
  const opts = priceOptions(item);
  const wantsTemp =
    opts.length > 1 || /hot or iced/i.test(item.desc || "") || /manual brew/i.test(item.groupName || "");
  if (wantsTemp) {
    qs.push({
      id: "t",
      title: "Hot or Iced?",
      required: true,
      options: TEMP.map((label, i) => ({ label, price: (opts[i] || opts[0]).price })),
    });
  }
  const pick = parseChoose(item.desc);
  if (pick) qs.push({ id: "c", title: pick.title, required: true, options: pick.options.map((label) => ({ label })) });
  if (item.jain) qs.push({ id: "j", title: "Jain?", required: false, def: 0, options: JAIN.map((label) => ({ label })) });
  if (item.spicy) qs.push({ id: "s", title: "Spice Level", required: false, def: 1, options: SPICE.map((label) => ({ label })) });
  return qs;
}

export const hasChoices = (item) => questionsFor(item).length > 0;

const priceFor = (item, v) => {
  const t = questionsFor(item).find((q) => q.id === "t");
  if (t && v.t != null && t.options[v.t]) return t.options[v.t].price;
  return priceOptions(item)[0].price;
};

// "Iced · Jain": what the guest picked, without the boring defaults
function detailOf(item, v) {
  const parts = [];
  for (const q of questionsFor(item)) {
    const idx = v[q.id];
    const label = idx != null && q.options[idx] ? q.options[idx].label : "";
    if (!label) continue;
    if (q.id === "j" && idx === 0) continue;
    if (q.id === "s" && idx === 1) continue;
    parts.push(label);
  }
  return parts.join(" · ");
}

const sameChoices = (a, b) => ["t", "c", "j", "s"].every((k) => (a[k] ?? null) === (b[k] ?? null));

const readSaved = () => {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_KEY));
    return Array.isArray(list) ? list.filter((l) => l && l.id != null && l.qty > 0 && l.v && typeof l.v === "object") : [];
  } catch {
    return [];
  }
};
const writeSaved = (list) => {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: the ticket still works until the page is closed */
  }
};

// catalog: a Map of dish id -> dish (current prices and availability come from here)
export function useTicket(catalog) {
  const [saved, setSaved] = useState(readSaved); // [{ id, v: { t, c, j, s }, qty }]

  useEffect(() => writeSaved(saved), [saved]);

  // dishes that were removed from the menu or are sold out leave the ticket on their own
  useEffect(() => {
    if (!catalog.size) return;
    setSaved((s) => {
      const next = s.filter((l) => {
        const c = catalog.get(l.id);
        return c && c.available;
      });
      return next.length === s.length ? s : next;
    });
  }, [catalog]);

  const lines = useMemo(
    () =>
      saved
        .map((l) => {
          const item = catalog.get(l.id);
          if (!item) return null;
          return {
            key: `${l.id}|${l.v.t ?? ""}|${l.v.c ?? ""}|${l.v.j ?? ""}|${l.v.s ?? ""}`,
            id: l.id,
            v: l.v,
            name: item.name,
            detail: detailOf(item, l.v),
            price: priceFor(item, l.v),
            qty: l.qty,
          };
        })
        .filter(Boolean),
    [saved, catalog]
  );

  const count = lines.reduce((sum, l) => sum + l.qty, 0);
  const total = lines.reduce((sum, l) => sum + l.qty * l.price, 0);

  const change = (id, v, delta) =>
    setSaved((s) => {
      const i = s.findIndex((l) => l.id === id && sameChoices(l.v, v));
      if (i === -1) return delta > 0 ? [...s, { id, v, qty: delta }] : s;
      const qty = s[i].qty + delta;
      if (qty <= 0) return s.filter((_, j) => j !== i);
      return s.map((l, j) => (j === i ? { ...l, qty: Math.min(qty, 99) } : l));
    });

  return {
    lines,
    count,
    total,
    add: (item, v = {}) => change(item.id, v, 1),
    bump: (item, delta) => change(item.id, {}, delta), // dishes with no questions
    changeLine: (line, delta) => change(line.id, line.v, delta),
    clear: () => setSaved([]),
    qtyOf: (id) => saved.filter((l) => l.id === id).reduce((sum, l) => sum + l.qty, 0),
  };
}

// The small + (or - 1 +) at the end of a dish row
export function AddButton({ item, ticket, onAdd }) {
  if (!item.available) return null;
  if (item.price == null && !item.priceText) return null; // a dish with no price (price is optional) can't be added to the ticket
  const q = ticket.qtyOf(item.id);

  if (!hasChoices(item) && q > 0) {
    return (
      <span className="tk-step" onClick={(e) => e.stopPropagation()}>
        <button type="button" aria-label={`One less ${item.name}`} onClick={() => ticket.bump(item, -1)}>−</button>
        <b>{q}</b>
        <button type="button" aria-label={`One more ${item.name}`} onClick={() => onAdd(item)}>+</button>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="tk-add"
      aria-label={`Add ${item.name} to your ticket`}
      onClick={(e) => {
        e.stopPropagation();
        onAdd(item);
      }}
    >
      +{q > 0 && <i className="tk-badge">{q}</i>}
    </button>
  );
}

// Asks the questions first (hot or iced, Jain, spice level, choose one), then adds to the ticket
export function VariantPicker({ item, onChoose, onClose }) {
  const qs = questionsFor(item);
  const [v, setV] = useState(() => {
    const start = {};
    qs.forEach((q) => {
      if (q.def != null) start[q.id] = q.def;
    });
    return start;
  });
  const ready = qs.every((q) => !q.required || v[q.id] != null);
  const price = priceFor(item, v);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="tk-backdrop tk-picker-backdrop" onClick={onClose}>
      <div className="tk-picker" role="dialog" aria-modal="true" aria-label={`Choose for ${item.name}`} onClick={(e) => e.stopPropagation()}>
        <p className="tk-picker-title">{item.name}</p>

        {qs.map((q) => (
          <div className="tk-q" key={q.id}>
            <p className="tk-q-title">{q.title}</p>
            <div className="tk-q-row">
              {q.options.map((o, i) => (
                <button
                  key={i}
                  type="button"
                  className={`tk-opt${v[q.id] === i ? " on" : ""}`}
                  aria-pressed={v[q.id] === i}
                  onClick={() => setV((prev) => ({ ...prev, [q.id]: i }))}
                >
                  {o.label}
                  {q.id === "t" && o.price != null && <small>{o.price}</small>}
                </button>
              ))}
            </div>
          </div>
        ))}

        <button type="button" className="tk-picker-add" disabled={!ready} onClick={() => onChoose(v)}>
          Add To Ticket · {price}
        </button>
        <button type="button" className="tk-picker-cancel" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

// The floating button that opens the ticket
export function TicketBar({ count, total, onOpen }) {
  return (
    <button type="button" className="tk-bar" onClick={onOpen}>
      <span className="tk-bar-count">{count}</span>
      <span>View Ticket</span>
      <strong>{total}</strong>
    </button>
  );
}

// The ticket itself, the thing to show the server
export function TicketModal({ ticket, onClose }) {
  const [time] = useState(() =>
    new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true }).toLowerCase()
  );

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
    <div className="tk-backdrop" onClick={onClose}>
      <div className="tk-wrap" role="dialog" aria-modal="true" aria-label="Your ticket" onClick={(e) => e.stopPropagation()}>
        <div className="tk-paper">
          <button type="button" className="tk-x" onClick={onClose} aria-label="Close">×</button>
          <img className="tk-logo" src={LOGO} alt="Chente" />
          <p className="tk-time">{time}</p>
          <div className="tk-rule" />

          {ticket.lines.length === 0 && <p className="tk-empty">Your ticket is empty. Tap + on a dish to add it.</p>}

          {ticket.lines.map((l) => (
            <div className="tk-line" key={l.key}>
              <div className="tk-line-text">
                <strong>{l.name}</strong>
                {l.detail && <em>{l.detail}</em>}
                <span>{l.qty} × {l.price} = {l.qty * l.price}</span>
              </div>
              <div className="tk-qty">
                <button type="button" aria-label={`One less ${l.name}`} onClick={() => ticket.changeLine(l, -1)}>−</button>
                <b>{l.qty}</b>
                <button type="button" aria-label={`One more ${l.name}`} onClick={() => ticket.changeLine(l, 1)}>+</button>
              </div>
            </div>
          ))}

          <div className="tk-total">
            <span>Total (excl. GST)</span>
            <strong>{ticket.total}</strong>
          </div>

          <p className="tk-note">
            <strong>Show this ticket to your server to order.</strong>
            <span>Nothing is sent from here.</span>
          </p>
        </div>

        <div className="tk-actions">
          <button type="button" className="tk-clear" onClick={ticket.clear} disabled={!ticket.lines.length}>Clear</button>
          <button type="button" className="tk-done" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
