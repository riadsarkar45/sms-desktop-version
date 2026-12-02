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
const YARN_STORE_METRICS = {
    yarnReceived: ["yarnreceived"],
    yarnIssued: ["yarnissued"],
    yarnReturned: ["yarnreturned"],
};
const OPTIONAL_KEYS = new Set([YARN_STORE_KEY, "finishFabric"]);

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

const searchTerms = (s) => String(s || "").toLowerCase().split(/\s+/).filter(Boolean);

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
const deriveStore = (m) => ({
    partyStock: round2(m.yarnReceived + m.yarnReturned - m.yarnIssued),
});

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
    label: "Yarn Stock (Y/D)",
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
    title: "Yarn Store Stock",
    fileName: "Yarn_Store_Stock",
    unit: "stores",
    Component: StaticBody,
    needs: [YARN_STORE_KEY],
    sumKeys: Object.keys(YARN_STORE_METRICS),
    derive: deriveStore,
    build: standardBuild(YARN_STORE_KEY, YARN_STORE_METRICS, deriveStore),
    columns: [
        { key: "serial", label: "SL", kind: "serial" },
        { key: "factoryName", label: "Store / Location", kind: "text" },
        { key: "yarnReceived", label: "Yarn Received", kind: "num" },
        { key: "yarnIssued", label: "Yarn Issued", kind: "num" },
        { key: "yarnReturned", label: "Yarn Returned", kind: "num" },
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
                id: "store", tabKey: YARN_STORE_TAB.key, label: "Yarn Store Stock", factories: s.length,
                opening: openStore,
                delivery: sumOf(s, "yarnIssued"), ret: sumOf(s, "yarnReturned"), received: sumOf(s, "yarnReceived"),
                finishReceived: 0, stock: round2(openStore + sumOf(s, "partyStock")),
            },
            {
                id: "yarn", tabKey: KNITTING_TAB.key, label: "Yarn Stock (Knitting)", factories: k.length,
                opening: openYarn,
                delivery: sumOf(k, "yarnDelivery"), ret: sumOf(k, "yarnReturn"), received: sumOf(k, "greyReceived"),
                finishReceived: 0, stock: round2(openYarn + sumOf(k, "partyStock")),
            },
            {
                id: "yd", tabKey: YARN_DYE_TAB.key, label: "Yarn Stock (Y/D)", factories: y.length,
                opening: openYd,
                delivery: sumOf(y, "ydDelivery"), ret: sumOf(y, "ydReturn"), received: sumOf(y, "ydReceived"),
                finishReceived: sumOf(y, "ydFinish"), stock: round2(openYd + sumOf(y, "partyStock")),
            },
            {
                id: "dyeing", tabKey: DYEING_TAB.key, label: "Dyeing Stock", factories: d.length,
                opening: openDye,
                delivery: sumOf(d, "greyDelivery"), ret: sumOf(d, "greyReturn"), received: sumOf(d, "greyReceived"),
                finishReceived: sumOf(d, "finishReceived"), stock: round2(openDye + sumOf(d, "partyStock")),
            },
            {
                id: "aop", tabKey: AOP_TAB.key, label: "AOP Stock", factories: a.length,
                opening: openAop,
                delivery: sumOf(a, "sentForAop"), ret: sumOf(a, "returnFromAop"), received: sumOf(a, "receivedFromAop"),
                finishReceived: sumOf(a, "finishReceived"), stock: round2(openAop + sumOf(a, "partyStock")),
            },
            {
                id: "finish", tabKey: FINISH_TAB.key, label: "Finish Fabric Stock", factories: f.length,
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
   FACTORY PIVOT MODAL WITH FULLSCREEN & GRAND TOTAL
   =================================================================== */

const PIVOT_FIELDS = [
    { key: "buyerName", label: "Buyer Name", group: "General", type: "dimension" },
    { key: "jobNo", label: "Job No", group: "General", type: "dimension" },
    { key: "styleNo", label: "Style No", group: "General", type: "dimension" },
    { key: "workOrderNo", label: "Work Order No", group: "General", type: "dimension" },
    { key: "orderType", label: "Order Type", group: "General", type: "dimension" },

    { key: "color", label: "Color", group: "Product", type: "dimension" },
    { key: "composition", label: "Composition", group: "Product", type: "dimension" },
    { key: "lotNo", label: "Lot No", group: "Product", type: "dimension" },
    { key: "yarnCount", label: "Yarn Count", group: "Product", type: "dimension" },

    { key: "deliveryType", label: "Delivery Type", group: "Delivery", type: "dimension" },
    { key: "toFactory", label: "To Factory", group: "Delivery", type: "dimension" },
    { key: "fromFactory", label: "From Factory", group: "Delivery", type: "dimension" },
    { key: "deliveryDate", label: "Delivery Date", group: "Delivery", type: "dimension" },
    { key: "deliveryMonth", label: "Delivery Month", group: "Delivery", type: "dimension" },
    { key: "challanNo", label: "Challan No", group: "Delivery", type: "dimension" },

    { key: "deliveryQty", label: "Delivery Qty", group: "Quantities", type: "measure" },
    { key: "workOrderQty", label: "Work Order Qty", group: "Quantities", type: "measure" },
    { key: "orderQty", label: "Order Qty", group: "Quantities", type: "measure" },
];

const FIELD_LABEL = Object.fromEntries(PIVOT_FIELDS.map((f) => [f.key, f.label]));
const FIELD_TYPE = Object.fromEntries(PIVOT_FIELDS.map((f) => [f.key, f.type]));
const AGG_LABELS = { sum: "Sum", count: "Count", avg: "Average" };
const MEASURE_AGGS = ["sum", "count", "avg"];
const AREAS = ["filters", "rows", "columns", "values"];

let uidCounter = 0;
const newUid = () => `v${Date.now().toString(36)}${uidCounter++}`;

const keyOf = (v) => (v === null || v === undefined || v === "" ? "(blank)" : String(v));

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
    const t = v.types || [];
    const suffix = t.length ? ` (${t.length === 1 ? t[0] : `${t.length} types`})` : "";
    return `${AGG_LABELS[v.agg]} of ${FIELD_LABEL[v.field] || v.field}${suffix}`;
};

