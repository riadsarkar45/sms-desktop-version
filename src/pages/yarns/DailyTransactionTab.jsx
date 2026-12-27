import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DtFilterPopover } from "./DtFilterPopover";
import useAxiosPrivate from "../../hooks/UseAxiosPrivate";

const WEEK_START = 1; // Monday
const HISTORY_COL = { receivedfromspinning: "received", returntospinning: "returnSpin", yarndelivery: "delivery", yarnreturn: "returnKnit", yarndeliveryforyarndye: "ydDelivery", yarnreturnfromyarndye: "ydReceived" };
const remarksStore = { draft: {}, saved: {} };

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Same start date and time as Yarn Dyed Stock (Bangladesh)
const START_TIME = Date.parse("2026-12-11T09:30:00+06:00");
const START_DAY = dayKey(new Date(START_TIME));

// A time without a zone is read as Bangladesh time
const timeOf = (value) => {
    if (value instanceof Date || typeof value === "number") return Number(value);
    const text = String(value || "");
    const local = /T| \d/.test(text) && !/(Z|[+-]\d{2}:?\d{2})$/i.test(text);
    return Date.parse(local ? `${text}+06:00` : text);
};
const getDayKey = (value) => {
    const d = value ? new Date(value) : null;
    return d && !Number.isNaN(d.getTime()) ? dayKey(d) : "";
};
// Used only for yarn dye entries. Days after the start day always count; on the start day the time must be 9:30 AM or later
// A date saved without a clock time (or as 00:00 UTC) cannot be checked against 9:30, so the whole day counts
const NO_TIME = /^\d{4}-\d{2}-\d{2}([T ]00:00(:00(\.0+)?)?(Z|\+00:00)?)?$/;
const countsFromStart = (day, stamp) => day > START_DAY || (day === START_DAY && (NO_TIME.test(String(stamp)) || timeOf(stamp) >= START_TIME));

const quickRange = (key, from, to) => {
    const t = new Date();
    const y = t.getFullYear(), m = t.getMonth(), d = t.getDate();
    const range = (a, b) => ({ from: dayKey(a), to: dayKey(b) });
    const at = (n) => new Date(y, m, d + n);
    const week = -((t.getDay() - WEEK_START + 7) % 7);
    if (key === "today") return range(at(0), at(0));
    if (key === "yesterday") return range(at(-1), at(-1));
    if (key === "thisWeek") return range(at(week), at(week + 6));
    if (key === "lastWeek") return range(at(week - 7), at(week - 1));
    if (key === "thisMonth") return range(new Date(y, m, 1), new Date(y, m + 1, 0));
    if (key === "lastMonth") return range(new Date(y, m - 1, 1), new Date(y, m, 0));
    if (key === "custom") return { from, to };
    return { from: "", to: "" };
};

const lineText = (l) => [l.supplierName, `Lot ${l.lot}`, l.yarnCount, l.composition, l.batchNo && `Batch ${l.batchNo}`].filter(Boolean).join("  |  ");

