
import React, { useMemo, useState } from "react";

const INITIAL_SECTIONS = [
    {
        id: "fabric",
        title: "Fabric Costing",
        subtitle: "Raw materials and fabric consumption",
        code: "FAB",
        rows: [
            { name: "Main Fabric", consumption: 1.65, unit: "KG", wastage: 5, rate: 4.50 },
            { name: "Rib Fabric", consumption: 0.08, unit: "KG", wastage: 5, rate: 5.20 },
            { name: "Lining Fabric", consumption: 0, unit: "MTR", wastage: 5, rate: 2.50 },
            { name: "Pocketing Fabric", consumption: 0.10, unit: "MTR", wastage: 3, rate: 1.80 },
            { name: "Interlining", consumption: 0.05, unit: "MTR", wastage: 3, rate: 2.00 },
        ],
    },
    {
        id: "trims",
        title: "Trims & Accessories",
        subtitle: "All garment components and accessories",
        code: "TRM",
        rows: [
            { name: "Main Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.04 },
            { name: "Size Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.025 },
            { name: "Care Label", consumption: 1, unit: "PCS", wastage: 2, rate: 0.035 },
            { name: "Hang Tag", consumption: 1, unit: "PCS", wastage: 2, rate: 0.08 },
            { name: "Sewing Thread", consumption: 0.08, unit: "CONE", wastage: 5, rate: 3.00 },
            { name: "Button", consumption: 0, unit: "PCS", wastage: 3, rate: 0.04 },
            { name: "Zipper", consumption: 0, unit: "PCS", wastage: 2, rate: 0.25 },
            { name: "Elastic", consumption: 0, unit: "MTR", wastage: 5, rate: 0.15 },
            { name: "Drawcord", consumption: 0, unit: "PCS", wastage: 3, rate: 0.12 },
            { name: "Other Accessories", consumption: 0, unit: "PCS", wastage: 2, rate: 0 },
        ],
    },
    {
        id: "cm",
        title: "CM & Manufacturing",
        subtitle: "Cutting, sewing and manufacturing operations",
        code: "CM",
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
        title: "Washing & Processing",
        subtitle: "Garment wash, dyeing and chemical processing",
        code: "WAS",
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
        title: "Printing & Embroidery",
        subtitle: "Value-added artwork and decorative operations",
        code: "PRT",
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
        title: "Packing Materials",
        subtitle: "Individual and export packaging",
        code: "PAC",
        rows: [
            { name: "Polybag", consumption: 1, unit: "PCS", wastage: 2, rate: 0.025 },
            { name: "Barcode Sticker", consumption: 1, unit: "PCS", wastage: 2, rate: 0.01 },
            { name: "Carton", consumption: 0.05, unit: "PCS", wastage: 2, rate: 1.20 },
            { name: "Carton Tape", consumption: 0.02, unit: "ROLL", wastage: 2, rate: 1.00 },
            { name: "Silica Gel", consumption: 1, unit: "PCS", wastage: 2, rate: 0.01 },
            { name: "Other Packing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "testing",
        title: "Testing & Inspection",
        subtitle: "Laboratory and third-party inspection",
        code: "TST",
        rows: [
            { name: "Fabric Testing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Garment Testing", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "AQL Inspection", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Third Party Inspection", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
    {
        id: "commercial",
        title: "Commercial & Logistics",
        subtitle: "Export, shipment and financial documentation expenses",
        code: "COM",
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
        title: "Factory Overhead",
        subtitle: "Indirect manufacturing and operational expenses",
        code: "OVH",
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
        title: "Finance & Other Expenses",
        subtitle: "Financial costs, commission and miscellaneous expenses",
        code: "FIN",
        rows: [
            { name: "Interest / Finance Cost", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Buyer Commission", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Buying House Commission", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Currency Risk", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
            { name: "Miscellaneous Expenses", consumption: 1, unit: "PCS", wastage: 0, rate: 0 },
        ],
    },
];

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

const money = (value, currency = "USD") =>
    new Intl.NumberFormat("en-US", {
        style: "currency",
        currency,
        minimumFractionDigits: 3,
        maximumFractionDigits: 3,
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

const Section = ({ section, onUpdate, onAdd, onDelete, currency }) => {
    const total = sectionTotal(section);

    return (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
                <div className="flex items-center gap-3">
                    <div className="flex h-9 w-10 items-center justify-center rounded bg-slate-900 text-xs font-bold text-white">
                        {section.code}
                    </div>
                    <div>
                        <h3 className="text-sm font-semibold text-slate-800">
                            {section.title}
                        </h3>
                        <p className="text-xs text-slate-500">
                            {section.subtitle}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-4">
                    <div className="text-right">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            Cost / Piece
                        </p>
                        <p className="text-sm font-bold tabular-nums text-slate-800">
                            {money(total, currency)}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onAdd}
                        className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                        + Add Item
                    </button>
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] text-left text-xs">
                    <thead className="bg-white text-[10px] uppercase tracking-wider text-slate-500">
                        <tr className="border-b border-slate-200">
                            <th className="w-10 px-4 py-3">#</th>
                            <th className="px-3 py-3">Cost Component</th>
                            <th className="w-28 px-3 py-3 text-right">Consumption</th>
                            <th className="w-24 px-3 py-3">Unit</th>
                            <th className="w-24 px-3 py-3 text-right">Wastage %</th>
                            <th className="w-28 px-3 py-3 text-right">Rate</th>
                            <th className="w-32 px-4 py-3 text-right">Cost / Piece</th>
                            <th className="w-12 px-3 py-3"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {section.rows.map((row, index) => {
                            const amount = calculateRow(row).amount;

                            const update = (field, value) =>
                                onUpdate(index, field, value);

                            return (
                                <tr
                                    key={row.id || `${section.id}-${index}`}
                                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70"
                                >
                                    <td className="px-4 py-2.5 text-slate-400">
                                        {String(index + 1).padStart(2, "0")}
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            value={row.name}
                                            onChange={(e) => update("name", e.target.value)}
                                            className="w-full min-w-40 border-0 bg-transparent font-medium text-slate-700 outline-none focus:text-blue-700"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.001"
                                            value={row.consumption}
                                            onChange={(e) => update("consumption", e.target.value)}
                                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right tabular-nums outline-none focus:border-blue-500"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            value={row.unit}
                                            onChange={(e) => update("unit", e.target.value)}
                                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs uppercase outline-none focus:border-blue-500"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.1"
                                            value={row.wastage}
                                            onChange={(e) => update("wastage", e.target.value)}
                                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right tabular-nums outline-none focus:border-blue-500"
                                        />
                                    </td>
                                    <td className="px-3 py-2">
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.001"
                                            value={row.rate}
                                            onChange={(e) => update("rate", e.target.value)}
                                            className="w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-right tabular-nums outline-none focus:border-blue-500"
                                        />
                                    </td>
                                    <td className="px-4 py-2 text-right font-semibold tabular-nums text-slate-800">
                                        {money(amount, currency)}
                                    </td>
                                    <td className="px-3 py-2 text-center">
                                        <button
                                            type="button"
                                            onClick={() => onDelete(index)}
                                            title="Remove item"
                                            className="rounded px-2 py-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                        >
                                            ×
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot>
                        <tr className="bg-slate-50">
                            <td colSpan="6" className="px-4 py-2.5 text-right font-semibold text-slate-600">
                                Section Subtotal
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold text-slate-900">
                                {money(total, currency)}
                            </td>
                            <td></td>
                        </tr>
                    </tfoot>
                </table>
            </div>
        </section>
    );
};

const Field = ({ label, value, onChange, type = "text", placeholder, options, ...props }) => (
    <label className="block min-w-0">
        <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {label}
        </span>
        {options ? (
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="h-9 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                {...props}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        ) : (
            <input
                type={type}
                value={value}
                placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)}
                className="h-9 w-full rounded border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-blue-500"
                {...props}
            />
        )}
    </label>
);

const OrderCosts = () => {
    const [order, setOrder] = useState(initialOrder);
    const [sections, setSections] = useState(INITIAL_SECTIONS);
    const [activeTab, setActiveTab] = useState("costing");
    const [showSummary, setShowSummary] = useState(true);

    const currency = order.currency;

    const updateOrder = (field, value) => {
        setOrder((previous) => ({ ...previous, [field]: value }));
    };

    const updateRow = (sectionId, rowIndex, field, value) => {
        setSections((previous) =>
            previous.map((section) =>
                section.id === sectionId
                    ? {
                        ...section,
                        rows: section.rows.map((row, index) =>
                            index === rowIndex
                                ? { ...row, [field]: value }
                                : row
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
                                name: "New Cost Component",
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

    const deleteRow = (sectionId, rowIndex) => {
        setSections((previous) =>
            previous.map((section) =>
                section.id === sectionId
                    ? {
                        ...section,
                        rows: section.rows.filter((_, index) => index !== rowIndex),
                    }
                    : section
            )
        );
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
        const fob = targetFob > 0 ? targetFob : suggestedFob;
        const profit = fob - totalCost;
        const actualMargin = fob > 0 ? (profit / fob) * 100 : 0;
        const markup = totalCost > 0 ? (profit / totalCost) * 100 : 0;

        return {
            breakdown,
            totalCost,
            quantity,
            orderCost: totalCost * quantity,
            suggestedFob,
            fob,
            profit,
            actualMargin,
            markup,
            revenue: fob * quantity,
            totalProfit: profit * quantity,
            bdtCost: totalCost * (Number(order.exchangeRate) || 0),
        };
    }, [sections, order.orderQuantity, order.targetMargin, order.targetFob, order.exchangeRate]);

    const resetCosting = () => {
        if (window.confirm("Reset all costing data to the initial template?")) {
            setSections(INITIAL_SECTIONS);
            setOrder(initialOrder);
        }
    };

    return (
        <div className="min-h-screen bg-[#f3f5f8] text-slate-800">
            {/* Page Header */}
            <div className="border-b border-slate-200 bg-white">
                <div className="mx-auto max-w-[1600px] px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                            <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
                                Merchandising
                                <span>/</span>
                                Commercial
                                <span>/</span>
                                <span className="text-blue-600">Order Costing</span>
                            </div>
                            <div className="flex items-center gap-3">
                                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                                    Order Costing
                                </h1>
                                <span className="rounded bg-blue-50 px-2 py-1 text-[10px] font-bold uppercase text-blue-700">
                                    Pre-Order
                                </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                                Garment costing, cost analysis and buyer quotation management
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                onClick={resetCosting}
                                className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                            >
                                Reset
                            </button>
                            <button
                                onClick={() => window.print()}
                                className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                Print Cost Sheet
                            </button>
                            <button
                                onClick={() => setShowSummary(!showSummary)}
                                className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                {showSummary ? "Hide Summary" : "Show Summary"}
                            </button>
                            <button
                                onClick={() => window.alert("Connect this action to your ERP costing save API.")}
                                className="rounded bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                            >
                                Save Costing
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <main className="mx-auto max-w-[1600px] space-y-4 px-5 py-5">
                {/* Order Overview */}
                <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                        <div>
                            <h2 className="text-sm font-bold text-slate-800">
                                Order & Style Information
                            </h2>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                                Commercial information required before order confirmation
                            </p>
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                            General Data
                        </span>
                    </div>

                    <div className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                        <Field label="Buyer Name" value={order.buyer} onChange={(v) => updateOrder("buyer", v)} placeholder="Select buyer" />
                        <Field label="Buyer Reference" value={order.buyerReference} onChange={(v) => updateOrder("buyerReference", v)} placeholder="Buyer PO / Ref" />
                        <Field label="Style Number" value={order.style} onChange={(v) => updateOrder("style", v)} placeholder="Style number" />
                        <Field label="Garment Item" value={order.item} onChange={(v) => updateOrder("item", v)} placeholder="T-Shirt / Polo / Jacket" />
                        <Field label="Season" value={order.season} onChange={(v) => updateOrder("season", v)} placeholder="SS27 / AW27" />
                        <Field label="Department" value={order.department} onChange={(v) => updateOrder("department", v)} placeholder="Knit / Woven / Sweater" />
                        <Field label="Order Quantity (PCS)" type="number" value={order.orderQuantity} onChange={(v) => updateOrder("orderQuantity", v)} min="0" />
                        <Field label="Costing Date" type="date" value={order.costingDate} onChange={(v) => updateOrder("costingDate", v)} />
                        <Field label="Shipment Date" type="date" value={order.shipmentDate} onChange={(v) => updateOrder("shipmentDate", v)} />
                        <Field label="Order Type" value={order.orderType} onChange={(v) => updateOrder("orderType", v)} options={[{ value: "FOB", label: "FOB" }, { value: "CMT", label: "CMT" }, { value: "CM", label: "CM" }, { value: "FCA", label: "FCA" }, { value: "CIF", label: "CIF" }]} />
                        <Field label="Incoterms" value={order.incoterm} onChange={(v) => updateOrder("incoterm", v)} options={["FOB", "EXW", "FCA", "CFR", "CIF", "DAP", "DDP"].map((v) => ({ value: v, label: v }))} />
                        <Field label="Payment Terms" value={order.paymentTerms} onChange={(v) => updateOrder("paymentTerms", v)} options={["TT", "LC at Sight", "Deferred LC", "30 Days", "60 Days", "90 Days"].map((v) => ({ value: v, label: v }))} />
                        <Field label="Destination" value={order.destination} onChange={(v) => updateOrder("destination", v)} placeholder="Country / Port" />
                        <Field label="Currency" value={order.currency} onChange={(v) => updateOrder("currency", v)} options={[{ value: "USD", label: "USD - US Dollar" }, { value: "EUR", label: "EUR - Euro" }, { value: "GBP", label: "GBP - Pound" }]} />
                        <Field label="Exchange Rate (BDT)" type="number" value={order.exchangeRate} onChange={(v) => updateOrder("exchangeRate", v)} />
                        <Field label="Fabric Composition" value={order.fabricComposition} onChange={(v) => updateOrder("fabricComposition", v)} placeholder="100% Cotton" />
                    </div>
                    <div className="border-t border-slate-100 px-4 py-3">
                        <Field
                            label="Garment Description / Costing Remarks"
                            value={order.garmentDescription}
                            onChange={(v) => updateOrder("garmentDescription", v)}
                            placeholder="Garment construction, wash, finishing, special requirements..."
                        />
                    </div>
                </section>

                {/* Live Summary */}
                {showSummary && (
                    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Total Cost / Piece
                            </p>
                            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                                {money(calculations.totalCost, currency)}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                                ≈ {number(calculations.bdtCost, 2)} BDT
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Suggested FOB / Piece
                            </p>
                            <p className="mt-2 text-2xl font-bold tabular-nums text-blue-700">
                                {money(calculations.suggestedFob, currency)}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                                Based on target profit margin
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Total Order Cost
                            </p>
                            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                                {money(calculations.orderCost, currency)}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                                {number(calculations.quantity, 0)} pieces
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-4">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Projected Order Profit
                            </p>
                            <p className={`mt-2 text-2xl font-bold tabular-nums ${calculations.totalProfit >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                                {money(calculations.totalProfit, currency)}
                            </p>
                            <p className="mt-1 text-[11px] text-slate-500">
                                {number(calculations.actualMargin, 2)}% actual margin
                            </p>
                        </div>
                    </section>
                )}

                {/* Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
                    <div className="flex gap-1 overflow-x-auto">
                        {[
                            { id: "costing", label: "Cost Components" },
                            { id: "analysis", label: "Cost Analysis" },
                            { id: "quotation", label: "Quotation & Profit" },
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`whitespace-nowrap border-b-2 px-4 py-3 text-xs font-semibold ${
                                    activeTab === tab.id
                                        ? "border-blue-600 text-blue-700"
                                        : "border-transparent text-slate-500 hover:text-slate-800"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                    <span className="pb-2 text-[10px] font-medium text-slate-400">
                        Live calculations · {sections.length} cost categories
                    </span>
                </div>

                {/* Costing Components */}
                {activeTab === "costing" && (
                    <div className="space-y-3">
                        {sections.map((section) => (
                            <Section
                                key={section.id}
                                section={section}
                                currency={currency}
                                onUpdate={(index, field, value) =>
                                    updateRow(section.id, index, field, value)
                                }
                                onAdd={() => addRow(section.id)}
                                onDelete={(index) => deleteRow(section.id, index)}
                            />
                        ))}

                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
                            <div>
                                <p className="text-sm font-bold text-slate-800">
                                    Total Estimated Manufacturing & Export Cost
                                </p>
                                <p className="mt-1 text-xs text-slate-500">
                                    All cost categories combined, excluding profit.
                                </p>
                            </div>
                            <p className="text-xl font-bold tabular-nums text-slate-900">
                                {money(calculations.totalCost, currency)} / PCS
                            </p>
                        </div>
                    </div>
                )}

                {/* Cost Analysis */}
                {activeTab === "analysis" && (
                    <div className="grid gap-4 lg:grid-cols-2">
                        <section className="rounded-lg border border-slate-200 bg-white p-4">
                            <h3 className="mb-4 text-sm font-bold text-slate-800">
                                Cost Distribution
                            </h3>
                            <div className="space-y-4">
                                {calculations.breakdown.map((item) => {
                                    const percentage = calculations.totalCost > 0
                                        ? (item.total / calculations.totalCost) * 100
                                        : 0;

                                    return (
                                        <div key={item.id}>
                                            <div className="mb-1.5 flex justify-between gap-3 text-xs">
                                                <span className="font-medium text-slate-600">
                                                    {item.title}
                                                </span>
                                                <span className="font-semibold tabular-nums text-slate-800">
                                                    {money(item.total, currency)} ({number(percentage, 1)}%)
                                                </span>
                                            </div>
                                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                                                <div
                                                    className="h-full rounded-full bg-blue-600"
                                                    style={{ width: `${Math.min(100, percentage)}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </section>

                        <section className="rounded-lg border border-slate-200 bg-white p-4">
                            <h3 className="mb-4 text-sm font-bold text-slate-800">
                                Cost Breakdown
                            </h3>
                            <div className="divide-y divide-slate-100">
                                {calculations.breakdown.map((item) => (
                                    <div key={item.id} className="flex justify-between gap-3 py-3 text-xs">
                                        <span className="text-slate-600">{item.title}</span>
                                        <span className="font-semibold tabular-nums text-slate-900">
                                            {money(item.total, currency)}
                                        </span>
                                    </div>
                                ))}
                                <div className="flex justify-between py-4 text-sm font-bold">
                                    <span>Total Cost / Piece</span>
                                    <span>{money(calculations.totalCost, currency)}</span>
                                </div>
                            </div>
                        </section>

                        <section className="rounded-lg border border-slate-200 bg-white p-4 lg:col-span-2">
                            <h3 className="mb-3 text-sm font-bold text-slate-800">
                                Order Financial Summary
                            </h3>
                            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                                {[
                                    ["Order Quantity", number(calculations.quantity, 0) + " PCS"],
                                    ["Cost Per Piece", money(calculations.totalCost, currency)],
                                    ["Total Order Cost", money(calculations.orderCost, currency)],
                                    ["BDT Equivalent / Piece", number(calculations.bdtCost, 2) + " BDT"],
                                ].map(([label, value]) => (
                                    <div key={label} className="rounded bg-slate-50 p-3">
                                        <p className="text-[10px] uppercase tracking-wider text-slate-400">{label}</p>
                                        <p className="mt-2 text-sm font-bold text-slate-800">{value}</p>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </div>
                )}

                {/* Quotation */}
                {activeTab === "quotation" && (
                    <div className="grid gap-4 lg:grid-cols-2">
                        <section className="rounded-lg border border-slate-200 bg-white p-5">
                            <h3 className="mb-1 text-sm font-bold text-slate-800">
                                Profit & Quotation Parameters
                            </h3>
                            <p className="mb-5 text-xs text-slate-500">
                                Calculate a suggested selling price or enter a buyer target FOB.
                            </p>
                            <div className="space-y-4">
                                <Field
                                    label="Target Profit Margin (%)"
                                    type="number"
                                    min="0"
                                    max="99.99"
                                    step="0.1"
                                    value={order.targetMargin}
                                    onChange={(v) => updateOrder("targetMargin", v)}
                                />
                                <Field
                                    label={`Buyer Target FOB / Piece (${currency})`}
                                    type="number"
                                    min="0"
                                    step="0.001"
                                    value={order.targetFob}
                                    onChange={(v) => updateOrder("targetFob", v)}
                                    placeholder="0 = use suggested FOB"
                                />
                                <p className="text-[11px] leading-5 text-slate-500">
                                    Leave buyer target FOB at zero to use the suggested FOB.
                                    The target margin is calculated on selling price, not cost.
                                </p>
                            </div>
                        </section>

                        <section className="rounded-lg border border-slate-200 bg-white p-5">
                            <h3 className="mb-4 text-sm font-bold text-slate-800">
                                Quotation Result
                            </h3>
                            <div className="space-y-3">
                                {[
                                    ["Total Cost / Piece", calculations.totalCost],
                                    ["Suggested FOB / Piece", calculations.suggestedFob],
                                    ["Selected Selling Price / Piece", calculations.fob],
                                    ["Profit / Piece", calculations.profit],
                                    ["Total Order Revenue", calculations.revenue],
                                    ["Total Order Profit", calculations.totalProfit],
                                ].map(([label, value], index) => (
                                    <div key={label} className={`flex items-center justify-between gap-3 border-b border-slate-100 py-2.5 ${index === 2 || index === 5 ? "font-bold text-slate-900" : "text-slate-600"}`}>
                                        <span className="text-xs">{label}</span>
                                        <span className={`text-sm tabular-nums ${value < 0 ? "text-red-600" : ""}`}>
                                            {money(value, currency)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                            <div className="mt-5 grid grid-cols-2 gap-3">
                                <div className="rounded bg-slate-50 p-3">
                                    <p className="text-[10px] uppercase text-slate-400">Actual Margin</p>
                                    <p className="mt-1 text-lg font-bold text-blue-700">
                                        {number(calculations.actualMargin, 2)}%
                                    </p>
                                </div>
                                <div className="rounded bg-slate-50 p-3">
                                    <p className="text-[10px] uppercase text-slate-400">Markup on Cost</p>
                                    <p className="mt-1 text-lg font-bold text-slate-800">
                                        {number(calculations.markup, 2)}%
                                    </p>
                                </div>
                            </div>
                        </section>
                    </div>
                )}

                {/* Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 py-4">
                    <p className="text-[11px] text-slate-500">
                        Pre-order costing · All amounts are estimates until supplier quotations and production rates are verified.
                    </p>
                    <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500"></span>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                            Live Calculation Active
                        </span>
                    </div>
                </div>
            </main>
        </div>
    );
};

export default OrderCosts;
