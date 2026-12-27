import React, { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import useAxiosPrivate from "../../hooks/UseAxiosPrivate";

const API_URL = "/api/challan-movement/yarnDyeingOrder";

const DELIVERY_TYPES = [
    "Yarn Delivery For Yarn Dye",
    "Yarn Return From Yarn Dye",
    "Yarn Received From Yarn Dye",
    "Finish Received",
    "Finish Return",
];

const formatNumber = (value) => {
    const number = Number(value);
    return Number.isFinite(number)
        ? number.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : "0.00";
};

const formatDate = (value) => {
    if (!value) return "-";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";
    return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const pad2 = (n) => String(n).padStart(2, "0");
const toDayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const getDayKey = (value) => {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : toDayKey(date);
};

const getMonthKey = (value) => getDayKey(value).slice(0, 7);

const monthName = (key) =>
    key
        ? new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1).toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
          })
        : "(Blank)";

const safeString = (value) => (value === null || value === undefined ? "" : String(value));

const getStatusClass = (status) => {
    const normalized = safeString(status).toLowerCase();
    if (["completed", "received"].includes(normalized)) return "bg-green-100 text-green-700";
    if (["intransit", "in transit"].includes(normalized)) return "bg-blue-100 text-blue-700";
    if (normalized === "pending") return "bg-amber-100 text-amber-700";
    if (["cancelled", "rejected"].includes(normalized)) return "bg-red-100 text-red-700";
    return "bg-gray-100 text-gray-700";
};

// Same start date and time as Yarn Dyed Stock and Daily Transaction (Bangladesh)
const START_TIME = Date.parse("2026-12-11T09:30:00+06:00");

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

/* One table row per delivery */
const mapApiData = (apiData) => {
    if (!Array.isArray(apiData)) return [];

    return apiData.flatMap((booking) => {
        // only deliveries from the start date and time
        const deliveries = (Array.isArray(booking.deliveries) ? booking.deliveries : []).filter((d) => sinceStart(d.deliveryDate));
        const yarnColors = Array.isArray(booking.yarnColors)
            ? booking.yarnColors.map((item) => item?.color).filter(Boolean)
            : [];
        const uniqueYarnColors = [...new Set(yarnColors)];
        const yarnColorLabel = uniqueYarnColors.length ? uniqueYarnColors.join(", ") : "-";

        return deliveries.map((delivery) => ({
            id: delivery.id,
            rowKey: `${booking.id}-${delivery.id}`,

            // Booking information
            bookingId: booking.id,
            piId: booking.piId ?? "",
            yarnColors: yarnColorLabel,
            yarnCount: booking.yarnCount ?? "",
            lotNo: booking.lotNo ?? "",
            workOrderQty: Number(booking.workOrderQty) || 0,
            unitePrice: Number(booking.unitePrice) || 0,

            // Work order information
            jobNumber: booking.workOrder?.jobNo ?? "",
            factoryName: booking.workOrder?.factoryName ?? "",

            // Delivery information
            date: delivery.deliveryDate ?? null,
            challanNo: delivery.challanNo ?? "",
            deliveryType: delivery.deliveryType ?? "",
            // the API sends every quantity as deliveryQty; each column takes only its own type
            qty: Number(delivery.deliveryQty) || 0,
            deliveryQty: delivery.deliveryType === DELIVERY_TYPES[0] ? Number(delivery.deliveryQty) || 0 : 0,
            yarnReturnQty: delivery.deliveryType === DELIVERY_TYPES[1] ? Number(delivery.deliveryQty) || 0 : 0,
            finishReturnQty: delivery.deliveryType === DELIVERY_TYPES[4] ? Number(delivery.deliveryQty) || 0 : 0,
            greyRcvdQty: delivery.deliveryType === DELIVERY_TYPES[2] ? Number(delivery.deliveryQty) || 0 : 0,
            finishRcvdQty: delivery.deliveryType === DELIVERY_TYPES[3] ? Number(delivery.deliveryQty) || 0 : 0,
            fromFactory: delivery.fromFactory ?? "",
            toFactory: delivery.toFactory ?? "",
            deliveryStatus: delivery.deliveryStatus ?? "",
        }));
    });
};

