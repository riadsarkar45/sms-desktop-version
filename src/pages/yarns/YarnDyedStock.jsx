import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import useAxiosPrivate from "../../hooks/UseAxiosPrivate";

const STOCK_URL = "/api/total/yd-stock";
const MOVEMENT_URL = "/api/challan-movement/yarnDyeingOrder";

const TYPE_KEY = {
    "Yarn Delivery For Yarn Dye": "delivery",
    "Yarn Return From Yarn Dye": "yarnReturn",
    "Yarn Received From Yarn Dye": "grey",
    "Finish Received": "finish",
};

const COLUMNS = [
    { key: "jobNumber", label: "JOB NUMBER", width: 140 },
    { key: "pi", label: "PI NO", width: 170 },
    { key: "lc", label: "LC NO", width: 140 },
    { key: "yarnCount", label: "YARN COUNT", width: 110 },
    { key: "lot", label: "YARN LOT", width: 110 },
    { key: "batch", label: "BATCH NO", width: 110 },
    { key: "factory", label: "Y/D FACTORY", width: 180 },
    { key: "colors", label: "YARN COLOR", width: 220 },
    { key: "workOrderQty", label: "WORK ORDER QTY", width: 120, numeric: true },
    { key: "delivery", label: "YARN DELIVERY FOR Y/D", width: 140, numeric: true },
    { key: "yarnReturn", label: "RETURN RCVD FROM Y/D", width: 140, numeric: true },
    { key: "grey", label: "GREY WT RCVD FROM Y/D", width: 140, numeric: true },
    { key: "finish", label: "FINISH RCVD FROM Y/D", width: 140, numeric: true },
    { key: "knitting", label: "DELIVERY TO KNITTING", width: 140, numeric: true },
    { key: "stock", label: "STOCK", width: 120, numeric: true },
];
const CARD_COLORS = { delivery: "#1a73e8", yarnReturn: "#f57c00", grey: "#7b1fa2", finish: "#2e7d32", knitting: "#c0392b", stock: "#111827" };

