import React, { useMemo, useState, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import ExcelJS from "exceljs";
import KnittingGlance from "./KnittingGlance";
import DyeingGlance from "./DyeingGlance";
import AopGlance from "./AopGlance";
import useAxiosPrivate from "../../../hooks/UseAxiosPrivate";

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
        return data.data;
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

        const ok = KNITTING_TAB.build(openDs);
        const od = DYEING_TAB.build(openDs);
        const oa = AOP_TAB.build(openDs);
        const oy = YARN_DYE_TAB.build(openDs);
        const os = YARN_STORE_TAB.build(openDs);
        const of = FINISH_TAB.build(openDs);
        const openYarn = sumOf(ok, "partyStock");
        const openDye = sumOf(od, "partyStock");
        const openAop = sumOf(oa, "partyStock");
        const openYd = sumOf(oy, "partyStock");
        const openStore = sumOf(os, "partyStock");
        const openFinish = sumOf(of, "totalFinish");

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
   FACTORY PIVOT MODAL  (click based, memory optimized)
   =================================================================== */

const PIVOT_FIELDS = [
    { key: "buyerName", label: "Buyer Name", group: "General", type: "dimension" },
    { key: "jobNo", label: "Job No", group: "General", type: "dimension" },
    { key: "styleNo", label: "Style No", group: "General", type: "dimension" },
    { key: "poNo", label: "PO No", group: "General", type: "dimension" },
    { key: "workOrderNo", label: "Work Order No", group: "General", type: "dimension" },
    { key: "orderType", label: "Order Type", group: "General", type: "dimension" },
    { key: "factoryName", label: "Work Order Factory", group: "General", type: "dimension" },

    { key: "color", label: "Color", group: "Product", type: "dimension" },
    { key: "composition", label: "Composition", group: "Product", type: "dimension" },
    { key: "lotNo", label: "Lot No", group: "Product", type: "dimension" },
    { key: "yarnCount", label: "Yarn Count", group: "Product", type: "dimension" },
    { key: "machineDia", label: "Machine Dia", group: "Product", type: "dimension" },

    { key: "deliveryType", label: "Delivery Type", group: "Delivery", type: "dimension" },
    { key: "toFactory", label: "To Factory", group: "Delivery", type: "dimension" },
    { key: "fromFactory", label: "From Factory", group: "Delivery", type: "dimension" },
    { key: "deliveryDate", label: "Delivery Date", group: "Delivery", type: "dimension" },
    { key: "deliveryMonth", label: "Delivery Month", group: "Delivery", type: "dimension" },
    { key: "challanNo", label: "Challan No", group: "Delivery", type: "dimension" },
    { key: "batchNo", label: "Batch No", group: "Delivery", type: "dimension" },

    { key: "deliveryQty", label: "Delivery Qty", group: "Quantities", type: "measure" },
    { key: "workOrderQty", label: "Work Order Qty", group: "Quantities", type: "measure" },
    { key: "orderQty", label: "Order Qty", group: "Quantities", type: "measure" },
    { key: "stockQty", label: "Party Stock Qty", group: "Quantities", type: "measure" },
    { key: "dyeingFinishQty", label: "Dyeing Finish Received", group: "Quantities", type: "measure" },
    { key: "aopFinishQty", label: "AOP Finish Received", group: "Quantities", type: "measure" },

    { key: "finishRequiredQty", label: "Finish Required Qty", group: "Requirements", type: "measure" },
    { key: "additionalQty", label: "Additional Qty", group: "Requirements", type: "measure" },
    { key: "processLoss", label: "Process Loss %", group: "Requirements", type: "measure" },
    { key: "yarnRequiredQty", label: "Yarn Required Qty", group: "Requirements", type: "measure" },
];

const FIELD_LABEL = Object.fromEntries(PIVOT_FIELDS.map((f) => [f.key, f.label]));
const FIELD_TYPE = Object.fromEntries(PIVOT_FIELDS.map((f) => [f.key, f.type]));
const AGG_LABELS = { sum: "Sum", count: "Count", avg: "Average" };
const MEASURE_AGGS = ["sum", "count", "avg"];
const AREA_LIST = ["rows", "columns", "values"];
const AREA_TITLES = { rows: "Rows", columns: "Columns", values: "Values" };

/* quantities that live on the work order composition (counted once per composition per bucket) */
const COMP_LEVEL_FIELDS = new Set(["workOrderQty", "orderQty"]);

/* requirement quantities live on the STYLE REQUIREMENT ROW, which is shared by many
   work order compositions, so they are counted once per ROW per bucket */
const ROW_LEVEL_FIELDS = new Set(["finishRequiredQty", "additionalQty", "processLoss", "yarnRequiredQty"]);

/* ---- PARTY STOCK RULES (same as the main table) ----
   stock = delivery/sent  -  return  -  received.  Finish received is shown but never counted in stock. */
const mkSign = (plus, minus) => {
    const m = {};
    plus.forEach((t) => (m[norm(t)] = 1));
    minus.forEach((t) => (m[norm(t)] = -1));
    return m;
};
const STOCK_SIGN = {
    knittingOrder: mkSign(["Yarn Delivery"], ["Yarn Return", "Grey Fabric Received"]),
    dyeingOrder: mkSign(["Grey Delivery"], ["Grey Return", "Grey Received"]),
    aopOrder: mkSign(["Sent For Aop"], ["Return From Aop", "Received From Aop"]),
    yarnDyeingOrder: mkSign(["Yarn Delivery For Yarn Dye"], ["Yarn Return From Yarn Dye", "Yarn Received From Yarn Dye"]),
};

/* default columns of the stock view: [exact delivery type, column title] */
const STOCK_VIEW = {
    knittingOrder: [
        ["Yarn Delivery", "Yarn Delivery"],
        ["Yarn Return", "Yarn Return"],
        ["Grey Fabric Received", "Grey Received"],
    ],
    dyeingOrder: [
        ["Grey Delivery", "Grey Delivery"],
        ["Grey Return", "Grey Return"],
        ["Grey Received", "Grey Received"],
        ["Finish Received", "Finish Received"],
    ],
    aopOrder: [
        ["Sent For Aop", "Sent For AOP"],
        ["Return From Aop", "Return From AOP"],
        ["Received From Aop", "Received From AOP"],
        ["AOP Finish Fabric Rcvd", "Finish Received From AOP"],
    ],
    yarnDyeingOrder: [
        ["Yarn Delivery For Yarn Dye", "Yarn Delivery For Yarn Dye"],
        ["Yarn Return From Yarn Dye", "Yarn Return From Yarn Dye"],
        ["Yarn Received From Yarn Dye", "Yarn Received From Yarn Dye"],
        ["Finish Received", "Finish Received"],
    ],
};

const normText = (s) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/* render limits - the DOM is what eats RAM, the Excel export still has everything */
const ROW_STEP = 300;
const MAX_RENDER_COLS = 100;
const MAX_POPUP_ITEMS = 300;
const SEP = "\u0001";

let uidCounter = 0;
const newUid = () => `v${Date.now().toString(36)}${uidCounter++}`;

const keyOf = (v) => (v === null || v === undefined || v === "" ? "(blank)" : String(v));

/* "aopOrder" -> "Aop Order", "yarnDyeingOrder" -> "Yarn Dyeing Order", "sent_for_aop" -> "Sent For Aop".
   Text that already has spaces (e.g. "Grey Delivery") is left exactly as it is. */
const prettyLabel = (v) => {
    if (v === null || v === undefined) return v;
    const s = String(v).trim();
    if (!s || /\s/.test(s)) return s;
    if (!/[a-z][A-Z]|[_-]/.test(s)) {
        return s === s.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s;
    }
    return s
        .replace(/[_-]+/g, " ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .split(" ")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
};

const compareKeys = (a, b) => {
    if (a === b) return 0;
    if (a === "(blank)") return 1;
    if (b === "(blank)") return -1;
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

const samePrefix = (a, b, level) => {
    for (let i = 0; i <= level; i++) if (a[i] !== b[i]) return false;
    return true;
};

const valueLabel = (v) => {
    if (v.title) return v.title;
    const t = v.types || [];
    const suffix = t.length ? ` (${t.length === 1 ? t[0] : `${t.length} types`})` : "";
    return `${AGG_LABELS[v.agg]} of ${FIELD_LABEL[v.field] || v.field}${suffix}`;
};

/* accumulator: the dedupe Set is only created when really needed (shared quantities) */
const newAcc = () => ({ sum: 0, count: 0, seen: null });

const addToAcc = (acc, rec, spec) => {
    // per-value delivery type filter
    if (spec.types.length && !spec.types.includes(rec.deliveryType)) return;

    const raw = rec[spec.field];
    if (raw === null || raw === undefined || raw === "") return;

    // Each delivery is its own record, so only shared quantities need de-duplication:
    //  - Work Order Qty / Order Qty                                   -> once per composition (_c)
    //  - Finish Required / Additional / Process Loss / Yarn Required  -> once per style requirement row (_r)
    let dedupeId;
    if (ROW_LEVEL_FIELDS.has(spec.field)) dedupeId = rec._r;
    else if (COMP_LEVEL_FIELDS.has(spec.field)) dedupeId = rec._c;

    if (dedupeId !== null && dedupeId !== undefined) {
        if (!acc.seen) acc.seen = new Set();
        if (acc.seen.has(dedupeId)) return;
        acc.seen.add(dedupeId);
    }

    if (spec.agg === "count") {
        acc.count += 1;
        return;
    }
    const n = Number(raw);
    if (Number.isNaN(n)) return;
    acc.sum += n;
    acc.count += 1;
};

const finalize = (acc, agg) => {
    if (!acc || acc.count === 0) return null;
    if (agg === "sum") return acc.sum;
    if (agg === "count") return acc.count;
    if (agg === "avg") return acc.sum / acc.count;
    return null;
};

const fmtAgg = (v, agg, field) => {
    if (v === null || v === undefined) return "";
    if (agg === "count") return String(v);
    return field === "processLoss" ? `${fmt(v)}%` : fmt(v);
};

/* NOTE: value filters are applied BEFORE this function (records are already filtered) */
const buildPivot = ({ records, config }) => {
    const rowFields = config.rows;
    const values = config.values;
    const colFields = values.length ? config.columns : [];

    const rowMap = new Map();
    const colMap = new Map();
    const colTotals = new Map();
    const grand = values.map(newAcc);

    for (let n = 0; n < records.length; n++) {
        const rec = records[n];

        const rowTuple = rowFields.map((f) => keyOf(rec[f]));
        const rk = rowTuple.join(SEP);
        let entry = rowMap.get(rk);
        if (!entry) {
            entry = { key: rk, tuple: rowTuple, cells: new Map(), total: values.map(newAcc) };
            rowMap.set(rk, entry);
        }
        if (!values.length) continue;

        let ck = "";
        if (colFields.length) {
            const colTuple = colFields.map((f) => keyOf(rec[f]));
            ck = colTuple.join(SEP);
            if (!colMap.has(ck)) colMap.set(ck, colTuple);
        } else if (!colMap.has(ck)) {
            colMap.set(ck, []);
        }

        let cell = entry.cells.get(ck);
        if (!cell) {
            cell = values.map(newAcc);
            entry.cells.set(ck, cell);
        }
        let ct = colTotals.get(ck);
        if (!ct) {
            ct = values.map(newAcc);
            colTotals.set(ck, ct);
        }

        for (let i = 0; i < values.length; i++) {
            const v = values[i];
            addToAcc(cell[i], rec, v);
            addToAcc(entry.total[i], rec, v);
            addToAcc(ct[i], rec, v);
            addToAcc(grand[i], rec, v);
        }
    }

    // no column fields -> the single "" column is only a helper, row totals already hold everything
    if (!colFields.length) {
        rowMap.forEach((e) => e.cells.clear());
        colTotals.clear();
    }

    const rowList = [...rowMap.values()].sort((a, b) => {
        for (let i = 0; i < rowFields.length; i++) {
            const c = compareKeys(a.tuple[i], b.tuple[i]);
            if (c !== 0) return c;
        }
        return 0;
    });

    const colList = colFields.length
        ? [...colMap.values()].sort((a, b) => {
              for (let i = 0; i < colFields.length; i++) {
                  const c = compareKeys(a[i], b[i]);
                  if (c !== 0) return c;
              }
              return 0;
          })
        : [];
    const colKeys = colList.map((t) => t.join(SEP));

    const n = rowList.length;
    const rowSpans = rowList.map(() => Array(rowFields.length).fill(1));
    for (let l = 0; l < rowFields.length; l++) {
        let i = 0;
        while (i < n) {
            let j = i + 1;
            while (j < n && samePrefix(rowList[i].tuple, rowList[j].tuple, l)) j++;
            rowSpans[i][l] = j - i;
            for (let k = i + 1; k < j; k++) rowSpans[k][l] = 0;
            i = j;
        }
    }

    return { rowFields, colFields, values, rowList, colList, colKeys, rowSpans, colTotals, grand };
};

const FullscreenIcon = ({ isFullscreen }) => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {isFullscreen ? (
            <>
                <path d="M8 3H5a2 2 0 0 0-2 2v3" />
                <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
                <path d="M3 16v3a2 2 0 0 0 2 2h3" />
                <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
            </>
        ) : (
            <>
                <path d="M8 3v3a2 2 0 0 1-2 2H3" />
                <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
                <path d="M3 16h3a2 2 0 0 1 2 2v3" />
                <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
            </>
        )}
    </svg>
);

const FunnelIcon = () => (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
        <path d="M3 4h18l-7 8v6l-4 2v-8z" />
    </svg>
);

const PinIcon = ({ pinned }) => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
        style={{ transform: pinned ? "none" : "rotate(45deg)", transition: "transform .15s ease" }}>
        <path d="M12 17v5" />
        <path d="M9 3h6l-1 7 3 3v2H7v-2l3-3-1-7z" />
    </svg>
);

/* Excel-style checkbox popover. selected = [] / null means "all" */
const CheckPopover = ({ anchor, options, selected, onApply, onClose }) => {
    const [search, setSearch] = useState("");
    const [draft, setDraft] = useState(() => new Set(selected && selected.length ? selected : options));

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return q ? options.filter((o) => o.toLowerCase().includes(q)) : options;
    }, [options, search]);

    // only the first items are put in the DOM (long lists like Challan No would freeze the browser)
    const shown = visible.length > MAX_POPUP_ITEMS ? visible.slice(0, MAX_POPUP_ITEMS) : visible;

    const allVisible = visible.length > 0 && visible.every((o) => draft.has(o));
    const toggleAll = () =>
        setDraft((prev) => {
            const n = new Set(prev);
            visible.forEach((o) => (allVisible ? n.delete(o) : n.add(o)));
            return n;
        });
    const toggle = (o) =>
        setDraft((prev) => {
            const n = new Set(prev);
            n.has(o) ? n.delete(o) : n.add(o);
            return n;
        });

    // everything selected -> null (= no filter = all data visible)
    const apply = () => {
        if (!draft.size) return;
        onApply(draft.size === options.length ? null : options.filter((o) => draft.has(o)));
    };

    const z = anchor.zoom || 1;
    const left = Math.max(8, Math.min(anchor.left / z, window.innerWidth / z - 284));
    const top = Math.min(anchor.bottom / z + 4, Math.max(8, window.innerHeight / z - 380));

    return (
        <>
            <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 3000, background: "transparent" }} />
            <div className="ps-popup" style={{ position: "fixed", left, top, zIndex: 3001 }} onClick={(e) => e.stopPropagation()}>
                <input autoFocus className="ps-search" placeholder="Search..." value={search} onChange={(e) => setSearch(e.target.value)} />
                <div className="ps-list">
                    <label className="ps-item" style={{ fontWeight: 700 }}>
                        <input type="checkbox" checked={allVisible} onChange={toggleAll} />
                        <span>(Select All){search.trim() ? " - search result" : ""}</span>
                    </label>
                    {shown.map((o) => (
                        <label key={o} className="ps-item" title={o}>
                            <input type="checkbox" checked={draft.has(o)} onChange={() => toggle(o)} />
                            <span>{o}</span>
                        </label>
                    ))}
                    {visible.length > shown.length && (
                        <div style={{ padding: "6px 10px", color: "#6B7280", fontSize: 11 }}>
                            Showing first {shown.length} of {visible.length}. Type in the search box to find the rest.
                        </div>
                    )}
                    {!visible.length && <div style={{ padding: 10, color: "#9CA3AF", fontSize: 12 }}>No matches</div>}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <span style={{ fontSize: 11, color: "#6B7280", marginRight: "auto" }}>
                        {draft.size} of {options.length} selected
                    </span>
                    <button type="button" className="ps-btn ps-btn-ok" onClick={apply} disabled={!draft.size}>OK</button>
                    <button type="button" className="ps-btn ps-btn-cancel" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </>
    );
};

