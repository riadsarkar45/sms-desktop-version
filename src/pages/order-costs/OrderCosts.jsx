import React, { useCallback, useEffect, useMemo, useState } from "react";
import useAxiosPrivate from "../../hooks/UseAxiosPrivate";
import HoldDialog from "./HoldDialog";
import StyleSidebar from "./StyleSidebar";
import { Field } from "./Field";
import Section from "./Section";

const API = {
    list: "/api/submitted-costing-detail/ALL", // GET -> { data: [{ id, style, buyer, item, status, updatedAt }] }
    detail: (id) => `/api/submitted-costing-detail/ALL/${id}`, // GET -> { data: { id, status, holdReason, editDetails, accessoryDetails } }
    save: "/api/save-style-costing", // POST payload -> { id }
};

const STATUS = {
    DRAFT: "DRAFT",
    HOLD: "HOLD",
    SAVED: "SAVED",
};

const STATUS_BADGE = {
    NEW: { label: "Not saved yet", className: "bg-slate-100 text-slate-600" },
    DRAFT: { label: "Draft", className: "bg-amber-100 text-amber-800" },
    HOLD: { label: "On hold", className: "bg-orange-100 text-orange-800" },
    SAVED: { label: "Saved", className: "bg-emerald-100 text-emerald-800" },
};