/* ------------------------- Design (same as Yarn Movement Report) ------------------------- */
const THEME = { head: "#FCE4D6", grid: "#5F9EA0", text: "#111827" };
const LINE = `1px solid ${THEME.grid}`;
const ROWS_STEP = 40;

const COLUMNS = [
    { key: "date", label: "DATE", width: 110 },
    { key: "piId", label: "PI ID", width: 90 },
    { key: "challanNo", label: "CHALLAN NO", width: 110 },
    { key: "jobNumber", label: "JOB NUMBER", width: 120 },
    { key: "factoryName", label: "FACTORY", width: 150 },
    { key: "yarnColors", label: "YARN COLOR", width: 150 },
    { key: "yarnCount", label: "YARN COUNT", width: 100 },
    { key: "lotNo", label: "LOT NO", width: 90 },
    { key: "workOrderQty", label: "WORK ORDER QTY", width: 120, numeric: true },
    { key: "deliveryType", label: "DELIVERY TYPE", width: 210 },
    { key: "deliveryQty", label: "YARN DELIVERY QTY", width: 120, numeric: true },
    { key: "yarnReturnQty", label: "YARN RETURN QTY", width: 120, numeric: true },
    { key: "greyRcvdQty", label: "GREY WEIGHT RCVD FROM Y/D FAC", width: 160, numeric: true },
    { key: "finishRcvdQty", label: "FINISH WEIGHT RCVD FROM Y/D FAC", width: 160, numeric: true },
    { key: "finishReturnQty", label: "FINISH RETURN QTY", width: 120, numeric: true },
    { key: "fromFactory", label: "FROM FACTORY", width: 150 },
    { key: "toFactory", label: "TO FACTORY", width: 150 },
    { key: "deliveryStatus", label: "DELIVERY STATUS", width: 130 },
];

const SUMMARY_CARDS = [
    { key: "yarnDelivery", label: "YARN DELIVERED", color: "#1a73e8" },
    { key: "yarnReturn", label: "YARN RETURNED", color: "#f57c00" },
    { key: "yarnReceived", label: "GREY YARN RECEIVED", color: "#7b1fa2" },
    { key: "finishReceived", label: "FINISH RECEIVED", color: "#2e7d32" },
    { key: "finishReturn", label: "FINISH RETURNED", color: "#c0392b" },
];

const QUICK_FILTERS = [
    ["all", "All"],
    ["today", "Today"],
    ["yesterday", "Yesterday"],
    ["thisWeek", "This Week"],
    ["lastWeek", "Last Week"],
    ["thisMonth", "This Month"],
    ["lastMonth", "Last Month"],
    ["custom", "Custom"],
];

// Week starts on Monday, same as Daily Transaction
const getQuickRange = (key, customFrom, customTo) => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const d = now.getDate();
    const day = (yy, mm, dd) => toDayKey(new Date(yy, mm, dd));

    if (key === "today") return { from: day(y, m, d), to: day(y, m, d) };
    if (key === "yesterday") return { from: day(y, m, d - 1), to: day(y, m, d - 1) };
    if (key === "thisWeek" || key === "lastWeek") {
        const start = d - ((now.getDay() + 6) % 7) - (key === "lastWeek" ? 7 : 0);
        return { from: day(y, m, start), to: day(y, m, start + 6) };
    }
    if (key === "thisMonth") return { from: day(y, m, 1), to: day(y, m + 1, 0) };
    if (key === "lastMonth") return { from: day(y, m - 1, 1), to: day(y, m, 0) };
    if (key === "custom") return { from: customFrom, to: customTo };
    return { from: "", to: "" };
};