const num = (v) => Number(v) || 0;
const fmt = (v) => num(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const textOf = (row, column) => (column.numeric ? fmt(row[column.key]) : row[column.key] || "-");

const pad2 = (n) => String(n).padStart(2, "0");
const toDayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const getDayKey = (value) => {
    const d = value ? new Date(value) : null;
    return d && !Number.isNaN(d.getTime()) ? toDayKey(d) : "";
};
const QUICK_FILTERS = [["all", "All"], ["today", "Today"], ["yesterday", "Yesterday"], ["thisWeek", "This Week"], ["lastWeek", "Last Week"], ["thisMonth", "This Month"], ["lastMonth", "Last Month"], ["custom", "Custom"]];

// Week starts on Monday, same as Yarn Dyed Movement
const getQuickRange = (key, from, to) => {
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const day = (yy, mm, dd) => toDayKey(new Date(yy, mm, dd));
    if (key === "today") return { from: day(y, m, d), to: day(y, m, d) };
    if (key === "yesterday") return { from: day(y, m, d - 1), to: day(y, m, d - 1) };
    if (key === "thisWeek" || key === "lastWeek") {
        const start = d - ((now.getDay() + 6) % 7) - (key === "lastWeek" ? 7 : 0);
        return { from: day(y, m, start), to: day(y, m, start + 6) };
    }
    if (key === "thisMonth") return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    if (key === "lastMonth") return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    if (key === "custom") return { from, to };
    return { from: "", to: "" };
};

// Quantities inside the chosen dates; Stock is the balance from the start time to the end date
const applyDates = (rows, { from, to }) => rows.flatMap((row) => {
    const upTo = row.moves.filter((m) => !to || m.date <= to);
    const moves = upTo.filter((m) => !from || m.date >= from);
    if ((from || to) && !moves.length) return [];
    const next = { ...row, delivery: 0, yarnReturn: 0, grey: 0, finish: 0, knitting: 0 };
    moves.forEach((m) => { next[m.key] += m.qty; });
    next.stock = upTo.reduce((t, m) => t + (m.key === "finish" ? m.qty : m.key === "knitting" ? -m.qty : 0), 0);
    return [next];
});

const LINE = "1px solid #5F9EA0";
const control = { padding: "7px 10px", border: "1px solid #d0d0d0", borderRadius: 4, fontSize: 13, background: "#fff" };
const button = { ...control, cursor: "pointer", fontWeight: 600, color: "#555" };
const th = { padding: "10px 6px", fontSize: 13, fontWeight: 700, color: "#111827", textAlign: "center", position: "sticky", top: 0, zIndex: 3, background: "#FCE4D6", borderRight: LINE, borderBottom: LINE };
const td = { padding: "6px 8px", fontSize: 14, textAlign: "center", color: "#111827", borderRight: LINE, borderBottom: LINE };
const foot = { ...th, top: "auto", bottom: 0, borderTop: LINE };

const item = { display: "flex", alignItems: "center", gap: 6, padding: "3px 4px", fontSize: 13, cursor: "pointer" };

// Opens the popup under the clicked column and keeps it inside the screen (works with ERP zoom)
const positionUnder = (anchor, pop) => {
    if (!anchor || !pop) return;
    for (let i = 0; i < 4; i++) {
        const a = anchor.getBoundingClientRect();
        const p = pop.getBoundingClientRect();
        if (!p.width || !p.height) return;
        const left = Math.max(8, Math.min(a.left + a.width / 2 - p.width / 2, window.innerWidth - p.width - 8));
        const top = Math.max(8, Math.min(a.bottom + 4, window.innerHeight - p.height - 8));
        const ratio = pop.offsetWidth ? p.width / pop.offsetWidth : 1;
        pop.style.left = `${(parseFloat(pop.style.left) || 0) + (left - p.left) / ratio}px`;
        pop.style.top = `${(parseFloat(pop.style.top) || 0) + (top - p.top) / ratio}px`;
    }
    pop.style.visibility = "visible";
};

// Excel type filter: search, select all, tick values, APPLY
const FilterPopup = ({ anchor, values, selected, onApply, onClose }) => {
    const [text, setText] = useState("");
    const [draft, setDraft] = useState(() => new Set(selected || values));
    const found = values.filter((v) => v.toLowerCase().includes(text.trim().toLowerCase()));
    const allTicked = found.length > 0 && found.every((v) => draft.has(v));

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);

    const tick = (list, checked) => setDraft((prev) => {
        const next = new Set(prev);
        list.forEach((v) => (checked ? next.add(v) : next.delete(v)));
        return next;
    });
    // while searching, APPLY keeps only the ticked values that match the search
    const apply = () => onApply(new Set((text.trim() ? found : values).filter((v) => draft.has(v))));

    const option = (v) => (
        <label key={v} style={item}>
            <input type="checkbox" checked={draft.has(v)} onChange={() => tick([v], !draft.has(v))} />
            <span>{v}</span>
        </label>
    );

    return createPortal(
        <>
            <div style={{ position: "fixed", inset: 0, zIndex: 9998 }} onClick={onClose} />
            <div ref={(el) => positionUnder(anchor, el)} style={{ position: "fixed", top: 0, left: 0, visibility: "hidden", zIndex: 9999, background: "#fff", border: "1px solid #999", borderRadius: 4, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", padding: 10, width: 250 }}>
                <input autoFocus style={{ ...control, width: "100%", boxSizing: "border-box", marginBottom: 8 }} placeholder="Search items..." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && apply()} />
                <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid #d0d0d0", padding: 4 }}>
                    <label style={item}>
                        <input type="checkbox" checked={allTicked} onChange={() => tick(found, !allTicked)} />
                        <strong>(Select All)</strong>
                    </label>
                    {found.map(option)}
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 8 }}>
                    <button type="button" style={button} onClick={onClose}>Cancel</button>
                    <button type="button" style={{ ...button, background: "#1a73e8", color: "#fff" }} onClick={apply}>APPLY</button>
                </div>
            </div>
        </>,
        document.body
    );
};

// Finish Received, Delivery to Knitting and the other Y/D entries count from this time (Bangladesh)
const START_TIME = Date.parse("2026-12-11T09:30:00+06:00");
const KNITTING_TYPE = "Yarn Delivery"; // dyed yarn delivered to knitting, in the yd-stock deliveries