/* Small action menu that opens when a field name is clicked */
const FieldMenu = ({ anchor, fieldKey, inRows, inColumns, valueCount, inUse, onToggleArea, onAddValue, onFilter, onRemove, onClose }) => {
    const isMeasure = FIELD_TYPE[fieldKey] === "measure";
    const z = anchor.zoom || 1;
    const left = Math.max(8, Math.min(anchor.left / z, window.innerWidth / z - 230));
    const top = Math.min(anchor.bottom / z + 4, Math.max(8, window.innerHeight / z - 260));

    const Item = ({ on, onClick, children }) => (
        <button type="button" className={`ps-menu-btn${on ? " ps-on" : ""}`} onClick={() => { onClick(); onClose(); }}>
            {children}
        </button>
    );

    return (
        <>
            <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 3000, background: "transparent" }} />
            <div className="ps-popup" style={{ position: "fixed", left, top, zIndex: 3001, width: 220 }} onClick={(e) => e.stopPropagation()}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#6B7280", textTransform: "uppercase", padding: "2px 8px 6px" }}>
                    {FIELD_LABEL[fieldKey]}
                </div>
                {isMeasure ? (
                    <Item onClick={onAddValue}>{valueCount ? "Add another to Values" : "Add to Values"}</Item>
                ) : (
                    <>
                        <Item on={inRows} onClick={() => onToggleArea("rows")}>{inRows ? "✓ In Rows (click to remove)" : "Add to Rows"}</Item>
                        <Item on={inColumns} onClick={() => onToggleArea("columns")}>{inColumns ? "✓ In Columns (click to remove)" : "Add to Columns"}</Item>
                        <Item onClick={onAddValue}>Add to Values (Count)</Item>
                        <div style={{ height: 1, background: "#E5E7EB", margin: "6px 0" }} />
                        <Item onClick={onFilter}>Filter values...</Item>
                    </>
                )}
                {inUse && (
                    <>
                        <div style={{ height: 1, background: "#E5E7EB", margin: "6px 0" }} />
                        <Item onClick={onRemove}>Remove from pivot</Item>
                    </>
                )}
            </div>
        </>
    );
};

/* Edits the API records IN PLACE (no second copy in memory), drops what is not needed
   and turns raw values into readable labels (aopOrder -> Aop Order). */
const normalizeRecords = (arr, finishFactory) => {
    // finishFactory is set only for the Finish Fabric tab (garments factory name)
    const finishNorm = finishFactory ? normText(finishFactory) : null;
    for (let i = 0; i < arr.length; i++) {
        const r = arr[i];
        r._c = r._ids?.comp ?? null; // composition id, used for de-duplication of work order / order qty
        r._r = r._ids?.row ?? null; // style requirement row id, used for de-duplication of requirement qty
        delete r._ids;
        if (r.deliveryDate) r.deliveryDate = String(r.deliveryDate).slice(0, 10);
        const qty = Number(r.deliveryQty) || 0;

        // Yarn Required Qty = (Finish Required + Additional) x (1 + Process Loss %)
        // Additional is 0 for jobs that have none, e.g. 14,408.00 x 1.09 = 15,704.72.
        // No style row -> null, so the pivot ignores this record.
        if (r.finishRequiredQty === null || r.finishRequiredQty === undefined) {
            r.yarnRequiredQty = null;
        } else {
            const fin = Number(r.finishRequiredQty) || 0;
            const add = Number(r.additionalQty) || 0;
            const loss = Number(r.processLoss) || 0; // percent, 9 = 9%
            r.yarnRequiredQty = round2((fin + add) * (1 + loss / 100));
        }

        if (finishNorm) {
            // Finish Fabric stock = Dyeing "Finish Received" + AOP "AOP Finish Fabric Rcvd" delivered TO this factory
            const toMatch = normText(r.toFactory) === finishNorm;
            const dt = norm(r.deliveryType);
            const isDye = toMatch && r.orderType === "dyeingOrder" && dt === "finishreceived";
            const isAop = toMatch && r.orderType === "aopOrder" && dt === "aopfinishfabricrcvd";
            r.dyeingFinishQty = isDye ? qty : null;
            r.aopFinishQty = isAop ? qty : null;
            r.stockQty = isDye || isAop ? qty : null;
        } else {
            const signMap = STOCK_SIGN[r.orderType];
            const sign = signMap ? signMap[norm(r.deliveryType)] : undefined;
            r.stockQty = sign === undefined ? null : sign * qty;
        }
        r.orderType = prettyLabel(r.orderType);
        r.deliveryType = prettyLabel(r.deliveryType);
    }
    return arr;
};

const DEFAULT_CONFIG = (orderTypeKey, finishMode) => {
    const view = STOCK_VIEW[orderTypeKey];
    if (finishMode) {
        // Finish Fabric tab: same columns as the factory list
        return {
            rows: ["buyerName"],
            columns: [],
            values: [
                { uid: newUid(), field: "dyeingFinishQty", agg: "sum", types: [], title: "Dyeing Finish Received" },
                { uid: newUid(), field: "aopFinishQty", agg: "sum", types: [], title: "AOP Finish Received" },
                { uid: newUid(), field: "stockQty", agg: "sum", types: [], title: "Total Finish Fabric Rcvd" },
            ],
        };
    }
    if (!view) {
        // Yarn Store tab: plain Buyer Name + Work Order Qty
        return {
            rows: ["buyerName"],
            columns: [],
            values: [{ uid: newUid(), field: "workOrderQty", agg: "sum", types: [] }],
        };
    }
    // Knitting / Dyeing / AOP / Yarn Dyeing: same columns as the factory table, per buyer
    return {
        rows: ["buyerName"],
        columns: [],
        values: [
            ...view.map(([type, title]) => ({ uid: newUid(), field: "deliveryQty", agg: "sum", types: [type], title })),
            { uid: newUid(), field: "stockQty", agg: "sum", types: [], title: "Party Stock" },
        ],
    };
};