// Value used by header filters, search and export
const cellText = (row, key) => {
    if (key === "date") return getDayKey(row.date);
    if (COLUMNS.some((column) => column.key === key && column.numeric)) return formatNumber(row[key]);
    return safeString(row[key]);
};

const showText = (key, value) => {
    if (value === "") return "(Blank)";
    return key === "date" ? formatDate(`${value}T00:00:00`) : value;
};

function useFitHeight(ref, reserve) {
    const [height, setHeight] = useState(480);

    const measure = useCallback(() => {
        const el = ref.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const ratio = el.offsetWidth ? rect.width / el.offsetWidth : 1;
        const scale = ratio > 0.2 && ratio < 5 ? ratio : 1;
        const viewH = window.visualViewport?.height || window.innerHeight;

        let top = rect.top + (window.scrollY || 0);
        let node = el.parentElement;
        while (node && node !== document.body && node !== document.documentElement) {
            top += node.scrollTop * scale;
            node = node.parentElement;
        }

        const next = Math.max(300, Math.floor((viewH - top) / scale - reserve));
        setHeight((prev) => (Math.abs(prev - next) > 1 ? next : prev));
    }, [ref, reserve]);

    useLayoutEffect(() => {
        measure();
    });

    useEffect(() => {
        window.addEventListener("resize", measure);
        const timer = setInterval(measure, 800);
        return () => {
            window.removeEventListener("resize", measure);
            clearInterval(timer);
        };
    }, [measure]);

    return height;
}

const positionUnder = (anchor, pop) => {
    if (!anchor || !pop) return;
    for (let i = 0; i < 4; i++) {
        const a = anchor.getBoundingClientRect();
        const p = pop.getBoundingClientRect();
        if (!p.width || !p.height) return;
        const vw = window.visualViewport?.width || window.innerWidth;
        const vh = window.visualViewport?.height || window.innerHeight;
        const left = Math.max(8, Math.min(a.left + a.width / 2 - p.width / 2, vw - p.width - 8));
        let top = a.bottom + 4;
        if (top + p.height > vh - 8) top = Math.max(8, vh - p.height - 8);
        const dx = left - p.left;
        const dy = top - p.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) break;
        const ratio = pop.offsetWidth ? p.width / pop.offsetWidth : 1;
        pop.style.left = `${(parseFloat(pop.style.left) || 0) + dx / ratio}px`;
        pop.style.top = `${(parseFloat(pop.style.top) || 0) + dy / ratio}px`;
    }
    pop.style.visibility = "visible";
};

const control = { padding: "7px 10px", border: "1px solid #d0d0d0", borderRadius: 4, fontSize: 13, background: "#fff" };
const button = { ...control, cursor: "pointer", fontWeight: 600, color: "#555" };
const th = { padding: "10px 6px", fontSize: 13, fontWeight: 700, color: THEME.text, textAlign: "center", position: "sticky", top: 0, zIndex: 3, background: THEME.head, borderRight: LINE, borderBottom: LINE };
const td = { padding: "5px 8px", whiteSpace: "nowrap", fontSize: 14, textAlign: "center", color: THEME.text, borderRight: LINE, borderBottom: LINE };
const foot = { ...th, top: "auto", bottom: 0, fontSize: 14, borderTop: LINE };
const item = { display: "flex", alignItems: "center", gap: 6, padding: "3px 4px", fontSize: 13, cursor: "pointer" };

