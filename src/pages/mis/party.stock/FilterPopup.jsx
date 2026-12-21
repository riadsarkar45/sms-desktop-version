import { useState } from "react";

export const FilterPopup = ({ col, options, selected, rect, sort, onSort, onApply, onClose, zBase = 999 }) => {
    const [search, setSearch] = useState("");
    const [draft, setDraft] = useState(
        () =>
            new Set(
                selected
                    ? options.filter((o) => selected.includes(o.label)).map((o) => o.label)
                    : options.map((o) => o.label)
            )
    );

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return options.filter((o) => o.label.toLowerCase().includes(q));
    }, [options, search]);

    const allVisible = visible.length > 0 && visible.every((o) => draft.has(o.label));

    const toggleAll = () =>
        setDraft((prev) => {
            const n = new Set(prev);
            visible.forEach((o) => (allVisible ? n.delete(o.label) : n.add(o.label)));
            return n;
        });

    const toggle = (label) =>
        setDraft((prev) => {
            const n = new Set(prev);
            n.has(label) ? n.delete(label) : n.add(label);
            return n;
        });

    const apply = () => {
        if (draft.size === 0) return;
        onApply(draft.size === options.length ? null : Array.from(draft));
    };

    const isText = col.kind === "text";
    const z = rect.zoom || 1;
    const vw = window.innerWidth / z;
    const vh = window.innerHeight / z;
    const left = Math.max(8, Math.min(rect.left / z, vw - 284));
    const top = Math.min(rect.bottom / z + 4, Math.max(8, vh - 470));

    return (
        <>
            <div
                onClick={onClose}
                style={{ position: "fixed", inset: 0, zIndex: zBase, background: "transparent" }}
            />
            <div
                className="ps-popup"
                style={{ position: "fixed", left, top, zIndex: zBase + 1 }}
                onClick={(e) => e.stopPropagation()}
            >
                <button
                    type="button"
                    className={`ps-menu-btn${sort?.key === col.key && sort.dir === "asc" ? " ps-on" : ""}`}
                    onClick={() => onSort("asc")}
                >
                    {isText ? "Sort A → Z" : "Sort Smallest → Largest"}
                </button>
                <button
                    type="button"
                    className={`ps-menu-btn${sort?.key === col.key && sort.dir === "desc" ? " ps-on" : ""}`}
                    onClick={() => onSort("desc")}
                >
                    {isText ? "Sort Z → A" : "Sort Largest → Smallest"}
                </button>
                <button
                    type="button"
                    className="ps-menu-btn"
                    disabled={!selected}
                    onClick={() => onApply(null)}
                >
                    Clear filter from "{col.label}"
                </button>

                <div style={{ height: 1, background: "#E5E7EB", margin: "6px 0" }} />

                <input
                    autoFocus
                    className="ps-search"
                    placeholder="Search..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />

                <div className="ps-list">
                    <label className="ps-item" style={{ fontWeight: 700 }}>
                        <input type="checkbox" checked={allVisible} onChange={toggleAll} />
                        <span>(Select All)</span>
                    </label>
                    {visible.map((o) => (
                        <label key={o.label} className="ps-item">
                            <input
                                type="checkbox"
                                checked={draft.has(o.label)}
                                onChange={() => toggle(o.label)}
                            />
                            <span>{o.label}</span>
                        </label>
                    ))}
                    {!visible.length && (
                        <div style={{ padding: 10, color: "#9CA3AF", fontSize: 12 }}>No matches</div>
                    )}
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <button type="button" className="ps-btn ps-btn-ok" onClick={apply} disabled={draft.size === 0}>
                        OK
                    </button>
                    <button type="button" className="ps-btn ps-btn-cancel" onClick={onClose}>
                        Cancel
                    </button>
                </div>
            </div>
        </>
    );
};