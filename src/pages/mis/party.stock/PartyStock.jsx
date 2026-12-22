import React, { useMemo, useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import KnittingGlance from "./KnittingGlance";
import DyeingGlance from "./DyeingGlance";
import AopGlance from "./AopGlance";
import useAxiosPrivate from "../../../hooks/UseAxiosPrivate";
import { MonthPicker } from "./MonthPicker";
import { FilterPopup } from "./FilterPopup";
import { FactoryPivotModal } from "../../../components/modals/FactoryPivotModal";

const BORDER_COLOR = "#b9c2c7";
const HEADER_BG = "#1E6B3A";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* ===================================================================
   NEW LOCATIONS & METRICS
   =================================================================== */
const YARN_STORE_KEY = "yarnStoreOrder";
const OPTIONAL_KEYS = new Set([YARN_STORE_KEY, "finishFabric"]);

/* yarn warehouse stock comes from the yarn stock status API (PI/LC-wise table) */
const YARN_STOCK_API = "/api/yarn-stock/table";
/* same START_DATE as the Yarn Stock Status page (assign / delivery / return counted from this date) */
const YARN_STOCK_START_DATE = "2026-11-21";

/* field names of /api/yarn-stock/table rows (same fields the Yarn Stock Status page reads).
   Aliases are matched after norm() (lowercase, no spaces / symbols). */
const YARN_STOCK_FIELDS = {
    yarnReceived: ["received", "yarnreceived", "yarnreceivedqty", "receivedqty"],
    returnSpinning: ["returnspinning", "returntospinning"],
    yarnIssued: ["deliveryknitting", "yarndeliveryqtyknitting", "yarndeliveryqty", "yarnissued"],
    yarnReturned: ["returnfromknitting", "returnreceivedqtyknitting", "returnreceivedqty", "yarnreturned"],
    deliveryForYd: ["deliveryforyd"],
    returnFromYd: ["returnfromyd"],
};

/* tabs that should send orderType to the pivot API */
const ORDER_TYPE_KEYS = new Set(["knittingOrder", "dyeingOrder", "aopOrder", "yarnDyeingOrder"]);

/* ---------- helpers ---------- */
const round2 = (v) => {
    const n = Math.round((Number(v) || 0) * 100) / 100;
    return Math.abs(n) < 0.005 ? 0 : n;
};

const fmt = (v) =>
    Number(v || 0).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });

const pctCell = (v) => `${(Number(v) || 0).toFixed(2)}%`;

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");

const fmtYmd = (s) => {
    if (!s) return "";
    const [y, m, d] = String(s).split("-");
    return `${d}-${MON[Number(m) - 1]}-${y}`;
};

const prevDay = (s) => {
    const [y, m, d] = String(s).split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d - 1));
    return dt.toISOString().slice(0, 10);
};

const pickMetric = (dt, aliases) => {
    const map = {};
    Object.keys(dt || {}).forEach((k) => {
        map[norm(k)] = dt[k];
    });
    for (const a of aliases) {
        if (map[a] !== undefined && Number(map[a])) return Number(map[a]) || 0;
    }
    return 0;
};

const extractBody = (res) => {
    const data = res?.data || res;
    if (Array.isArray(data)) return { data };
    if (data && typeof data === "object" && "data" in data && !Array.isArray(data.data)) {
        return data.data || {};
    }
    return data || {};
};

/* rows of an API body: data / rows / table */
const pickRows = (body) => {
    if (Array.isArray(body?.data)) return body.data;
    if (Array.isArray(body?.rows)) return body.rows;
    if (Array.isArray(body?.table)) return body.table;
    return [];
};

/* number from a value that may be written like "1,234.50" */
const numOf = (v) => {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0;
    const n = Number(String(v ?? "").replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : 0;
};

/* reads one number from a yarn stock row: first alias that exists on the row */
const pickField = (normRow, aliases) => {
    for (const a of aliases) {
        if (normRow[a] !== undefined && normRow[a] !== null && normRow[a] !== "") return numOf(normRow[a]);
    }
    return 0;
};

/* one yarn stock row -> the numbers the Glance needs (same rules as the Yarn Stock Status page) */
const yarnRowMetrics = (row) => {
    const n = {};
    Object.keys(row || {}).forEach((k) => {
        n[norm(k)] = row[k];
    });
    const m = {};
    Object.entries(YARN_STOCK_FIELDS).forEach(([k, aliases]) => {
        m[k] = pickField(n, aliases);
    });
    // physical stock: backend value first (includes yarn dye delivery / return), formula as fallback
    const calc = row?.calculatedPhysicalBalance;
    m.partyStock =
        calc !== undefined && calc !== null && calc !== ""
            ? numOf(calc)
            : m.yarnReceived - m.returnSpinning - m.yarnIssued - m.deliveryForYd + m.yarnReturned + m.returnFromYd;
    return m;
};

const getZoom = (el) => {
    let z = 1;
    let n = el;
    while (n && n.nodeType === 1) {
        const v = parseFloat(window.getComputedStyle(n).zoom);
        if (v && !isNaN(v)) z *= v;
        n = n.parentElement;
    }
    return z || 1;
};

const anchorOf = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, bottom: r.bottom, zoom: getZoom(el) };
};

const factoryMetrics = (list, metrics) => {
    const merged = new Map();
    (Array.isArray(list) ? list : []).forEach((f) => {
        const name = String(f?.factoryName ?? "").trim();
        const key = name.toLowerCase();
        const t = buildTotals(f);
        if (!merged.has(key)) merged.set(key, { name, totals: {} });
        const entry = merged.get(key);
        Object.entries(t).forEach(([k, v]) => {
            entry.totals[k] = (entry.totals[k] || 0) + v;
        });
    });
    const out = new Map();
    merged.forEach(({ name, totals }, key) => {
        const m = {};
        Object.entries(metrics).forEach(([k, aliases]) => {
            m[k] = round2(pickMetric(totals, aliases));
        });
        out.set(key, { name, m });
    });
    return out;
};

const hasActivity = (m) => Object.values(m).some((v) => v !== 0);

const buildTotals = (f) => {
    const out = {};
    if (Array.isArray(f?.deliveryTypeWiseTotal)) {
        f.deliveryTypeWiseTotal.forEach((d) => {
            const k = norm(d?.deliveryType ?? "");
            if (!k) return;
            out[k] = (out[k] || 0) + (Number(d?.totalQty) || 0);
        });
    } else if (f?.deliveryTotals && typeof f.deliveryTotals === "object") {
        Object.entries(f.deliveryTotals).forEach(([key, val]) => {
            const k = norm(key);
            out[k] = (out[k] || 0) + (Number(val) || 0);
        });
    }
    return out;
};

const standardBuild = (orderKey, metrics, derive) => (ds) => {
    const rows = [];
    factoryMetrics(ds[orderKey], metrics).forEach(({ name, m }) => {
        if (!hasActivity(m)) return;
        rows.push({ factoryName: name, ...m, ...derive(m) });
    });
    return rows;
};

const sumOf = (rows, k) => round2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));

