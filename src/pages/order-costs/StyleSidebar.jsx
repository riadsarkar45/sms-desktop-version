import { useEffect, useMemo, useRef, useState } from "react";

const ICONS = {
    pin: "M9 3h6l-1 6 4 4v2H6v-2l4-4-1-6zM12 15v6",
    collapse: "M15 6l-6 6 6 6",
    expand: "M9 6l6 6-6 6",
    plus: "M12 5v14M5 12h14",
};

const iconButton =
    "flex h-8 w-8 shrink-0 items-center justify-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";

// True on screens wide enough to keep the sidebar pinned beside the cost sheet.
const useWideScreen = () => {
    const query = "(min-width: 1024px)";
    const [wide, setWide] = useState(() => window.matchMedia(query).matches);

    useEffect(() => {
        const media = window.matchMedia(query);
        const onChange = (e) => setWide(e.matches);
        media.addEventListener("change", onChange);
        return () => media.removeEventListener("change", onChange);
    }, []);

    return wide;
};

const STATUS = {
    DRAFT: "DRAFT",
    HOLD: "HOLD",
    SAVED: "SAVED",
};

// Measured instead of using 100vh, so it stays correct under the ERP header and its zoom.
const useSidebarHeight = (ref) => {
    const [height, setHeight] = useState(null);

    useEffect(() => {
        const update = () => {
            const el = ref.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
            const top = Math.max(rect.top, 0);
            const next = Math.max(240, Math.round((window.innerHeight - top) / (scale || 1)));
            setHeight((previous) => (previous !== null && Math.abs(previous - next) < 2 ? previous : next));
        };
        update();
        window.addEventListener("scroll", update, true);
        window.addEventListener("resize", update);
        return () => {
            window.removeEventListener("scroll", update, true);
            window.removeEventListener("resize", update);
        };
    }, [ref]);

    return height;
};

const FILTERS = [
    { value: "ALL", label: "All" },
    { value: STATUS.DRAFT, label: "Draft" },
    { value: STATUS.HOLD, label: "Hold" },
    { value: STATUS.SAVED, label: "Saved" },
];

const shortDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? ""
        : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const StyleSidebar = ({ styles, inputClass, STATUS_BADGE, loading, error, activeId, openingId, disabled, onSelect, onNew, onRetry }) => {
    const wide = useWideScreen();
    const holderRef = useRef(null);
    const sidebarHeight = useSidebarHeight(holderRef);
    const [pinned, setPinned] = useState(() => {
        try {
            return localStorage.getItem(PIN_KEY) !== "false";
        } catch {
            return true;
        }
    });
    const [peek, setPeek] = useState(false); // temporarily open while unpinned
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("ALL");

    const isPinned = pinned && wide;
    const expanded = isPinned || peek;

    useEffect(() => {
        try {
            localStorage.setItem(PIN_KEY, String(pinned));
        } catch {
            // Storage can be blocked. The pin then lasts only for this visit.
        }
    }, [pinned]);

    useEffect(() => {
        if (!peek || isPinned) return undefined;
        const onKey = (e) => {
            if (e.key === "Escape") setPeek(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [peek, isPinned]);

    const togglePin = () => {
        setPinned(!pinned);
        setPeek(true); // stays open until the pointer leaves
    };

    const collapse = () => {
        setPinned(false);
        setPeek(false);
    };

    const Icon = ({ path, filled = false }) => (
        <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill={filled ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d={path} />
        </svg>
    );

    const visible = useMemo(() => {
        const term = search.trim().toLowerCase();
        return styles.filter(
            (entry) =>
                (filter === "ALL" || entry.status === filter) &&
                (!term ||
                    [entry.style, entry.buyer, entry.item].some((v) =>
                        String(v || "").toLowerCase().includes(term)
                    ))
        );
    }, [styles, search, filter]);

    return (
        <div
            ref={holderRef}
            className={`no-print relative z-30 shrink-0 transition-[width] duration-200 ${isPinned ? "w-72" : "w-12"}`}
        >
            {/* Tap outside to close on touch screens */}
            {peek && !isPinned && (
                <div className="fixed inset-0 bg-slate-900/20 lg:hidden" onClick={() => setPeek(false)} />
            )}

            {/* Sticks to the top and fills the visible height. Only the list inside scrolls. */}
            <div className="sticky top-0" style={{ height: sidebarHeight ?? "100vh" }}>
                <aside
                    aria-label="Created styles"
                    onMouseEnter={() => wide && !isPinned && setPeek(true)}
                    onMouseLeave={(e) => {
                        // Keep it open while the user is typing in the search box.
                        const typing =
                            e.currentTarget.contains(document.activeElement) &&
                            document.activeElement.tagName === "INPUT";
                        if (wide && !typing) setPeek(false);
                    }}
                    className={`absolute inset-y-0 left-0 flex flex-col overflow-hidden border-r border-slate-200 bg-white transition-[width] duration-200 ${expanded ? "w-72" : "w-12"
                        } ${expanded && !isPinned ? "shadow-xl" : ""}`}
                >
                    {!expanded ? (
                        <div className="flex h-full flex-col items-center gap-2 py-3">
                            <button
                                type="button"
                                onClick={() => setPeek(true)}
                                title="Show styles"
                                aria-label="Show styles"
                                className={`${iconButton} text-slate-600 hover:bg-slate-100`}
                            >
                                <Icon path={ICONS.expand} />
                            </button>
                            <button
                                type="button"
                                onClick={onNew}
                                disabled={disabled}
                                title="New costing"
                                aria-label="New costing"
                                className={`${iconButton} bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60`}
                            >
                                <Icon path={ICONS.plus} />
                            </button>
                            <span className="mt-2 text-xs font-medium text-slate-500 [writing-mode:vertical-rl]">
                                Styles ({styles.length})
                            </span>
                        </div>
                    ) : (
                        <div className="flex h-full min-h-0 w-72 flex-col">
                            {/* Fixed top part */}
                            <div className="shrink-0">
                                <div className="flex items-center justify-between gap-2 px-3 py-3">
                                    <h2 className="text-sm font-semibold">
                                        Styles <span className="font-normal text-slate-500">({styles.length})</span>
                                    </h2>
                                    <div className="flex gap-1">
                                        {wide && (
                                            <button
                                                type="button"
                                                onClick={togglePin}
                                                aria-pressed={pinned}
                                                title={pinned ? "Unpin sidebar" : "Pin sidebar"}
                                                aria-label={pinned ? "Unpin sidebar" : "Pin sidebar"}
                                                className={`${iconButton} ${pinned ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-100"}`}
                                            >
                                                <Icon path={ICONS.pin} filled={pinned} />
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={collapse}
                                            title="Collapse sidebar"
                                            aria-label="Collapse sidebar"
                                            className={`${iconButton} text-slate-500 hover:bg-slate-100`}
                                        >
                                            <Icon path={ICONS.collapse} />
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-2 border-b border-slate-200 px-3 pb-3">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onNew();
                                            setPeek(false);
                                        }}
                                        disabled={disabled}
                                        className="h-9 w-full rounded-md bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                                    >
                                        New costing
                                    </button>
                                    <input
                                        type="search"
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Search style, buyer or item"
                                        aria-label="Search styles"
                                        className={inputClass}
                                    />
                                    <div className="grid grid-cols-4 gap-1 rounded-md bg-slate-100 p-1">
                                        {FILTERS.map((option) => (
                                            <button
                                                key={option.value}
                                                type="button"
                                                onClick={() => setFilter(option.value)}
                                                aria-pressed={filter === option.value}
                                                className={`rounded py-1 text-xs font-medium ${filter === option.value ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
                                            >
                                                {option.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            </div>

                            {/* Scrollable styles list */}
                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                                {error && (
                                    <div className="m-3 rounded-md bg-red-50 p-3 text-sm text-red-700">
                                        {error}
                                        <button type="button" onClick={onRetry} className="ml-2 font-semibold underline">
                                            Try again
                                        </button>
                                    </div>
                                )}
                                {loading && <p className="p-4 text-sm text-slate-500">Loading styles...</p>}
                                {!loading && !error && visible.length === 0 && (
                                    <p className="p-4 text-sm text-slate-500">
                                        {styles.length === 0
                                            ? "No styles yet. Save a costing and it will appear here."
                                            : "No style matches this search or filter."}
                                    </p>
                                )}

                                <ul>
                                    {visible.map((entry) => {
                                        const active = entry.id === activeId;
                                        const badge = STATUS_BADGE[entry.status] || STATUS_BADGE.NEW;

                                        return (
                                            <li key={entry.id} className="border-b border-slate-100">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        onSelect(entry.id);
                                                        setPeek(false);
                                                    }}
                                                    disabled={disabled}
                                                    aria-current={active ? "true" : undefined}
                                                    className={`block w-full border-l-4 px-3 py-2.5 text-left disabled:cursor-wait ${active ? "border-blue-600 bg-blue-50" : "border-transparent hover:bg-slate-50"}`}
                                                >
                                                    <span className="flex items-center justify-between gap-2">
                                                        <span className="truncate text-sm font-semibold text-slate-900">
                                                            {entry.style || "No style number"}
                                                        </span>
                                                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}>
                                                            {badge.label}
                                                        </span>
                                                    </span>
                                                    <span className="mt-0.5 block truncate text-xs text-slate-600">
                                                        {[entry.buyer, entry.item].filter(Boolean).join(", ") || "No buyer yet"}
                                                    </span>
                                                    <span className="mt-0.5 block text-xs text-slate-400">
                                                        {openingId === entry.id ? "Opening..." : shortDate(entry.updatedAt)}
                                                    </span>
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        </div>
                    )}
                </aside>
            </div>
        </div>
    );
};

export default StyleSidebar;