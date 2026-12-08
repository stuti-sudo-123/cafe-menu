    import { useState } from "react";
    import { supabase } from "./supabase.js";   // this file lives in src/, next to Gallery.jsx

    // Five stars, filled up to the (rounded) rating. Read-only.
    export function StarRow({ value }) {
    const full = Math.round(Number(value));
    return (
        <span className="rv-stars" role="img" aria-label={`${value} out of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={n <= full ? "on" : ""}>★</span>
        ))}
        </span>
    );
    }

    // One review per dish per phone (a light deterrent; the real protection is that reviews are approved by the café)
    const seenKey = (dish) => `chente-reviewed:${dish}`;
    const hasReviewed = (dish) => {
    try { return !!localStorage.getItem(seenKey(dish)); } catch { return false; }
    };
    const markReviewed = (dish) => {
    try { localStorage.setItem(seenKey(dish), "1"); } catch { /* storage blocked: ignore */ }
    };

    // Shown inside the dish sheet: the average, a few comments, and a small form to add your own rating.
    // formOnly: just the rating form (used for rating the café itself); label: the small heading above the stars
    export default function DishReviews({ item, stats, formOnly = false, label = "Rate this dish" }) {
    const [rating, setRating] = useState(0);
    const [name, setName] = useState("");
    const [comment, setComment] = useState("");
    const [trap, setTrap] = useState(""); // hidden field that only bots fill in
    const [state, setState] = useState(hasReviewed(item.name) ? "seen" : "idle"); // idle | sending | done | seen | error

    const submit = async (e) => {
        e.preventDefault();
        if (!rating || state === "sending") return;
        if (trap) { setState("done"); return; } // a bot: pretend it worked, send nothing
        setState("sending");
        const { error } = await supabase.from("dish_reviews").insert({
        dish_name: item.name,
        rating,
        name: name.trim() || null,
        comment: comment.trim() || null,
        });
        if (error) {
        setState("error");
        } else {
        markReviewed(item.name);
        setState("done");
        }
    };

    const written = stats ? stats.list.filter((r) => r.comment).slice(0, 3) : [];

    return (
        <section className={`rv${formOnly ? " rv-plain" : ""}`}>
        {!formOnly && (
            <>
            <h4 className="rv-title">Ratings &amp; reviews</h4>

            {stats ? (
                <div className="rv-summary">
                <strong>{stats.avg}</strong>
                <StarRow value={stats.avg} />
                <span>{stats.count} {stats.count === 1 ? "rating" : "ratings"}</span>
                </div>
            ) : (
                <p className="rv-none">No ratings yet. Be the first to rate it.</p>
            )}

            {written.map((r, i) => (
                <blockquote className="rv-item" key={i}>
                <StarRow value={r.rating} />
                <p>{r.comment}</p>
                <cite>{r.name || "A Chente guest"}</cite>
                </blockquote>
            ))}
            </>
        )}

        {state === "done" && <p className="rv-thanks">Thank you! Your review will appear once the café approves it.</p>}
        {state === "seen" && <p className="rv-thanks">{formOnly ? "You've already rated your visit. Thank you!" : "You've already rated this dish. Thank you!"}</p>}

        {(state === "idle" || state === "sending" || state === "error") && (
            <form className="rv-form" onSubmit={submit}>
            <p className="rv-label">{label}</p>
            <div className="rv-pick" role="radiogroup" aria-label="Your rating">
                {[1, 2, 3, 4, 5].map((n) => (
                <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={rating === n}
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    className={n <= rating ? "on" : ""}
                    onClick={() => setRating(n)}
                >
                    ★
                </button>
                ))}
            </div>

            {rating > 0 && (
                <>
                <input
                    className="rv-input"
                    placeholder="Your name (optional)"
                    aria-label="Your name (optional)"
                    maxLength={40}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />
                <textarea
                    className="rv-input"
                    placeholder="Tell us what you thought (optional)"
                    aria-label="Your review (optional)"
                    maxLength={300}
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                />
                {/* honeypot: hidden from people */}
                <input
                    className="rv-trap"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    name="website"
                    value={trap}
                    onChange={(e) => setTrap(e.target.value)}
                />
                <button type="submit" className="rv-send" disabled={state === "sending"}>
                    {state === "sending" ? "Sending..." : "Send review"}
                </button>
                </>
            )}

            {state === "error" && <p className="rv-error">Couldn't send it. Please try again in a moment.</p>}
            </form>
        )}
        </section>
    );
    }