/* ===================================================================
   DATA LOADING
   - each API result is shown as soon as it arrives
   - cached data is shown at once, then refreshed in the background
   - the same request is never sent twice at the same time
   =================================================================== */
const EMPTY_STATE = { sig: "", ds: {}, open: {}, error: "", warns: [], loading: true, done: 0, total: 0 };

const usePartyStockData = ({ needs, query, openQuery, enabled, axios }) => {
    const [state, setState] = useState(EMPTY_STATE);
    const [monthOptions, setMonthOptions] = useState([]);
    const cache = useRef(new Map());
    const inflight = useRef(new Map());
    const run = useRef(0);
    const sig = `${needs.join()}|${query}|${openQuery}`;

    const load = useCallback(() => {
        if (!enabled) return;
        const id = ++run.current;
        const jobs = [];
        needs.forEach((key) => {
            jobs.push({ key, slot: "ds", q: query });
            if (openQuery !== null) jobs.push({ key, slot: "open", q: openQuery });
        });
        // yarn stock ignores the date filter, so its cache key has no query
        const idOf = (j) => (j.key === YARN_STORE_KEY ? `${j.key}|${j.slot}` : `${j.key}|${j.slot}|${j.q}`);

        const first = { sig, ds: {}, open: {}, error: "", warns: [], loading: true, done: 0, total: jobs.length };
        jobs.forEach((j) => {
            const hit = cache.current.get(idOf(j));
            if (hit) first[j.slot][j.key] = pickRows(hit);
        });
        setState(first);

        const request = (j) => {
            // yarn stock has no "opening" snapshot
            if (j.key === YARN_STORE_KEY && j.slot === "open") return Promise.resolve({ data: [] });
            const k = idOf(j);
            if (inflight.current.has(k)) return inflight.current.get(k);
            const call =
                j.key === YARN_STORE_KEY
                    ? axios.get(YARN_STOCK_API, { params: { fromDate: YARN_STOCK_START_DATE } })
                    : axios.get(`/api/mis-party-stock/${j.key}${j.q}`);
            const p = call
                .then((res) => {
                    const body = extractBody(res);
                    if (body.success === false || (body.type && body.type !== "success")) {
                        throw new Error(body.message || "API returned an error");
                    }
                    if (inflight.current.get(k) === p) cache.current.set(k, body);
                    return body;
                })
                .finally(() => {
                    if (inflight.current.get(k) === p) inflight.current.delete(k);
                });
            inflight.current.set(k, p);
            return p;
        };

        const months = new Map();
        const tasks = jobs.map((j) =>
            request(j)
                .then((body) => {
                    if (id !== run.current) return;
                    setState((s) => ({ ...s, [j.slot]: { ...s[j.slot], [j.key]: pickRows(body) } }));
                    if (Array.isArray(body.months) && body.months.length) {
                        body.months.forEach((mo) => months.set(mo.key, mo));
                        setMonthOptions(Array.from(months.values()));
                    }
                })
                .catch((e) => {
                    if (id !== run.current) return;
                    const msg = e?.response?.data?.message || e?.message || "Failed to load data";
                    // only the summary tab (more than one source) tolerates optional failures
                    if (needs.length > 1 && OPTIONAL_KEYS.has(j.key)) {
                        setState((s) => ({
                            ...s,
                            [j.slot]: { ...s[j.slot], [j.key]: [] },
                            warns: Array.from(new Set([...s.warns, `${j.key}: ${msg}`])),
                        }));
                    } else {
                        setState((s) => ({ ...s, error: msg }));
                    }
                })
                .finally(() => {
                    // one more request finished (success or failure)
                    if (id === run.current) setState((s) => ({ ...s, done: s.done + 1 }));
                })
        );

        Promise.all(tasks).then(() => {
            if (id === run.current) setState((s) => ({ ...s, loading: false }));
        });
    }, [sig, enabled, axios]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        load();
    }, [load]);

    const reload = useCallback(() => {
        cache.current.clear();
        inflight.current.clear();
        load();
    }, [load]);

    const cur = state.sig === sig ? state : EMPTY_STATE;
    return {
        datasets: cur.ds,
        openingDatasets: cur.open,
        loading: cur.loading,
        done: cur.done,
        total: cur.total,
        error: cur.error,
        warning: cur.warns.join("  |  "),
        monthOptions,
        reload,
    };
};

/* ---------- table / header styles ---------- */
const cellStyle = {
    border: `2px solid ${BORDER_COLOR}`,
    padding: "7px 10px",
    verticalAlign: "middle",
    textAlign: "center",
    fontSize: "13px",
    color: "#1F2937",
    fontVariantNumeric: "tabular-nums",
    boxSizing: "border-box",
    backgroundColor: "#ffffff",
};

const headerCellStyle = {
    ...cellStyle,
    position: "sticky",
    top: 0,
    zIndex: 20,
    backgroundColor: HEADER_BG,
    color: "#ffffff",
    fontWeight: 700,
    fontSize: "12px",
    textTransform: "uppercase",
    letterSpacing: ".4px",
    whiteSpace: "nowrap",
    padding: "9px 10px",
};

/* ===================================================================
   GENERIC TABLE BODY
   =================================================================== */
