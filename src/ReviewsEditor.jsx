    import { useEffect, useState } from "react";
    import { supabase } from "./supabase.js";   // this file lives in src/, next to Gallery.jsx and DishReviews.jsx

    const NOT_ALLOWED = "You're not allowed to change reviews. Check the admin email you put in the SQL.";
    const stars = (n) => "★".repeat(n) + "☆".repeat(5 - n);
    const when = (iso) =>
    new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

    /* ---------------- customer reviews: approve, hide, delete ---------------- */
    export default function ReviewsEditor() {
    const [rows, setRows] = useState(null); // null = still loading
    const [missing, setMissing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState("");
    const [err, setErr] = useState("");
    const [showApproved, setShowApproved] = useState(false); // the approved list stays folded away until you open it

    async function load() {
        const { data, error } = await supabase
        .from("dish_reviews")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
        if (error) setMissing(true);
        else {
        setMissing(false);
        setRows(data || []);
        }
    }
    useEffect(() => {
        load();
    }, []);

    async function run(job, okMessage) {
        setBusy(true);
        setErr("");
        setMsg("");
        const { data, error } = await job;
        setBusy(false);
        if (error || !data || data.length === 0) {
        setErr(error ? error.message : NOT_ALLOWED);
        return;
        }
        setMsg(okMessage);
        load();
    }

    const setApproved = (r, approved) =>
        run(
        supabase.from("dish_reviews").update({ approved }).eq("id", r.id).select(),
        approved ? "Approved. It shows on the menu now." : "Hidden from the menu."
        );

    const remove = (r) => {
        if (!window.confirm("Delete this review?")) return;
        run(supabase.from("dish_reviews").delete().eq("id", r.id).select(), "Deleted.");
    };

    if (missing) return <p className="admin-hint">Reviews aren't set up yet. Run reviews.sql in Supabase.</p>;
    if (!rows) return null;

    const pending = rows.filter((r) => !r.approved);
    const approved = rows.filter((r) => r.approved);

    const Row = ({ r }) => (
        <div className="admin-item">
        <div className="admin-item-info">
            <div className="admin-item-text">
            <strong>
                {r.dish_name} <span style={{ color: "#b8860b", letterSpacing: 2 }}>{stars(r.rating)}</span>
            </strong>
            {r.comment && <span style={{ display: "block", margin: "4px 0" }}>{r.comment}</span>}
            <span className="admin-item-meta">
                {r.name || "A Chente guest"} · {when(r.created_at)}
            </span>
            </div>
        </div>
        <div className="admin-item-actions">
            {r.approved ? (
            <button className="btn-secondary" disabled={busy} onClick={() => setApproved(r, false)}>Hide</button>
            ) : (
            <button className="btn" disabled={busy} onClick={() => setApproved(r, true)}>Approve</button>
            )}
            <button className="btn-secondary" disabled={busy} onClick={() => remove(r)}>Delete</button>
        </div>
        </div>
    );

    return (
        <div className="admin-form" style={{ marginTop: 28 }}>
        <h2>Customer reviews{pending.length > 0 ? ` (${pending.length} waiting)` : ""}</h2>
        {msg && <p className="admin-msg">{msg}</p>}
        {err && <p className="error">{err}</p>}

        {pending.length === 0 ? (
            <p className="admin-hint">Nothing waiting for approval.</p>
        ) : (
            pending.map((r) => <Row key={r.id} r={r} />)
        )}

        <button
            type="button"
            className="btn-secondary"
            style={{ marginTop: 12 }}
            onClick={() => setShowApproved((v) => !v)}
        >
            {showApproved ? "Hide approved reviews" : `Show approved reviews (${approved.length})`}
        </button>
        {showApproved && approved.map((r) => <Row key={r.id} r={r} />)}
        </div>
    );
    }