// A time without a zone is read as Bangladesh time
const timeOf = (value) => {
    const text = String(value || "");
    const local = /T| \d/.test(text) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(text);
    return Date.parse(local ? `${text}+06:00` : text);
};
// A date saved without a clock time (or as 00:00 UTC) cannot be checked against 9:30, so the whole day counts
const NO_TIME = /^\d{4}-\d{2}-\d{2}([T ]00:00(:00(\.0+)?)?(Z|\+00:00)?)?$/;
const sinceStart = (value) => {
    const text = String(value || "");
    return NO_TIME.test(text) ? text.slice(0, 10) >= "2026-12-11" : timeOf(value) >= START_TIME;
};

// Jobs whose knitting deliveries do not add up to the total sent by the API
const countMismatches = (stockList) => stockList.filter((item) => {
    const sum = (item.deliveries || []).filter((d) => d.deliveryType === KNITTING_TYPE).reduce((t, d) => t + num(d.deliveryQty), 0);
    return Math.abs(sum - num(item.stockSummary?.yarnDeliveryQty)) > 0.01;
}).length;
const YARN_STOCK_URL = "/api/yarn-stock/table";

// Field names that may hold each value
const INFO_KEYS = {
    pi: ["piNo", "piId"],
    lc: ["lcNo", "lcNumber"],
    yarnCount: ["yarnCount"],
    lot: ["lotNo", "lot"],
    batch: ["batchNo", "batch", "batchNumber"],
};
const FIELDS = Object.keys(INFO_KEYS);
const valueOf = (v) => String((v && typeof v === "object" ? v.name || v.yarnCount || v.lotNo || v.batchNo : v) ?? "").trim();
const emptyInfo = () => Object.fromEntries(FIELDS.map((f) => [f, new Set()]));

// Looks in each record, its yarn PO item and that item's PO
const readInfo = (target, records) => {
    const sources = records.flatMap((r) => [r, r?.yarnPoItems, r?.yarnPoItems?.yarnPo || r?.yarnPoItems?.yarnPO]);
    FIELDS.forEach((field) => {
        for (const key of INFO_KEYS[field]) {
            const found = sources.map((src) => valueOf(src?.[key])).find(Boolean);
            if (found) {
                target[field].add(found);
                break;
            }
        }
    });
};

const buildRows = (stockList, movementList, yarnStock) => {
    const jobs = new Map();
    const getJob = (jobNo) => {
        const key = String(jobNo || "-").trim();
        if (!jobs.has(key)) {
            jobs.set(key, { jobNumber: key, factories: new Set(), colorSet: new Set(), info: emptyInfo(), backup: emptyInfo(), workOrderQty: 0, moves: [] });
        }
        return jobs.get(key);
    };
    const addColors = (job, list) => (list || []).forEach((c) => c?.color && job.colorSet.add(c.color));

    stockList.forEach((item) => {
        const job = getJob(item.workOrder?.jobNo);
        addColors(job, item.yarnColors);
        readInfo(job.backup, [item]);
        job.workOrderQty += num(item.workOrderQty);
        (item.deliveries || []).forEach((d) => {
            if (d.deliveryType !== KNITTING_TYPE || !sinceStart(d.deliveryDate)) return;
            job.moves.push({ key: "knitting", qty: num(d.deliveryQty), date: getDayKey(d.deliveryDate) });
        });
    });

    movementList.forEach((booking) => {
        const job = getJob(booking.workOrder?.jobNo);
        (booking.deliveries || []).forEach((d) => {
            const key = TYPE_KEY[d.deliveryType];
            const date = getDayKey(d.deliveryDate);
            if (!key || !sinceStart(d.deliveryDate)) return;
            job.moves.push({ key, qty: num(d.deliveryQty), date });
            readInfo(job.info, [d, booking]);
            addColors(job, booking.yarnColors);
            if (booking.workOrder?.factoryName) job.factories.add(booking.workOrder.factoryName);
        });
    });

    return [...jobs.values()]
        .filter((job) => job.moves.length)
        .map((job) => {
            const row = { ...job, factory: [...job.factories].join(", "), colors: [...job.colorSet].join(", ") };
            const list = (field) => [...(job.info[field].size ? job.info[field] : job.backup[field])];
            const samePi = yarnStock.filter((y) => list("pi").includes(valueOf(y.piNo)));
            FIELDS.forEach((field) => {
                let values = list(field);
                // still blank: take it from yarn stock only when that PI has a single value
                if (!values.length) {
                    const found = [...new Set(samePi.map((y) => valueOf(field === "lc" ? y.lcNo : field === "batch" ? y.batchNo : y[field])).filter(Boolean))];
                    if (found.length === 1) values = found;
                }
                row[field] = values.join(", ");
            });
            return row;
        })
        .sort((a, b) => a.jobNumber.localeCompare(b.jobNumber, undefined, { numeric: true }));
};