const YarnDyedMovement = () => {
    const axiosPrivate = useAxiosPrivate();

    const loadingRef = useRef(false);
    const cursorRef = useRef(null);
    const hasMoreRef = useRef(false);

    const [rows, setRows] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState("");

    // Filters
    const [searchTerm, setSearchTerm] = useState("");
    const [selectedMonth, setSelectedMonth] = useState("all");
    const [selectedDeliveryType, setSelectedDeliveryType] = useState("all");
    const [selectedStatus, setSelectedStatus] = useState("all");
    const [quick, setQuick] = useState("all");
    const [customFrom, setCustomFrom] = useState("");
    const [customTo, setCustomTo] = useState("");
    const [columnFilters, setColumnFilters] = useState({}); // key -> Set of values

    // Header filter popup
    const [openCol, setOpenCol] = useState(null);
    const [options, setOptions] = useState([]);
    const [draft, setDraft] = useState(new Set());
    const [filterText, setFilterText] = useState("");
    const anchorRef = useRef(null);

    const wrapRef = useRef(null);
    const tableHeight = useFitHeight(wrapRef, 36);
    const [visibleCount, setVisibleCount] = useState(ROWS_STEP);

    // Fetch cursor-paginated data
    const fetchMovements = useCallback(
        async (cursor = null, initial = false) => {
            if (loadingRef.current) return;
            loadingRef.current = true;

            if (initial) {
                setIsLoading(true);
                setError("");
            } else {
                setIsLoadingMore(true);
            }

            try {
                const config = cursor ? { params: { cursor } } : {};
                const response = await axiosPrivate.get(API_URL, config);
                const result = response?.data ?? {};
                const newRows = mapApiData(result.data);

                setRows((previousRows) => {
                    if (initial) return newRows;
                    const existingIds = new Set(previousRows.map((row) => row.rowKey));
                    return [...previousRows, ...newRows.filter((row) => !existingIds.has(row.rowKey))];
                });

                const moreAvailable = Boolean(result.hasMore);
                cursorRef.current = result.nextCursor ?? null;
                hasMoreRef.current = moreAvailable;
                setHasMore(moreAvailable);
            } catch (err) {
                console.error("Yarn dyeing movement error:", err);
                setError(err?.response?.data?.msg || err?.message || "Failed to load movement records.");
            } finally {
                loadingRef.current = false;
                setIsLoading(false);
                setIsLoadingMore(false);
            }
        },
        [axiosPrivate]
    );

    useEffect(() => {
        fetchMovements(null, true);
    }, [fetchMovements]);

    const loadMore = useCallback(() => {
        if (loadingRef.current || !hasMoreRef.current || cursorRef.current === null || cursorRef.current === undefined) return;
        fetchMovements(cursorRef.current, false);
    }, [fetchMovements]);

    // Load the remaining pages so filters and totals cover every record
    useEffect(() => {
        if (hasMore && !isLoading && !isLoadingMore && !error) loadMore();
    }, [hasMore, rows, isLoading, isLoadingMore, error, loadMore]);

    const handleRefresh = () => {
        cursorRef.current = null;
        hasMoreRef.current = false;
        setRows([]);
        setHasMore(false);
        fetchMovements(null, true);
    };

    const monthOptions = useMemo(
        () => [...new Set(rows.map((row) => getMonthKey(row.date)).filter(Boolean))].sort((a, b) => b.localeCompare(a)),
        [rows]
    );

    const statusOptions = useMemo(() => [...new Set(rows.map((row) => row.deliveryStatus).filter(Boolean))], [rows]);

    const filteredRows = useMemo(() => {
        const search = searchTerm.trim().toLowerCase();
        const { from, to } = getQuickRange(quick, customFrom, customTo);

        return rows.filter((row) => {
            const searchable = [
                row.piId, row.yarnColors, row.jobNumber, row.factoryName, row.challanNo, row.yarnCount,
                row.lotNo, row.deliveryType, row.fromFactory, row.toFactory, row.deliveryStatus,
            ];
            const day = getDayKey(row.date);

            return (
                (!search || searchable.some((value) => safeString(value).toLowerCase().includes(search))) &&
                (selectedMonth === "all" || getMonthKey(row.date) === selectedMonth) &&
                (selectedDeliveryType === "all" || row.deliveryType === selectedDeliveryType) &&
                (selectedStatus === "all" || row.deliveryStatus === selectedStatus) &&
                (!from || day >= from) &&
                (!to || (day !== "" && day <= to)) &&
                Object.entries(columnFilters).every(([key, set]) => set.has(cellText(row, key)))
            );
        });
    }, [rows, searchTerm, selectedMonth, selectedDeliveryType, selectedStatus, quick, customFrom, customTo, columnFilters]);

    const totals = useMemo(() => {
        const result = { yarnDelivery: 0, yarnReturn: 0, yarnReceived: 0, finishReceived: 0, finishReturn: 0 };
        const keys = Object.keys(result); // same order as DELIVERY_TYPES
        filteredRows.forEach((row) => {
            const index = DELIVERY_TYPES.indexOf(row.deliveryType);
            if (index >= 0) result[keys[index]] += row.qty;
        });
        return result;
    }, [filteredRows]);

    const sumOf = (key) => {
        // work order quantity repeats on every row of a booking, so count it once
        const list = key === "workOrderQty" ? [...new Map(filteredRows.map((row) => [row.bookingId, row])).values()] : filteredRows;
        return list.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
    };

    // New filter: start again from the top
    useEffect(() => {
        setVisibleCount(ROWS_STEP);
        if (wrapRef.current) wrapRef.current.scrollTop = 0;
    }, [searchTerm, selectedMonth, selectedDeliveryType, selectedStatus, quick, customFrom, customTo, columnFilters]);

    const handleScroll = (event) => {
        const el = event.currentTarget;
        setOpenCol(null);
        if (el.scrollHeight - el.scrollTop - el.clientHeight < 250) {
            setVisibleCount((count) => (count < filteredRows.length ? count + ROWS_STEP : count));
        }
    };

    const clearFilters = () => {
        setSearchTerm("");
        setSelectedMonth("all");
        setSelectedDeliveryType("all");
        setSelectedStatus("all");
        setQuick("all");
        setCustomFrom("");
        setCustomTo("");
        setColumnFilters({});
    };

    const openFilter = (key, event) => {
        anchorRef.current = event.currentTarget.closest("th");
        const values = [...new Set(rows.map((row) => cellText(row, key)))].sort(
            new Intl.Collator(undefined, { numeric: true }).compare
        );
        setOptions(values);
        setDraft(new Set(columnFilters[key] || values));
        setFilterText("");
        setOpenCol(key);
    };

    const applyFilter = () => {
        setColumnFilters((previous) => {
            const next = { ...previous };
            if (draft.size === 0 || draft.size === options.length) delete next[openCol];
            else next[openCol] = new Set(draft);
            return next;
        });
        setOpenCol(null);
    };

    const toggleDraft = (values, checked) => {
        setDraft((previous) => {
            const next = new Set(previous);
            values.forEach((value) => (checked ? next.add(value) : next.delete(value)));
            return next;
        });
    };

    const exportToCSV = () => {
        const headers = [
            "Date", "PI ID", "Challan No", "Job Number", "Factory", "Yarn Color", "Yarn Count", "Lot No",
            "Work Order Qty", "Delivery Type", "Yarn Delivery Qty", "Yarn Return Qty", "Grey Weight Rcvd From Y/D Fac",
            "Finish Weight Rcvd From Y/D Fac", "Finish Return Qty", "From Factory", "To Factory", "Delivery Status",
        ];
        const csvRows = filteredRows.map((row) => [
            formatDate(row.date), row.piId, row.challanNo, row.jobNumber, row.factoryName, row.yarnColors,
            row.yarnCount, row.lotNo, row.workOrderQty, row.deliveryType, row.deliveryQty, row.yarnReturnQty, row.greyRcvdQty,
            row.finishRcvdQty, row.finishReturnQty, row.fromFactory,
            row.toFactory, row.deliveryStatus,
        ]);
        const escapeCSV = (value) => `"${safeString(value).replace(/"/g, '""')}"`;
        const csvContent = [headers, ...csvRows].map((row) => row.map(escapeCSV).join(",")).join("\n");

        const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "yarn-dyed-movement.csv";
        link.click();
        URL.revokeObjectURL(url);
    };

    const renderCell = (row, column) => {
        if (column.key === "date") return formatDate(row.date);
        if (column.numeric) return formatNumber(row[column.key]);
        if (column.key === "deliveryStatus") {
            return (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${getStatusClass(row.deliveryStatus)}`}>
                    {row.deliveryStatus || "-"}
                </span>
            );
        }
        return row[column.key] || "-";
    };

    const shownOptions = options.filter((value) =>
        `${showText(openCol, value)} ${openCol === "date" ? monthName(value.slice(0, 7)) : ""}`
            .toLowerCase()
            .includes(filterText.toLowerCase())
    );

    const optionRow = (value) => (
        <label key={value} style={item}>
            <input type="checkbox" checked={draft.has(value)} onChange={() => toggleDraft([value], !draft.has(value))} />
            <span>{showText(openCol, value)}</span>
        </label>
    );

    const select = (value, onChange, allLabel, list, label = (v) => v) => (
        <select style={control} value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="all">{allLabel}</option>
            {list.map((v) => (
                <option key={v} value={v}>{label(v)}</option>
            ))}
        </select>
    );

    const isBusy = isLoading || isLoadingMore;

    return (
        <div style={{ fontFamily: "'Segoe UI', Tahoma, sans-serif", padding: "10px 12px", background: "#f5f7fa" }}>
            <h1 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 6px" }}>Yarn Dyed Movement</h1>

            {/* Quick summary */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                {SUMMARY_CARDS.map((card) => (
                    <div key={card.key} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 4, padding: "3px 10px", border: "1px solid #d0d0d0", borderLeft: `3px solid ${card.color}` }}>
                        <span style={{ fontSize: 12, color: "#666", fontWeight: 700 }}>{card.label}</span>
                        <span style={{ fontSize: 16, fontWeight: 700 }}>{formatNumber(totals[card.key])}</span>
                    </div>
                ))}
            </div>

            {/* Quick date filter */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6, alignItems: "center" }}>
                {QUICK_FILTERS.map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => setQuick(key)}
                        style={{ ...button, padding: "4px 12px", ...(quick === key ? { background: "#1a73e8", color: "#fff", borderColor: "#1a73e8" } : {}) }}
                    >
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

            {/* Toolbar */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6, background: "#fff", padding: "5px 8px", borderRadius: 6, border: "1px solid #d0d0d0" }}>
                <input
                    style={{ ...control, flex: 1, minWidth: 220, maxWidth: 400 }}
                    placeholder="🔍 Search PI, yarn color, job, challan, factory..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
                {select(selectedMonth, setSelectedMonth, "All Months", monthOptions, monthName)}
                {select(selectedDeliveryType, setSelectedDeliveryType, "All Delivery Types", DELIVERY_TYPES)}
                {select(selectedStatus, setSelectedStatus, "All Statuses", statusOptions)}
                <button type="button" style={button} onClick={clearFilters}>Clear</button>
                <button type="button" style={button} onClick={handleRefresh} disabled={isBusy}>Refresh</button>
                <button
                    type="button"
                    onClick={exportToCSV}
                    disabled={!filteredRows.length || hasMore}
                    style={{ ...button, marginLeft: "auto", background: "#1e7e34", color: "#fff", opacity: !filteredRows.length || hasMore ? 0.5 : 1 }}
                >
                    ⬇ Export CSV
                </button>
            </div>

            {error && (
                <div role="alert" style={{ padding: "8px 12px", marginBottom: 8, borderRadius: 6, fontSize: 13, fontWeight: 600, background: "#fef2f2", color: "#991b1b" }}>
                    {error} <button type="button" style={{ ...button, marginLeft: 12 }} onClick={handleRefresh}>Retry</button>
                </div>
            )}

            {/* Table */}
            <div ref={wrapRef} onScroll={handleScroll} style={{ height: tableHeight, overflow: "auto", background: "#fff", border: LINE, borderRadius: 6, boxSizing: "border-box" }}>
                <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
                    <thead>
                        <tr>
                            {COLUMNS.map((column) => (
                                <th key={column.key} style={{ ...th, minWidth: column.width }}>
                                    {column.label}
                                    <button
                                        type="button"
                                        title="Filter"
                                        onClick={(e) => openFilter(column.key, e)}
                                        style={{ border: "none", cursor: "pointer", marginLeft: 4, borderRadius: 3, background: columnFilters[column.key] ? "#1a73e8" : "transparent", color: columnFilters[column.key] ? "#fff" : "#666" }}
                                    >
                                        ▾
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {filteredRows.length === 0 ? (
                            <tr>
                                <td colSpan={COLUMNS.length} style={{ ...td, padding: 40, color: "#888" }}>
                                    {isBusy ? "Loading movement records..." : "No movement records found"}
                                </td>
                            </tr>
                        ) : (
                            filteredRows.slice(0, visibleCount).map((row) => (
                                <tr key={row.rowKey}>
                                    {COLUMNS.map((column) => (
                                        <td key={column.key} style={{ ...td, fontWeight: column.numeric ? 600 : 400 }}>
                                            {renderCell(row, column)}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        )}
                    </tbody>
                    {filteredRows.length > 0 && (
                        <tfoot>
                            <tr>
                                {COLUMNS.map((column) => (
                                    <td key={column.key} style={foot}>
                                        {column.key === "date" ? "SUB-TOTAL" : column.numeric ? formatNumber(sumOf(column.key)) : "-"}
                                    </td>
                                ))}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            <div style={{ marginTop: 4, fontSize: 12, color: "#666", textAlign: "right", fontWeight: 600 }}>
                Showing {Math.min(visibleCount, filteredRows.length)} of {filteredRows.length} records
                {filteredRows.length !== rows.length && ` (filtered from ${rows.length})`}
                {hasMore && !error && " · Loading more, totals are not final yet"}
            </div>

            {openCol &&
                createPortal(
                    <>
                        <div style={{ position: "fixed", inset: 0, zIndex: 9998 }} onClick={() => setOpenCol(null)} />
                        <div
                            ref={(el) => positionUnder(anchorRef.current, el)}
                            style={{ position: "fixed", top: 0, left: 0, visibility: "hidden", zIndex: 9999, background: "#fff", border: "1px solid #999", borderRadius: 4, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", padding: 10, minWidth: 220 }}
                        >
                            <input autoFocus style={{ ...control, width: "100%", boxSizing: "border-box", marginBottom: 8 }} placeholder="Search items..." value={filterText} onChange={(e) => setFilterText(e.target.value)} />
                            <div style={{ maxHeight: 200, overflowY: "auto", border: "1px solid #d0d0d0", padding: 4 }}>
                                <label style={item}>
                                    <input type="checkbox" checked={draft.size === options.length} onChange={() => setDraft(draft.size === options.length ? new Set() : new Set(options))} />
                                    <strong>(Select All)</strong>
                                </label>
                                {openCol === "date"
                                    ? [...new Set(shownOptions.map((value) => value.slice(0, 7)))].map((month) => {
                                          const days = shownOptions.filter((value) => value.slice(0, 7) === month);
                                          return (
                                              <details key={month}>
                                                  <summary style={{ fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                                                      <input type="checkbox" style={{ marginRight: 6 }} checked={days.every((v) => draft.has(v))} onChange={(e) => toggleDraft(days, e.target.checked)} />
                                                      {monthName(month)}
                                                  </summary>
                                                  <div style={{ paddingLeft: 24 }}>{days.map(optionRow)}</div>
                                              </details>
                                          );
                                      })
                                    : shownOptions.slice(0, 200).map(optionRow)}
                            </div>
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, marginTop: 8 }}>
                                <button type="button" style={button} onClick={() => setOpenCol(null)}>Cancel</button>
                                <button type="button" style={{ ...button, background: "#1a73e8", color: "#fff" }} onClick={applyFilter}>APPLY</button>
                            </div>
                        </div>
                    </>,
                    document.body
                )}
        </div>
    );
};

export default YarnDyedMovement;