export const DailyTransactionTab = ({ yarnDyeRows = [], DT_OPENING_DATE, DateTree, DT_OPENING_BALANCE, dateMatches, positionUnder, ExportButton, exportExcel, DT_LABEL_SPAN, fmtTotal, LINE, DT_HEAD_ROW_H, THEME, DT_FOOTER_ROW_H, DT_QUICK_FILTERS, DT_TABLE_MIN_WIDTH, DT_SUM_ROW_H, DT_COLUMNS, dtCellText, DT_NUMERIC_KEYS, fmtDay, monthLabel, useFitHeight, DT_BOTTOM_GAP, loading, loadError }) => {
    const axiosPrivate = useAxiosPrivate();
    const [stock, setStock] = useState([]);
    const [fetching, setFetching] = useState(true);
    const [fetchError, setFetchError] = useState("");
    const [showLines, setShowLines] = useState(false);
    const [remarks, setRemarks] = useState(() => remarksStore.draft);
    const [saved, setSaved] = useState(() => remarksStore.saved);
    const [editing, setEditing] = useState(null);
    const original = useRef("");
    const [quick, setQuick] = useState("all");
    const [custom, setCustom] = useState({ from: "", to: "" });
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState({});
    const [popup, setPopup] = useState(null); // { key, values, anchor }
    const wrapperRef = useRef(null);
    const tableHeight = useFitHeight(wrapperRef, DT_BOTTOM_GAP);
    const closeFilter = useCallback(() => setPopup(null), []);

    useEffect(() => { remarksStore.draft = remarks; remarksStore.saved = saved; }, [remarks, saved]);

    useEffect(() => {
        let cancelled = false;
        axiosPrivate.get("/api/yarn-stock/table")
            .then((res) => { if (!cancelled) setStock(Array.isArray(res?.data?.data) ? res.data.data : Array.isArray(res?.data) ? res.data : []); })
            .catch((e) => { if (!cancelled) setFetchError(e?.response?.data?.message || e.message); })
            .finally(() => { if (!cancelled) setFetching(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // date rows: received, delivered, returned and stock, all from the API history
    const allRows = useMemo(() => {
        const map = new Map();
        const bucket = (date) => {
            if (!map.has(date)) map.set(date, { date, received: 0, returnSpin: 0, returnKnit: 0, delivery: 0, ydDelivery: 0, ydReceived: 0, finishWeight: 0, lines: new Map() });
            return map.get(date);
        };
        // every date from the opening date to today, even with no movement
        bucket(DT_OPENING_DATE);
        const today = dayKey(new Date());
        for (let d = new Date(`${DT_OPENING_DATE}T00:00:00`); dayKey(d) <= today; d.setDate(d.getDate() + 1)) bucket(dayKey(d));
        stock.forEach((s, i) => (s.deliveryHistory || []).forEach((h) => {
            const col = HISTORY_COL[String(h.type).toLowerCase().replace(/[\s_-]+/g, "")];
            const qty = Number(h.qty) || 0;
            if (!col || !qty) return;
            // the 9:30 AM start applies only to yarn dye; spinning and knitting entries are all counted
            if ((col === "ydDelivery" || col === "ydReceived") && !countsFromStart(getDayKey(h.date), h.eventAt || h.createdAt || h.date)) return;
            const b = bucket(h.date);
            b[col] += qty;
            if (!b.lines.has(i)) b.lines.set(i, { ...s, id: i, received: 0, returnSpin: 0, returnKnit: 0, delivery: 0, ydDelivery: 0, ydReceived: 0 });
            b.lines.get(i)[col] += qty;
        }));
        // date-wise Finish Received from the yarn dyeing challans
        yarnDyeRows.forEach((y) => {
            const day = getDayKey(y.date);
            if (!y.finishQty || !countsFromStart(day, y.eventAt || y.date)) return;
            bucket(day).finishWeight += Number(y.finishQty) || 0;
        });
        let running = DT_OPENING_BALANCE;
        return [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).map((r, i) => {
            running += r.received - r.returnSpin + r.returnKnit - r.delivery - r.ydDelivery + r.ydReceived + r.finishWeight;
            return { ...r, lines: [...r.lines.values()], slNo: i + 1, month: monthLabel(r.date), dateLabel: fmtDay(r.date), opening: i === 0 ? DT_OPENING_BALANCE : 0, physical: running, remarks: remarks[r.date] || "" };
        });
    }, [stock, yarnDyeRows, remarks, DT_OPENING_BALANCE, DT_OPENING_DATE]);

    const range = quickRange(quick, custom.from, custom.to);
    const query = search.trim().toLowerCase();
    const rows = allRows.filter((r) =>
        (!range.from || r.date >= range.from) && (!range.to || r.date <= range.to)
        && (!query || DT_COLUMNS.some((c) => dtCellText(r, c.key).toLowerCase().includes(query)) || r.lines.some((l) => lineText(l).toLowerCase().includes(query)))
        && Object.entries(filters).every(([key, set]) => set.has(dtCellText(r, key))));

    // movement columns are added up; opening and physical stock are balances, never a sum of days
    const sums = (list) => {
        const out = Object.fromEntries(DT_NUMERIC_KEYS.map((k) => [k, list.reduce((s, r) => s + (Number(r[k]) || 0), 0)]));
        const first = list[0], last = list[list.length - 1];
        out.opening = first ? first.physical - first.received + first.returnSpin - first.returnKnit + first.delivery + first.ydDelivery - first.ydReceived - first.finishWeight : 0;
        out.physical = last ? last.physical : 0;
        return out;
    };
    const totalSums = sums(allRows);
    const shownSums = sums(rows);
    const dirty = [...new Set([...Object.keys(remarks), ...Object.keys(saved)])].some((k) => (remarks[k] || "") !== (saved[k] || ""));
    const busy = loading || fetching;
    const active = quick !== "all" || query || Object.keys(filters).length > 0;

    const clear = () => { setQuick("all"); setCustom({ from: "", to: "" }); setSearch(""); setFilters({}); closeFilter(); };
    const applyFilter = (set) => {
        setFilters((prev) => {
            const next = { ...prev };
            if (!set.size || set.size === popup.values.length) delete next[popup.key];
            else next[popup.key] = set;
            return next;
        });
        closeFilter();
    };
    const openFilter = (e, key) => {
        e.stopPropagation();
        if (popup?.key === key) return closeFilter();
        const values = [...new Set(allRows.map((r) => dtCellText(r, key)))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        setPopup({ key, values, anchor: e.currentTarget.closest("th") });
    };

    const handleExport = () => exportExcel({
        fileName: "Yarn_Daily_Transaction",
        sheetName: "Daily Transaction",
        title: "DAILY YARN TRANSACTION",
        info: `Generated: ${new Date().toLocaleString("en-GB")}   |   Days: ${rows.length} of ${allRows.length}${loadError || fetchError ? "   |   WARNING: data is incomplete" : ""}`,
        totalLabel: "TOTAL",
        columns: DT_COLUMNS.map((c) => ({ ...c, key: c.key === "dateLabel" ? "date" : c.key, date: c.key === "dateLabel", color: c.color || "#000000", align: c.key === "remarks" ? "left" : "center" })),
        rows: rows.map((r) => ({ ...r, opening: r.slNo === 1 ? r.opening : null })),
    });

    const panel = { background: "#fff", border: "1px solid #d0d0d0", borderRadius: 6, padding: "8px 12px", marginBottom: 8, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 };
    const btn = (on) => ({ padding: "5px 14px", fontSize: 12, fontWeight: 600, borderRadius: 4, cursor: "pointer", border: `1px solid ${on ? "#1a73e8" : "#d0d0d0"}`, background: on ? "#1a73e8" : "#fff", color: on ? "#fff" : "#444" });
    const cell = { padding: "7px 8px", fontSize: 13, textAlign: "center", color: THEME.text, background: THEME.cell, borderRight: LINE, borderBottom: LINE, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
    const stick = (pos, h) => ({ ...cell, ...pos, position: "sticky", zIndex: 3, height: h, background: THEME.head, fontWeight: 700 });
    const qty = (n) => (n ? fmtTotal(n) : "-");

    const sumRow = (label, values, top) => (
        <tr>
            <td colSpan={DT_LABEL_SPAN} style={{ ...stick({ top }, DT_SUM_ROW_H), textAlign: "right", padding: "0 8px" }}>{label}</td>
            {DT_COLUMNS.slice(DT_LABEL_SPAN).map((c) => <td key={c.key} style={{ ...stick({ top }, DT_SUM_ROW_H), textAlign: "right", padding: "0 8px" }}>{c.numeric ? fmtTotal(values[c.key]) : ""}</td>)}
        </tr>
    );

    return (
        <>
            <div style={panel}>
                <b>QUICK FILTER:</b>
                {DT_QUICK_FILTERS.map((q) => <button key={q.key} type="button" style={btn(quick === q.key)} onClick={() => setQuick(q.key)}>{q.label}</button>)}
                {quick === "custom" && ["from", "to"].map((k) => <input key={k} type="date" aria-label={k} value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value })} />)}
            </div>

            <div style={panel}>
                <input style={{ padding: "6px 10px", border: "1px solid #d0d0d0", borderRadius: 4, flex: 1, maxWidth: 380 }} placeholder="Search date, supplier, lot, count, remarks..." value={search} onChange={(e) => setSearch(e.target.value)} />
                {active && <button type="button" style={btn()} onClick={clear}>Clear</button>}
                <button type="button" style={btn(showLines)} onClick={() => setShowLines(!showLines)}>{showLines ? "Hide lot details" : "Show lot details"}</button>
                <span style={{ marginLeft: "auto" }} />
                {dirty && <><button type="button" style={btn()} onClick={() => { setRemarks(saved); setEditing(null); }}>Discard</button><button type="button" style={btn(true)} onClick={() => setSaved(remarks)}>Save</button></>}
                <ExportButton onExport={handleExport} disabled={busy || !rows.length} />
            </div>

            {fetchError && <div role="alert" style={{ ...panel, color: "#991b1b" }}>Delivery history failed to load: {fetchError}</div>}

            <div ref={wrapperRef} onScroll={closeFilter} style={{ height: tableHeight, overflow: "auto", background: "#fff", border: LINE, borderRadius: 6 }}>
                <table style={{ width: "100%", minWidth: DT_TABLE_MIN_WIDTH, tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0 }}>
                    <colgroup>{DT_COLUMNS.map((c) => <col key={c.key} style={{ width: c.width }} />)}</colgroup>
                    <thead>
                        {sumRow("SUM OF TOTAL >>", totalSums, 0)}
                        {sumRow("SUM OF FILTERED >>", shownSums, DT_SUM_ROW_H)}
                        <tr>
                            {DT_COLUMNS.map((c) => (
                                <th key={c.key} style={{ ...stick({ top: DT_SUM_ROW_H * 2 }, DT_HEAD_ROW_H), whiteSpace: "normal", fontSize: 12 }}>
                                    {c.label}{" "}
                                    <button type="button" title={`Filter ${c.label}`} onClick={(e) => openFilter(e, c.key)} style={{ border: "none", cursor: "pointer", background: filters[c.key] ? "#fbbf24" : "#fff" }}>▾</button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {!rows.length && <tr><td colSpan={DT_COLUMNS.length} style={{ ...cell, padding: 40 }}>{busy ? "Loading..." : "No records found."}</td></tr>}
                        {rows.map((r) => {
                            const hit = query ? r.lines.filter((l) => lineText(l).toLowerCase().includes(query)) : [];
                            return (
                                <React.Fragment key={r.date}>
                                    <tr>
                                        {DT_COLUMNS.map((c) => {
                                            const style = { ...cell, background: "#E8F4F4", fontWeight: 700, textAlign: c.numeric ? "right" : "center" };
                                            if (c.key !== "remarks") return <td key={c.key} style={style}>{dtCellText(r, c.key)}</td>;
                                            return (
                                                <td key={c.key} style={style} title="Double-click to edit" onDoubleClick={() => { original.current = r.remarks; setEditing(r.date); }}>
                                                    {editing === r.date ? (
                                                        <input autoFocus style={{ width: "100%" }} value={r.remarks}
                                                            onChange={(e) => setRemarks({ ...remarks, [r.date]: e.target.value })}
                                                            onBlur={() => setEditing(null)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === "Escape") setRemarks({ ...remarks, [r.date]: original.current });
                                                                if (e.key === "Enter" || e.key === "Escape") setEditing(null);
                                                            }} />
                                                    ) : r.remarks}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                    {showLines && (hit.length ? hit : r.lines).map((l) => (
                                        <tr key={l.id}>
                                            <td colSpan={4} title={lineText(l)} style={{ ...cell, textAlign: "left", paddingLeft: 24, fontSize: 12 }}>{lineText(l)}</td>
                                            {["received", "returnSpin", "returnKnit", "delivery", "ydDelivery", "ydReceived"].map((k) => <td key={k} style={{ ...cell, textAlign: "right" }}>{qty(l[k])}</td>)}
                                            <td colSpan={2} style={cell} />
                                        </tr>
                                    ))}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                    <tfoot>
                        <tr>
                            <td colSpan={DT_LABEL_SPAN} style={stick({ bottom: 0 }, DT_FOOTER_ROW_H)}>SUBTOTAL</td>
                            {DT_COLUMNS.slice(DT_LABEL_SPAN).map((c) => <td key={c.key} style={{ ...stick({ bottom: 0 }, DT_FOOTER_ROW_H), textAlign: "right" }}>{c.numeric ? fmtTotal(shownSums[c.key]) : ""}</td>)}
                        </tr>
                    </tfoot>
                </table>
            </div>
            <div style={{ paddingTop: 6, fontSize: 12, textAlign: "right" }}>Showing {rows.length} of {allRows.length} days</div>

            {popup && (
                <DtFilterPopover key={popup.key} isDate={popup.key === "dateLabel"} values={popup.values} activeSet={filters[popup.key]} anchorEl={popup.anchor}
                    onApply={applyFilter} onClose={closeFilter} dateMatches={dateMatches} DateTree={DateTree} positionUnder={positionUnder} />
            )}
        </>
    );
};