const getDedupeKey = (rec, spec) => {
    if (!spec.field) return null;
    const level = spec.field === "workOrderQty" || spec.field === "orderQty" ? "comp" : "del";
    const id = rec._ids?.[level];
    if (id === null || id === undefined) return null;
    return `${spec.field}:${level}:${id}`;
};

const newAcc = () => ({ sum: 0, count: 0, seen: new Set() });

const addToAcc = (acc, rec, spec) => {
    // per-value delivery type filter
    if (spec.types?.length && !spec.types.includes(rec.deliveryType)) return;

    const raw = rec[spec.field];
    if (raw === null || raw === undefined || raw === "") return;

    const dk = getDedupeKey(rec, spec);
    if (dk !== null) {
        if (acc.seen.has(dk)) return;
        acc.seen.add(dk);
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

const fmtAgg = (v, agg) => {
    if (v === null || v === undefined) return "";
    return agg === "count" ? String(v) : fmt(v);
};

const buildPivot = ({ records, config }) => {
    const rowFields = config.rows;
    const values = config.values;
    const colFields = values.length ? config.columns : [];

    // report filters
    const activeFilters = Object.entries(config.filters || {}).filter(([, arr]) => Array.isArray(arr));
    const recs = activeFilters.length
        ? records.filter((r) => activeFilters.every(([f, arr]) => arr.includes(keyOf(r[f]))))
        : records;

    const rowMap = new Map();
    const colMap = new Map();
    const colTotals = new Map();
    const grand = values.map(newAcc);

    recs.forEach((rec) => {
        const rowTuple = rowFields.map((f) => keyOf(rec[f]));
        const rk = JSON.stringify(rowTuple);
        let entry = rowMap.get(rk);
        if (!entry) {
            entry = { key: rk, tuple: rowTuple, cells: new Map(), total: values.map(newAcc) };
            rowMap.set(rk, entry);
        }
        if (!values.length) return;

        const colTuple = colFields.map((f) => keyOf(rec[f]));
        const ck = JSON.stringify(colTuple);
        if (!colMap.has(ck)) colMap.set(ck, colTuple);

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

        values.forEach((v, i) => {
            addToAcc(cell[i], rec, v);
            addToAcc(entry.total[i], rec, v);
            addToAcc(ct[i], rec, v);
            addToAcc(grand[i], rec, v);
        });
    });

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
    const colKeys = colList.map((t) => JSON.stringify(t));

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

/* Excel-style checkbox popover. Empty selection from parent = "all" */
const CheckPopover = ({ anchor, options, selected, onApply, onClose }) => {
    const [search, setSearch] = useState("");
    const [draft, setDraft] = useState(() => new Set(selected && selected.length ? selected : options));

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        return options.filter((o) => o.toLowerCase().includes(q));
    }, [options, search]);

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
                        <span>(Select All)</span>
                    </label>
                    {visible.map((o) => (
                        <label key={o} className="ps-item">
                            <input type="checkbox" checked={draft.has(o)} onChange={() => toggle(o)} />
                            <span>{o}</span>
                        </label>
                    ))}
                    {!visible.length && <div style={{ padding: 10, color: "#9CA3AF", fontSize: 12 }}>No matches</div>}
                </div>
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
                    <button type="button" className="ps-btn ps-btn-ok" onClick={apply} disabled={!draft.size}>OK</button>
                    <button type="button" className="ps-btn ps-btn-cancel" onClick={onClose}>Cancel</button>
                </div>
            </div>
        </>
    );
};