const StaticBody = ({ rows, totals, columns, showTotal = true, onRowClick, rowTitle }) => {
    const renderValue = (c, r) => {
        const v = r[c.key];
        if (r.pending && c.kind !== "text" && c.kind !== "serial") return "…";
        if (c.kind === "text" || c.kind === "serial") return v;
        if (c.kind === "count") return Number(v) || 0;
        if (c.kind === "pct") return pctCell(v);
        if (c.kind === "stock") return Number(v) < 0 ? `(${fmt(Math.abs(v))})` : fmt(v);
        if (c.kind === "open") {
            if (!Number(v)) return "-";
            return Number(v) < 0 ? `(${fmt(Math.abs(v))})` : fmt(v);
        }
        return Number(v) ? fmt(v) : "-";
    };

    const styleOf = (c, r, idx) => {
        const base = { ...cellStyle, backgroundColor: idx % 2 === 1 ? "#F2F7F4" : "#ffffff" };
        if (c.kind === "text") {
            return {
                ...base,
                textAlign: "left",
                fontWeight: 600,
                ...(onRowClick && rowTitle ? { color: "#1D4ED8", textDecoration: "underline" } : {}),
            };
        }
        if (c.kind === "stock") {
            return { ...base, backgroundColor: "#FBF0CD", fontWeight: 700, ...(Number(r[c.key]) < 0 ? { color: "#8C1D2F" } : {}) };
        }
        if (c.kind === "open") {
            return { ...base, backgroundColor: "#E0F2FE", fontWeight: 700, ...(Number(r[c.key]) < 0 ? { color: "#8C1D2F" } : {}) };
        }
        if (c.kind === "pct") return { ...base, backgroundColor: "#CEFAE5" };
        return base;
    };

    if (!rows.length) {
        return (
            <tbody>
                <tr>
                    <td colSpan={columns.length} style={{ ...cellStyle, padding: 40, color: "#6b7280", backgroundColor: "#fafafa" }}>
                        No data found.
                    </td>
                </tr>
            </tbody>
        );
    }

    const footStyle = {
        ...cellStyle,
        position: "sticky",
        bottom: 0,
        zIndex: 15,
        backgroundColor: "#E8F5E9",
        fontWeight: 700,
    };

    return (
        <>
            <tbody>
                {rows.map((r, idx) => (
                    <tr
                        key={r.id ?? `${r.factoryName}-${idx}`}
                        onClick={onRowClick ? () => onRowClick(r) : undefined}
                        title={onRowClick ? rowTitle || "Click to open this tab" : undefined}
                        style={onRowClick ? { cursor: "pointer" } : undefined}
                    >
                        {columns.map((c) => (
                            <td key={c.key} style={styleOf(c, r, idx)}>
                                {renderValue(c, r)}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
            {showTotal && (
                <tfoot>
                    <tr>
                        {columns.map((c) => {
                            let val = "";
                            if (c.kind === "text") val = "TOTAL";
                            else if (c.kind === "serial") val = "";
                            else if (c.kind === "count") val = Number(totals[c.key]) || 0;
                            else if (c.kind === "pct") val = pctCell(totals[c.key]);
                            else if (c.kind === "stock" || c.kind === "open")
                                val = Number(totals[c.key]) < 0 ? `(${fmt(Math.abs(totals[c.key]))})` : fmt(totals[c.key]);
                            else val = fmt(totals[c.key]);
                            return (
                                <td key={c.key} style={{ ...footStyle, textAlign: c.kind === "text" ? "left" : "center" }}>
                                    {val}
                                </td>
                            );
                        })}
                    </tr>
                </tfoot>
            )}
        </>
    );
};

/* ===================================================================
   TABS CONFIGURATION
   =================================================================== */
const KNIT_METRICS = {
    yarnDelivery: ["yarndelivery"],
    yarnReturn: ["yarnreturn"],
    greyReceived: ["greyfabricreceived"],
};
const DYE_METRICS = {
    greyDelivery: ["greydelivery"],
    greyReturn: ["greyreturn"],
    greyReceived: ["greyreceived"],
    finishReceived: ["finishreceived"],
};
const AOP_METRICS = {
    sentForAop: ["sentforaop"],
    returnFromAop: ["returnfromaop"],
    receivedFromAop: ["receivedfromaop"],
    finishReceived: ["aopfinishfabricrcvd", "finishreceivedfromaop", "aopfinishreceived"],
};
const YD_METRICS = {
    ydDelivery: ["yarndeliveryforyarndye"],
    ydReturn: ["yarnreturnfromyarndye"],
    ydReceived: ["yarnreceivedfromyarndye"],
    ydFinish: ["finishreceived"],
};

const deriveKnit = (m) => ({
    partyStock: round2(m.yarnDelivery - m.yarnReturn - m.greyReceived),
});
const deriveDye = (m) => ({
    processLoss: m.greyReceived ? round2(((m.greyReceived - m.finishReceived) / m.greyReceived) * 100) : 0,
    partyStock: round2(m.greyDelivery - m.greyReturn - m.greyReceived),
});
const deriveAop = (m) => ({
    partyStock: round2(m.sentForAop - m.returnFromAop - m.receivedFromAop),
});
const deriveYd = (m) => ({
    partyStock: round2(m.ydDelivery - m.ydReturn - m.ydReceived),
});

/* yarn warehouse: rows of /api/yarn-stock/table (PI / LC / Lot wise) added up per SUPPLIER,
   so the tab lists suppliers the same way the other tabs list factories.
   Store Stock = physical stock of the Yarn Stock Status page. */
const YARN_STORE_SUM_KEYS = ["yarnReceived", "returnSpinning", "yarnIssued", "yarnReturned", "partyStock"];

const yarnStoreBuild = (ds) => {
    const list = Array.isArray(ds[YARN_STORE_KEY]) ? ds[YARN_STORE_KEY] : [];
    if (!list.length) return [];
    const bySupplier = new Map();
    list.forEach((row) => {
        const name = String(row?.supplierName ?? "").trim() || "(No Supplier)";
        const key = name.toLowerCase();
        if (!bySupplier.has(key)) {
            const empty = {};
            YARN_STORE_SUM_KEYS.forEach((k) => (empty[k] = 0));
            bySupplier.set(key, { factoryName: name, ...empty });
        }
        const entry = bySupplier.get(key);
        const m = yarnRowMetrics(row);
        YARN_STORE_SUM_KEYS.forEach((k) => {
            entry[k] += m[k] || 0;
        });
    });
    const rows = [];
    bySupplier.forEach((entry) => {
        const m = {};
        YARN_STORE_SUM_KEYS.forEach((k) => {
            entry[k] = round2(entry[k]);
            m[k] = entry[k];
        });
        if (!hasActivity(m)) return;
        rows.push(entry);
    });
    return rows.sort((x, y) => x.factoryName.toLowerCase().localeCompare(y.factoryName.toLowerCase()));
};

const KNITTING_TAB = {
    key: "knittingOrder",
    label: "Knitting",
    title: "Knitting Party Stock",
    fileName: "Knitting_Party_Stock",
    unit: "factories",
    Component: KnittingGlance,
    needs: ["knittingOrder"],
    sumKeys: Object.keys(KNIT_METRICS),
    derive: deriveKnit,
    build: standardBuild("knittingOrder", KNIT_METRICS, deriveKnit),
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Factory Name", kind: "text" },
        { key: "yarnDelivery", label: "Yarn Delivery", kind: "num" },
        { key: "yarnReturn", label: "Yarn Return", kind: "num" },
        { key: "greyReceived", label: "Grey Received", kind: "num" },
        { key: "partyStock", label: "Party Stock", kind: "stock" },
    ],
};

const DYEING_TAB = {
    key: "dyeingOrder",
    label: "Dyeing",
    title: "Dyeing Party Stock",
    fileName: "Dyeing_Party_Stock",
    unit: "factories",
    Component: DyeingGlance,
    needs: ["dyeingOrder"],
    sumKeys: Object.keys(DYE_METRICS),
    derive: deriveDye,
    build: standardBuild("dyeingOrder", DYE_METRICS, deriveDye),
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Factory Name", kind: "text" },
        { key: "greyDelivery", label: "Grey Delivery", kind: "num" },
        { key: "greyReturn", label: "Grey Return", kind: "num" },
        { key: "greyReceived", label: "Grey Received", kind: "num" },
        { key: "finishReceived", label: "Finish Received", kind: "num" },
        { key: "processLoss", label: "Process Loss", kind: "pct" },
        { key: "partyStock", label: "Party Stock", kind: "stock" },
    ],
};

const AOP_TAB = {
    key: "aopOrder",
    label: "AOP",
    title: "AOP Party Stock",
    fileName: "AOP_Party_Stock",
    unit: "factories",
    Component: AopGlance,
    needs: ["aopOrder"],
    sumKeys: Object.keys(AOP_METRICS),
    derive: deriveAop,
    build: standardBuild("aopOrder", AOP_METRICS, deriveAop),
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Factory Name", kind: "text" },
        { key: "sentForAop", label: "Sent For AOP", kind: "num" },
        { key: "returnFromAop", label: "Return From AOP", kind: "num" },
        { key: "receivedFromAop", label: "Received From AOP", kind: "num" },
        { key: "finishReceived", label: "Finish Received From AOP", kind: "num" },
        { key: "partyStock", label: "Party Stock", kind: "stock" },
    ],
};

const YARN_DYE_TAB = {
    key: "yarnDyeingOrder",
    label: "Yarn Dyeing ",
    title: "Yarn Stock (Y/D) - Yarn Dyeing Party Stock",
    fileName: "Yarn_Stock_YD",
    unit: "factories",
    Component: StaticBody,
    needs: ["yarnDyeingOrder"],
    sumKeys: Object.keys(YD_METRICS),
    derive: deriveYd,
    build: standardBuild("yarnDyeingOrder", YD_METRICS, deriveYd),
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Factory Name", kind: "text" },
        { key: "ydDelivery", label: "Yarn Delivery For Yarn Dye", kind: "num" },
        { key: "ydReturn", label: "Yarn Return From Yarn Dye", kind: "num" },
        { key: "ydReceived", label: "Yarn Received From Yarn Dye", kind: "num" },
        { key: "ydFinish", label: "Finish Received", kind: "num" },
        { key: "partyStock", label: "Party Stock", kind: "stock" },
    ],
};

const YARN_STORE_TAB = {
    key: "yarnStore",
    label: "Yarn Store Stock",
    title: "Yarn Store Stock (Supplier Wise)",
    fileName: "Yarn_Store_Stock",
    unit: "suppliers",
    Component: StaticBody,
    noPivot: true,
    needs: [YARN_STORE_KEY],
    sumKeys: YARN_STORE_SUM_KEYS,
    // every column (stock too) is a plain sum of the supplier rows
    derive: () => ({}),
    build: yarnStoreBuild,
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Supplier Name", kind: "text" },
        { key: "yarnReceived", label: "Yarn Received", kind: "num" },
        { key: "returnSpinning", label: "Return To Spinning", kind: "num" },
        { key: "yarnIssued", label: "Delivery (Knitting)", kind: "num" },
        { key: "yarnReturned", label: "Return (Knitting)", kind: "num" },
        { key: "partyStock", label: "Store Stock", kind: "stock" },
    ],
};

const FINISH_METRICS = {
    dyeingFinish: ["dyeingfinishreceived"],
    aopFinish: ["aopfinishreceived"],
};
const FINISH_TAB = {
    key: "finishFabric",
    label: "Finish Fabric",
    title: "Finish Fabric Stock (Garments Factory Wise)",
    fileName: "Finish_Fabric_Stock",
    unit: "factories",
    Component: StaticBody,
    detailTab: true,
    needs: ["finishFabric"],
    sumKeys: Object.keys(FINISH_METRICS),
    derive: (m) => ({ totalFinish: round2(m.dyeingFinish + m.aopFinish) }),
    build: (ds) => {
        const rows = [];
        factoryMetrics(ds.finishFabric, FINISH_METRICS).forEach(({ name, m }) => {
            if (!hasActivity(m)) return;
            rows.push({ factoryName: name, ...m, totalFinish: round2(m.dyeingFinish + m.aopFinish) });
        });
        return rows.sort((x, y) => x.factoryName.toLowerCase().localeCompare(y.factoryName.toLowerCase()));
    },
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Garments Factory", kind: "text" },
        { key: "dyeingFinish", label: "Dyeing Finish Received", kind: "num" },
        { key: "aopFinish", label: "AOP Finish Received", kind: "num" },
        { key: "totalFinish", label: "Total Finish Fabric Rcvd", kind: "stock" },
    ],
};