/* Quick preset: required quantities per buyer (+ stock when the tab has one) */
const REQUIREMENT_CONFIG = (orderTypeKey, finishMode) => {
    const values = [
        { uid: newUid(), field: "finishRequiredQty", agg: "sum", types: [], title: "Finish Required Qty" },
        { uid: newUid(), field: "additionalQty", agg: "sum", types: [], title: "Additional Qty" },
        { uid: newUid(), field: "processLoss", agg: "avg", types: [], title: "Process Loss %" },
        { uid: newUid(), field: "yarnRequiredQty", agg: "sum", types: [], title: "Yarn Required Qty" },
    ];
    if (STOCK_VIEW[orderTypeKey] || finishMode) {
        values.push({
            uid: newUid(), field: "stockQty", agg: "sum", types: [],
            title: finishMode ? "Total Finish Fabric Rcvd" : "Party Stock",
        });
    }
    return { rows: ["buyerName"], columns: [], values };
};

const SIDEBAR_W = 340;
const STRIP_W = 38;
const HEAD_H = 34; // height of the first sticky header row
const DRAG_THRESHOLD = 6; // pixels the mouse must move before a drag starts

/* Rows and Columns hold fields (dimensions) and can swap items with each other.
   Values hold measures and can only be reordered among themselves. */
const canDropInto = (srcArea, dstArea) => (srcArea === "values" ? dstArea === "values" : dstArea !== "values");