const YarnDyedStock = () => {
    const axiosPrivate = useAxiosPrivate();
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({}); // key -> Set of values
    const [popup, setPopup] = useState(null); // { column, values, anchor }
    const [quick, setQuick] = useState("all");
    const [customFrom, setCustomFrom] = useState("");
    const [customTo, setCustomTo] = useState("");
    const dated = useMemo(() => applyDates(rows, getQuickRange(quick, customFrom, customTo)), [rows, quick, customFrom, customTo]);
    const closePopup = useCallback(() => setPopup(null), []);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const loadMovement = async () => {
                const all = [];
                let cursor = null;
                do {
                    const res = await axiosPrivate.get(MOVEMENT_URL, cursor ? { params: { cursor } } : {});
                    all.push(...(res.data?.data || []));
                    cursor = res.data?.hasMore ? res.data.nextCursor : null;
                } while (cursor);
                return all;
            };
            const [stockRes, movement, yarnRes] = await Promise.all([
                axiosPrivate.get(STOCK_URL),
                loadMovement(),
                axiosPrivate.get(YARN_STOCK_URL, { params: { fromDate: "2026-11-21" } }).catch(() => null),
            ]);
            const stockList = Array.isArray(stockRes.data) ? stockRes.data : stockRes.data?.data || [];
            console.log("Sample Y/D booking:", movement.find((b) => b.deliveries?.length));
            setRows(buildRows(stockList, movement, yarnRes?.data?.data || []));
            const bad = countMismatches(stockList);
            if (bad) setError(`Check Delivery to Knitting: ${bad} record(s) have "${KNITTING_TYPE}" entries that do not add up to the API total.`);
        } catch (e) {
            setError(e?.response?.data?.message || e?.response?.data?.msg || e.message);
            setRows([]);
        } finally {
            setLoading(false);
        }
    }, [axiosPrivate]);

    useEffect(() => { load(); }, [load]);

    const shown = useMemo(() => {
        const q = search.trim().toLowerCase();
        return dated.filter((row) =>
            (!q || COLUMNS.some((c) => textOf(row, c).toLowerCase().includes(q))) &&
            Object.entries(filters).every(([key, value]) => value.has(textOf(row, COLUMNS.find((c) => c.key === key)))));
    }, [dated, search, filters]);

    const totals = useMemo(
        () => Object.fromEntries(COLUMNS.filter((c) => c.numeric).map((c) => [c.key, shown.reduce((s, r) => s + num(r[c.key]), 0)])),
        [shown]
    );

    const openFilter = (column, event) => {
        const values = [...new Set(dated.map((r) => textOf(r, column)))]
            .sort(new Intl.Collator(undefined, { numeric: true }).compare);
        setPopup({ column, values, anchor: event.currentTarget.closest("th") });
    };

    const applyFilter = (set) => {
        const { column, values } = popup;
        setFilters((prev) => {
            const next = { ...prev };
            // nothing or everything ticked = no filter on this column
            if (!set.size || set.size === values.length) delete next[column.key];
            else next[column.key] = set;
            return next;
        });
        closePopup();
    };

    const exportCSV = () => {
        const escape = (v) => `"${String(v).replace(/"/g, '""')}"`;
        const lines = [COLUMNS.map((c) => c.label), ...shown.map((r) => COLUMNS.map((c) => (c.numeric ? r[c.key] : textOf(r, c))))];
        const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map(escape).join(",")).join("\n")], { type: "text/csv;charset=utf-8;" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "yarn-dyed-stock.csv";
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div style={{ fontFamily: "'Segoe UI', Tahoma, sans-serif", padding: "10px 12px", background: "#f5f7fa" }}>
            <h1 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 6px" }}>Yarn Dyed Stock</h1>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                {COLUMNS.filter((c) => CARD_COLORS[c.key]).map((c) => (
                    <div key={c.key} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 4, padding: "3px 10px", border: "1px solid #d0d0d0", borderLeft: `3px solid ${CARD_COLORS[c.key]}` }}>
                        <span style={{ fontSize: 12, color: "#666", fontWeight: 700 }}>{c.label}</span>
                        <span style={{ fontSize: 16, fontWeight: 700 }}>{fmt(totals[c.key])}</span>
                    </div>
                ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6, alignItems: "center" }}>
                {QUICK_FILTERS.map(([key, label]) => (
                    <button key={key} type="button" onClick={() => setQuick(key)} style={{ ...button, padding: "4px 12px", ...(quick === key ? { background: "#1a73e8", color: "#fff", borderColor: "#1a73e8" } : {}) }}>
                        {label}
                    </button>
                ))}
                {quick === "custom" && (
                    <>
                        <input type="date" aria-label="From date" style={control} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                        <input type="date" aria-label="To date" style={control} value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
                    </>
                )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6, background: "#fff", padding: "5px 8px", borderRadius: 6, border: "1px solid #d0d0d0" }}>
                <input style={{ ...control, flex: 1, minWidth: 220, maxWidth: 400 }} placeholder="🔍 Search job, PI, LC, count, lot, batch..." value={search} onChange={(e) => setSearch(e.target.value)} />
                <button type="button" style={button} onClick={() => { setSearch(""); setFilters({}); setQuick("all"); setCustomFrom(""); setCustomTo(""); }}>Clear</button>
                <button type="button" style={button} onClick={load} disabled={loading}>Refresh</button>
                <button type="button" onClick={exportCSV} disabled={loading || !shown.length} style={{ ...button, marginLeft: "auto", background: "#1e7e34", color: "#fff" }}>⬇ Export CSV</button>
            </div>

            {error && <div role="alert" style={{ padding: "8px 12px", marginBottom: 8, borderRadius: 6, fontSize: 13, fontWeight: 600, background: "#fef2f2", color: "#991b1b" }}>{error}</div>}

            <div onScroll={closePopup} style={{ height: "calc(100vh - 265px)", minHeight: 300, overflow: "auto", background: "#fff", border: LINE, borderRadius: 6 }}>
                <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
                    <thead>
                        <tr>
                            {COLUMNS.map((c) => (
                                <th key={c.key} style={{ ...th, minWidth: c.width }}>
                                    {c.label}
                                    <button type="button" title={`Filter ${c.label}`} onClick={(e) => openFilter(c, e)} style={{ border: "none", cursor: "pointer", marginLeft: 4, borderRadius: 3, background: filters[c.key] ? "#1a73e8" : "transparent", color: filters[c.key] ? "#fff" : "#666" }}>
                                        ▾
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {!shown.length && (
                            <tr><td colSpan={COLUMNS.length} style={{ ...td, padding: 40, color: "#888" }}>{loading ? "Loading stock..." : "No records found"}</td></tr>
                        )}
                        {shown.map((row) => (
                            <tr key={row.jobNumber}>
                                {COLUMNS.map((c) => (
                                    <td key={c.key} style={{ ...td, fontWeight: c.numeric ? 600 : 400, color: c.numeric && row[c.key] < 0 ? "#c0392b" : td.color }}>
                                        {textOf(row, c)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                    {shown.length > 0 && (
                        <tfoot>
                            <tr>
                                {COLUMNS.map((c, i) => (
                                    <td key={c.key} style={foot}>{i === 0 ? "SUB-TOTAL" : c.numeric ? fmt(totals[c.key]) : "-"}</td>
                                ))}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            <div style={{ marginTop: 4, fontSize: 12, color: "#666", textAlign: "right", fontWeight: 600 }}>
                Showing {shown.length} of {rows.length} jobs
                {quick !== "all" && " · Quantities are for the selected dates; stock is the balance at the end date"}
            </div>

            {popup && (
                <FilterPopup key={popup.column.key} anchor={popup.anchor} values={popup.values} selected={filters[popup.column.key]} onApply={applyFilter} onClose={closePopup} />
            )}
        </div>
    );
};

export default YarnDyedStock;