const SUMMARY_TAB = {
    key: "summary",
    label: "Summary",
    title: "Party Stock Summary",
    fileName: "Party_Stock_Summary",
    unit: "stock types",
    Component: StaticBody,
    showTotal: false,
    rowTab: true,
    needs: ["knittingOrder", "dyeingOrder", "aopOrder", "yarnDyeingOrder", YARN_STORE_KEY, "finishFabric"],
    sumKeys: ["factories", "opening", "delivery", "ret", "received", "finishReceived", "stock"],
    derive: () => ({}),
    build: (ds, openDs = {}) => {
        const k = KNITTING_TAB.build(ds);
        const d = DYEING_TAB.build(ds);
        const a = AOP_TAB.build(ds);
        const y = YARN_DYE_TAB.build(ds);
        const s = YARN_STORE_TAB.build(ds);
        const f = FINISH_TAB.build(ds);
        const finishTotal = sumOf(f, "totalFinish");

        const openYarn = sumOf(KNITTING_TAB.build(openDs), "partyStock");
        const openDye = sumOf(DYEING_TAB.build(openDs), "partyStock");
        const openAop = sumOf(AOP_TAB.build(openDs), "partyStock");
        const openYd = sumOf(YARN_DYE_TAB.build(openDs), "partyStock");
        const openStore = sumOf(YARN_STORE_TAB.build(openDs), "partyStock");
        const openFinish = sumOf(FINISH_TAB.build(openDs), "totalFinish");

        return [
            {
                id: "store", tabKey: YARN_STORE_TAB.key, label: "YARN STOCK (WARE-HOUSE)", factories: s.length,
                opening: openStore,
                delivery: sumOf(s, "yarnIssued"), ret: sumOf(s, "yarnReturned"), received: sumOf(s, "yarnReceived"),
                finishReceived: 0, stock: round2(openStore + sumOf(s, "partyStock")),
            },
            {
                id: "yarn", tabKey: KNITTING_TAB.key, label: "KNITTING STOCK (GRIGE & YARN)", factories: k.length,
                opening: openYarn,
                delivery: sumOf(k, "yarnDelivery"), ret: sumOf(k, "yarnReturn"), received: sumOf(k, "greyReceived"),
                finishReceived: 0, stock: round2(openYarn + sumOf(k, "partyStock")),
            },
            {
                id: "yd", tabKey: YARN_DYE_TAB.key, label: "YARN DYED STOCK (YARN)", factories: y.length,
                opening: openYd,
                delivery: sumOf(y, "ydDelivery"), ret: sumOf(y, "ydReturn"), received: sumOf(y, "ydReceived"),
                finishReceived: sumOf(y, "ydFinish"), stock: round2(openYd + sumOf(y, "partyStock")),
            },
            {
                id: "dyeing", tabKey: DYEING_TAB.key, label: "DYEING STOCK (GRIGE & FINISH)", factories: d.length,
                opening: openDye,
                delivery: sumOf(d, "greyDelivery"), ret: sumOf(d, "greyReturn"), received: sumOf(d, "greyReceived"),
                finishReceived: sumOf(d, "finishReceived"), stock: round2(openDye + sumOf(d, "partyStock")),
            },
            {
                id: "aop", tabKey: AOP_TAB.key, label: "AOP STOCK (GRIGE & FINISH)", factories: a.length,
                opening: openAop,
                delivery: sumOf(a, "sentForAop"), ret: sumOf(a, "returnFromAop"), received: sumOf(a, "receivedFromAop"),
                finishReceived: sumOf(a, "finishReceived"), stock: round2(openAop + sumOf(a, "partyStock")),
            },
            {
                id: "finish", tabKey: FINISH_TAB.key, label: "FINISH FAB. STOCK (IN-HOUSE)", factories: f.length,
                opening: openFinish,
                delivery: 0, ret: 0, received: 0,
                finishReceived: finishTotal, stock: round2(openFinish + finishTotal),
            },
        ];
    },
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "label", label: "Stock Type", kind: "text" },
        { key: "factories", label: "Factories", kind: "count" },
        { key: "opening", label: "Opening Qty", kind: "open" },
        { key: "delivery", label: "Delivery / Sent", kind: "num" },
        { key: "ret", label: "Return", kind: "num" },
        { key: "received", label: "Received", kind: "num" },
        { key: "finishReceived", label: "Finish Received", kind: "num" },
        { key: "stock", label: "Party Stock", kind: "stock" },
    ],
};