const RAW_SECTIONS = [
    {
        id: "fabric",
        title: "Fabric",
        subtitle: "Main fabric, rib, lining and pocketing",
        rows: [
            { name: "Main Fabric", consumption: 1.65, unit: "KG", wastage: 5, rate: 4.5 },
            { name: "Rib Fabric", consumption: 0.08, unit: "KG", wastage: 5, rate: 5.2 },
            { name: "Lining Fabric", consumption: 0, unit: "MTR", wastage: 5, rate: 2.5 },
            { name: "Pocketing Fabric", consumption: 0.1, unit: "MTR", wastage: 3, rate: 1.8 },
            { name: "Interlining", consumption: 0.05, unit: "MTR", wastage: 3, rate: 2.0 },
        ],
    },
    {
        id: "trims",
        title: "Trims and accessories",
        subtitle: "Labels, thread, buttons, zippers and other components",
        rows: [
            { name: "Main Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.04 },
            { name: "Size Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.025 },
            { name: "Care Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.035 },
            { name: "Hang Tag", consumption: 1, unit: "PCS", wastage: 2, rate: 0.08 },
            { name: "Sewing Thread", consumption: 0.08, unit: "CONE", wastage: 5, rate: 3.0 },
            { name: "Button", consumption: 0, unit: "PCS", wastage: 3, rate: 0.04 },
            { name: "Zipper", consumption: 0, unit: "PCS", wastage: 2, rate: 0.25 },
            { name: "Elastic", consumption: 0, unit: "MTR", wastage: 5, rate: 0.15 },
            { name: "Drawcord", consumption: 0, unit: "PCS", wastage: 3, rate: 0.12 },
            { name: "Other Accessories", consumption: 0, unit: "PCS", wastage: 2, rate: 0 },
        ],
    },
    {
        id: "cm",
        title: "CM and manufacturing",
        subtitle: "Cutting, sewing, finishing and quality control",
        rows: [
            { name: "Cutting Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0.12 },
            { name: "Sewing Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0.85 },
            { name: "Finishing Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0.15 },
            { name: "Ironing Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0.08 },
            { name: "Quality Control", consumption: 1, unit: "PCS", wastage: 0, rate: 0.05 },
            { name: "Production Management", consumption: 1, unit: "PCS", wastage: 0, rate: 0.05 },
        ],
    },
    {
        id: "washing",
        title: "Washing and processing",
        subtitle: "Garment wash, dyeing and chemicals",
        rows: [
            { name: "Enzyme Wash", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Silicon Wash", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Garment Dye", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Chemical & Auxiliaries", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Special Processing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "printing",
        title: "Printing and embroidery",
        subtitle: "Artwork and decorative operations",
        rows: [
            { name: "Screen Printing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Heat Transfer", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Embroidery", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Applique", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Artwork & Development", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "packing",
        title: "Packing materials",
        subtitle: "Polybags, cartons and export packaging",
        rows: [
            { name: "Polybag", consumption: 1, unit: "PCS", wastage: 2, rate: 0.025 },
            { name: "Barcode Sticker", consumption: 1, unit: "PCS", wastage: 2, rate: 0.01 },
            { name: "Carton", consumption: 0.05, unit: "PCS", wastage: 2, rate: 1.2 },
            { name: "Carton Tape", consumption: 0.02, unit: "ROLL", wastage: 2, rate: 1.0 },
            { name: "Silica Gel", consumption: 1, unit: "PCS", wastage: 2, rate: 0.01 },
            { name: "Other Packing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "testing",
        title: "Testing and inspection",
        subtitle: "Laboratory and third-party inspection",
        rows: [
            { name: "Fabric Testing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Garment Testing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "AQL Inspection", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Third Party Inspection", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "commercial",
        title: "Commercial and logistics",
        subtitle: "Freight, insurance, bank charges and documentation",
        rows: [
            { name: "Freight Charges", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Insurance", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "C&F Charges", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Bank Charges", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Documentation", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Port & Handling", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "overhead",
        title: "Factory overhead",
        subtitle: "Utilities, rent, depreciation and administration",
        rows: [
            { name: "Electricity & Utilities", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Factory Rent", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Depreciation", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Administration", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Maintenance", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "finance",
        title: "Finance and other expenses",
        subtitle: "Interest, commissions and miscellaneous costs",
        rows: [
            { name: "Interest / Finance Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Buyer Commission", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Buying House Commission", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Currency Risk", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Miscellaneous Expenses", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
];

// Every row gets a stable id so inputs keep focus and edits can be matched to the baseline.
const INITIAL_SECTIONS = RAW_SECTIONS.map((section) => ({
    ...section,
    rows: section.rows.map((row, index) => ({ id: `${section.id}-${index}`, ...row })),
}));

const DEFAULT_OPEN = ["fabric", "trims", "cm"];

const initialOrder = {
    buyer: "",
    buyerReference: "",
    style: "",
    item: "",
    season: "",
    department: "",
    orderQuantity: 10000,
    orderType: "FOB",
    incoterm: "FOB",
    currency: "USD",
    exchangeRate: 122,
    costingDate: new Date().toISOString().slice(0, 10),
    shipmentDate: "",
    paymentTerms: "TT",
    destination: "",
    fabricComposition: "",
    garmentDescription: "",
    targetMargin: 15,
    targetFob: 0,
};

/* ------------------------------------------------------------------ */
/*  Change detection                                                   */
/* ------------------------------------------------------------------ */

const NUMERIC_ORDER_FIELDS = new Set(["orderQuantity", "exchangeRate", "targetMargin", "targetFob"]);
const NUMERIC_ROW_FIELDS = new Set(["consumption", "wastage", "rate"]);
const ROW_FIELDS = ["name", "consumption", "unit", "wastage", "rate"];

const normalize = (numericFields, field, value) => {
    if (numericFields.has(field)) return Number(value) || 0;
    return typeof value === "string" ? value.trim() : value;
};
const normalizeOrderValue = (field, value) => normalize(NUMERIC_ORDER_FIELDS, field, value);
const normalizeRowValue = (field, value) => normalize(NUMERIC_ROW_FIELDS, field, value);

// Fields in the order that differ from the baseline, with their new values.
const diffOrder = (baseOrder, currentOrder) => {
    const changes = {};
    Object.keys(currentOrder).forEach((field) => {
        const next = normalizeOrderValue(field, currentOrder[field]);
        const previous = normalizeOrderValue(field, baseOrder[field]);
        if (next !== previous) changes[field] = next;
    });
    return changes;
};

// Per section: rows added (full row), rows updated (only edited fields), rows removed (ids).
const diffSections = (baseSections, currentSections) => {
    const result = [];

    currentSections.forEach((section) => {
        const baseSection = baseSections.find((s) => s.id === section.id);
        const baseRows = baseSection ? baseSection.rows : [];
        const baseById = new Map(baseRows.map((row) => [row.id, row]));
        const currentIds = new Set(section.rows.map((row) => row.id));

        const added = [];
        const updated = [];

        section.rows.forEach((row) => {
            const baseRow = baseById.get(row.id);
            if (!baseRow) {
                added.push({
                    id: row.id,
                    name: normalizeRowValue("name", row.name),
                    consumption: normalizeRowValue("consumption", row.consumption),
                    unit: normalizeRowValue("unit", row.unit),
                    wastage: normalizeRowValue("wastage", row.wastage),
                    rate: normalizeRowValue("rate", row.rate),
                });
                return;
            }

            const changes = {};
            ROW_FIELDS.forEach((field) => {
                const next = normalizeRowValue(field, row[field]);
                const previous = normalizeRowValue(field, baseRow[field]);
                if (next !== previous) changes[field] = next;
            });
            if (Object.keys(changes).length > 0) updated.push({ id: row.id, changes });
        });

        const removed = baseRows.filter((row) => !currentIds.has(row.id)).map((row) => row.id);

        if (added.length || updated.length || removed.length) {
            const entry = { id: section.id };
            if (added.length) entry.added = added;
            if (updated.length) entry.updated = updated;
            if (removed.length) entry.removed = removed;
            result.push(entry);
        }
    });

    return result;
};

const countChanges = (orderChanges, sectionChanges) => {
    let count = Object.keys(orderChanges).length;
    sectionChanges.forEach((section) => {
        count += (section.added || []).length;
        count += (section.removed || []).length;
        (section.updated || []).forEach((item) => {
            count += Object.keys(item.changes).length;
        });
    });
    return count;
};

/* ------------------------------------------------------------------ */
/*  Rebuild a saved costing from its edit history                      */
/* ------------------------------------------------------------------ */

const sameText = (a, b) => String(a ?? "").trim() === String(b ?? "").trim();

// Values come back as strings (or JSON strings for added and removed rows).
const parseMaybeJson = (value) => {
    if (value && typeof value === "object") return value;
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
};

const toRow = (raw) => ({
    id: raw.id,
    name: raw.name ?? "",
    consumption: Number(raw.consumption) || 0,
    unit: raw.unit ?? "PCS",
    wastage: Number(raw.wastage) || 0,
    rate: Number(raw.rate) || 0,
});

const coerceOrderValue = (field, value) =>
    NUMERIC_ORDER_FIELDS.has(field) ? Number(value) || 0 : value ?? "";

const coerceRowValue = (field, value) =>
    NUMERIC_ROW_FIELDS.has(field) ? Number(value) || 0 : value ?? "";

const byId = (a, b) => Number(a.id) - Number(b.id);

/**
 * The API stores edits, not a snapshot. Start from the template and apply every
 * saved edit in order: that gives the costing as it was last saved.
 * The edits themselves are returned as `history` (newest first) and never change.
 */
const hydrateCosting = (data) => {
    const history = [
        ...[...(data.editDetails || [])].sort(byId),
        ...[...(data.accessoryDetails || [])].sort(byId),
    ];

    const order = { ...initialOrder };
    const sections = INITIAL_SECTIONS.map((section) => ({
        ...section,
        rows: section.rows.map((row) => ({ ...row })),
    }));

    history.forEach((entry) => {
        const { section: sectionTitle, fieldName, oldValue, newValue, item } = entry;

        if (sectionTitle === "Order details") {
            if (fieldName in order) order[fieldName] = coerceOrderValue(fieldName, newValue);
            return;
        }

        const section = sections.find((s) => s.title === sectionTitle);
        if (!section) return;

        if (fieldName === "item added") {
            const row = parseMaybeJson(newValue);
            if (row && row.id && !section.rows.some((r) => r.id === row.id)) {
                section.rows = [...section.rows, toRow(row)];
            }
            return;
        }

        if (fieldName === "item removed") {
            const row = parseMaybeJson(oldValue);
            if (row && row.id) section.rows = section.rows.filter((r) => r.id !== row.id);
            return;
        }

        // A rename is stored with the OLD name in oldValue. Other fields use the current name in `item`.
        const target = section.rows.find((r) =>
            sameText(r.name, fieldName === "name" ? oldValue : item)
        );
        if (!target) return;
        target[fieldName] = coerceRowValue(fieldName, newValue);
    });

    return { order, sections, history: history.reverse() };
};

// The list endpoint returns flat rows. This also copes with the older editDetails shape.
const normalizeListRow = (row) => {
    if (row.style !== undefined || !Array.isArray(row.editDetails)) return row;
    const latest = {};
    row.editDetails.forEach((d) => {
        latest[d.fieldName] = d.newValue;
    });
    return { ...row, style: latest.style || "", buyer: latest.buyer || "", item: latest.item || "" };
};

/* ------------------------------------------------------------------ */
/*  Formatting and calculations                                        */
/* ------------------------------------------------------------------ */

const money = (value, currency = "USD", digits = 3) =>
    new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(Number(value) || 0);

const number = (value, digits = 3) =>
    (Number(value) || 0).toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });

const calculateRow = (row) => {
    const consumption = Number(row.consumption) || 0;
    const wastage = Number(row.wastage) || 0;
    const rate = Number(row.rate) || 0;

    const effectiveConsumption = consumption * (1 + wastage / 100);

    return {
        effectiveConsumption,
        amount: effectiveConsumption * rate,
    };
};

const sectionTotal = (section) =>
    section.rows.reduce((total, row) => total + calculateRow(row).amount, 0);

// Shows a history value as readable text. Added and removed rows are shown by name.
const historyText = (value) => {
    if (value === null || value === undefined || value === "") return "-";
    const row = typeof value === "object" ? value : parseMaybeJson(value);
    if (row && typeof row === "object" && row.name !== undefined) {
        return `${row.name} (${row.consumption} ${row.unit}, ${row.wastage}% wastage, rate ${row.rate})`;
    }
    return String(value);
};

/* ------------------------------------------------------------------ */
/*  Shared pieces                                                      */
/* ------------------------------------------------------------------ */

const inputClass =
    "h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";

const HISTORY_PAGE = 50;

const HistoryPanel = ({ history }) => {
    const [open, setOpen] = useState(false);
    const [limit, setLimit] = useState(HISTORY_PAGE);

    return (
        <section id="history" className="no-print rounded-lg border border-slate-200 bg-white">
            <button
                type="button"
                onClick={() => setOpen(!open)}
                aria-expanded={open}
                className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50"
            >
                <span>
                    <span className="block text-sm font-semibold text-slate-900">
                        3. Change history ({history.length})
                    </span>
                    <span className="block text-xs text-slate-500">
                        Every saved edit with its old and new value. This is a record and cannot be edited.
                    </span>
                </span>
                <span className="text-sm font-medium text-blue-700">{open ? "Hide" : "Show"}</span>
            </button>

            {open && (
                <div className="border-t border-slate-200">
                    {history.length === 0 ? (
                        <p className="p-4 text-sm text-slate-500">No saved changes yet.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-sm">
                                <thead>
                                    <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                                        <th className="px-4 py-2">Section</th>
                                        <th className="px-2 py-2">Item</th>
                                        <th className="px-2 py-2">Field</th>
                                        <th className="px-2 py-2">Old value</th>
                                        <th className="px-4 py-2">New value</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.slice(0, limit).map((entry, index) => (
                                        <tr key={`${entry.id}-${index}`} className="border-t border-slate-100 align-top">
                                            <td className="px-4 py-1.5 text-slate-700">{entry.section}</td>
                                            <td className="px-2 py-1.5 text-slate-700">{entry.item || "-"}</td>
                                            <td className="px-2 py-1.5 text-slate-700">{entry.fieldName}</td>
                                            <td className="px-2 py-1.5 text-slate-500 line-through decoration-slate-300">
                                                {historyText(entry.oldValue)}
                                            </td>
                                            <td className="px-4 py-1.5 font-medium text-slate-900">
                                                {historyText(entry.newValue)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                    {history.length > limit && (
                        <div className="border-t border-slate-100 px-4 py-2.5">
                            <button
                                type="button"
                                onClick={() => setLimit(limit + HISTORY_PAGE)}
                                className="text-sm font-medium text-blue-700 hover:text-blue-900"
                            >
                                Show more ({history.length - limit} left)
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

const OrderCosts = () => {
    const [order, setOrder] = useState(initialOrder);
    const [sections, setSections] = useState(INITIAL_SECTIONS);
    const [openIds, setOpenIds] = useState(() => new Set(DEFAULT_OPEN));
    const [showMore, setShowMore] = useState(false);

    // Baseline for change detection: the template at first, then the last saved or opened costing.
    const [baseline, setBaseline] = useState({ order: initialOrder, sections: INITIAL_SECTIONS });
    const [costingId, setCostingId] = useState(null);

    // Saved edits for the open costing, newest first. Old values stay here as a record.
    const [history, setHistory] = useState([]);

    // Created styles shown in the sidebar
    const [styleList, setStyleList] = useState([]);
    const [listLoading, setListLoading] = useState(true);
    const [listError, setListError] = useState("");
    const [openingId, setOpeningId] = useState(null);

    // Save state
    const [status, setStatus] = useState("NEW");
    const [holdReason, setHoldReason] = useState("");
    const [savedHoldReason, setSavedHoldReason] = useState("");
    const [holdOpen, setHoldOpen] = useState(false);
    const [saving, setSaving] = useState(null); // which status is being saved
    const [notice, setNotice] = useState(null); // { type: "success" | "error" | "info", text }
    const [errors, setErrors] = useState([]);
    const axiosPrivate = useAxiosPrivate();
    const currency = order.currency;

    /* ---------------- Styles list ---------------- */

    const loadStyles = useCallback(async () => {
        setListLoading(true);
        setListError("");
        try {
            const response = await axiosPrivate.get(API.list);
            // Accepts either a plain array or { data: [...] }
            const rows = Array.isArray(response.data) ? response.data : response.data?.data;
            setStyleList(Array.isArray(rows) ? rows.map(normalizeListRow) : []);
        } catch (error) {
            console.error("[Order costing] Could not load styles", error);
            setListError("Could not load styles.");
        } finally {
            setListLoading(false);
        }
    }, [axiosPrivate]);

    useEffect(() => {
        loadStyles();
    }, [loadStyles]);

    // Puts a costing on screen and makes it the new baseline.
    const applyCosting = ({ id, nextOrder, nextSections, nextStatus, reason, nextHistory = [] }) => {
        setOrder(nextOrder);
        setSections(nextSections);
        setBaseline({ order: nextOrder, sections: nextSections });
        setCostingId(id);
        setStatus(nextStatus);
        setHoldReason(reason);
        setSavedHoldReason(reason);
        setHistory(nextHistory);
        setOpenIds(new Set(DEFAULT_OPEN));
        setErrors([]);
        setNotice(null);
    };

    const updateOrder = (field, value) => {
        setOrder((previous) => ({ ...previous, [field]: value }));
    };

    const updateRow = (sectionId, rowId, field, value) => {
        setSections((previous) =>
            previous.map((section) =>
                section.id === sectionId
                    ? {
                        ...section,
                        rows: section.rows.map((row) =>
                            row.id === rowId ? { ...row, [field]: value } : row
                        ),
                    }
                    : section
            )
        );
    };

    const addRow = (sectionId) => {
        setSections((previous) =>
            previous.map((section) =>
                section.id === sectionId
                    ? {
                        ...section,
                        rows: [
                            ...section.rows,
                            {
                                id: `${sectionId}-${Date.now()}`,
                                name: "New item",
                                consumption: 1,
                                unit: "PCS",
                                wastage: 0,
                                rate: 0,
                            },
                        ],
                    }
                    : section
            )
        );
    };

    const deleteRow = (sectionId, rowId) => {
        setSections((previous) =>
            previous.map((section) =>
                section.id === sectionId
                    ? { ...section, rows: section.rows.filter((row) => row.id !== rowId) }
                    : section
            )
        );
    };

    const toggleSection = (id) => {
        setOpenIds((previous) => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const jumpToSection = (id) => {
        setOpenIds((previous) => new Set(previous).add(id));
        setTimeout(() => {
            const el = document.getElementById(`sec-${id}`);
            if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 50);
    };

    const calculations = useMemo(() => {
        const breakdown = sections.map((section) => ({
            id: section.id,
            title: section.title,
            total: sectionTotal(section),
        }));

        const totalCost = breakdown.reduce((sum, item) => sum + item.total, 0);
        const quantity = Math.max(0, Number(order.orderQuantity) || 0);
        const margin = Math.min(99.99, Math.max(0, Number(order.targetMargin) || 0)) / 100;
        const targetFob = Number(order.targetFob) || 0;

        const suggestedFob = margin < 1 ? totalCost / (1 - margin) : 0;
        const usingBuyerTarget = targetFob > 0;
        const fob = usingBuyerTarget ? targetFob : suggestedFob;
        const profit = fob - totalCost;
        const actualMargin = fob > 0 ? (profit / fob) * 100 : 0;
        const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;

        return {
            breakdown,
            totalCost,
            quantity,
            orderCost: totalCost * quantity,
            suggestedFob,
            usingBuyerTarget,
            fob,
            profit,
            actualMargin,
            markup,
            revenue: fob * quantity,
            totalProfit: profit * quantity,
            bdtCost: totalCost * (Number(order.exchangeRate) || 0),
        };
    }, [sections, order.orderQuantity, order.targetMargin, order.targetFob, order.exchangeRate]);

    // What the user has edited since the baseline.
    const changes = useMemo(() => {
        const orderChanges = diffOrder(baseline.order, order);
        const sectionChanges = diffSections(baseline.sections, sections);
        return {
            order: orderChanges,
            sections: sectionChanges,
            count: countChanges(orderChanges, sectionChanges),
        };
    }, [baseline, order, sections]);

    /* ---------------- Open and new ---------------- */

    const confirmDiscard = () =>
        changes.count === 0 ||
        window.confirm("You have unsaved changes. Discard them and continue?");

    const openStyle = async (id) => {
        if (id === costingId || saving || openingId !== null) return;
        if (!confirmDiscard()) return;

        setOpeningId(id);
        try {
            const response = await axiosPrivate.get(API.detail(id));
            // The single-style response is one object: { success, data: { ... } }
            const raw = response.data?.data ?? response.data;
            const data = Array.isArray(raw) ? raw[0] : raw;
            if (!data) throw new Error("Empty costing response");

            const { order: nextOrder, sections: nextSections, history: nextHistory } = hydrateCosting(data);

            applyCosting({
                id,
                nextOrder,
                nextSections,
                nextStatus: STATUS_BADGE[data.status] ? data.status : STATUS.DRAFT,
                reason: data.holdReason || "",
                nextHistory,
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
        } catch (error) {
            console.error("[Order costing] Could not open style", error);
            setNotice({ type: "error", text: "Could not open that style. Your current costing is unchanged." });
        } finally {
            setOpeningId(null);
        }
    };

    const startNewCosting = () => {
        if (!confirmDiscard()) return;
        applyCosting({
            id: null,
            nextOrder: initialOrder,
            nextSections: INITIAL_SECTIONS,
            nextStatus: "NEW",
            reason: "",
            nextHistory: [],
        });
    };

    /* ---------------- Payload and save actions ---------------- */

    // Only edited fields go into `changes`. Empty groups are left out.
    const buildPayload = (nextStatus, reason = "") => {
        const editedFields = [];

        // Order detail edits
        Object.entries(changes.order).forEach(([field, newValue]) => {
            editedFields.push({
                section: "Order details",
                field,
                oldValue: normalizeOrderValue(field, baseline.order[field]),
                newValue,
                item: order.item,
            });
        });

        // Cost row edits
        changes.sections.forEach(({ id, added = [], updated = [], removed = [] }) => {
            const before = baseline.sections.find((s) => s.id === id);
            const after = sections.find((s) => s.id === id);
            const section = after.title;

            updated.forEach((edit) => {
                const oldRow = before.rows.find((r) => r.id === edit.id);
                const item = after.rows.find((r) => r.id === edit.id).name;

                Object.entries(edit.changes).forEach(([field, newValue]) => {
                    editedFields.push({
                        section,
                        item,
                        field,
                        oldValue: normalizeRowValue(field, oldRow[field]),
                        newValue,
                    });
                });
            });

            added.forEach((row) => {
                editedFields.push({ section, item: row.name, field: "item added", oldValue: null, newValue: row });
            });

            removed.forEach((rowId) => {
                const oldRow = before.rows.find((r) => r.id === rowId);
                editedFields.push({ section, item: oldRow.name, field: "item removed", oldValue: oldRow, newValue: null });
            });
        });

        const payloadChanges = {};
        if (Object.keys(changes.order).length > 0) payloadChanges.order = changes.order;
        if (changes.sections.length > 0) payloadChanges.sections = changes.sections;

        return {
            id: costingId,
            status: nextStatus,
            holdReason: nextStatus === STATUS.HOLD ? reason.trim() : null,
            savedAt: new Date().toISOString(),
            editedFields,
            changes: payloadChanges,
        };
    };

    // Drafts and holds can be incomplete. A final save cannot.
    // This checks the whole costing, not just the edited fields.
    const validateForSave = () => {
        const problems = [];
        if (!order.buyer.trim()) problems.push("Enter the buyer name.");
        if (!order.style.trim()) problems.push("Enter the style number.");
        if (calculations.quantity <= 0) problems.push("Enter an order quantity above zero.");
        if (calculations.totalCost <= 0) problems.push("Add at least one cost with a rate.");
        if (calculations.fob <= 0) problems.push("Set a selling price with a margin or the buyer's price.");
        return problems;
    };

    const SUCCESS_TEXT = {
        [STATUS.DRAFT]: "Draft saved. You can come back and finish it later.",
        [STATUS.HOLD]: "Costing put on hold.",
        [STATUS.SAVED]: "Costing saved.",
    };

    const submit = async (nextStatus, reason = "") => {
        if (saving || openingId !== null) return;

        // Nothing edited and the status is not changing: there is nothing to send.
        const statusChanged = nextStatus !== status;
        const reasonChanged = nextStatus === STATUS.HOLD && reason.trim() !== savedHoldReason;
        if (changes.count === 0 && !statusChanged && !reasonChanged) {
            setNotice({ type: "info", text: "No fields have been edited since the last save, so nothing was sent." });
            setErrors([]);
            setHoldOpen(false);
            return;
        }

        if (nextStatus === STATUS.SAVED) {
            const problems = validateForSave();
            if (problems.length > 0) {
                setErrors(problems);
                setNotice(null);
                window.scrollTo({ top: 0, behavior: "smooth" });
                return;
            }
        }

        setErrors([]);
        setNotice(null);
        setSaving(nextStatus);

        // 1. Build the payload with only the edited fields
        const payload = buildPayload(nextStatus, reason);

        // 2. Log it to the browser console
        console.log(`[Order costing] ${nextStatus} payload (edited fields only):`, payload);
        console.log(`[Order costing] ${nextStatus} payload JSON:\n${JSON.stringify(payload, null, 2)}`);

        // 3. Send it to the API
        try {
            const insert = await axiosPrivate.post(API.save, payload);
            const savedId = insert.data?.id ?? costingId;
            setCostingId(savedId);

            // The saved state becomes the new baseline, so the next save only sends new edits.
            setBaseline({ order, sections });
            setSavedHoldReason(nextStatus === STATUS.HOLD ? reason.trim() : "");
            setStatus(nextStatus);
            setNotice({ type: "success", text: SUCCESS_TEXT[nextStatus] });
            setHoldOpen(false);

            // This save's edits join the history, newest first.
            const stamp = Date.now();
            const newEntries = payload.editedFields
                .map((edit, index) => ({
                    id: `local-${stamp}-${index}`,
                    section: edit.section,
                    item: edit.item,
                    fieldName: edit.field,
                    oldValue: edit.oldValue,
                    newValue: edit.newValue,
                }))
                .reverse();
            if (newEntries.length > 0) setHistory((previous) => [...newEntries, ...previous]);

            // 4. Show the saved style at the top of the sidebar
            if (savedId) {
                const entry = {
                    id: savedId,
                    style: order.style.trim(),
                    buyer: order.buyer.trim(),
                    item: order.item.trim(),
                    status: nextStatus,
                    updatedAt: payload.savedAt,
                };
                setStyleList((previous) => [entry, ...previous.filter((s) => s.id !== savedId)]);
            } else {
                loadStyles();
            }
        } catch (error) {
            console.error("[Order costing] Save failed", error);
            setNotice({ type: "error", text: "Could not save. Your edits are kept. Check your connection and try again." });
        } finally {
            setSaving(null);
        }
    };

    const resetCosting = () => {
        // Reset returns to the last saved or opened version of this costing.
        if (window.confirm("Undo all unsaved changes on this costing?")) {
            setOrder(baseline.order);
            setSections(baseline.sections);
            setErrors([]);
            setNotice(null);
        }
    };

    const costedBreakdown = calculations.breakdown.filter((item) => item.total > 0);
    const emptyCount = calculations.breakdown.length - costedBreakdown.length;
    const isLoss = calculations.profit < 0;
    const badge = STATUS_BADGE[status];
    const busy = saving !== null || openingId !== null;

    const NOTICE_STYLE = {
        success: "border-emerald-200 bg-emerald-50 text-emerald-800",
        error: "border-red-200 bg-red-50 text-red-800",
        info: "border-blue-200 bg-blue-50 text-blue-800",
    };

    return (
        <div className="flex min-h-screen bg-slate-50 text-slate-900">
            <style>{`
                @media print { .no-print { display: none !important; } }
                input[type=number]::-webkit-inner-spin-button,
                input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
                input[type=number] { -moz-appearance: textfield; }
            `}</style>

            <StyleSidebar
                styles={styleList}
                loading={listLoading}
                error={listError}
                activeId={costingId}
                openingId={openingId}
                disabled={busy}
                onSelect={openStyle}
                onNew={startNewCosting}
                onRetry={loadStyles}
                inputClass={inputClass}
                STATUS_BADGE={STATUS_BADGE}
            />

            <div className="min-w-0 flex-1">
                {/* Header */}
                <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
                    <div className="mx-auto flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3">
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-lg font-semibold">
                                    Order costing{order.style.trim() ? `: ${order.style.trim()}` : ""}
                                </h1>
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.className}`}>
                                    {badge.label}
                                </span>
                                <span
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${changes.count > 0 ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"
                                        }`}
                                >
                                    {changes.count === 0
                                        ? "No unsaved changes"
                                        : `${changes.count} unsaved ${changes.count === 1 ? "change" : "changes"}`}
                                </span>
                            </div>
                            <p className="text-xs text-slate-500">
                                {status === STATUS.HOLD && savedHoldReason
                                    ? `Hold reason: ${savedHoldReason}`
                                    : "Work out the cost of one garment, then set the selling price."}
                            </p>
                        </div>

                        <div className="no-print flex flex-wrap items-center gap-2">
                            <button
                                onClick={resetCosting}
                                disabled={busy || changes.count === 0}
                                className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                            >
                                Reset
                            </button>
                            <button
                                onClick={() => window.print()}
                                className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                            >
                                Print
                            </button>
                            <span className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
                            <button
                                onClick={() => submit(STATUS.DRAFT)}
                                disabled={busy}
                                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                            >
                                {saving === STATUS.DRAFT ? "Saving..." : "Save as draft"}
                            </button>
                            <button
                                onClick={() => {
                                    setHoldReason(savedHoldReason);
                                    setHoldOpen(true);
                                }}
                                disabled={busy}
                                className="rounded-md border border-orange-300 bg-white px-3.5 py-2 text-sm font-medium text-orange-700 hover:bg-orange-50 disabled:opacity-60"
                            >
                                Hold
                            </button>
                            <button
                                onClick={() => submit(STATUS.SAVED)}
                                disabled={busy}
                                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                            >
                                {saving === STATUS.SAVED ? "Saving..." : "Save"}
                            </button>
                        </div>
                    </div>
                </header>

                <main className="mx-auto w-full px-5 py-6">
                    {/* Messages */}
                    {errors.length > 0 && (
                        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-4">
                            <p className="text-sm font-semibold text-red-800">
                                Complete these before saving:
                            </p>
                            <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm text-red-700">
                                {errors.map((message) => (
                                    <li key={message}>{message}</li>
                                ))}
                            </ul>
                            <p className="mt-2 text-xs text-red-700">
                                You can still use "Save as draft" or "Hold" with incomplete details.
                            </p>
                        </div>
                    )}

                    {notice && (
                        <div
                            role="status"
                            className={`mb-5 flex items-start justify-between gap-3 rounded-lg border p-3.5 text-sm ${NOTICE_STYLE[notice.type]}`}
                        >
                            <span>
                                {notice.text}
                                {notice.type === "success" && (
                                    <a href="#history" className="ml-2 font-semibold underline">
                                        View history
                                    </a>
                                )}
                            </span>
                            <button
                                type="button"
                                onClick={() => setNotice(null)}
                                aria-label="Dismiss message"
                                className="text-lg leading-none opacity-60 hover:opacity-100"
                            >
                                ×
                            </button>
                        </div>
                    )}

                    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
                        {/* Left: order details and cost sheet */}
                        <div className="min-w-0 space-y-8">
                            {/* Step 1 */}
                            <section>
                                <h2 className="mb-3 text-base font-semibold">1. Order details</h2>
                                <div className="rounded-lg border border-slate-200 bg-white p-4">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-4">
                                        <Field label="Buyer" value={order.buyer} onChange={(v) => updateOrder("buyer", v)} placeholder="Buyer name" />
                                        <Field label="Style number" value={order.style} onChange={(v) => updateOrder("style", v)} placeholder="e.g. ST-1042" />
                                        <Field label="Garment item" value={order.item} onChange={(v) => updateOrder("item", v)} placeholder="T-shirt, polo, jacket" />
                                        <Field label="Season" value={order.season} onChange={(v) => updateOrder("season", v)} placeholder="SS27" />
                                        <Field label="Order quantity (pieces)" type="number" min="0" value={order.orderQuantity} onChange={(v) => updateOrder("orderQuantity", v)} />
                                        <Field
                                            label="Currency"
                                            value={order.currency}
                                            onChange={(v) => updateOrder("currency", v)}
                                            options={[
                                                { value: "USD", label: "USD - US Dollar" },
                                                { value: "EUR", label: "EUR - Euro" },
                                                { value: "GBP", label: "GBP - Pound" },
                                            ]}
                                        />
                                        <Field label="Exchange rate (BDT)" type="number" min="0" value={order.exchangeRate} onChange={(v) => updateOrder("exchangeRate", v)} />
                                        <Field label="Costing date" type="date" value={order.costingDate} onChange={(v) => updateOrder("costingDate", v)} />
                                    </div>

                                    {showMore && (
                                        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 2xl:grid-cols-4">
                                            <Field label="Buyer reference" value={order.buyerReference} onChange={(v) => updateOrder("buyerReference", v)} placeholder="Buyer PO or reference" />
                                            <Field label="Department" value={order.department} onChange={(v) => updateOrder("department", v)} placeholder="Knit, woven, sweater" />
                                            <Field label="Fabric composition" value={order.fabricComposition} onChange={(v) => updateOrder("fabricComposition", v)} placeholder="100% Cotton" />
                                            <Field label="Destination" value={order.destination} onChange={(v) => updateOrder("destination", v)} placeholder="Country or port" />
                                            <Field label="Shipment date" type="date" value={order.shipmentDate} onChange={(v) => updateOrder("shipmentDate", v)} />
                                            <Field
                                                label="Order type"
                                                value={order.orderType}
                                                onChange={(v) => updateOrder("orderType", v)}
                                                options={["FOB", "CMT", "CM", "FCA", "CIF"].map((v) => ({ value: v, label: v }))}
                                            />
                                            <Field
                                                label="Incoterms"
                                                value={order.incoterm}
                                                onChange={(v) => updateOrder("incoterm", v)}
                                                options={["FOB", "EXW", "FCA", "CFR", "CIF", "DAP", "DDP"].map((v) => ({ value: v, label: v }))}
                                            />
                                            <Field
                                                label="Payment terms"
                                                value={order.paymentTerms}
                                                onChange={(v) => updateOrder("paymentTerms", v)}
                                                options={["TT", "LC at Sight", "Deferred LC", "30 Days", "60 Days", "90 Days"].map((v) => ({ value: v, label: v }))}
                                            />
                                            <div className="sm:col-span-2 2xl:col-span-4">
                                                <Field
                                                    label="Remarks"
                                                    value={order.garmentDescription}
                                                    onChange={(v) => updateOrder("garmentDescription", v)}
                                                    placeholder="Construction, wash, finishing, special requirements"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    <button
                                        type="button"
                                        onClick={() => setShowMore(!showMore)}
                                        className="no-print mt-4 text-sm font-medium text-blue-700 hover:text-blue-900"
                                    >
                                        {showMore ? "Show fewer details" : "Show more details (dates, terms, remarks)"}
                                    </button>
                                </div>
                            </section>

                            {/* Step 2 */}
                            <section>
                                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-base font-semibold">2. Cost of one piece</h2>
                                        <p className="text-sm text-slate-500">
                                            Enter consumption, wastage and rate. Costs include wastage.
                                        </p>
                                    </div>
                                    <div className="no-print flex gap-1">
                                        <button
                                            onClick={() => setOpenIds(new Set(sections.map((s) => s.id)))}
                                            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
                                        >
                                            Expand all
                                        </button>
                                        <button
                                            onClick={() => setOpenIds(new Set())}
                                            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
                                        >
                                            Collapse all
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-2.5">
                                    {sections.map((section) => (
                                        <Section
                                            key={section.id}
                                            money={money}
                                            calculateRow={calculateRow}
                                            sectionTotal={sectionTotal}
                                            section={section}
                                            currency={currency}
                                            open={openIds.has(section.id)}
                                            onToggle={() => toggleSection(section.id)}
                                            onUpdate={(rowId, field, value) => updateRow(section.id, rowId, field, value)}
                                            onAdd={() => addRow(section.id)}
                                            onDelete={(rowId) => deleteRow(section.id, rowId)}
                                        />
                                    ))}
                                </div>
                            </section>

                            {/* History */}
                            <HistoryPanel history={history} />
                        </div>

                        {/* Right: live summary and pricing */}
                        <aside className="min-w-0">
                            <div className="space-y-4 xl:sticky xl:top-[88px]">
                                <section className="rounded-lg border border-slate-200 bg-white p-5">
                                    <p className="text-sm text-slate-500">Cost per piece</p>
                                    <p className="mt-1 text-3xl font-bold tabular-nums">
                                        {money(calculations.totalCost, currency)}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        About {number(calculations.bdtCost, 2)} BDT per piece
                                    </p>

                                    <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                                        {costedBreakdown.length === 0 && (
                                            <p className="text-sm text-slate-500">
                                                No costs yet. Add rates in the cost sheet.
                                            </p>
                                        )}
                                        {costedBreakdown.map((item) => {
                                            const share = (item.total / calculations.totalCost) * 100;
                                            return (
                                                <button
                                                    key={item.id}
                                                    type="button"
                                                    onClick={() => jumpToSection(item.id)}
                                                    className="block w-full rounded-md text-left hover:bg-slate-50"
                                                >
                                                    <span className="flex items-baseline justify-between gap-3 text-sm">
                                                        <span className="truncate text-slate-700">{item.title}</span>
                                                        <span className="shrink-0 tabular-nums text-slate-900">
                                                            {money(item.total, currency)}
                                                        </span>
                                                    </span>
                                                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                                                        <span
                                                            className="block h-full rounded-full bg-blue-500"
                                                            style={{ width: `${Math.min(100, share)}%` }}
                                                        />
                                                    </span>
                                                </button>
                                            );
                                        })}
                                        {emptyCount > 0 && costedBreakdown.length > 0 && (
                                            <p className="pt-1 text-xs text-slate-500">
                                                {emptyCount} {emptyCount === 1 ? "category has" : "categories have"} no cost entered yet.
                                            </p>
                                        )}
                                    </div>
                                </section>

                                {/* Selling price */}
                                <section className="rounded-lg border border-slate-200 bg-white p-5">
                                    <h2 className="mb-3 text-base font-semibold">Selling price</h2>

                                    <div className="grid grid-cols-2 gap-3">
                                        <Field
                                            label="Profit margin (%)"
                                            type="number"
                                            min="0"
                                            max="99.99"
                                            step="0.1"
                                            value={order.targetMargin}
                                            onChange={(v) => updateOrder("targetMargin", v)}
                                        />
                                        <Field
                                            label={`Buyer's price (${currency})`}
                                            type="number"
                                            min="0"
                                            step="0.001"
                                            value={order.targetFob}
                                            onChange={(v) => updateOrder("targetFob", v)}
                                            placeholder="Optional"
                                        />
                                    </div>
                                    <p className="mt-2 text-xs text-slate-500">
                                        Enter the buyer's price if they gave one. Otherwise the price is calculated from your margin.
                                    </p>

                                    <div className="mt-4 rounded-md bg-slate-50 p-4">
                                        <p className="text-sm text-slate-500">
                                            {calculations.usingBuyerTarget ? "Buyer's price per piece" : "Suggested price per piece"}
                                        </p>
                                        <p className="mt-0.5 text-2xl font-bold tabular-nums text-blue-700">
                                            {money(calculations.fob, currency)}
                                        </p>
                                    </div>

                                    {isLoss && (
                                        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
                                            This price is {money(Math.abs(calculations.profit), currency)} below your cost per piece.
                                        </p>
                                    )}

                                    <dl className="mt-4 space-y-2 text-sm">
                                        <div className="flex justify-between">
                                            <dt className="text-slate-600">Profit per piece</dt>
                                            <dd className={`font-medium tabular-nums ${isLoss ? "text-red-600" : ""}`}>
                                                {money(calculations.profit, currency)}
                                            </dd>
                                        </div>
                                        <div className="flex justify-between">
                                            <dt className="text-slate-600">Margin on price</dt>
                                            <dd className={`font-medium tabular-nums ${isLoss ? "text-red-600" : ""}`}>
                                                {number(calculations.actualMargin, 2)}%
                                            </dd>
                                        </div>
                                        <div className="flex justify-between">
                                            <dt className="text-slate-600">Markup on cost</dt>
                                            <dd className="font-medium tabular-nums">{number(calculations.markup, 2)}%</dd>
                                        </div>
                                    </dl>

                                    <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                                        <div className="flex justify-between">
                                            <dt className="text-slate-600">
                                                Order cost ({number(calculations.quantity, 0)} pcs)
                                            </dt>
                                            <dd className="font-medium tabular-nums">
                                                {money(calculations.orderCost, currency, 2)}
                                            </dd>
                                        </div>
                                        <div className="flex justify-between">
                                            <dt className="text-slate-600">Order revenue</dt>
                                            <dd className="font-medium tabular-nums">
                                                {money(calculations.revenue, currency, 2)}
                                            </dd>
                                        </div>
                                        <div className="flex justify-between text-base">
                                            <dt className="font-semibold">Order profit</dt>
                                            <dd className={`font-bold tabular-nums ${calculations.totalProfit < 0 ? "text-red-600" : "text-emerald-700"}`}>
                                                {money(calculations.totalProfit, currency, 2)}
                                            </dd>
                                        </div>
                                    </dl>
                                </section>

                                <p className="px-1 text-xs text-slate-500">
                                    All amounts are estimates until supplier quotations and production rates are confirmed.
                                </p>
                            </div>
                        </aside>
                    </div>
                </main>
            </div>

            {holdOpen && (
                <HoldDialog
                    reason={holdReason}
                    onReasonChange={setHoldReason}
                    onCancel={() => setHoldOpen(false)}
                    onConfirm={() => submit(STATUS.HOLD, holdReason)}
                    busy={saving === STATUS.HOLD}
                />
            )}
        </div>
    );
};

export default OrderCosts;