const FactoryPivotModal = ({ isOpen, onClose, factory, orderType, dateFrom, dateTo, monthsKey, axiosSecure }) => {
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(false);
    const [config, setConfig] = useState({ filters: {}, rows: [], columns: [], values: [] });
    const [dragOver, setDragOver] = useState(null);
    const [ghost, setGhost] = useState(null); // { label, x, y } floating chip while dragging
    const [error, setError] = useState("");
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [popover, setPopover] = useState(null); // { kind: "types" | "filter", id, anchor }

    useEffect(() => {
        if (isOpen) {
            // Default: only Buyer Name + Work Order Qty. Everything else is optional.
            setConfig({
                filters: {},
                rows: ["buyerName"],
                columns: [],
                values: [{ uid: newUid(), field: "workOrderQty", agg: "sum", types: [] }],
            });
            setError("");
            setIsFullscreen(false);
            setPopover(null);
            setGhost(null);
            setDragOver(null);
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && factory && axiosSecure) {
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
                    const body = res?.data;
                    if (body?.success) setRecords(Array.isArray(body.data) ? body.data : []);
                    else if (Array.isArray(body)) setRecords(body);
                    else {
                        setError(body?.message || "Failed to load pivot data");
                        setRecords([]);
                    }
                })
                .catch((err) => {
                    console.error("Pivot Fetch Error:", err);
                    setError(err?.response?.data?.message || err?.message || "Network error");
                    setRecords([]);
                })
                .finally(() => setLoading(false));
        }
    }, [isOpen, factory, orderType, dateFrom, dateTo, monthsKey, axiosSecure]);

    const pivot = useMemo(() => buildPivot({ records, config }), [records, config]);
    const showCells = pivot.colFields.length > 0 && pivot.values.length > 0;
    const labelCols = Math.max(1, pivot.rowFields.length);

    const typeOptions = useMemo(
        () => Array.from(new Set(records.map((r) => keyOf(r.deliveryType)))).sort(compareKeys),
        [records]
    );

    const optionsFor = (field) =>
        Array.from(new Set(records.map((r) => keyOf(r[field])))).sort(compareKeys);

    /* ---------- drop logic (shared by drag and double-click) ---------- */
    const applyDrop = useCallback((payload, area) => {
        if (!payload || !area) return;

        setConfig((prev) => {
            const next = {
                ...prev,
                filters: { ...prev.filters },
                rows: [...prev.rows],
                columns: [...prev.columns],
                values: [...prev.values],
            };

            // moving from another area -> remove from source
            const src = payload.source;
            if (src && src !== "list" && src !== area) {
                if (src === "values") next.values = next.values.filter((v) => v.uid !== payload.uid);
                else if (src === "filters") delete next.filters[payload.key];
                else next[src] = next[src].filter((k) => k !== payload.key);
            }

            if (area === "values") {
                if (!payload.uid || !next.values.find((v) => v.uid === payload.uid)) {
                    next.values.push({ uid: newUid(), field: payload.key, agg: "sum", types: [] });
                }
            } else if (area === "filters") {
                if (!(payload.key in next.filters)) next.filters[payload.key] = null; // null = all
            } else {
                const other = area === "rows" ? "columns" : "rows";
                next[other] = next[other].filter((k) => k !== payload.key);
                if (!next[area].includes(payload.key)) next[area].push(payload.key);
            }
            return next;
        });
    }, []);

    /* ---------- pointer based drag (works in Tauri, Chrome and under CSS zoom) ---------- */
    const areaAt = (x, y) => {
        const el = document.elementFromPoint(x, y);
        const zone = el && el.closest ? el.closest("[data-area]") : null;
        return zone ? zone.getAttribute("data-area") : null;
    };

    const beginDrag = (e, payload, label) => {
        if (e.button !== undefined && e.button !== 0) return;
        // let the select / buttons inside a chip work normally
        if (e.target.closest && e.target.closest("select, button, input")) return;

        const zoom = getZoom(e.currentTarget);
        const startX = e.clientX;
        const startY = e.clientY;
        let started = false;

        const onMove = (ev) => {
            if (!started) {
                if (Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 5) return;
                started = true;
            }
            ev.preventDefault();
            setGhost({ label, x: ev.clientX / zoom, y: ev.clientY / zoom });
            setDragOver(areaAt(ev.clientX, ev.clientY));
        };

        const finish = (ev, drop) => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            if (started && drop) {
                const area = areaAt(ev.clientX, ev.clientY);
                if (area) applyDrop(payload, area);
            }
            setGhost(null);
            setDragOver(null);
        };
        const onUp = (ev) => finish(ev, true);
        const onCancel = (ev) => finish(ev, false);

        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onCancel);
    };

    const removeField = (area, keyOrUid) =>
        setConfig((prev) => {
            if (area === "values") return { ...prev, values: prev.values.filter((v) => v.uid !== keyOrUid) };
            if (area === "filters") {
                const f = { ...prev.filters };
                delete f[keyOrUid];
                return { ...prev, filters: f };
            }
            return { ...prev, [area]: prev[area].filter((k) => k !== keyOrUid) };
        });

    const setAgg = (uid, agg) =>
        setConfig((prev) => ({ ...prev, values: prev.values.map((v) => (v.uid === uid ? { ...v, agg } : v)) }));

    const setTypes = (uid, types) =>
        setConfig((prev) => ({ ...prev, values: prev.values.map((v) => (v.uid === uid ? { ...v, types: types || [] } : v)) }));

    const setFilter = (field, arr) =>
        setConfig((prev) => ({ ...prev, filters: { ...prev.filters, [field]: arr } }));

    /* ---------- export ---------- */
    const handleExport = async () => {
        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet("Factory Pivot");

        const head = [...pivot.rowFields.map((f) => FIELD_LABEL[f] || f)];
        if (!pivot.rowFields.length) head.push("");
        if (showCells) {
            pivot.colList.forEach((t) => pivot.values.forEach((v) => head.push(`${t.join(" | ")} - ${valueLabel(v)}`)));
        }
        pivot.values.forEach((v) => head.push(`Total - ${valueLabel(v)}`));
        const hr = ws.addRow(head);
        hr.font = { bold: true };

        pivot.rowList.forEach((entry) => {
            const row = pivot.rowFields.length ? [...entry.tuple] : ["All"];
            if (showCells) {
                pivot.colKeys.forEach((ck) =>
                    pivot.values.forEach((v, i) => row.push(finalize(entry.cells.get(ck)?.[i], v.agg)))
                );
            }
            pivot.values.forEach((v, i) => row.push(finalize(entry.total[i], v.agg)));
            ws.addRow(row);
        });

        const gt = ["GRAND TOTAL"];
        for (let i = 1; i < labelCols; i++) gt.push("");
        if (showCells) {
            pivot.colKeys.forEach((ck) =>
                pivot.values.forEach((v, i) => gt.push(finalize(pivot.colTotals.get(ck)?.[i], v.agg)))
            );
        }
        pivot.values.forEach((v, i) => gt.push(finalize(pivot.grand[i], v.agg)));
        ws.addRow(gt).font = { bold: true };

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
    };

    if (!isOpen) return null;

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
        : { background: "#fff", width: "95%", maxWidth: 1200, height: "90%", borderRadius: 12, display: "flex", flexDirection: "column", overflow: "hidden" };

    const th = { border: "1px solid #e5e7eb", padding: 8, background: "#f3f4f6", textAlign: "center", fontSize: 12 };
    const thTotal = { ...th, background: "#e0f2fe" };
    const td = { border: "1px solid #e5e7eb", padding: 8, textAlign: "right", fontVariantNumeric: "tabular-nums" };
    const tdGt = { border: "2px solid #e5e7eb", padding: 10, textAlign: "right", fontWeight: "bold", fontVariantNumeric: "tabular-nums", fontSize: 13, background: "#E8F5E9" };
    const miniBtn = { fontSize: 10, border: "1px solid #93C5FD", background: "#fff", borderRadius: 4, padding: "1px 5px", cursor: "pointer" };
    const dragChip = { userSelect: "none", WebkitUserSelect: "none", touchAction: "none", cursor: "grab" };

    const popOptions = popover
        ? popover.kind === "types" ? typeOptions : optionsFor(popover.id)
        : [];
    const popSelected = popover
        ? popover.kind === "types"
            ? config.values.find((v) => v.uid === popover.id)?.types || []
            : config.filters[popover.id] || []
        : [];

    return (
        <div style={modalStyle}>
            <div style={innerStyle}>
                <div style={{ padding: 16, background: HEADER_BG, color: "#fff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <h3 style={{ margin: 0 }}>
                        Pivot Analysis: {factory}
                        {orderType ? ` (${orderType.replace("Order", "").toUpperCase()})` : ""}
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

                <div style={{ padding: 12, background: "#f9fafb", borderBottom: "1px solid #e5e7eb", display: "flex", gap: 12, alignItems: "center" }}>
                    <button onClick={handleExport} className="ps-btn ps-btn-ok">Export Excel</button>
                    <span style={{ fontSize: 12, color: "#666" }}>
                        {error ? <span style={{ color: "#ef4444", fontWeight: "bold" }}>{error}</span> : `${records.length} records loaded`}
                    </span>
                    <span style={{ fontSize: 11, color: "#9CA3AF", marginLeft: "auto" }}>
                        Drag a field into Filters / Rows / Columns / Values, or double-click it
                    </span>
                </div>

                <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
                    {/* LEFT PANEL */}
                    <div style={{ width: 300, borderRight: "1px solid #e5e7eb", overflowY: "auto", padding: 12, background: "#fff" }}>
                        <h4 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: "bold", textTransform: "uppercase", color: "#666" }}>Fields</h4>
                        {Object.entries(
                            PIVOT_FIELDS.reduce((acc, f) => {
                                (acc[f.group] = acc[f.group] || []).push(f);
                                return acc;
                            }, {})
                        ).map(([group, fields]) => (
                            <div key={group} style={{ marginBottom: 12 }}>
                                <div style={{ fontSize: 11, fontWeight: "bold", color: "#999", marginBottom: 4 }}>{group}</div>
                                {fields.map((f) => (
                                    <div
                                        key={f.key}
                                        onPointerDown={(e) => beginDrag(e, { key: f.key, source: "list" }, f.label)}
                                        onDoubleClick={() => applyDrop({ key: f.key, source: "list" }, f.type === "measure" ? "values" : "rows")}
                                        title="Drag to an area below, or double-click to add"
                                        style={{ ...dragChip, padding: "6px 8px", background: "#f3f4f6", borderRadius: 4, marginBottom: 4, fontSize: 12, display: "flex", justifyContent: "space-between" }}
                                    >
                                        <span>{f.label}</span>
                                        {f.type === "measure" && <span style={{ color: "#16A34A", fontWeight: "bold" }}>Σ</span>}
                                    </div>
                                ))}
                            </div>
                        ))}

                        <div style={{ marginTop: 20, borderTop: "1px solid #eee", paddingTop: 12 }}>
                            <h4 style={{ margin: "0 0 10px", fontSize: 13, fontWeight: "bold", textTransform: "uppercase", color: "#666" }}>Areas</h4>
                            {AREAS.map((area) => {
                                const items = area === "filters" ? Object.keys(config.filters) : config[area];
                                return (
                                    <div
                                        key={area}
                                        data-area={area}
                                        style={{ minHeight: 60, border: `1px dashed ${dragOver === area ? "#16A34A" : "#ccc"}`, borderRadius: 6, padding: 8, marginBottom: 8, background: dragOver === area ? "#ecfdf5" : "#fff" }}
                                    >
                                        <div style={{ fontSize: 10, fontWeight: "bold", color: "#999", marginBottom: 6, textTransform: "uppercase" }}>{area}</div>
                                        {items.map((item) => {
                                            const isVal = area === "values";
                                            const key = isVal ? item.field : item;
                                            const uid = isVal ? item.uid : null;
                                            const label = FIELD_LABEL[key] || key;
                                            const fsel = area === "filters" ? config.filters[key] : null;

                                            return (
                                                <div
                                                    key={uid || key}
                                                    onPointerDown={(e) => beginDrag(e, { key, uid, source: area }, label)}
                                                    style={{ ...dragChip, background: "#e0f2fe", padding: "4px 6px", borderRadius: 4, marginBottom: 4, fontSize: 11, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}
                                                >
                                                    <span style={{ fontWeight: 600 }}>{label}</span>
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
                                                        {area === "filters" && (
                                                            <button
                                                                type="button"
                                                                style={{ ...miniBtn, ...(fsel ? { background: "#FACC15", borderColor: "#EAB308" } : {}) }}
                                                                onClick={(e) => setPopover({ kind: "filter", id: key, anchor: anchorOf(e.currentTarget) })}
                                                            >
                                                                {fsel ? `${fsel.length} selected` : "All"} ▾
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

                    {/* PIVOT TABLE */}
                    <div style={{ flex: 1, overflow: "auto", padding: 20, background: "#f9fafb" }}>
                        {loading ? (
                            <p>Loading data...</p>
                        ) : error ? (
                            <div style={{ textAlign: "center", color: "#ef4444", marginTop: 40 }}>
                                <p style={{ fontSize: 16 }}>{error}</p>
                                <p style={{ fontSize: 12, color: "#666" }}>Check backend logs for route registration.</p>
                            </div>
                        ) : (
                            <table style={{ width: "100%", borderCollapse: "collapse", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,0.1)" }}>
                                <thead>
                                    <tr>
                                        {pivot.rowFields.length
                                            ? pivot.rowFields.map((f) => (
                                                  <th key={f} rowSpan={showCells ? 2 : 1} style={{ ...th, textAlign: "left", minWidth: 120 }}>
                                                      {FIELD_LABEL[f]}
                                                  </th>
                                              ))
                                            : <th rowSpan={showCells ? 2 : 1} style={th}></th>}
                                        {showCells &&
                                            pivot.colList.map((tuple, ci) => (
                                                <th key={ci} colSpan={pivot.values.length} style={th}>{tuple.join(" | ")}</th>
                                            ))}
                                        {pivot.values.length > 0 &&
                                            (showCells ? (
                                                <th colSpan={pivot.values.length} style={thTotal}>Total</th>
                                            ) : (
                                                pivot.values.map((v) => <th key={`h-${v.uid}`} style={thTotal}>{valueLabel(v)}</th>)
                                            ))}
                                    </tr>
                                    {showCells && (
                                        <tr>
                                            {pivot.colKeys.map((ck) =>
                                                pivot.values.map((v) => (
                                                    <th key={`${ck}-${v.uid}`} style={{ ...th, fontSize: 11 }}>{valueLabel(v)}</th>
                                                ))
                                            )}
                                            {pivot.values.map((v) => (
                                                <th key={`t-${v.uid}`} style={{ ...thTotal, fontSize: 11 }}>{valueLabel(v)}</th>
                                            ))}
                                        </tr>
                                    )}
                                </thead>

                                <tbody>
                                    {pivot.rowList.map((entry, ri) => (
                                        <tr key={entry.key}>
                                            {pivot.rowFields.length
                                                ? pivot.rowFields.map((f, l) =>
                                                      pivot.rowSpans[ri][l] === 0 ? null : (
                                                          <td key={f} rowSpan={pivot.rowSpans[ri][l]} style={{ border: "1px solid #e5e7eb", padding: 8, verticalAlign: "top" }}>
                                                              {entry.tuple[l]}
                                                          </td>
                                                      )
                                                  )
                                                : <td style={{ border: "1px solid #e5e7eb", padding: 8 }}>All</td>}
                                            {showCells &&
                                                pivot.colKeys.map((ck) =>
                                                    pivot.values.map((v, vi) => (
                                                        <td key={`${ck}-${v.uid}`} style={td}>
                                                            {fmtAgg(finalize(entry.cells.get(ck)?.[vi], v.agg), v.agg)}
                                                        </td>
                                                    ))
                                                )}
                                            {pivot.values.map((v, vi) => (
                                                <td key={`t-${v.uid}`} style={{ ...td, fontWeight: "bold", background: "#f9fafb" }}>
                                                    {fmtAgg(finalize(entry.total[vi], v.agg), v.agg)}
                                                </td>
                                            ))}
                                        </tr>
                                    ))}

                                    {pivot.rowList.length > 0 && pivot.values.length > 0 && (
                                        <tr>
                                            <td colSpan={labelCols} style={{ ...tdGt, textAlign: "center" }}>GRAND TOTAL</td>
                                            {showCells &&
                                                pivot.colKeys.map((ck) =>
                                                    pivot.values.map((v, vi) => (
                                                        <td key={`gt-${ck}-${v.uid}`} style={tdGt}>
                                                            {fmtAgg(finalize(pivot.colTotals.get(ck)?.[vi], v.agg), v.agg)}
                                                        </td>
                                                    ))
                                                )}
                                            {pivot.values.map((v, vi) => (
                                                <td key={`gtt-${v.uid}`} style={{ ...tdGt, border: "2px solid #16A34A", background: "#DCEFD9" }}>
                                                    {fmtAgg(finalize(pivot.grand[vi], v.agg), v.agg)}
                                                </td>
                                            ))}
                                        </tr>
                                    )}

                                    {pivot.rowList.length === 0 && !error && (
                                        <tr>
                                            <td colSpan={10} style={{ padding: 20, textAlign: "center", color: "#999" }}>
                                                No data to display. Add fields to Rows/Columns/Values, or loosen the filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        )}
                    </div>
                </div>
            </div>

            {/* floating chip that follows the pointer while dragging */}
            {ghost && (
                <div
                    style={{
                        position: "fixed",
                        left: ghost.x + 10,
                        top: ghost.y + 10,
                        zIndex: 4000,
                        pointerEvents: "none",
                        background: "#16A34A",
                        color: "#fff",
                        padding: "4px 10px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 600,
                        boxShadow: "0 4px 12px rgba(0,0,0,0.25)",
                        whiteSpace: "nowrap",
                    }}
                >
                    {ghost.label}
                </div>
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

            const fetchOne = async (orderKey, query) => {
                try {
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
                    ? Promise.all(tab.needs.map((orderKey) => fetchOne(orderKey, openQs)))
                    : Promise.resolve([]),
            ]);

            const next = {};
            const monthMap = new Map();
            tab.needs.forEach((orderKey, i) => {
                const body = bodies[i];
                next[orderKey] = Array.isArray(body.data) ? body.data : [];
                if (Array.isArray(body.months)) body.months.forEach((mo) => monthMap.set(mo.key, mo));
            });

            const nextOpen = {};
            if (needOpening) {
                tab.needs.forEach((orderKey, i) => {
                    nextOpen[orderKey] = Array.isArray(openBodies[i]?.data) ? openBodies[i].data : [];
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
                `${cfg.unit === "stock types" ? "Stock types" : cfg.unit === "stores" ? "Stores" : "Factories"}: ${filteredRows.length} of ${allRows.length}` +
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
    const countLabel = cfg.unit === "stores" ? "Stores" : "Factories";

    const isClickableFactoryTab =
        cfg.detailTab ||
        cfg.Component === StaticBody ||
        cfg.Component === KnittingGlance ||
        cfg.Component === DyeingGlance ||
        cfg.Component === AopGlance;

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
                dateFrom={dateFrom}
                dateTo={dateTo}
                monthsKey={monthsKey}
                axiosSecure={axiosSecure}
            />
        </div>
    );
};

export default PartyStockGlance;