/* ===================================================================
   PARENT COMPONENT
   =================================================================== */
const TABS = [SUMMARY_TAB, YARN_STORE_TAB, KNITTING_TAB, YARN_DYE_TAB, DYEING_TAB, AOP_TAB, FINISH_TAB];

const UNIT_LABEL = { "stock types": "Stock types", suppliers: "Suppliers", stores: "Stores", factories: "Factories" };

const textOf = (col, row) => {
    const v = row[col.key];
    if (col.kind === "text") return String(v ?? "");
    if (col.kind === "serial") return String(v);
    if (col.kind === "count") return String(Number(v) || 0);
    if (col.kind === "pct") return pctCell(v);
    return fmt(v);
};

const sortOf = (col, row) => {
    const v = row[col.key];
    return col.kind === "text" ? String(v ?? "").toLowerCase() : Number(v) || 0;
};

const matches = (row, cols, filters, skipKey) =>
    cols.every((c) => {
        if (c.key === skipKey) return true;
        const sel = filters[c.key];
        return !sel || sel.includes(textOf(c, row));
    });

const PartyStockGlance = () => {
    const [activeKey, setActiveKey] = useState(TABS[0].key);
    const [filters, setFilters] = useState({});
    const [sort, setSort] = useState(null);
    const [openFilter, setOpenFilter] = useState(null);
    const [exporting, setExporting] = useState(false);
    const [detailFactory, setDetailFactory] = useState(null);
    const [detailOrderType, setDetailOrderType] = useState("");

    const [isPivotOpen, setIsPivotOpen] = useState(false);

    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [selMonths, setSelMonths] = useState([]);

    const axiosSecure = useAxiosPrivate();

    const tableWrapRef = useRef(null);
    const [tableHeight, setTableHeight] = useState(null);

    const cfg = useMemo(() => TABS.find((o) => o.key === activeKey) || TABS[0], [activeKey]);
    const { columns, Component } = cfg;
    const showTotal = cfg.showTotal !== false;

    const monthsKey = selMonths.join(",");
    const dateInvalid = !!(dateFrom && dateTo && dateFrom > dateTo);

    const periodStart = useMemo(() => {
        const c = [];
        if (dateFrom) c.push(dateFrom);
        if (selMonths.length) c.push(`${[...selMonths].sort()[0]}-01`);
        return c.length ? c.sort()[0] : "";
    }, [dateFrom, selMonths]);

    const openingTo = periodStart ? prevDay(periodStart) : "";

    const params = new URLSearchParams();
    if (dateFrom) params.set("fromDate", dateFrom);
    if (dateTo) params.set("toDate", dateTo);
    if (monthsKey) params.set("months", monthsKey);
    const qs = params.toString();

    const { datasets, openingDatasets, loading, done, total, error, warning, monthOptions, reload } = usePartyStockData({
        needs: cfg.needs,
        query: qs ? `?${qs}` : "",
        openQuery: cfg.key === "summary" && openingTo ? `?toDate=${openingTo}` : null,
        enabled: !dateInvalid,
        axios: axiosSecure,
    });

    const measure = useCallback(() => {
        const el = tableWrapRef.current;
        if (!el) return;
        const zoom = getZoom(el);
        const top = el.getBoundingClientRect().top + window.scrollY;
        const avail = (window.innerHeight + window.scrollY - top) / zoom - 14;
        const h = Math.max(240, Math.floor(avail));
        setTableHeight((prev) => (prev !== null && Math.abs(prev - h) < 2 ? prev : h));
    }, []);

    // measure only when the area above the table can change, not on every render
    useLayoutEffect(() => {
        measure();
    }, [measure, activeKey, warning, dateInvalid, loading]);

    useEffect(() => {
        window.addEventListener("resize", measure);
        let ro;
        if (typeof ResizeObserver !== "undefined") {
            ro = new ResizeObserver(measure);
            ro.observe(document.body);
            ro.observe(document.documentElement);
        }
        return () => {
            window.removeEventListener("resize", measure);
            if (ro) ro.disconnect();
        };
    }, [measure]);

    useEffect(() => {
        setFilters({});
        setSort(null);
        setOpenFilter(null);
        setDetailFactory(null);
        setDetailOrderType("");
    }, [activeKey]);

    const allRows = useMemo(
        () =>
            cfg.build(datasets, openingDatasets).map((r, i) => {
                const need = cfg.rowTab ? TABS.find((t) => t.key === r.tabKey).needs[0] : null;
                const pending = !!need && (!datasets[need] || (!!openingTo && !openingDatasets[need]));
                return { serial: i + 1, ...r, pending };
            }),
        [datasets, openingDatasets, cfg, openingTo]
    );

    const filteredRows = useMemo(() => {
        const rows = allRows.filter((r) => matches(r, columns, filters, null));
        if (!sort) return rows;
        const col = columns.find((c) => c.key === sort.key);
        if (!col) return rows;
        const dir = sort.dir === "asc" ? 1 : -1;
        return [...rows].sort((a, b) => {
            const x = sortOf(col, a);
            const y = sortOf(col, b);
            if (typeof x === "string") return x.localeCompare(y) * dir;
            return (x - y) * dir;
        });
    }, [allRows, columns, filters, sort]);

    const totals = useMemo(() => {
        const m = {};
        cfg.sumKeys.forEach((k) => {
            m[k] = round2(filteredRows.reduce((s, r) => s + (Number(r[k]) || 0), 0));
        });
        return { ...m, ...cfg.derive(m) };
    }, [filteredRows, cfg]);

    const cards = useMemo(() => {
        if (cfg.key === "summary") {
            return filteredRows.map((r) => ({ key: r.id, label: r.label, value: r.stock, stock: true, pending: r.pending }));
        }
        return columns
            .filter((c) => c.kind === "num" || c.kind === "stock")
            .map((c) => ({ key: c.key, label: c.label, value: totals[c.key], stock: c.kind === "stock" }));
    }, [cfg, columns, filteredRows, totals]);

    const popupOptions = useMemo(() => {
        if (!openFilter) return [];
        const col = columns.find((c) => c.key === openFilter.key);
        if (!col) return [];
        const map = new Map();
        allRows
            .filter((r) => matches(r, columns, filters, col.key))
            .forEach((r) => map.set(textOf(col, r), sortOf(col, r)));
        return Array.from(map, ([label, sv]) => ({ label, sv })).sort((a, b) =>
            typeof a.sv === "string" ? a.sv.localeCompare(b.sv) : a.sv - b.sv
        );
    }, [openFilter, allRows, columns, filters]);

    const applyFilter = (key, arr) => {
        setFilters((prev) => {
            const n = { ...prev };
            if (arr) n[key] = arr;
            else delete n[key];
            return n;
        });
        setOpenFilter(null);
    };

    const activeCount = Object.keys(filters).length;
    const hasDateFilter = !!(dateFrom || dateTo || selMonths.length);

    const monthLabels = selMonths
        .map((k) => monthOptions.find((o) => o.key === k)?.label || k)
        .join(", ");

    const periodText =
        dateFrom || dateTo
            ? `${dateFrom ? fmtYmd(dateFrom) : "Start"} to ${dateTo ? fmtYmd(dateTo) : "End"}`
            : "";

    const openingText = cfg.key === "summary" && openingTo ? `Opening Qty = stock up to ${fmtYmd(openingTo)}` : "";

    const clearAll = () => {
        setFilters({});
        setSort(null);
        setDateFrom("");
        setDateTo("");
        setSelMonths([]);
    };

    const handleExport = async () => {
        setExporting(true);
        try {
            // loaded only when needed, so the page itself opens faster
            const { default: ExcelJS } = await import("exceljs");
            const wb = new ExcelJS.Workbook();
            const ws = wb.addWorksheet(cfg.title.slice(0, 31), {
                views: [{ state: "frozen", ySplit: 4 }],
            });
            const n = columns.length;
            const thin = { style: "thin", color: { argb: "FFB9C2C7" } };
            const border = { top: thin, left: thin, bottom: thin, right: thin };
            const center = { vertical: "middle", horizontal: "center" };

            ws.columns = columns.map((c) => ({
                width: c.kind === "text" ? 34 : c.kind === "serial" ? 7 : 22,
            }));

            ws.mergeCells(1, 1, 1, n);
            const t = ws.getCell(1, 1);
            t.value = cfg.title;
            t.font = { bold: true, size: 15, color: { argb: "FFFFFFFF" } };
            t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E6B3A" } };
            t.alignment = center;
            ws.getRow(1).height = 28;

            const filterText = Object.keys(filters)
                .map((k) => columns.find((c) => c.key === k)?.label)
                .filter(Boolean)
                .join(", ");
            ws.mergeCells(2, 1, 2, n);
            const s = ws.getCell(2, 1);
            s.value =
                `Generated: ${new Date().toLocaleString("en-GB")}   |   ` +
                `${UNIT_LABEL[cfg.unit] || "Factories"}: ${filteredRows.length} of ${allRows.length}` +
                (cfg.key === "yarnStore" ? `   |   Yarn Stock Status (from ${fmtYmd(YARN_STOCK_START_DATE)})` : "") +
                (periodText ? `   |   Period (challan date): ${periodText}` : "") +
                (monthLabels ? `   |   Months: ${monthLabels}` : "") +
                (openingText ? `   |   ${openingText}` : "") +
                (filterText ? `   |   Filtered by: ${filterText}` : "");
            s.font = { italic: true, size: 10, color: { argb: "FF374151" } };
            s.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
            ws.getRow(2).height = 30;
            ws.getRow(3).height = 6;

            const hr = ws.getRow(4);
            columns.forEach((c, i) => {
                const cell = hr.getCell(i + 1);
                cell.value = c.label;
                cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
                cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E6B3A" } };
                cell.alignment = { ...center, wrapText: true };
                cell.border = border;
            });
            hr.height = 36;

            const numFmt = (c) =>
                c.kind === "stock" || c.kind === "open"
                    ? "#,##0.00;[Red](#,##0.00);0.00"
                    : c.kind === "pct"
                        ? "0.00%"
                        : c.kind === "serial" || c.kind === "count"
                            ? "0"
                            : "#,##0.00";

            const styleCell = (cell, c, bg, bold) => {
                cell.border = border;
                cell.alignment =
                    c.kind === "text" ? { vertical: "middle", horizontal: "left" } : center;
                cell.font = { bold: !!bold || c.kind === "text", size: 11 };
                if (c.kind !== "text") cell.numFmt = numFmt(c);
                let fill = bg;
                if (!bold && c.kind === "stock") fill = "FFFBF0CD";
                if (!bold && c.kind === "open") fill = "FFE0F2FE";
                if (!bold && c.kind === "pct") fill = "FFCEFAE5";
                if (fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
            };

            filteredRows.forEach((r, ri) => {
                const row = ws.getRow(5 + ri);
                const bg = ri % 2 === 1 ? "FFF2F7F4" : "FFFFFFFF";
                columns.forEach((c, ci) => {
                    const cell = row.getCell(ci + 1);
                    const v = r[c.key];
                    cell.value = c.kind === "pct" ? v / 100 : v;
                    styleCell(cell, c, bg, false);
                });
            });

            if (showTotal) {
                const fr = ws.getRow(5 + filteredRows.length);
                columns.forEach((c, ci) => {
                    const cell = fr.getCell(ci + 1);
                    if (c.kind === "serial") cell.value = "";
                    else if (c.kind === "text") cell.value = "TOTAL";
                    else cell.value = c.kind === "pct" ? totals[c.key] / 100 : totals[c.key];
                    styleCell(cell, c, "FFE8F5E9", true);
                });
                fr.height = 22;
            }

            ws.autoFilter = {
                from: { row: 4, column: 1 },
                to: { row: 4 + filteredRows.length, column: n },
            };

            const buf = await wb.xlsx.writeBuffer();
            const blob = new Blob([buf], {
                type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${cfg.fileName}_${new Date().toISOString().slice(0, 10)}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error("Export failed", e);
            alert("Excel export failed");
        } finally {
            setExporting(false);
        }
    };

    const openCol = openFilter ? columns.find((c) => c.key === openFilter.key) : null;
    const countLabel = UNIT_LABEL[cfg.unit] || "Factories";
    const progress = total ? Math.round((done / total) * 100) : 0;
    // full "Loading..." screen only when there is nothing to show yet
    const showLoader = loading && !cfg.rowTab && !allRows.length;

    const isClickableFactoryTab =
        !cfg.noPivot &&
        (cfg.detailTab ||
            cfg.Component === StaticBody ||
            cfg.Component === KnittingGlance ||
            cfg.Component === DyeingGlance ||
            cfg.Component === AopGlance);

    const rowClick = cfg.rowTab
        ? (r) => setActiveKey(r.tabKey)
        : isClickableFactoryTab
            ? (r) => {
                setDetailFactory(r.factoryName);
                // only the 4 process tabs send an orderType; Finish Fabric / Yarn Store stay unfiltered
                setDetailOrderType(ORDER_TYPE_KEYS.has(cfg.key) ? cfg.key : "");
                setIsPivotOpen(true);
            }
            : undefined;

    const rowTitle = isClickableFactoryTab
        ? "Click to open Pivot Analysis for this factory"
        : undefined;

    return (
        <div style={{ padding: 16, fontFamily: "inherit" }}>
            <style>{`
                .ps-btn { border: 1px solid transparent; border-radius: 8px; padding: 7px 18px; font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer; line-height: 1.2; transition: background .15s ease; }
                .ps-btn:disabled { opacity: .5; cursor: not-allowed; }
                .ps-btn-ok { background: #16A34A; color: #fff; border-color: #15803D; }
                .ps-btn-ok:hover:not(:disabled) { background: #15803D; }
                .ps-btn-cancel { background: #fff; color: #B91C1C; border-color: #E5A9B4; }
                .ps-btn-cancel:hover { background: #FCEDEF; }
                .ps-btn-light { background: #fff; color: #1F2937; border-color: #b9c2c7; }
                .ps-btn-light:hover:not(:disabled) { background: #F1F5F9; }
                .ps-btn-active { background: #E8F5E9; border-color: #16A34A; color: #14532D; }

                .ps-date-wrap { display: flex; align-items: center; gap: 6px; }
                .ps-date-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .4px; color: #6B7280; }
                .ps-date { border: 1px solid #b9c2c7; border-radius: 8px; padding: 6px 10px; font-size: 13px; font-family: inherit; color: #1F2937; background: #fff; outline: none; }
                .ps-date:focus { border-color: #2563EB; box-shadow: 0 0 0 2px rgba(37,99,235,.15); }
                .ps-date.ps-date-on { border-color: #16A34A; background: #E8F5E9; }
                .ps-date.ps-date-bad { border-color: #B91C1C; background: #FCEDEF; }

                .ps-global-search { flex: 1 1 280px; min-width: 220px; box-sizing: border-box; border: 1px solid #b9c2c7; border-radius: 8px; padding: 7px 12px; font-size: 13px; font-family: inherit; color: #1F2937; background: #fff; outline: none; }
                .ps-global-search:focus { border-color: #2563EB; box-shadow: 0 0 0 2px rgba(37,99,235,.15); }

                .ps-tab { border: 1px solid #b9c2c7; background: #fff; color: #1F2937; border-radius: 8px; padding: 7px 20px; font-size: 13px; font-weight: 600; font-family: inherit; cursor: pointer; transition: background .15s ease; }
                .ps-tab:hover { background: #E8F5E9; }
                .ps-tab.ps-tab-on { background: #16A34A; color: #fff; border-color: #15803D; }

                .ps-filter-btn { border: none; background: rgba(255,255,255,.15); color: #fff; border-radius: 4px; padding: 3px 5px; margin-left: 6px; cursor: pointer; display: inline-flex; align-items: center; vertical-align: middle; }
                .ps-filter-btn:hover { background: rgba(255,255,255,.3); }
                .ps-filter-btn.ps-active { background: #FACC15; color: #1F2937; }

                .ps-popup { width: 268px; background: #fff; border: 1px solid #b9c2c7; border-radius: 10px; box-shadow: 0 12px 30px rgba(15,23,42,.25); padding: 8px; font-size: 13px; color: #1F2937; text-transform: none; letter-spacing: 0; font-weight: 400; }
                .ps-menu-btn { display: block; width: 100%; text-align: left; border: none; background: transparent; padding: 6px 8px; border-radius: 6px; font-size: 13px; cursor: pointer; font-family: inherit; color: #1F2937; }
                .ps-menu-btn:hover:not(:disabled) { background: #E8F5E9; }
                .ps-menu-btn:disabled { color: #9CA3AF; cursor: not-allowed; }
                .ps-menu-btn.ps-on { background: #DCEFD9; font-weight: 700; }
                .ps-search { width: 100%; box-sizing: border-box; border: 1px solid #93C5FD; border-radius: 6px; padding: 6px 10px; font-size: 13px; outline: none; font-family: inherit; }
                .ps-search:focus { border-color: #2563EB; box-shadow: 0 0 0 2px rgba(37,99,235,.15); }
                .ps-list { max-height: 230px; overflow-y: auto; border: 1px solid #E5E7EB; border-radius: 6px; margin-top: 8px; padding: 4px 0; }
                .ps-item { display: flex; align-items: center; gap: 8px; padding: 4px 10px; cursor: pointer; }
                .ps-item:hover { background: #F2F7F4; }
                .ps-item span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

                .ps-progress { height: 8px; border-radius: 999px; background: #E2E8F0; overflow: hidden; flex: 1; }
                .ps-progress-fill { height: 100%; min-width: 8%; border-radius: 999px; background-color: #16A34A; background-image: linear-gradient(45deg, rgba(255,255,255,.3) 25%, transparent 25%, transparent 50%, rgba(255,255,255,.3) 50%, rgba(255,255,255,.3) 75%, transparent 75%); background-size: 16px 16px; transition: width .3s ease; animation: ps-stripes .8s linear infinite; }
                @keyframes ps-stripes { from { background-position: 16px 0; } to { background-position: 0 0; } }

                .ps-card { background: #fff; border: 1px solid #b9c2c7; border-left: 5px solid #16A34A; border-radius: 10px; padding: 10px 16px; min-width: 170px; flex: 1 1 170px; box-shadow: 0 1px 3px rgba(15,23,42,.06); }
                .ps-card.ps-card-stock { border-left-color: #EAB308; background: #FFFBEB; }
                .ps-card.ps-card-count { border-left-color: #2563EB; }
                .ps-card-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #6B7280; }
                .ps-card-value { font-size: 20px; font-weight: 700; color: #1F2937; font-variant-numeric: tabular-nums; margin-top: 2px; }
            `}</style>

            <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                {TABS.map((o) => (
                    <button
                        key={o.key}
                        type="button"
                        className={`ps-tab${o.key === activeKey ? " ps-tab-on" : ""}`}
                        onClick={() => setActiveKey(o.key)}
                    >
                        {o.label}
                    </button>
                ))}
            </div>

            <div
                style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    padding: "12px 16px",
                    backgroundColor: "#F1F5F9",
                    border: `1px solid ${BORDER_COLOR}`,
                    borderRadius: 10,
                    marginBottom: 12,
                }}
            >
                <div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "#1F2937" }}>{cfg.title}</div>
                    <div style={{ fontSize: 12, color: "#6B7280" }}>
                        Showing {filteredRows.length} of {allRows.length} {cfg.unit}
                        {activeCount > 0 && ` • ${activeCount} filter${activeCount > 1 ? "s" : ""} active`}
                        {periodText && ` • Period: ${periodText}`}
                        {monthLabels && ` • Months: ${monthLabels}`}
                    </div>
                    <div style={{ fontSize: 12, color: "#6B7280" }}>
                        Date filter works on challan date
                        {cfg.key === "yarnStore" && ` • Yarn store = Yarn Stock Status (from ${fmtYmd(YARN_STOCK_START_DATE)}, date filter not applied)`}
                        {cfg.rowTab && " • Click a row to open that tab"}
                        {isClickableFactoryTab && " • Click a factory to open Pivot Analysis"}
                        {openingText && ` • ${openingText}`}
                    </div>
                    {dateInvalid && (
                        <div style={{ fontSize: 12, color: "#B91C1C", fontWeight: 600 }}>
                            From date is after To date
                        </div>
                    )}
                </div>

                <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <div className="ps-date-wrap">
                        <span className="ps-date-label">From</span>
                        <input
                            type="date"
                            className={`ps-date${dateInvalid ? " ps-date-bad" : dateFrom ? " ps-date-on" : ""}`}
                            value={dateFrom}
                            max={dateTo || undefined}
                            onChange={(e) => setDateFrom(e.target.value)}
                        />
                    </div>
                    <div className="ps-date-wrap">
                        <span className="ps-date-label">To</span>
                        <input
                            type="date"
                            className={`ps-date${dateInvalid ? " ps-date-bad" : dateTo ? " ps-date-on" : ""}`}
                            value={dateTo}
                            min={dateFrom || undefined}
                            onChange={(e) => setDateTo(e.target.value)}
                        />
                    </div>

                    <MonthPicker options={monthOptions} selected={selMonths} onApply={setSelMonths} />

                    <button
                        type="button"
                        className="ps-btn ps-btn-light"
                        onClick={clearAll}
                        disabled={!activeCount && !sort && !hasDateFilter}
                    >
                        Clear Filters
                    </button>
                    <button type="button" className="ps-btn ps-btn-light" onClick={reload} disabled={loading}>
                        {loading ? "Loading..." : "Refresh"}
                    </button>
                    <button
                        type="button"
                        className="ps-btn ps-btn-ok"
                        onClick={handleExport}
                        disabled={exporting || loading || !filteredRows.length}
                    >
                        {exporting ? "Exporting..." : "Export Excel"}
                    </button>
                </div>
            </div>

            {/* fixed height, so the table does not jump when the bar hides */}
            <div style={{ height: 18, marginBottom: 8 }}>
                {loading && !dateInvalid && (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, height: "100%" }}>
                        <div
                            className="ps-progress"
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={progress}
                        >
                            <div className="ps-progress-fill" style={{ width: `${progress}%` }} />
                        </div>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#14532D", whiteSpace: "nowrap" }}>
                            {total > 1 ? `${done} of ${total} loaded (${progress}%)` : "Loading..."}
                        </span>
                    </div>
                )}
            </div>

            {warning && (
                <div
                    style={{
                        marginBottom: 12,
                        padding: "10px 16px",
                        background: "#FFFBEB",
                        border: "1px solid #FDE68A",
                        borderRadius: 10,
                        fontSize: 13,
                        color: "#92400E",
                        fontWeight: 600,
                    }}
                >
                    Some data could not be loaded and is shown as empty: {warning}
                </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
                {cfg.key !== "summary" && (
                    <div className="ps-card ps-card-count">
                        <div className="ps-card-label">{countLabel}</div>
                        <div className="ps-card-value">{showLoader ? "…" : filteredRows.length}</div>
                    </div>
                )}
                {cards.map((c) => (
                    <div key={c.key} className={`ps-card${c.stock ? " ps-card-stock" : ""}`}>
                        <div className="ps-card-label">{c.label}</div>
                        <div
                            className="ps-card-value"
                            style={c.stock && c.value < 0 ? { color: "#8C1D2F" } : undefined}
                        >
                            {c.pending || showLoader ? "…" : c.value < 0 ? `(${fmt(Math.abs(c.value))})` : fmt(c.value)}
                        </div>
                    </div>
                ))}
            </div>

            <div
                ref={tableWrapRef}
                style={{
                    overflow: "auto",
                    height: tableHeight ?? 420,
                    border: `1px solid ${BORDER_COLOR}`,
                    borderRadius: 10,
                    background: "#fff",
                }}
            >
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                        <tr>
                            {columns.map((c) => {
                                const active = !!filters[c.key];
                                const sorted = sort?.key === c.key;
                                return (
                                    <th
                                        key={c.key}
                                        style={{
                                            ...headerCellStyle,
                                            textAlign: c.kind === "text" ? "left" : "center",
                                            minWidth: c.kind === "text" ? 220 : c.kind === "serial" ? 70 : 130,
                                        }}
                                    >
                                        {c.label}
                                        {sorted && (
                                            <span style={{ marginLeft: 4 }}>{sort.dir === "asc" ? "▲" : "▼"}</span>
                                        )}
                                        <button
                                            type="button"
                                            className={`ps-filter-btn${active ? " ps-active" : ""}`}
                                            title="Filter"
                                            onClick={(e) =>
                                                setOpenFilter({
                                                    key: c.key,
                                                    rect: anchorOf(e.currentTarget),
                                                })
                                            }
                                        >
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                                                <path d="M3 4h18l-7 8v6l-4 2v-8z" />
                                            </svg>
                                        </button>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>

                    {error || showLoader ? (
                        <tbody>
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    style={{
                                        ...cellStyle,
                                        padding: 40,
                                        color: error ? "#B91C1C" : "#6b7280",
                                        backgroundColor: error ? "#FCEDEF" : "#fafafa",
                                    }}
                                >
                                    {error || "Loading..."}
                                </td>
                            </tr>
                        </tbody>
                    ) : (
                        <Component
                            rows={filteredRows}
                            totals={totals}
                            columns={columns}
                            showTotal={showTotal}
                            onRowClick={rowClick}
                            rowTitle={rowTitle}
                        />
                    )}
                </table>
            </div>

            {openFilter && openCol && (
                <FilterPopup
                    key={openFilter.key}
                    col={openCol}
                    options={popupOptions}
                    selected={filters[openFilter.key]}
                    rect={openFilter.rect}
                    sort={sort}
                    onSort={(dir) => {
                        setSort({ key: openFilter.key, dir });
                        setOpenFilter(null);
                    }}
                    onApply={(arr) => applyFilter(openFilter.key, arr)}
                    onClose={() => setOpenFilter(null)}
                />
            )}

            {/* mounted only after a factory is clicked */}
            {detailFactory !== null && (
                <FactoryPivotModal
                    round2={round2}
                    HEADER_BG={HEADER_BG}
                    isOpen={isPivotOpen}
                    onClose={() => setIsPivotOpen(false)}
                    factory={detailFactory}
                    orderType={detailOrderType}
                    tabKey={activeKey}
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    monthsKey={monthsKey}
                    axiosSecure={axiosSecure}
                    norm={norm}
                />
            )}
        </div>
    );
};

export default PartyStockGlance;