const FactoryPivotModal = ({ isOpen, onClose, factory, orderType, tabKey, dateFrom, dateTo, monthsKey, axiosSecure }) => {
    // no process order type = Finish Fabric tab (Yarn Store has no stock view)
    const finishMode = !orderType && tabKey !== "yarnStore";
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(false);
    const [config, setConfig] = useState({ rows: [], columns: [], values: [] });
    const [valueFilters, setValueFilters] = useState({}); // { field: string[] }  (missing = all)
    const [fieldSearch, setFieldSearch] = useState("");
    const [error, setError] = useState("");
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [popover, setPopover] = useState(null); // { kind: "types" | "filter", id, anchor }
    const [fieldMenu, setFieldMenu] = useState(null); // { key, anchor }
    const [rowLimit, setRowLimit] = useState(ROW_STEP);
    const [sidebarPinned, setSidebarPinned] = useState(true);
    const [sidebarHover, setSidebarHover] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [exporting, setExporting] = useState(false);

    /* ---------- drag & drop (pointer events: works in Tauri / WebView2 without any config) ----------
       SMOOTH VERSION: nothing in React state changes while dragging, so the big table never re-renders.
         - the floating label is moved with a ref + transform (once per animation frame)
         - the drop marker / dimmed source / zone highlight are plain CSS classes added to the DOM
           only when the hovered target really changes
       Only the final drop changes React state (one pivot rebuild).
       Drop on a header / chip -> inserted in front of it (Rows <-> Columns allowed)
       Drop on a zone box      -> added at the end of that zone */
    const ghostRef = useRef(null);
    const dragCleanupRef = useRef(null);

    const moveTo = useCallback((srcArea, from, dstArea, to) => {
        if (!canDropInto(srcArea, dstArea)) return;
        setRowLimit(ROW_STEP);
        setConfig((prev) => {
            const srcArr = [...prev[srcArea]];
            if (from < 0 || from >= srcArr.length) return prev;
            const [item] = srcArr.splice(from, 1);

            if (srcArea === dstArea) {
                const idx = to === null || to === undefined ? srcArr.length : Math.max(0, Math.min(to, srcArr.length));
                srcArr.splice(idx, 0, item);
                return { ...prev, [srcArea]: srcArr };
            }

            // Rows <-> Columns: a field can only live in one of them
            const dstArr = prev[dstArea].filter((k) => k !== item);
            const idx = to === null || to === undefined ? dstArr.length : Math.max(0, Math.min(to, dstArr.length));
            dstArr.splice(idx, 0, item);
            return { ...prev, [srcArea]: srcArr, [dstArea]: dstArr };
        });
    }, []);

    const startDrag = useCallback(
        (e, area, index, label) => {
            if (e.button !== undefined && e.button !== 0) return; // left button / touch only
            // clicks on buttons / dropdowns inside a chip must keep working
            if (e.target && e.target.closest && e.target.closest("button, select, input, option")) return;
            e.preventDefault();

            const startX = e.clientX;
            const startY = e.clientY;
            const zoom = getZoom(e.currentTarget);
            const ghost = ghostRef.current;

            let active = false;
            let raf = 0;
            let lastX = startX;
            let lastY = startY;
            let lastKey = null;
            let targetEls = []; // [element, className]
            let srcEls = [];
            let zoneEls = [];

            const hit = (x, y) => {
                const el = document.elementFromPoint(x, y);
                const t = el && el.closest ? el.closest("[data-drag-area],[data-drop-zone]") : null;
                if (!t) return null;
                if (t.hasAttribute("data-drag-area")) {
                    const a = t.getAttribute("data-drag-area");
                    if (!canDropInto(area, a)) return null;
                    return { area: a, index: Number(t.getAttribute("data-drag-index")) };
                }
                const z = t.getAttribute("data-drop-zone");
                if (!canDropInto(area, z)) return null;
                return { area: z, index: null };
            };

            const clearTarget = () => {
                targetEls.forEach(([el, cls]) => el.classList.remove(cls));
                targetEls = [];
            };

            // marks the hovered target - only touches the DOM when the target changed
            const showTarget = (t) => {
                const key = t ? `${t.area}:${t.index}` : "";
                if (key === lastKey) return;
                lastKey = key;
                clearTarget();
                if (!t) return;
                if (t.index === null) {
                    document.querySelectorAll(`[data-drop-zone="${t.area}"]`).forEach((el) => {
                        el.classList.add("pv-zone-over");
                        targetEls.push([el, "pv-zone-over"]);
                    });
                    return;
                }
                if (t.area === area && t.index === index) return; // hovering the item itself
                // same zone moving forward lands AFTER the hovered item, everything else lands BEFORE it
                const cls = t.area === area && t.index > index ? "pv-drop-after" : "pv-drop-before";
                document.querySelectorAll(`[data-drag-area="${t.area}"][data-drag-index="${t.index}"]`).forEach((el) => {
                    el.classList.add(cls);
                    targetEls.push([el, cls]);
                });
            };

            const frame = () => {
                raf = 0;
                if (!active) return;
                if (ghost) ghost.style.transform = `translate3d(${lastX / zoom + 12}px, ${lastY / zoom + 12}px, 0)`;
                showTarget(hit(lastX, lastY));
            };

            const begin = () => {
                active = true;
                document.body.classList.add("pv-dragging");
                document.body.style.userSelect = "none";
                if (ghost) {
                    ghost.textContent = label;
                    ghost.style.transform = `translate3d(${startX / zoom + 12}px, ${startY / zoom + 12}px, 0)`;
                    ghost.style.display = "block";
                }
                srcEls = Array.from(document.querySelectorAll(`[data-drag-area="${area}"][data-drag-index="${index}"]`));
                srcEls.forEach((el) => el.classList.add("pv-src"));
                zoneEls = Array.from(document.querySelectorAll("[data-drop-zone]")).filter((el) =>
                    canDropInto(area, el.getAttribute("data-drop-zone"))
                );
                zoneEls.forEach((el) => el.classList.add("pv-zone-ok"));
            };

            const cleanup = () => {
                window.removeEventListener("pointermove", move);
                window.removeEventListener("pointerup", up);
                window.removeEventListener("pointercancel", cancel);
                if (raf) cancelAnimationFrame(raf);
                raf = 0;
                clearTarget();
                srcEls.forEach((el) => el.classList.remove("pv-src"));
                zoneEls.forEach((el) => el.classList.remove("pv-zone-ok"));
                srcEls = [];
                zoneEls = [];
                if (ghost) ghost.style.display = "none";
                document.body.classList.remove("pv-dragging");
                document.body.style.userSelect = "";
                dragCleanupRef.current = null;
            };

            const move = (ev) => {
                lastX = ev.clientX;
                lastY = ev.clientY;
                if (!active) {
                    if (Math.abs(lastX - startX) + Math.abs(lastY - startY) < DRAG_THRESHOLD) return;
                    begin();
                }
                ev.preventDefault();
                if (!raf) raf = requestAnimationFrame(frame);
            };

            const up = (ev) => {
                const moved = active;
                const t = moved ? hit(ev.clientX, ev.clientY) : null;
                cleanup();
                if (!moved || !t) return;
                if (t.area === area && t.index === index) return; // dropped on itself
                moveTo(area, index, t.area, t.index);
            };

            const cancel = () => cleanup();

            window.addEventListener("pointermove", move, { passive: false });
            window.addEventListener("pointerup", up);
            window.addEventListener("pointercancel", cancel);
            dragCleanupRef.current = cleanup;
        },
        [moveTo]
    );

    // remove window listeners if the component goes away in the middle of a drag
    useEffect(() => () => {
        if (dragCleanupRef.current) dragCleanupRef.current();
    }, []);

    /* attributes + (static) style for anything that can be dragged / dropped on */
    const dragProps = (area, idx, label) => ({
        attrs: {
            "data-drag-area": area,
            "data-drag-index": idx,
            title: "Drag to change position",
            onPointerDown: (e) => startDrag(e, area, idx, label),
        },
        style: { cursor: "grab", touchAction: "none", userSelect: "none" },
    });

    useEffect(() => {
        if (isOpen) {
            // Default: stock view of this factory (same numbers as the table). Everything else is optional.
            setConfig(DEFAULT_CONFIG(orderType, finishMode));
            setValueFilters({});
            setFieldSearch("");
            setError("");
            setIsFullscreen(false);
            setPopover(null);
            setFieldMenu(null);
            setRowLimit(ROW_STEP);
            setSidebarHover(false);
        } else {
            // release the data when the modal is closed
            setRecords([]);
        }
    }, [isOpen, orderType, finishMode]);

    useEffect(() => {
        if (!(isOpen && factory && axiosSecure)) return undefined;
        let cancelled = false;

        setLoading(true);
        setError("");
        const params = new URLSearchParams();
        params.set("factory", factory);
        if (orderType) params.set("orderType", orderType);
        if (dateFrom) params.set("fromDate", dateFrom);
        if (dateTo) params.set("toDate", dateTo);
        if (monthsKey) params.set("months", monthsKey);

        axiosSecure
            .get(`/api/mis-party-stock/factory-pivot-data?${params.toString()}`)
            .then((res) => {
                if (cancelled) return;
                const body = res?.data;
                if (body?.success) setRecords(Array.isArray(body.data) ? normalizeRecords(body.data, finishMode ? factory : null) : []);
                else if (Array.isArray(body)) setRecords(normalizeRecords(body, finishMode ? factory : null));
                else {
                    setError(body?.message || "Failed to load pivot data");
                    setRecords([]);
                }
            })
            .catch((err) => {
                if (cancelled) return;
                console.error("Pivot Fetch Error:", err);
                setError(err?.response?.data?.message || err?.message || "Network error");
                setRecords([]);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
        // refreshKey changes when the Refresh button is clicked -> the data is loaded again
    }, [isOpen, factory, orderType, finishMode, dateFrom, dateTo, monthsKey, axiosSecure, refreshKey]);

    /* ---------- value filters (apply to the whole pivot) ---------- */
    const activeFilters = useMemo(
        () => Object.entries(valueFilters).filter(([, arr]) => Array.isArray(arr) && arr.length),
        [valueFilters]
    );

    const filteredRecords = useMemo(() => {
        if (!activeFilters.length) return records;
        const sets = activeFilters.map(([f, arr]) => [f, new Set(arr)]);
        return records.filter((r) => sets.every(([f, s]) => s.has(keyOf(r[f]))));
    }, [records, activeFilters]);

    const pivot = useMemo(
        () => (isOpen ? buildPivot({ records: filteredRecords, config }) : null),
        [isOpen, filteredRecords, config]
    );

    /* options for the dropdown that is currently open (computed only while it is open).
       Cascading: a field only lists values that still exist after every OTHER active filter. */
    const popOptions = useMemo(() => {
        if (!popover) return [];
        if (popover.kind === "types") {
            return Array.from(new Set(records.map((r) => keyOf(r.deliveryType)))).sort(compareKeys);
        }
        const others = activeFilters
            .filter(([f]) => f !== popover.id)
            .map(([f, arr]) => [f, new Set(arr)]);
        const out = new Set();
        for (let i = 0; i < records.length; i++) {
            const r = records[i];
            if (others.every(([f, s]) => s.has(keyOf(r[f])))) out.add(keyOf(r[popover.id]));
        }
        return Array.from(out).sort(compareKeys);
    }, [popover, records, activeFilters]);

    const setFilter = (field, arr) => {
        setRowLimit(ROW_STEP);
        setValueFilters((prev) => {
            const n = { ...prev };
            if (arr && arr.length) n[field] = arr;
            else delete n[field]; // all selected = no filter = all data visible
            return n;
        });
    };

    const clearAllFilters = () => {
        setRowLimit(ROW_STEP);
        setValueFilters({});
    };

    /* ---------- layout helpers (click based) ---------- */
    const inRows = (k) => config.rows.includes(k);
    const inColumns = (k) => config.columns.includes(k);
    const valueCountOf = (k) => config.values.filter((v) => v.field === k).length;
    const inUse = (k) => inRows(k) || inColumns(k) || valueCountOf(k) > 0;

    const changeConfig = (fn) => {
        setRowLimit(ROW_STEP);
        setConfig(fn);
    };

    const addValue = (key) =>
        changeConfig((prev) => ({
            ...prev,
            values: [
                ...prev.values,
                { uid: newUid(), field: key, agg: key === "processLoss" ? "avg" : FIELD_TYPE[key] === "measure" ? "sum" : "count", types: [] },
            ],
        }));

    const addToArea = (key, area) => {
        if (area === "values") return addValue(key);
        changeConfig((prev) => {
            const other = area === "rows" ? "columns" : "rows";
            const next = { ...prev, rows: [...prev.rows], columns: [...prev.columns] };
            next[other] = next[other].filter((k) => k !== key);
            if (!next[area].includes(key)) next[area].push(key);
            return next;
        });
    };

    const removeField = (area, keyOrUid) =>
        changeConfig((prev) => {
            if (area === "values") return { ...prev, values: prev.values.filter((v) => v.uid !== keyOrUid) };
            return { ...prev, [area]: prev[area].filter((k) => k !== keyOrUid) };
        });

    // R / C buttons: click again to remove
    const toggleArea = (key, area) => {
        if (config[area].includes(key)) removeField(area, key);
        else addToArea(key, area);
    };

    const removeEverywhere = (key) =>
        changeConfig((prev) => ({
            ...prev,
            rows: prev.rows.filter((k) => k !== key),
            columns: prev.columns.filter((k) => k !== key),
            values: prev.values.filter((v) => v.field !== key),
        }));

    // checkbox: tick = dimension goes to Rows, measure goes to Values
    const toggleUse = (f) => {
        if (inUse(f.key)) removeEverywhere(f.key);
        else addToArea(f.key, f.type === "measure" ? "values" : "rows");
    };

    const moveItem = (area, index, dir) =>
        changeConfig((prev) => {
            const arr = [...prev[area]];
            const to = index + dir;
            if (to < 0 || to >= arr.length) return prev;
            [arr[index], arr[to]] = [arr[to], arr[index]];
            return { ...prev, [area]: arr };
        });

    const flipArea = (key, from) => addToArea(key, from === "rows" ? "columns" : "rows");

    const setAgg = (uid, agg) =>
        changeConfig((prev) => ({ ...prev, values: prev.values.map((v) => (v.uid === uid ? { ...v, agg, title: undefined } : v)) }));

    const setTypes = (uid, types) =>
        changeConfig((prev) => ({ ...prev, values: prev.values.map((v) => (v.uid === uid ? { ...v, types: types || [], title: undefined } : v)) }));

    const resetLayout = () => {
        setRowLimit(ROW_STEP);
        setConfig(DEFAULT_CONFIG(orderType, finishMode));
        setValueFilters({});
    };

    const showRequirementView = () => {
        setRowLimit(ROW_STEP);
        setConfig(REQUIREMENT_CONFIG(orderType, finishMode));
    };

    const openFilterFor = (field, el) => setPopover({ kind: "filter", id: field, anchor: anchorOf(el) });

    const handleRefresh = () => {
        if (loading) return;
        setRowLimit(ROW_STEP);
        setRefreshKey((k) => k + 1);
    };

    /* ---------- export (always exports ALL rows and columns, styled like the main table) ---------- */
    const handleExport = async () => {
        if (!pivot || exporting) return;
        setExporting(true);
        try {
            const rowF = pivot.rowFields;
            const vals = pivot.values;
            const nv = vals.length;
            const showCellsX = pivot.colFields.length > 0 && nv > 0;
            const labelColsX = Math.max(1, rowF.length);
            const colBlocks = showCellsX ? pivot.colList.length : 0;
            const totalCols = labelColsX + colBlocks * nv + nv;
            const headRows = showCellsX ? 2 : 1;
            const H1 = 4; // first header row (rows 1-3 = title, info, spacer)
            const firstData = H1 + headRows;

            const GREEN = "FF1E6B3A";
            const NAVY = "FF0C4A6E";
            const BAND = "FFF2F7F4";
            const TOTAL_BG = "FFE0F2FE";
            const GRAND_BG = "FFDCEFD9";
            const thin = { style: "thin", color: { argb: "FFB9C2C7" } };
            const border = { top: thin, left: thin, bottom: thin, right: thin };
            const fillOf = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
            const centerAl = { vertical: "middle", horizontal: "center", wrapText: true };

            const wb = new ExcelJS.Workbook();
            wb.creator = "SM Sourcing ERP";
            wb.created = new Date();
            const ws = wb.addWorksheet("Factory Pivot", {
                views: [{ state: "frozen", xSplit: rowF.length ? labelColsX : 0, ySplit: firstData - 1, showGridLines: false }],
                pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
            });
            ws.pageSetup.printTitlesRow = `${H1}:${firstData - 1}`;

            /* column widths: label columns follow the longest text, value columns are fixed */
            for (let c = 1; c <= totalCols; c++) {
                if (c <= labelColsX) {
                    let w = rowF.length ? String(FIELD_LABEL[rowF[c - 1]] || "").length + 4 : 12;
                    for (let i = 0; i < pivot.rowList.length; i++) {
                        const t = rowF.length ? String(pivot.rowList[i].tuple[c - 1] ?? "") : "All";
                        if (t.length + 3 > w) w = t.length + 3;
                    }
                    ws.getColumn(c).width = Math.min(Math.max(w, 14), 42);
                } else {
                    ws.getColumn(c).width = 19;
                }
            }

            /* title banner */
            const span = Math.max(totalCols, 2);
            ws.mergeCells(1, 1, 1, span);
            const t = ws.getCell(1, 1);
            t.value = `Pivot Analysis: ${factory}${orderType ? ` (${prettyLabel(orderType)})` : ""}`;
            t.font = { bold: true, size: 16, color: { argb: "FFFFFFFF" } };
            t.fill = fillOf(GREEN);
            t.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
            ws.getRow(1).height = 32;

            /* info line */
            const periodTxt =
                dateFrom || dateTo
                    ? `${dateFrom ? fmtYmd(dateFrom) : "Start"} to ${dateTo ? fmtYmd(dateTo) : "End"}`
                    : "";
            const filterTxt = activeFilters
                .map(([f, arr]) => `${FIELD_LABEL[f]}: ${arr.length === 1 ? arr[0] : `${arr.length} selected`}`)
                .join("; ");
            const info = [
                `Generated: ${new Date().toLocaleString("en-GB")}`,
                `Rows: ${pivot.rowList.length}`,
                `Records: ${filteredRecords.length} of ${records.length}`,
                periodTxt && `Period (challan date): ${periodTxt}`,
                monthsKey && `Months: ${monthsKey.split(",").join(", ")}`,
                filterTxt && `Filters: ${filterTxt}`,
            ].filter(Boolean);
            ws.mergeCells(2, 1, 2, span);
            const s = ws.getCell(2, 1);
            s.value = info.join("   |   ");
            s.font = { italic: true, size: 10, color: { argb: "FF374151" } };
            s.fill = fillOf("FFF1F5F9");
            s.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
            ws.getRow(2).height = 30;
            ws.getRow(3).height = 6;

            /* header cells */
            const head = (r, c, text, bg) => {
                const cell = ws.getCell(r, c);
                cell.value = text;
                cell.font = { bold: true, size: 11, color: { argb: "FFFFFFFF" } };
                cell.fill = fillOf(bg);
                cell.alignment = centerAl;
                cell.border = border;
            };

            // row label headers
            for (let c = 1; c <= labelColsX; c++) {
                head(H1, c, rowF.length ? FIELD_LABEL[rowF[c - 1]] || rowF[c - 1] : "Row", GREEN);
                if (showCellsX) {
                    head(H1 + 1, c, "", GREEN);
                    ws.mergeCells(H1, c, H1 + 1, c);
                }
            }
            // column field groups
            let cc = labelColsX + 1;
            if (showCellsX) {
                pivot.colList.forEach((tuple) => {
                    for (let k = 0; k < nv; k++) {
                        head(H1, cc + k, k === 0 ? tuple.join(" | ") : "", GREEN);
                        head(H1 + 1, cc + k, valueLabel(vals[k]), "FF2E8B57");
                    }
                    if (nv > 1) ws.mergeCells(H1, cc, H1, cc + nv - 1);
                    cc += nv;
                });
            }
            // totals group
            const totalStart = cc;
            for (let k = 0; k < nv; k++) {
                if (showCellsX) {
                    head(H1, totalStart + k, k === 0 ? "Total" : "", NAVY);
                    head(H1 + 1, totalStart + k, valueLabel(vals[k]), "FF0369A1");
                } else {
                    head(H1, totalStart + k, valueLabel(vals[k]), NAVY);
                }
            }
            if (showCellsX && nv > 1) ws.mergeCells(H1, totalStart, H1, totalStart + nv - 1);
            for (let r = H1; r < firstData; r++) ws.getRow(r).height = 34;

            /* number format per value column */
            const fmtOf = (v) =>
                v.agg === "count" ? "#,##0" : v.field === "processLoss" ? '#,##0.00"%"' : "#,##0.00;[Red]-#,##0.00;0.00";

            const dataCell = (cell, v, value, bg, bold) => {
                cell.value = value === null || value === undefined ? null : value;
                cell.numFmt = fmtOf(v);
                cell.font = { bold: !!bold, size: 11 };
                cell.alignment = { vertical: "middle", horizontal: "right" };
                cell.border = border;
                cell.fill = fillOf(bg);
            };

            /* body */
            pivot.rowList.forEach((entry, ri) => {
                const r = firstData + ri;
                const bg = ri % 2 === 1 ? BAND : "FFFFFFFF";
                // label cells (styled everywhere, merged where the pivot merges them)
                for (let l = 0; l < labelColsX; l++) {
                    const cell = ws.getCell(r, l + 1);
                    cell.border = border;
                    cell.fill = fillOf("FFFFFFFF");
                    cell.font = { bold: true, size: 11 };
                    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
                    if (!rowF.length) {
                        cell.value = "All";
                    } else {
                        const sp = pivot.rowSpans[ri][l];
                        if (sp > 0) {
                            cell.value = entry.tuple[l];
                            if (sp > 1) ws.mergeCells(r, l + 1, r + sp - 1, l + 1);
                        }
                    }
                }
                let c = labelColsX + 1;
                if (showCellsX) {
                    pivot.colKeys.forEach((ck) => {
                        vals.forEach((v, vi) => {
                            dataCell(ws.getCell(r, c), v, finalize(entry.cells.get(ck)?.[vi], v.agg), bg, false);
                            c += 1;
                        });
                    });
                }
                vals.forEach((v, vi) => {
                    dataCell(ws.getCell(r, c), v, finalize(entry.total[vi], v.agg), TOTAL_BG, true);
                    c += 1;
                });
                ws.getRow(r).height = 20;
            });

            /* grand total */
            if (pivot.rowList.length && nv) {
                const r = firstData + pivot.rowList.length;
                const medium = { style: "medium", color: { argb: "FF16A34A" } };
                for (let l = 1; l <= labelColsX; l++) {
                    const cell = ws.getCell(r, l);
                    cell.fill = fillOf(GRAND_BG);
                    cell.border = { top: medium, left: thin, bottom: medium, right: thin };
                    cell.font = { bold: true, size: 12 };
                    cell.alignment = { vertical: "middle", horizontal: "center" };
                }
                ws.getCell(r, 1).value = "GRAND TOTAL";
                if (labelColsX > 1) ws.mergeCells(r, 1, r, labelColsX);
                let c = labelColsX + 1;
                const gt = (v, value, bg) => {
                    const cell = ws.getCell(r, c);
                    dataCell(cell, v, value, bg, true);
                    cell.border = { top: medium, left: thin, bottom: medium, right: thin };
                    cell.font = { bold: true, size: 12 };
                    c += 1;
                };
                if (showCellsX) {
                    pivot.colKeys.forEach((ck) =>
                        vals.forEach((v, vi) => gt(v, finalize(pivot.colTotals.get(ck)?.[vi], v.agg), GRAND_BG))
                    );
                }
                vals.forEach((v, vi) => gt(v, finalize(pivot.grand[vi], v.agg), "FFBBE5C4"));
                ws.getRow(r).height = 24;
            }

            const buf = await wb.xlsx.writeBuffer();
            const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${factory}_Pivot_${new Date().toISOString().slice(0, 10)}.xlsx`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error("Pivot export failed", e);
            alert("Excel export failed");
        } finally {
            setExporting(false);
        }
    };

    if (!isOpen || !pivot) return null;

    const showCells = pivot.colFields.length > 0 && pivot.values.length > 0;
    const labelCols = Math.max(1, pivot.rowFields.length);

    /* what is actually drawn */
    const totalRows = pivot.rowList.length;
    const renderRows = totalRows > rowLimit ? pivot.rowList.slice(0, rowLimit) : pivot.rowList;
    const colsTrimmed = showCells && pivot.colKeys.length > MAX_RENDER_COLS;
    const renderColList = colsTrimmed ? pivot.colList.slice(0, MAX_RENDER_COLS) : pivot.colList;
    const renderColKeys = colsTrimmed ? pivot.colKeys.slice(0, MAX_RENDER_COLS) : pivot.colKeys;

    /* sidebar: when unpinned it is a thin strip that opens as an overlay on hover
       (it also stays open while one of its popups is open) */
    const sidebarOpen = sidebarPinned || sidebarHover || !!popover || !!fieldMenu;

    const modalStyle = {
        position: "fixed",
        inset: 0,
        zIndex: 2000,
        background: isFullscreen ? "#fff" : "rgba(0,0,0,0.5)",
        display: "flex",
        alignItems: isFullscreen ? "stretch" : "center",
        justifyContent: "center",
    };

    const innerStyle = isFullscreen
        ? { background: "#fff", width: "100%", height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", borderRadius: 0 }
        : { background: "#fff", width: "95%", maxWidth: 1300, height: "90%", borderRadius: 12, display: "flex", flexDirection: "column", overflow: "hidden" };

    /* ---- table styles (border-collapse: separate so sticky cells keep their borders) ---- */
    const BC = "#e5e7eb";
    const th = {
        borderRight: `1px solid ${BC}`,
        borderBottom: `1px solid ${BC}`,
        padding: "0 10px",
        background: "#1E6B3A",
        color: "#ffffff",
        textAlign: "center",
        fontSize: 12,
        fontWeight: 700,
        position: "sticky",
        top: 0,
        zIndex: 10,
        height: HEAD_H,
        boxSizing: "border-box",
        whiteSpace: "nowrap",
    };
    const thTotal = { ...th, background: "#0C4A6E" };
    const th2 = { ...th, top: HEAD_H, fontSize: 11, background: "#2E8B57" }; // second header row sticks right under the first one
    const th2Total = { ...th2, background: "#0369A1" };
    const td = { borderRight: `1px solid ${BC}`, borderBottom: `1px solid ${BC}`, padding: 8, textAlign: "right", fontVariantNumeric: "tabular-nums" };
    const tdLabel = { borderRight: `1px solid ${BC}`, borderBottom: `1px solid ${BC}`, padding: 8, verticalAlign: "top", background: "#fff" };
    const tdGt = {
        borderRight: `1px solid ${BC}`,
        borderTop: "2px solid #16A34A",
        borderBottom: `1px solid ${BC}`,
        padding: 10,
        textAlign: "right",
        fontWeight: "bold",
        fontVariantNumeric: "tabular-nums",
        fontSize: 13,
        background: "#E8F5E9",
        position: "sticky",
        bottom: 0,
        zIndex: 9,
    };
    const miniBtn = { fontSize: 10, border: "1px solid #93C5FD", background: "#fff", borderRadius: 4, padding: "1px 5px", cursor: "pointer" };
    const arrowBtn = { background: "none", border: "none", cursor: "pointer", fontSize: 11, padding: "0 2px", color: "#374151" };

    /* popover selection */
    let popSelected = [];
    if (popover) {
        if (popover.kind === "types") {
            popSelected = config.values.find((v) => v.uid === popover.id)?.types || [];
        } else {
            // ignore stale selections that no longer exist in the (cascaded) list
            const optSet = new Set(popOptions);
            popSelected = (valueFilters[popover.id] || []).filter((o) => optSet.has(o));
        }
    }

    const q = fieldSearch.trim().toLowerCase();
    const visibleFields = PIVOT_FIELDS.filter((f) => !q || f.label.toLowerCase().includes(q));
    const grouped = visibleFields.reduce((acc, f) => {
        (acc[f.group] = acc[f.group] || []).push(f);
        return acc;
    }, {});

    const menuField = fieldMenu ? fieldMenu.key : null;

    return (
        <div style={modalStyle}>
            <style>{`
                .pv-field { display:flex; align-items:center; gap:6px; padding:4px 6px; background:#f3f4f6; border-radius:4px; margin-bottom:4px; font-size:12px; }
                .pv-field.pv-used { background:#e0f2fe; }
                .pv-name { flex:1; text-align:left; background:none; border:none; cursor:pointer; font:inherit; padding:0; color:#1F2937; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
                .pv-name:hover { text-decoration:underline; color:#1D4ED8; }
                .pv-mini { min-width:20px; height:20px; font-size:10px; font-weight:700; border:1px solid #b9c2c7; background:#fff; border-radius:4px; cursor:pointer; padding:0 4px; color:#374151; display:inline-flex; align-items:center; justify-content:center; }
                .pv-mini:hover { background:#E8F5E9; }
                .pv-mini.pv-on { background:#16A34A; color:#fff; border-color:#15803D; }
                .pv-mini.pv-filt { background:#FACC15; border-color:#EAB308; color:#1F2937; }
                .pv-chip { background:#e0f2fe; padding:4px 6px; border-radius:4px; margin-bottom:4px; font-size:11px; display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap; }
                .pv-grip { cursor:grab; color:#6B7280; font-size:14px; line-height:1; padding:0 4px 0 0; user-select:none; touch-action:none; }
                .pv-grip:hover { color:#1D4ED8; }
                .pv-bar { display:flex; gap:10px; padding:8px 12px; background:#fff; border-bottom:1px solid #e5e7eb; flex-shrink:0; flex-wrap:wrap; }
                .pv-zone { flex:1 1 220px; min-height:38px; border:2px dashed #b9c2c7; border-radius:8px; padding:4px 8px; display:flex; flex-wrap:wrap; align-items:center; gap:6px; background:#f9fafb; box-sizing:border-box; }
                .pv-zone-title { font-size:10px; font-weight:700; text-transform:uppercase; color:#6B7280; margin-right:4px; }
                .pv-zone-empty { font-size:11px; color:#9CA3AF; }
                .pv-zchip { display:inline-flex; align-items:center; gap:4px; background:#1E6B3A; color:#fff; font-size:12px; font-weight:600; padding:4px 6px 4px 8px; border-radius:6px; white-space:nowrap; }
                .pv-zchip.pv-zval { background:#0C4A6E; }
                .pv-zchip button { border:none; background:none; color:#fff; cursor:pointer; font-weight:700; padding:0 2px; opacity:.8; }
                .pv-zchip button:hover { opacity:1; }
                .pv-fchip { display:inline-flex; align-items:center; gap:6px; background:#FEF9C3; border:1px solid #EAB308; border-radius:999px; padding:3px 6px 3px 10px; font-size:12px; cursor:pointer; }
                .pv-fchip button { border:none; background:none; cursor:pointer; color:#B91C1C; font-weight:700; padding:0 2px; }
                .pv-side-wrap { position:relative; flex-shrink:0; transition:width .18s ease; }
                .pv-side { background:#fff; border-right:1px solid #e5e7eb; overflow-y:auto; padding:12px; box-sizing:border-box; height:100%; }
                .pv-side.pv-float { position:absolute; left:0; top:0; bottom:0; z-index:30; box-shadow:6px 0 20px rgba(15,23,42,.22); }
                .pv-strip { height:100%; background:#f9fafb; border-right:1px solid #e5e7eb; display:flex; flex-direction:column; align-items:center; padding-top:10px; gap:12px; cursor:pointer; box-sizing:border-box; }
                .pv-strip-text { writing-mode:vertical-rl; transform:rotate(180deg); font-size:12px; font-weight:700; letter-spacing:1px; text-transform:uppercase; color:#6B7280; }
                .pv-pin { display:inline-flex; align-items:center; justify-content:center; width:26px; height:26px; border:1px solid #b9c2c7; background:#fff; border-radius:6px; cursor:pointer; color:#374151; padding:0; }
                .pv-pin:hover { background:#E8F5E9; }
                .pv-pin.pv-pinned { background:#16A34A; border-color:#15803D; color:#fff; }
                .pv-ghost { position:fixed; left:0; top:0; z-index:4000; pointer-events:none; display:none; will-change:transform; background:#1E6B3A; color:#fff; font-size:12px; font-weight:700; padding:5px 12px; border-radius:6px; box-shadow:0 8px 20px rgba(15,23,42,.35); white-space:nowrap; opacity:.92; }

                /* drag feedback - these classes are added / removed directly on the DOM while dragging (no React re-render) */
                body.pv-dragging, body.pv-dragging * { cursor:grabbing !important; }
                .pv-src { opacity:.4 !important; }
                .pv-drop-before { box-shadow: inset 4px 0 0 #FACC15 !important; }
                .pv-drop-after { box-shadow: inset -4px 0 0 #FACC15 !important; }
                .pv-chip.pv-drop-before { box-shadow: inset 0 3px 0 #FACC15 !important; }
                .pv-chip.pv-drop-after { box-shadow: inset 0 -3px 0 #FACC15 !important; }
                .pv-zone-ok { border-color:#16A34A !important; }
                .pv-zone-over { background:#FEF9C3 !important; border-color:#EAB308 !important; }

                @keyframes pv-spin { to { transform: rotate(360deg); } }
                .pv-spin { display:inline-block; animation: pv-spin .8s linear infinite; }
            `}</style>

            <div style={innerStyle}>
                <div style={{ padding: 16, background: HEADER_BG, color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
                    <h3 style={{ margin: 0 }}>
                        Pivot Analysis: {factory}
                        {orderType ? ` (${prettyLabel(orderType)})` : ""}
                    </h3>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <button
                            onClick={() => setIsFullscreen(!isFullscreen)}
                            style={{ background: "rgba(255,255,255,0.2)", border: "none", color: "#fff", padding: "6px 10px", borderRadius: 6, cursor: "pointer", display: "flex", alignItems: "center" }}
                            title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
                        >
                            <FullscreenIcon isFullscreen={isFullscreen} />
                        </button>
                        <button onClick={onClose} style={{ background: "none", border: "none", color: "#fff", fontSize: 20, cursor: "pointer" }}>×</button>
                    </div>
                </div>

                <div style={{ padding: 12, background: "#f9fafb", borderBottom: "1px solid #e5e7eb", display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", flexShrink: 0 }}>
                    <button onClick={handleExport} className="ps-btn ps-btn-ok" disabled={exporting || loading || !totalRows}>
                        {exporting ? "Exporting..." : "Export Excel"}
                    </button>
                    <button onClick={handleRefresh} className="ps-btn ps-btn-light" disabled={loading} title="Load the data again from the server">
                        <span className={loading ? "pv-spin" : undefined}>⟳</span> {loading ? "Refreshing..." : "Refresh"}
                    </button>
                    <button onClick={resetLayout} className="ps-btn ps-btn-light" title="Back to the default stock view, no filters">Reset</button>
                    <button onClick={showRequirementView} className="ps-btn ps-btn-light" title="Finish required, additional, process loss and yarn required per buyer">Requirement view</button>
                    <span style={{ fontSize: 12, color: "#666" }}>
                        {error ? (
                            <span style={{ color: "#ef4444", fontWeight: "bold" }}>{error}</span>
                        ) : activeFilters.length ? (
                            `${filteredRecords.length} of ${records.length} records (filtered)`
                        ) : (
                            `${records.length} records loaded`
                        )}
                    </span>
                    <span style={{ fontSize: 11, color: "#9CA3AF", marginLeft: "auto" }}>
                        {STOCK_VIEW[orderType] ? "Stock view (delivery - return - received). " : finishMode ? "Finish fabric stock view. " : ""}Drag any header or chip to any position (also from Rows to Columns). Tick a field, use R / C / V, or click a field name for more options.
                    </span>
                </div>

                {/* DRAG BAR: every field of the pivot as a chip. Drag a chip onto another chip or into any box. */}
                <div className="pv-bar">
                    {AREA_LIST.map((area) => {
                        const items = config[area];
                        return (
                            <div key={area} className="pv-zone" data-drop-zone={area}>
                                <span className="pv-zone-title">{AREA_TITLES[area]}</span>
                                {!items.length && <span className="pv-zone-empty">Drop here</span>}
                                {items.map((item, idx) => {
                                    const isVal = area === "values";
                                    const key = isVal ? item.field : item;
                                    const uid = isVal ? item.uid : null;
                                    const label = isVal ? valueLabel(item) : FIELD_LABEL[key] || key;
                                    const dp = dragProps(area, idx, label);
                                    return (
                                        <span
                                            key={uid || key}
                                            className={`pv-zchip${isVal ? " pv-zval" : ""}`}
                                            {...dp.attrs}
                                            style={dp.style}
                                        >
                                            <span style={{ opacity: 0.7 }}>⠿</span>
                                            {label}
                                            <button type="button" title="Remove" onClick={() => removeField(area, uid || key)}>×</button>
                                        </span>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>

                <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
                    {/* LEFT PANEL (pin / unpin) */}
                    <div
                        className="pv-side-wrap"
                        style={{ width: sidebarPinned ? SIDEBAR_W : STRIP_W }}
                        onMouseEnter={() => !sidebarPinned && setSidebarHover(true)}
                        onMouseLeave={() => setSidebarHover(false)}
                    >
                        {!sidebarOpen ? (
                            <div className="pv-strip" title="Hover to open the fields panel" onClick={() => setSidebarHover(true)}>
                                <button
                                    type="button"
                                    className="pv-pin"
                                    title="Pin sidebar"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setSidebarPinned(true);
                                    }}
                                >
                                    <PinIcon pinned={false} />
                                </button>
                                <span className="pv-strip-text">Fields &amp; Layout</span>
                            </div>
                        ) : (
                            <div className={`pv-side${sidebarPinned ? "" : " pv-float"}`} style={{ width: SIDEBAR_W }}>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "0 0 8px" }}>
                                    <h4 style={{ margin: 0, fontSize: 13, fontWeight: "bold", textTransform: "uppercase", color: "#666" }}>Fields</h4>
                                    <button
                                        type="button"
                                        className={`pv-pin${sidebarPinned ? " pv-pinned" : ""}`}
                                        title={sidebarPinned ? "Unpin sidebar (auto-hide)" : "Pin sidebar"}
                                        onClick={() => {
                                            setSidebarPinned((p) => !p);
                                            setSidebarHover(false);
                                        }}
                                    >
                                        <PinIcon pinned={sidebarPinned} />
                                    </button>
                                </div>
                                <input
                                    className="ps-search"
                                    placeholder="Search fields..."
                                    value={fieldSearch}
                                    onChange={(e) => setFieldSearch(e.target.value)}
                                    style={{ marginBottom: 10 }}
                                />

                                {Object.entries(grouped).map(([group, fields]) => (
                                    <div key={group} style={{ marginBottom: 12 }}>
                                        <div style={{ fontSize: 11, fontWeight: "bold", color: "#999", marginBottom: 4 }}>{group}</div>
                                        {fields.map((f) => {
                                            const used = inUse(f.key);
                                            const isMeasure = f.type === "measure";
                                            const fsel = valueFilters[f.key];
                                            const filtered = Array.isArray(fsel) && fsel.length > 0;
                                            return (
                                                <div key={f.key} className={`pv-field${used ? " pv-used" : ""}`}>
                                                    <input
                                                        type="checkbox"
                                                        checked={used}
                                                        onChange={() => toggleUse(f)}
                                                        title={isMeasure ? "Tick to add to Values" : "Tick to add to Rows"}
                                                        style={{ cursor: "pointer", flexShrink: 0 }}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="pv-name"
                                                        title="Click for options"
                                                        onClick={(e) => setFieldMenu({ key: f.key, anchor: anchorOf(e.currentTarget) })}
                                                    >
                                                        {f.label}
                                                    </button>
                                                    <div style={{ display: "flex", gap: 3, alignItems: "center", flexShrink: 0 }}>
                                                        {isMeasure ? (
                                                            <button
                                                                type="button"
                                                                className={`pv-mini${valueCountOf(f.key) ? " pv-on" : ""}`}
                                                                title="Add to Values"
                                                                onClick={() => addValue(f.key)}
                                                            >
                                                                V{valueCountOf(f.key) > 1 ? ` ${valueCountOf(f.key)}` : ""}
                                                            </button>
                                                        ) : (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    className={`pv-mini${inRows(f.key) ? " pv-on" : ""}`}
                                                                    title={inRows(f.key) ? "In Rows - click to remove" : "Add to Rows"}
                                                                    onClick={() => toggleArea(f.key, "rows")}
                                                                >
                                                                    R
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className={`pv-mini${inColumns(f.key) ? " pv-on" : ""}`}
                                                                    title={inColumns(f.key) ? "In Columns - click to remove" : "Add to Columns"}
                                                                    onClick={() => toggleArea(f.key, "columns")}
                                                                >
                                                                    C
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className={`pv-mini${filtered ? " pv-filt" : ""}`}
                                                                    title="Choose values (search + checkboxes)"
                                                                    onClick={(e) => openFilterFor(f.key, e.currentTarget)}
                                                                >
                                                                    <FunnelIcon />
                                                                    {filtered ? <span style={{ marginLeft: 3 }}>{fsel.length}</span> : null}
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                                {!visibleFields.length && <div style={{ fontSize: 12, color: "#9CA3AF" }}>No fields match</div>}

                                <div style={{ marginTop: 20, borderTop: "1px solid #eee", paddingTop: 12 }}>
                                    <h4 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: "bold", textTransform: "uppercase", color: "#666" }}>Layout</h4>
                                    {AREA_LIST.map((area) => {
                                        const items = config[area];
                                        return (
                                            <div
                                                key={area}
                                                data-drop-zone={area}
                                                style={{ minHeight: 48, border: "1px dashed #ccc", borderRadius: 6, padding: 8, marginBottom: 8, background: "#fff" }}
                                            >
                                                <div style={{ fontSize: 10, fontWeight: "bold", color: "#999", marginBottom: 6, textTransform: "uppercase" }}>
                                                    {AREA_TITLES[area]}
                                                </div>
                                                {!items.length && <div style={{ fontSize: 11, color: "#9CA3AF" }}>Empty - drop here</div>}
                                                {items.map((item, idx) => {
                                                    const isVal = area === "values";
                                                    const key = isVal ? item.field : item;
                                                    const uid = isVal ? item.uid : null;
                                                    const label = (isVal && item.title) || FIELD_LABEL[key] || key;
                                                    const dp = dragProps(area, idx, isVal ? valueLabel(item) : label);

                                                    return (
                                                        <div
                                                            key={uid || key}
                                                            className="pv-chip"
                                                            {...dp.attrs}
                                                            style={{ cursor: "grab", touchAction: "none" }}
                                                        >
                                                            <span style={{ display: "inline-flex", alignItems: "center", minWidth: 0 }}>
                                                                <span className="pv-grip">⠿</span>
                                                                <span style={{ fontWeight: 600 }}>{label}</span>
                                                            </span>
                                                            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                                                                {isVal && (
                                                                    <>
                                                                        <select value={item.agg} onChange={(e) => setAgg(uid, e.target.value)} style={{ fontSize: 10, border: "none", background: "transparent" }}>
                                                                            {MEASURE_AGGS.map((a) => <option key={a} value={a}>{AGG_LABELS[a]}</option>)}
                                                                        </select>
                                                                        <button
                                                                            type="button"
                                                                            style={{ ...miniBtn, ...(item.types?.length ? { background: "#FACC15", borderColor: "#EAB308" } : {}) }}
                                                                            title="Choose delivery types"
                                                                            onClick={(e) => setPopover({ kind: "types", id: uid, anchor: anchorOf(e.currentTarget) })}
                                                                        >
                                                                            {item.types?.length ? `Types: ${item.types.length}` : "Types: All"} ▾
                                                                        </button>
                                                                    </>
                                                                )}
                                                                <button type="button" style={arrowBtn} title="Move up" disabled={idx === 0} onClick={() => moveItem(area, idx, -1)}>↑</button>
                                                                <button type="button" style={arrowBtn} title="Move down" disabled={idx === items.length - 1} onClick={() => moveItem(area, idx, 1)}>↓</button>
                                                                {!isVal && (
                                                                    <button
                                                                        type="button"
                                                                        style={arrowBtn}
                                                                        title={area === "rows" ? "Move to Columns" : "Move to Rows"}
                                                                        onClick={() => flipArea(key, area)}
                                                                    >
                                                                        ⇄
                                                                    </button>
                                                                )}
                                                                <button onClick={() => removeField(area, uid || key)} style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", fontWeight: "bold" }}>×</button>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* PIVOT AREA: its height is fixed to the space left in the modal, so ONLY the table box scrolls */}
                    <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column", background: "#f9fafb", overflow: "hidden" }}>
                        {(activeFilters.length > 0 || colsTrimmed) && (
                            <div style={{ padding: "12px 20px 0", flexShrink: 0 }}>
                                {activeFilters.length > 0 && (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
                                        <span style={{ fontSize: 11, fontWeight: 700, color: "#6B7280", textTransform: "uppercase" }}>Filters:</span>
                                        {activeFilters.map(([f, arr]) => (
                                            <span
                                                key={f}
                                                className="pv-fchip"
                                                title={arr.join(", ")}
                                                onClick={(e) => openFilterFor(f, e.currentTarget)}
                                            >
                                                {FIELD_LABEL[f]}: {arr.length === 1 ? arr[0] : `${arr.length} selected`}
                                                <button
                                                    type="button"
                                                    title="Remove this filter"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setFilter(f, null);
                                                    }}
                                                >
                                                    ×
                                                </button>
                                            </span>
                                        ))}
                                        <button type="button" className="ps-btn ps-btn-light" style={{ padding: "3px 10px", fontSize: 12 }} onClick={clearAllFilters}>
                                            Clear all
                                        </button>
                                    </div>
                                )}

                                {colsTrimmed && (
                                    <div style={{ marginBottom: 12, padding: "8px 12px", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, fontSize: 12, color: "#92400E" }}>
                                        Showing the first {MAX_RENDER_COLS} of {pivot.colKeys.length} columns to keep the page fast. Totals are still complete, and Export Excel contains every column.
                                        Tip: put fewer-valued fields in Columns.
                                    </div>
                                )}
                            </div>
                        )}

                        {loading ? (
                            <p style={{ padding: 20, margin: 0 }}>Loading data...</p>
                        ) : error ? (
                            <div style={{ textAlign: "center", color: "#ef4444", marginTop: 40 }}>
                                <p style={{ fontSize: 16 }}>{error}</p>
                                <p style={{ fontSize: 12, color: "#666" }}>Check backend logs for route registration, or press Refresh.</p>
                            </div>
                        ) : (
                            /* outer box = takes the remaining height, inner box = absolute fill + scroll => header can really stick */
                            <div style={{ flex: 1, minHeight: 0, position: "relative", margin: "12px 20px 20px" }}>
                                <div style={{ position: "absolute", inset: 0, overflow: "auto", border: `1px solid ${BC}`, borderRadius: 8, background: "#fff" }}>
                                    <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, background: "#fff" }}>
                                        <thead>
                                            <tr>
                                                {pivot.rowFields.length
                                                    ? pivot.rowFields.map((f, fi) => {
                                                          const dp = dragProps("rows", fi, FIELD_LABEL[f] || f);
                                                          return (
                                                              <th
                                                                  key={f}
                                                                  rowSpan={showCells ? 2 : 1}
                                                                  {...dp.attrs}
                                                                  style={{ ...th, textAlign: "left", minWidth: 120, ...dp.style }}
                                                              >
                                                                  <span style={{ opacity: 0.6, marginRight: 6 }}>⠿</span>
                                                                  {FIELD_LABEL[f]}
                                                              </th>
                                                          );
                                                      })
                                                    : <th rowSpan={showCells ? 2 : 1} style={th}></th>}
                                                {showCells &&
                                                    renderColList.map((tuple, ci) => (
                                                        <th key={ci} colSpan={pivot.values.length} style={th}>{tuple.join(" | ")}</th>
                                                    ))}
                                                {pivot.values.length > 0 &&
                                                    (showCells ? (
                                                        <th colSpan={pivot.values.length} style={thTotal}>Total</th>
                                                    ) : (
                                                        pivot.values.map((v, vi) => {
                                                            const dp = dragProps("values", vi, valueLabel(v));
                                                            return (
                                                                <th key={`h-${v.uid}`} {...dp.attrs} style={{ ...thTotal, ...dp.style }}>
                                                                    <span style={{ opacity: 0.6, marginRight: 6 }}>⠿</span>
                                                                    {valueLabel(v)}
                                                                </th>
                                                            );
                                                        })
                                                    ))}
                                            </tr>
                                            {showCells && (
                                                <tr>
                                                    {renderColKeys.map((ck) =>
                                                        pivot.values.map((v, vi) => {
                                                            const dp = dragProps("values", vi, valueLabel(v));
                                                            return (
                                                                <th key={`${ck}-${v.uid}`} {...dp.attrs} style={{ ...th2, ...dp.style }}>
                                                                    {valueLabel(v)}
                                                                </th>
                                                            );
                                                        })
                                                    )}
                                                    {pivot.values.map((v, vi) => {
                                                        const dp = dragProps("values", vi, valueLabel(v));
                                                        return (
                                                            <th key={`t-${v.uid}`} {...dp.attrs} style={{ ...th2Total, ...dp.style }}>
                                                                {valueLabel(v)}
                                                            </th>
                                                        );
                                                    })}
                                                </tr>
                                            )}
                                        </thead>

                                        <tbody>
                                            {renderRows.map((entry, ri) => (
                                                <tr key={entry.key}>
                                                    {pivot.rowFields.length
                                                        ? pivot.rowFields.map((f, l) => {
                                                              const span = pivot.rowSpans[ri][l];
                                                              if (span === 0) return null;
                                                              // a merged cell must not reach past the rows that are rendered
                                                              const visibleSpan = Math.min(span, renderRows.length - ri);
                                                              return (
                                                                  <td key={f} rowSpan={visibleSpan} style={tdLabel}>
                                                                      {entry.tuple[l]}
                                                                  </td>
                                                              );
                                                          })
                                                        : <td style={tdLabel}>All</td>}
                                                    {showCells &&
                                                        renderColKeys.map((ck) =>
                                                            pivot.values.map((v, vi) => (
                                                                <td key={`${ck}-${v.uid}`} style={td}>
                                                                    {fmtAgg(finalize(entry.cells.get(ck)?.[vi], v.agg), v.agg, v.field)}
                                                                </td>
                                                            ))
                                                        )}
                                                    {pivot.values.map((v, vi) => (
                                                        <td key={`t-${v.uid}`} style={{ ...td, fontWeight: "bold", background: "#f9fafb" }}>
                                                            {fmtAgg(finalize(entry.total[vi], v.agg), v.agg, v.field)}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}

                                            {totalRows > renderRows.length && (
                                                <tr>
                                                    <td
                                                        colSpan={labelCols + (showCells ? renderColKeys.length * pivot.values.length : 0) + pivot.values.length}
                                                        style={{ padding: 12, textAlign: "center", background: "#FFFBEB", color: "#92400E", fontSize: 12 }}
                                                    >
                                                        Showing {renderRows.length} of {totalRows} rows.{" "}
                                                        <button type="button" className="ps-btn ps-btn-light" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => setRowLimit((n) => n + ROW_STEP)}>
                                                            Show {Math.min(ROW_STEP, totalRows - renderRows.length)} more
                                                        </button>{" "}
                                                        <button type="button" className="ps-btn ps-btn-light" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => setRowLimit(totalRows)}>
                                                            Show all
                                                        </button>
                                                    </td>
                                                </tr>
                                            )}

                                            {totalRows > 0 && pivot.values.length > 0 && (
                                                <tr>
                                                    <td colSpan={labelCols} style={{ ...tdGt, textAlign: "center" }}>GRAND TOTAL</td>
                                                    {showCells &&
                                                        renderColKeys.map((ck) =>
                                                            pivot.values.map((v, vi) => (
                                                                <td key={`gt-${ck}-${v.uid}`} style={tdGt}>
                                                                    {fmtAgg(finalize(pivot.colTotals.get(ck)?.[vi], v.agg), v.agg, v.field)}
                                                                </td>
                                                            ))
                                                        )}
                                                    {pivot.values.map((v, vi) => (
                                                        <td key={`gtt-${v.uid}`} style={{ ...tdGt, background: "#DCEFD9" }}>
                                                            {fmtAgg(finalize(pivot.grand[vi], v.agg), v.agg, v.field)}
                                                        </td>
                                                    ))}
                                                </tr>
                                            )}

                                            {totalRows === 0 && !error && (
                                                <tr>
                                                    <td colSpan={10} style={{ padding: 20, textAlign: "center", color: "#999" }}>
                                                        No data to display. Add fields to Rows/Columns/Values, or loosen the filters.
                                                    </td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {fieldMenu && (
                <FieldMenu
                    key={fieldMenu.key}
                    anchor={fieldMenu.anchor}
                    fieldKey={menuField}
                    inRows={inRows(menuField)}
                    inColumns={inColumns(menuField)}
                    valueCount={valueCountOf(menuField)}
                    inUse={inUse(menuField)}
                    onToggleArea={(area) => toggleArea(menuField, area)}
                    onAddValue={() => addValue(menuField)}
                    onFilter={() => setPopover({ kind: "filter", id: menuField, anchor: fieldMenu.anchor })}
                    onRemove={() => removeEverywhere(menuField)}
                    onClose={() => setFieldMenu(null)}
                />
            )}

            {popover && (
                <CheckPopover
                    key={`${popover.kind}-${popover.id}`}
                    anchor={popover.anchor}
                    options={popOptions}
                    selected={popSelected}
                    onClose={() => setPopover(null)}
                    onApply={(arr) => {
                        if (popover.kind === "types") setTypes(popover.id, arr);
                        else setFilter(popover.id, arr);
                        setPopover(null);
                    }}
                />
            )}

            {/* floating label that follows the mouse while dragging (moved by ref, never re-rendered) */}
            <div ref={ghostRef} className="pv-ghost" />
        </div>
    );
};

/* ===================================================================
   EXCEL-STYLE COLUMN FILTER POPUP
   =================================================================== */
const FilterPopup = ({ col, options, selected, rect, sort, onSort, onApply, onClose, zBase = 999 }) => {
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

/* ===================================================================
   MONTH PICKER
   =================================================================== */
const MonthPicker = ({ options, selected, onApply }) => {
    const [open, setOpen] = useState(false);
    const [anchor, setAnchor] = useState(null);
    const [draft, setDraft] = useState(new Set());

    const sorted = useMemo(
        () => [...options].sort((a, b) => b.key.localeCompare(a.key)),
        [options]
    );

    const label = !selected.length
        ? "All Months"
        : selected.length === 1
            ? options.find((o) => o.key === selected[0])?.label || selected[0]
            : `${selected.length} Months`;

    const openMenu = (e) => {
        setAnchor(anchorOf(e.currentTarget));
        setDraft(new Set(selected.length ? selected : sorted.map((o) => o.key)));
        setOpen(true);
    };

    const allChecked = sorted.length > 0 && sorted.every((o) => draft.has(o.key));

    const toggleAll = () => setDraft(allChecked ? new Set() : new Set(sorted.map((o) => o.key)));

    const toggle = (k) =>
        setDraft((prev) => {
            const n = new Set(prev);
            n.has(k) ? n.delete(k) : n.add(k);
            return n;
        });

    const apply = () => {
        if (draft.size === 0) return;
        onApply(draft.size === sorted.length ? [] : Array.from(draft).sort());
        setOpen(false);
    };

    const z = anchor?.zoom || 1;
    const left = anchor ? Math.max(8, Math.min(anchor.left / z, window.innerWidth / z - 250)) : 0;
    const top = anchor ? anchor.bottom / z + 4 : 0;

    return (
        <>
            <button
                type="button"
                className={`ps-btn ps-btn-light${selected.length ? " ps-btn-active" : ""}`}
                disabled={!sorted.length}
                onClick={openMenu}
                title={sorted.length ? "Filter by month" : "No months available"}
            >
                Months: {label} ▾
            </button>

            {open && (
                <>
                    <div
                        onClick={() => setOpen(false)}
                        style={{ position: "fixed", inset: 0, zIndex: 999, background: "transparent" }}
                    />
                    <div
                        className="ps-popup"
                        style={{ position: "fixed", left, top, zIndex: 1000, width: 230 }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="ps-list" style={{ marginTop: 0, maxHeight: 280 }}>
                            <label className="ps-item" style={{ fontWeight: 700 }}>
                                <input type="checkbox" checked={allChecked} onChange={toggleAll} />
                                <span>(Select All)</span>
                            </label>
                            {sorted.map((o) => (
                                <label key={o.key} className="ps-item">
                                    <input
                                        type="checkbox"
                                        checked={draft.has(o.key)}
                                        onChange={() => toggle(o.key)}
                                    />
                                    <span>{o.label}</span>
                                </label>
                            ))}
                        </div>
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                            <button type="button" className="ps-btn ps-btn-ok" onClick={apply} disabled={draft.size === 0}>
                                OK
                            </button>
                            <button
                                type="button"
                                className="ps-btn ps-btn-cancel"
                                onClick={() => {
                                    onApply([]);
                                    setOpen(false);
                                }}
                            >
                                Clear
                            </button>
                        </div>
                    </div>
                </>
            )}
        </>
    );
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
    const [datasets, setDatasets] = useState({});
    const [openingDatasets, setOpeningDatasets] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [warning, setWarning] = useState("");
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
    const [monthOptions, setMonthOptions] = useState([]);

    const axiosSecure = useAxiosPrivate();

    const reqId = useRef(0);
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

    const measure = useCallback(() => {
        const el = tableWrapRef.current;
        if (!el) return;
        const zoom = getZoom(el);
        const top = el.getBoundingClientRect().top + window.scrollY;
        const avail = (window.innerHeight + window.scrollY - top) / zoom - 14;
        const h = Math.max(240, Math.floor(avail));
        setTableHeight((prev) => (prev !== null && Math.abs(prev - h) < 2 ? prev : h));
    }, []);

    useLayoutEffect(() => {
        measure();
    });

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

    const load = useCallback(async () => {
        if (dateFrom && dateTo && dateFrom > dateTo) return;

        const tab = TABS.find((t) => t.key === activeKey) || TABS[0];
        const id = ++reqId.current;
        setLoading(true);
        setError("");
        setWarning("");
        setDatasets({});
        setOpeningDatasets({});
        try {
            const params = new URLSearchParams();
            if (dateFrom) params.set("fromDate", dateFrom);
            if (dateTo) params.set("toDate", dateTo);
            if (monthsKey) params.set("months", monthsKey);
            const qs = params.toString();

            const needOpening = tab.key === "summary" && !!openingTo;
            const openQs = needOpening ? `?toDate=${openingTo}` : "";

            const warns = [];
            const tolerant = tab.key === "summary";

            const fetchOne = async (orderKey, query, isOpening = false) => {
                try {
                    // yarn warehouse stock: yarn stock status API with the same fromDate as the
                    // Yarn Stock Status page; it has no "opening" snapshot, so the opening pass returns nothing
                    if (orderKey === YARN_STORE_KEY) {
                        if (isOpening) return { data: [] };
                        const resY = await axiosSecure.get(YARN_STOCK_API, {
                            params: { fromDate: YARN_STOCK_START_DATE },
                        });
                        const bodyY = extractBody(resY);
                        if (bodyY.success === false || (bodyY.type && bodyY.type !== "success")) {
                            throw new Error(bodyY.message || "API returned an error");
                        }
                        return bodyY;
                    }
                    const res = await axiosSecure.get(`/api/mis-party-stock/${orderKey}${query}`);
                    const body = extractBody(res);
                    if (body.success === false || (body.type && body.type !== "success")) {
                        throw new Error(body.message || "API returned an error");
                    }
                    return body;
                } catch (e) {
                    if (tolerant && OPTIONAL_KEYS.has(orderKey)) {
                        warns.push(`${orderKey}: ${e?.response?.data?.message || e?.message || "failed to load"}`);
                        return { data: [] };
                    }
                    throw e;
                }
            };

            const [bodies, openBodies] = await Promise.all([
                Promise.all(tab.needs.map((orderKey) => fetchOne(orderKey, qs ? `?${qs}` : ""))),
                needOpening
                    ? Promise.all(tab.needs.map((orderKey) => fetchOne(orderKey, openQs, true)))
                    : Promise.resolve([]),
            ]);

            const next = {};
            const monthMap = new Map();
            tab.needs.forEach((orderKey, i) => {
                const body = bodies[i];
                next[orderKey] = pickRows(body);
                if (Array.isArray(body.months)) body.months.forEach((mo) => monthMap.set(mo.key, mo));
            });

            const nextOpen = {};
            if (needOpening) {
                tab.needs.forEach((orderKey, i) => {
                    nextOpen[orderKey] = pickRows(openBodies[i]);
                });
            }

            if (id !== reqId.current) return;
            setDatasets(next);
            setOpeningDatasets(nextOpen);
            setWarning(Array.from(new Set(warns)).join("  |  "));
            if (monthMap.size) setMonthOptions(Array.from(monthMap.values()));
        } catch (e) {
            if (id !== reqId.current) return;
            setError(e?.response?.data?.message || e?.message || "Failed to load data");
        } finally {
            if (id === reqId.current) setLoading(false);
        }
    }, [activeKey, dateFrom, dateTo, monthsKey, openingTo, axiosSecure]);

    useEffect(() => {
        setFilters({});
        setSort(null);
        setOpenFilter(null);
        setDetailFactory(null);
        setDetailOrderType("");
    }, [activeKey]);

    useEffect(() => {
        load();
    }, [load]);

    const allRows = useMemo(
        () => cfg.build(datasets, openingDatasets).map((r, i) => ({ serial: i + 1, ...r })),
        [datasets, openingDatasets, cfg]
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
            return filteredRows.map((r) => ({ key: r.id, label: r.label, value: r.stock, stock: true }));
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
                    <button type="button" className="ps-btn ps-btn-light" onClick={load} disabled={loading}>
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
                        <div className="ps-card-value">{filteredRows.length}</div>
                    </div>
                )}
                {cards.map((c) => (
                    <div key={c.key} className={`ps-card${c.stock ? " ps-card-stock" : ""}`}>
                        <div className="ps-card-label">{c.label}</div>
                        <div
                            className="ps-card-value"
                            style={c.stock && c.value < 0 ? { color: "#8C1D2F" } : undefined}
                        >
                            {c.value < 0 ? `(${fmt(Math.abs(c.value))})` : fmt(c.value)}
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

                    {loading ? (
                        <tbody>
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    style={{ ...cellStyle, padding: 40, color: "#6b7280", backgroundColor: "#fafafa" }}
                                >
                                    Loading...
                                </td>
                            </tr>
                        </tbody>
                    ) : error ? (
                        <tbody>
                            <tr>
                                <td
                                    colSpan={columns.length}
                                    style={{ ...cellStyle, padding: 40, color: "#B91C1C", backgroundColor: "#FCEDEF" }}
                                >
                                    {error}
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

            <FactoryPivotModal
                isOpen={isPivotOpen}
                onClose={() => setIsPivotOpen(false)}
                factory={detailFactory}
                orderType={detailOrderType}
                tabKey={activeKey}
                dateFrom={dateFrom}
                dateTo={dateTo}
                monthsKey={monthsKey}
                axiosSecure={axiosSecure}
            />
        </div>
    );
};

export default PartyStockGlance;