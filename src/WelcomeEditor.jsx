    import { useEffect, useMemo, useState } from "react";
    import { supabase } from "./supabase.js";   // this file lives in src/, next to Gallery.jsx
    import { MAX_ORIGINAL, MAX_UPLOADED, shrinkImage } from "./imageTools.js";

    const NOT_ALLOWED = "You're not allowed to change the welcome page. Check the admin email you put in the SQL.";

    // Light brand colours only: the logo is dark green, so a dark background would hide it.
    export const COLOURS = [
    { label: "Cream", bg: "#fffffd", fg: "#456242" },
    { label: "Pale blue", bg: "#e9f2f9", fg: "#456242" },
    { label: "Brand blue", bg: "#d0e2f3", fg: "#456242" },
    { label: "Aqua", bg: "#d6ebe6", fg: "#3d5e48" },
    { label: "Light green", bg: "#d5e8c6", fg: "#3b5a37" },
    { label: "Lime", bg: "#e7f5d1", fg: "#456242" },
    { label: "Leaf green", bg: "#b7d59e", fg: "#456242" },
    ];

    const BLANK = { name: "", description: "", image: "", bg: COLOURS[0].bg, fg: COLOURS[0].fg };

    const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dish";

    // a wheel dish can share its photo with a menu dish: never delete a file a dish still uses
    async function usedByDish(url) {
    if (!url) return false;
    const { data } = await supabase.from("menu_items").select("id").eq("image", url).limit(1);
    return !!(data && data.length);
    }

    // the stored file behind a picture address (only for photos uploaded through this admin)
    const storedPath = (url) => {
    const part = (url || "").split("/menu-images/")[1];
    return part ? decodeURIComponent(part) : null;
    };

    /* ---------------- add / edit form ---------------- */
    function WelcomeForm({ initial, busy, label, onSave, onCancel }) {
    const [f, setF] = useState(initial);
    const [file, setFile] = useState(null);
    const set = (key, value) => setF((prev) => ({ ...prev, [key]: value }));

    const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
    useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
    const shown = preview || f.image;

    return (
        <form
        onSubmit={(e) => {
            e.preventDefault();
            onSave(f, file);
        }}
        >
        <label>Dish name (shown big on the welcome page)</label>
        <input value={f.name} maxLength={60} onChange={(e) => set("name", e.target.value)} required />

        <label>A line about it</label>
        <textarea rows={2} maxLength={160} value={f.description} onChange={(e) => set("description", e.target.value)} />

        <label>Photo (a PNG with a see-through background looks best. Any size up to 15 MB: it is shrunk and trimmed automatically.)</label>
        {shown && <img className="pop-preview" src={shown} alt="" style={{ background: f.bg }} />}
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <label>Or a picture address, e.g. /images/pasta.webp</label>
        <input
            value={f.image}
            onChange={(e) => {
            setFile(null);
            set("image", e.target.value);
            }}
        />

        <label style={{ marginTop: 12 }}>Background colour for this dish</label>
        <div className="theme-row">
            {COLOURS.map((c) => (
            <button
                key={c.bg}
                type="button"
                className={`theme-chip${f.bg.toLowerCase() === c.bg ? " on" : ""}`}
                style={{ background: c.bg, color: c.fg }}
                onClick={() => setF((prev) => ({ ...prev, bg: c.bg, fg: c.fg }))}
            >
                {c.label}
            </button>
            ))}
        </div>
        <p className="admin-hint">Next to each other, dishes look best in different colours.</p>

        <button className="btn" disabled={busy}>{busy ? "Saving..." : label}</button>
        <button type="button" className="btn-secondary" onClick={onCancel}>Cancel</button>
        </form>
    );
    }

    /* ---------------- welcome page dishes ---------------- */
    export default function WelcomeEditor() {
    const [items, setItems] = useState(null); // null = still loading
    const [missing, setMissing] = useState(false);
    const [editing, setEditing] = useState(null); // null | "new" | dish id
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState("");
    const [err, setErr] = useState("");

    async function load() {
        const { data, error } = await supabase
        .from("welcome_items")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true });
        if (error) setMissing(true);
        else {
        setMissing(false);
        setItems(data || []);
        }
    }
    useEffect(() => {
        load();
    }, []);

    // runs database calls, shows a message, reloads the list
    async function exec(jobs, okMessage) {
        setBusy(true);
        setErr("");
        setMsg("");
        const results = await Promise.all(jobs);
        setBusy(false);
        const bad = results.find((r) => r.error || !r.data || r.data.length === 0);
        if (bad) {
        setErr(bad.error ? bad.error.message : NOT_ALLOWED);
        return false;
        }
        if (okMessage) setMsg(okMessage);
        await load();
        return true;
    }

    async function save(f, file) {
        if (!f.name.trim()) {
        setErr("The dish needs a name.");
        return;
        }
        if (file && file.size > MAX_ORIGINAL) {
        setErr("That photo is bigger than 15 MB. Please choose a smaller one.");
        return;
        }
        setBusy(true);
        setErr("");
        setMsg("");

        const before = editing === "new" ? null : items.find((i) => i.id === editing);
        let image = f.image.trim();
        let uploaded = false;
        if (file) {
        const small = await shrinkImage(file, 600); // resized, converted to WebP, empty see-through border trimmed
        if (small.size > MAX_UPLOADED) {
            setBusy(false);
            setErr("That photo is still bigger than 2 MB after shrinking. Please choose a smaller one.");
            return;
        }
        const ext = (small.name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "");
        const path = `welcome/${Date.now()}-${slug(f.name)}.${ext}`;
        const { error: upError } = await supabase.storage
            .from("menu-images")
            .upload(path, small, { contentType: small.type, cacheControl: "31536000" });
        if (upError) {
            setBusy(false);
            setErr("Couldn't upload the photo: " + upError.message);
            return;
        }
        image = supabase.storage.from("menu-images").getPublicUrl(path).data.publicUrl;
        uploaded = true;
        }

        const row = { name: f.name.trim(), description: f.description.trim(), image, bg: f.bg, fg: f.fg };
        let job;
        if (editing === "new") {
        const last = Math.max(0, ...items.map((i) => i.sort_order || 0));
        job = supabase.from("welcome_items").insert({ ...row, sort_order: last + 10 }).select();
        } else {
        job = supabase.from("welcome_items").update(row).eq("id", editing).select();
        }
        const { data, error } = await job;
        setBusy(false);
        if (error || !data || data.length === 0) {
        setErr(error ? error.message : NOT_ALLOWED);
        return;
        }
        // a new photo replaced an old uploaded one: tidy the old file away
        if (uploaded && before && storedPath(before.image) && before.image !== image && !(await usedByDish(before.image))) {
        supabase.storage.from("menu-images").remove([storedPath(before.image)]);
        }
        setMsg("Saved. The welcome page shows it right away.");
        setEditing(null);
        load();
    }

    async function remove(it) {
        if (!window.confirm(`Remove "${it.name}" from the welcome page?`)) return;
        const ok = await exec([supabase.from("welcome_items").delete().eq("id", it.id).select()], "Removed.");
        if (ok && storedPath(it.image) && !(await usedByDish(it.image))) supabase.storage.from("menu-images").remove([storedPath(it.image)]);
    }

    function move(it, dir) {
        const other = items[items.findIndex((x) => x.id === it.id) + dir];
        if (!other) return;
        exec([
        supabase.from("welcome_items").update({ sort_order: other.sort_order }).eq("id", it.id).select(),
        supabase.from("welcome_items").update({ sort_order: it.sort_order }).eq("id", other.id).select(),
        ]);
    }

    if (missing) return <p className="admin-hint">Welcome page editing isn't set up yet. Run welcome_setup.sql in Supabase.</p>;
    if (!items) return null;

    return (
        <div className="admin-form" style={{ marginTop: 28 }}>
        <h2>Welcome page dishes</h2>
        <p className="admin-hint">
            These turn on the wheel of the welcome page, in this order. Keep 4 to 8 dishes. Photos are shrunk and trimmed automatically.
        </p>
        {items.length < 3 && (
            <p className="error">With fewer than 3 dishes the welcome page uses its built-in list instead. Add more.</p>
        )}
        {msg && <p className="admin-msg">{msg}</p>}
        {err && <p className="error">{err}</p>}

        {editing === "new" ? (
            <WelcomeForm key="new" initial={BLANK} busy={busy} label="Add dish" onSave={save} onCancel={() => setEditing(null)} />
        ) : (
            <button className="btn" onClick={() => { setErr(""); setMsg(""); setEditing("new"); }}>
            + Add dish
            </button>
        )}

        <div className="gal-list">
            {items.length === 0 && <p className="admin-hint">No dishes yet.</p>}
            {items.map((it, i) =>
            editing === it.id ? (
                <div className="gal-item" key={it.id} style={{ display: "block" }}>
                <WelcomeForm
                    key={it.id}
                    initial={{ name: it.name, description: it.description || "", image: it.image || "", bg: it.bg, fg: it.fg }}
                    busy={busy}
                    label="Save"
                    onSave={save}
                    onCancel={() => setEditing(null)}
                />
                </div>
            ) : (
                <div className="gal-item" key={it.id}>
                {it.image ? (
                    <img className="gal-thumb" src={it.image} alt="" style={{ background: it.bg }} />
                ) : (
                    <div className="gal-thumb" style={{ background: it.bg, display: "grid", placeItems: "center" }} aria-hidden="true">🍽️</div>
                )}
                <div className="gal-body">
                    <strong>{it.name}</strong>
                    <span className="admin-item-meta" style={{ display: "block" }}>{it.description}</span>
                    <div className="admin-item-actions">
                    <button className="btn-secondary" disabled={busy} onClick={() => { setErr(""); setMsg(""); setEditing(it.id); }}>Edit</button>
                    <button className="btn-secondary" disabled={busy || i === 0} onClick={() => move(it, -1)} aria-label="Move earlier">▲</button>
                    <button className="btn-secondary" disabled={busy || i === items.length - 1} onClick={() => move(it, 1)} aria-label="Move later">▼</button>
                    <button className="btn-secondary" disabled={busy} onClick={() => remove(it)}>Remove</button>
                    </div>
                </div>
                </div>
            )
            )}
        </div>
        </div>
    );
    }
