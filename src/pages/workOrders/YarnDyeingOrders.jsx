import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Eye, Edit } from "lucide-react";
import WorkOrderPreviewModal from "./WorkOrderPreviewModal";

// Delivery type keys inside comp.yarnDeliveriesWithColor (backend removes ALL spaces from the delivery type,
// e.g. "Yarn Delivery For Yarn Dye" -> "YarnDeliveryForYarnDye"). The first key that exists is used.
// If your delivery type names are different, only change the names in this list.
const DELIVERY_KEYS = {
    delivered: ["YarnDeliveryForYarnDye"],
    returned: ["YarnReturnFromYarnDye", "YarnReturn", "YarnReturnReceived"],
    received: ["YarnReceivedFromYarnDye", "GreyReceived", "YarnReceived"],
    finishReceived: ["FinishReceived"],
    finishReturn: ["FinishReturn"],
};

const pickDelivery = (comp, keys) => {
    const d = comp?.yarnDeliveriesWithColor || {};
    for (const k of keys) {
        if (d[k] != null) return Number(d[k]) || 0;
    }
    return 0;
};

const YarnDyeOrders = ({
    orders,
    isEdit,
    getDataForCancellation,
    updatedFields,
    handleOnChange,
    handleInlineEdit,
    handleEditRowData,
    handleRedirect,
    FROZEN_COUNT = 9,
    currentFrozenWidths = [],
    currentFrozenLefts = [],
    handlePreview,
    getRevisionCount,
    setWorkOrderReviseModal,
    handleReviseWorkOrder,
}) => {
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const [hoveredCancellation, setHoveredCancellation] = useState(null);

    // Preview modal: only ids are stored, so the modal always shows fresh data from `orders`
    const [previewKey, setPreviewKey] = useState(null); // { jobNo, woId }

    const previewTarget = useMemo(() => {
        if (!previewKey) return null;

        const job = (orders || []).find((j) => j.jobNo === previewKey.jobNo);
        const wo = job?.workOrders?.find((w) => w.id === previewKey.woId);

        return job && wo ? { job, wo } : null;
    }, [orders, previewKey]);

    const openPreview = (e, job, wo) => {
        e.stopPropagation();
        if (!wo) return;
        // same modal as Dyeing Order (opened by the parent)
        if (handlePreview) {
            handlePreview({ job, wo });
            return;
        }
        // fallback when the parent does not pass handlePreview
        setPreviewKey({ jobNo: job?.jobNo, woId: wo.id });
    };

    const closePreview = () => setPreviewKey(null);

    const cellPad = "px-3 py-2";
    const clickableCell = `${cellPad} cursor-pointer hover:text-blue-500`;

    const baseTd = {
        borderRight: "1px solid #d1d5db",
        borderBottom: "1px solid #d1d5db",
        padding: 0,
        textAlign: "center",
        verticalAlign: "middle",
        boxSizing: "border-box",
    };

    // Always 2 decimals so footer matches the rows (e.g. 1,234.50 not 1,234.5)
    const formatNumber = (value) => {
        const num = Number(value) || 0;
        return num.toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        });
    };

    // Frozen columns: 0 through 8
    const stickyTd = (colIndex, isHovered) => ({
        ...baseTd,
        position: "sticky",
        left: `${currentFrozenLefts[colIndex] ?? 0}px`,
        zIndex: 3,
        backgroundColor: isHovered ? "#bbf7d0" : "#ffffff",
        width: currentFrozenWidths[colIndex]
            ? `${currentFrozenWidths[colIndex]}px`
            : undefined,
        minWidth: currentFrozenWidths[colIndex]
            ? `${currentFrozenWidths[colIndex]}px`
            : undefined,
        maxWidth: currentFrozenWidths[colIndex]
            ? `${currentFrozenWidths[colIndex]}px`
            : undefined,
        overflow: "visible",
        textOverflow: "clip",
        whiteSpace: "nowrap",
        boxShadow:
            colIndex === FROZEN_COUNT - 1
                ? "2px 0 5px -1px rgba(0,0,0,0.18)"
                : "none",
    });

    const plainTd = (isHovered) => ({
        ...baseTd,
        backgroundColor: isHovered ? "#f0fdf4" : "#ffffff",
        minWidth: "100px",
    });

    // Footer styles
    const footerBaseStyle = {
        ...baseTd,
        position: "sticky",
        bottom: 0,
        zIndex: 12,
        backgroundColor: "#657582",
        fontWeight: 700,
        padding: "8px 12px",
        textAlign: "center",
        verticalAlign: "middle",
        borderTop: "2px solid #6b7280",
        boxShadow: "0 -2px 5px -1px rgba(0,0,0,0.1)",
        boxSizing: "border-box",
        whiteSpace: "nowrap",
        color: "#1f2937",
    };

    const getFooterCellStyle = (index) => {
        if (index < FROZEN_COUNT) {
            return {
                ...footerBaseStyle,
                left: `${currentFrozenLefts[index] ?? 0}px`,
                zIndex: 20,
                backgroundColor: "#657582",
                width: currentFrozenWidths[index]
                    ? `${currentFrozenWidths[index]}px`
                    : undefined,
                minWidth: currentFrozenWidths[index]
                    ? `${currentFrozenWidths[index]}px`
                    : undefined,
                maxWidth: currentFrozenWidths[index]
                    ? `${currentFrozenWidths[index]}px`
                    : undefined,
                overflow: "visible",
                textOverflow: "clip",
                boxShadow:
                    index === FROZEN_COUNT - 1
                        ? "2px -2px 5px -1px rgba(0,0,0,0.18)"
                        : "0 -2px 5px -1px rgba(0,0,0,0.1)",
            };
        }

        return footerBaseStyle;
    };

    // Finish dia from matching style requirement row
    const getFinishDia = (wo, comp) => {
        if (!wo?.styleRequirement?.rows || !comp) return "-";

        const matchingRow = wo.styleRequirement.rows.find(
            (row) =>
                row.composition === comp.composition &&
                row.color === comp.color
        );

        return matchingRow?.finishDia || "-";
    };

    // The Y/D (yarn dyed) colors of one composition (booking color) = YarnColorBooking rows
    // { id, color, shade, qty, price } sent by the backend as comp.yarnColors
    const getYarnJobs = (wo, comp) =>
        Array.isArray(comp?.yarnColors) ? comp.yarnColors : [];

    // Per-composition numbers (used by the rows AND the footer, so they always match)
    // The booking color has ONE set of delivery / receive numbers, the Y/D color rows only split the order qty.
    const getCompNumbers = (wo, comp) => {
        const yarnJobs = getYarnJobs(wo, comp);

        const colorQty = yarnJobs.reduce((s, y) => s + (Number(y.qty) || 0), 0);
        const delivered = pickDelivery(comp, DELIVERY_KEYS.delivered);
        const returned = pickDelivery(comp, DELIVERY_KEYS.returned);
        const received = pickDelivery(comp, DELIVERY_KEYS.received);
        const finishReceived = pickDelivery(comp, DELIVERY_KEYS.finishReceived);
        const finishReturn = pickDelivery(comp, DELIVERY_KEYS.finishReturn);

        // payable price = weighted average of the Y/D color prices (same price everywhere -> that price)
        const pricedQty = yarnJobs.reduce(
            (s, y) => s + (Number(y.qty) || 0) * (Number(y.price) || 0),
            0
        );
        const price =
            colorQty > 0 && pricedQty > 0
                ? pricedQty / colorQty
                : Number(comp?.unitePrice) || 0;

        return {
            yarnJobs,
            colorQty,
            delivered,
            returned,
            received,
            finishReceived,
            finishReturn,
            delDiff: colorQty - delivered + returned, // same formula as Knitting
            yarnStock: received - finishReceived + finishReturn,
            payable: received * price,
        };
    };

    // Footer totals
    const totals = useMemo(() => {
        const acc = {
            colorQty: 0,
            delivered: 0,
            delShortExcess: 0,
            returned: 0,
            received: 0,
            finishReceived: 0,
            finishReturn: 0,
            yarnStock: 0,
            payable: 0,
        };

        (orders || []).forEach((job) => {
            (job.workOrders || []).forEach((wo) => {
                (wo.compositions || []).forEach((c) => {
                    const n = getCompNumbers(wo, c);
                    acc.colorQty += n.colorQty;
                    acc.delivered += n.delivered;
                    acc.delShortExcess += n.delDiff;
                    acc.returned += n.returned;
                    acc.received += n.received;
                    acc.finishReceived += n.finishReceived;
                    acc.finishReturn += n.finishReturn;
                    acc.yarnStock += n.yarnStock;
                    acc.payable += n.payable;
                });
            });
        });

        return acc;
    }, [orders]);

    // Flatten jobs -> workOrders -> compositions (booking color) -> Y/D colors (one row per Y/D color)
    // Job / work order / style / buyer / booking color are merged (rowSpan) over their Y/D color rows.
    const flatRows = useMemo(() => {
        const out = [];

        // rows needed by one composition = number of its Y/D colors (at least 1)
        const compRowCount = (wo, comp) =>
            comp ? Math.max(1, getYarnJobs(wo, comp).length) : 1;

        (orders || []).forEach((job, jobIndex) => {
            const workOrders = job.workOrders || [];

            const woRowCount = (wo) => {
                const comps =
                    wo.compositions && wo.compositions.length > 0
                        ? wo.compositions
                        : [null];
                return comps.reduce((s, c) => s + compRowCount(wo, c), 0);
            };

            const jobRowCount =
                workOrders.reduce((sum, wo) => sum + woRowCount(wo), 0) || 1;

            let jobRowSeen = false;

            if (workOrders.length === 0) {
                out.push({
                    jobIndex,
                    job,
                    wo: null,
                    comp: null,
                    y: null,
                    isFirstOfJob: true,
                    jobRowSpan: 1,
                    isFirstOfWo: true,
                    woRowSpan: 1,
                    isFirstOfComp: true,
                    compRowSpan: 1,
                });

                return;
            }

            workOrders.forEach((wo) => {
                const comps =
                    wo.compositions && wo.compositions.length > 0
                        ? wo.compositions
                        : [null];

                const woSpan = woRowCount(wo);
                let woRowSeen = false;

                comps.forEach((comp) => {
                    const yarnJobs = comp ? getYarnJobs(wo, comp) : [];
                    const ys = yarnJobs.length > 0 ? yarnJobs : [null];

                    ys.forEach((y, yIndex) => {
                        out.push({
                            jobIndex,
                            job,
                            wo,
                            comp,
                            y,
                            isFirstOfJob: !jobRowSeen,
                            jobRowSpan: jobRowCount,
                            isFirstOfWo: !woRowSeen,
                            woRowSpan: woSpan,
                            isFirstOfComp: yIndex === 0,
                            compRowSpan: ys.length,
                        });

                        jobRowSeen = true;
                        woRowSeen = true;
                    });
                });
            });
        });

        return out;
    }, [orders]);

    // Handle cancellation tooltip
    const handleCancellationHover = (event, wo, comp) => {
        if (!wo) {
            setHoveredCancellation(null);
            return;
        }

        const workOrderCancelled = Boolean(wo.isCancelled);
        const compositionCancelled = Boolean(comp?.isCancelled);

        if (!workOrderCancelled && !compositionCancelled) {
            setHoveredCancellation(null);
            return;
        }

        const rect = event.currentTarget.getBoundingClientRect();

        const reason = workOrderCancelled
            ? wo.reason
            : comp?.reason || wo.reason;

        const remarks = workOrderCancelled
            ? wo.remarks
            : comp?.remarks || wo.remarks;

        const tooltipWidth = 280;
        const tooltipHeight = 140;

        const left = Math.max(
            12,
            Math.min(rect.right + 10, window.innerWidth - tooltipWidth - 12)
        );

        const top = Math.max(
            12,
            Math.min(rect.top, window.innerHeight - tooltipHeight - 12)
        );

        setHoveredCancellation({
            workOrderId: wo.id,
            reason: reason || "No reason provided",
            remarks: remarks || "No remarks provided",
            left,
            top,
        });
    };

    return (
        <>
            <tbody>
                {flatRows.map((r, rowIndex) => {
                    const {
                        job,
                        wo,
                        comp,
                        y,
                        isFirstOfJob,
                        jobRowSpan,
                        isFirstOfWo,
                        woRowSpan,
                        isFirstOfComp,
                        compRowSpan,
                        jobIndex,
                    } = r;

                    const isHovered = hoveredIndex === jobIndex;

                    // Cancellation status
                    const isWorkOrderCancelled = Boolean(wo?.isCancelled);
                    const isCompositionCancelled = Boolean(comp?.isCancelled);

                    const isRowCancelled =
                        isWorkOrderCancelled || isCompositionCancelled;

                    const cancellationTextStyle = {
                        textDecoration: isRowCancelled ? "line-through" : "none",
                        textDecorationColor: "#dc2626",
                        textDecorationThickness: "1.5px",
                    };

                    const workOrderTextStyle = {
                        textDecoration: isWorkOrderCancelled
                            ? "line-through"
                            : "none",
                        textDecorationColor: "#dc2626",
                        textDecorationThickness: "1.5px",
                    };

                    const n = getCompNumbers(wo, comp);
                    const delExceeded = Number(n.delDiff.toFixed(2)) > 0;

                    // Price is NOT merged: every Y/D color row shows its own price
                    const rowPrice =
                        y?.price != null
                            ? Number(y.price)
                            : comp?.unitePrice != null
                                ? Number(comp.unitePrice)
                                : null;

                    return (
                        <tr
                            key={`${wo?.id || job?.jobNo || "job"}-${comp?.id || "c"}-${y?.id ?? "y"}-${rowIndex}`}
                            onClick={() => setHoveredIndex(jobIndex)}
                            onMouseEnter={(e) =>
                                handleCancellationHover(e, wo, comp)
                            }
                            onMouseLeave={() => setHoveredCancellation(null)}
                        >
                            {/* COL 0 — PREVIEW / REVISE (frozen) */}
                            {isFirstOfWo && (
                                <td style={stickyTd(0, isHovered)} rowSpan={woRowSpan}>
                                    {wo ? (
                                        <div className="flex flex-col items-center justify-center gap-2 px-2 py-2">
                                            <button
                                                type="button"
                                                onClick={(e) => openPreview(e, job, wo)}
                                                className="flex w-full items-center justify-center gap-2 rounded-md bg-slate-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-slate-700"
                                                title="Preview work order"
                                            >
                                                Preview <Eye size={16} />
                                            </button>

                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleReviseWorkOrder?.(wo.id);
                                                }}
                                                className="flex w-full items-center justify-center gap-2 rounded-md bg-yellow-400 px-3 py-1.5 text-sm font-medium text-yellow-900 transition hover:bg-yellow-500"
                                                title="Revise work order"
                                            >
                                                Revise <Edit size={16} />
                                            </button>
                                        </div>
                                    ) : (
                                        <div className={cellPad}>-</div>
                                    )}
                                </td>
                            )}

                            {/* COL 1 — WORK ORDER DATE */}
                            {isFirstOfWo && (
                                <td style={stickyTd(1, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo?.newWorkOrderPlaceDate || "NO MONTH NAME FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 2 — MONTH */}
                            {isFirstOfWo && (
                                <td style={stickyTd(2, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo?.month || "NO MONTH NAME FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 3 — FACTORY NAME */}
                            {isFirstOfWo && (
                                <td style={stickyTd(3, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {!wo || wo.factoryName === "NULL" ? (
                                            <span>-</span>
                                        ) : (
                                            <div
                                                onDoubleClick={() =>
                                                    handleInlineEdit(
                                                        wo.id,
                                                        wo.factoryName,
                                                        "workOrder",
                                                        "factoryName",
                                                        0
                                                    )
                                                }
                                                className="cursor-pointer"
                                            >
                                                {isEdit.updatedFieldName === "factoryName" &&
                                                    isEdit.rowId === wo.id ? (
                                                    <input
                                                        type="text"
                                                        name="factoryName"
                                                        className="p-2 outline-none border rounded-md w-full"
                                                        value={updatedFields.currentValue}
                                                        onChange={(e) => handleOnChange(e)}
                                                    />
                                                ) : (
                                                    <span
                                                        onClick={() =>
                                                            handleEditRowData(
                                                                wo.id,
                                                                "yarnDyeingOrder"
                                                            )
                                                        }
                                                    >
                                                        {wo.factoryName}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </td>
                            )}

                            {/* COL 4 — WORK ORDER NO */}
                            {isFirstOfWo && (
                                <td style={stickyTd(4, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo?.workOrderNo || "NO WORK ORDER FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 5 — BUYER NAME */}
                            {isFirstOfWo && (
                                <td style={stickyTd(5, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo?.styleRequirement?.buyerName || "NO BUYER NAME FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 6 — JOB NO */}
                            {isFirstOfJob && (
                                <td
                                    onDoubleClick={() =>
                                        handleRedirect && handleRedirect(job.jobNo)
                                    }
                                    style={stickyTd(6, isHovered)}
                                    rowSpan={jobRowSpan}
                                >
                                    <div
                                        onClick={() =>
                                            getDataForCancellation({
                                                jobNo: job.jobNo,
                                                isOpen: true,
                                            })
                                        }
                                        className={cellPad}
                                    >
                                        {job.jobNo || "NO JOB FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 7 — STYLE NO */}
                            {isFirstOfWo && (
                                <td style={stickyTd(7, isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo?.styleRequirement?.styleNo ||
                                            wo?.styleNo ||
                                            "NO STYLE NO FOUND"}
                                    </div>
                                </td>
                            )}

                            {/* COL 8 — BOOKING COLOR (frozen, merged over its Y/D color rows) */}
                            {isFirstOfComp && (
                                <td style={stickyTd(8, isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {comp?.color || "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 9 — COMPOSITION (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {comp?.composition || "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 10 — FINISH DIA (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {getFinishDia(wo, comp)}
                                    </div>
                                </td>
                            )}

                            {/* COL 11 — SHADE (%) (one per Y/D color row) */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    onClick={() => handleEditRowData(comp?.id, y?.id ?? comp?.id)}
                                    className={clickableCell}
                                    style={cancellationTextStyle}
                                >
                                    {y?.shade || "-"}
                                </div>
                            </td>

                            {/* COL 12 — Y/D COLOR NAME (one per Y/D color row) */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    onClick={() =>
                                        y && handleEditRowData(comp?.id, y.id)
                                    }
                                    className={clickableCell}
                                    style={cancellationTextStyle}
                                >
                                    {y?.color || "-"}
                                </div>
                            </td>

                            {/* COL 13 — COLOR WISE ORDER QTY (one per Y/D color row) */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    onClick={() =>
                                        y && handleEditRowData(comp?.id, y.id)
                                    }
                                    className={clickableCell}
                                    style={cancellationTextStyle}
                                >
                                    {y?.qty != null && y?.qty !== ""
                                        ? formatNumber(y.qty)
                                        : "-"}
                                </div>
                            </td>

                            {/* COL 14 — YARN DELIVERY FOR Y/D (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {n.delivered > 0
                                            ? n.delivered.toFixed(2)
                                            : "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 15 — DEL. SHORT & EXCESS (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} font-bold`}
                                        style={{
                                            color: delExceeded ? "green" : "red",
                                            ...cancellationTextStyle,
                                        }}
                                    >
                                        {!comp
                                            ? "-"
                                            : delExceeded
                                                ? `(${Math.abs(n.delDiff).toFixed(2)})`
                                                : Math.abs(n.delDiff).toFixed(2)}
                                    </div>
                                </td>
                            )}

                            {/* COL 16 — YARN RETURN RECEIVED (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={cancellationTextStyle}
                                    >
                                        {n.returned > 0 ? n.returned.toFixed(2) : "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 17 — YARN RECEIVED FROM Y/D (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {n.received.toFixed(2)}
                                    </div>
                                </td>
                            )}

                            {/* COL 18 — FINISH YARN RECEIVED (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {n.finishReceived.toFixed(2)}
                                    </div>
                                </td>
                            )}

                            {/* COL 19 — FINISH RETURN (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div className={cellPad} style={cancellationTextStyle}>
                                        {n.finishReturn.toFixed(2)}
                                    </div>
                                </td>
                            )}

                            {/* COL 20 — YARN STOCK (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} font-bold`}
                                        style={cancellationTextStyle}
                                    >
                                        {comp ? n.yarnStock.toFixed(2) : "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 21 — PRICE PER KG (NOT merged: one per Y/D color row) */}
                            <td style={plainTd(isHovered)}>
                                <div className={cellPad} style={cancellationTextStyle}>
                                    {rowPrice != null ? rowPrice.toFixed(2) : "-"}
                                </div>
                            </td>

                            {/* COL 22 — PAYABLE AMOUNT (merged per booking color: received x price) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={cancellationTextStyle}
                                    >
                                        {comp && n.payable > 0 ? n.payable.toFixed(2) : "-"}
                                    </div>
                                </td>
                            )}

                            {/* COL 23 — PAID BILLING AMOUNT (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={cancellationTextStyle}
                                    >
                                        -
                                    </div>
                                </td>
                            )}

                            {/* COL 24 — PENDING BILLING AMOUNT (merged per booking color) */}
                            {isFirstOfComp && (
                                <td style={plainTd(isHovered)} rowSpan={compRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={cancellationTextStyle}
                                    >
                                        -
                                    </div>
                                </td>
                            )}
                        </tr>
                    );
                })}
            </tbody>

            <tfoot>
                <tr>
                    {/* FROZEN FOOTER CELLS */}
                    {Array.from({ length: FROZEN_COUNT }).map((_, i) => (
                        <td key={`footer-frozen-${i}`} style={getFooterCellStyle(i)}>
                            {i === 0 ? (
                                <div
                                    className={`${cellPad} text-white`}
                                    style={{
                                        textAlign: "center",
                                        fontSize: "14px",
                                        fontWeight: 700,
                                    }}
                                >
                                    TOTAL
                                </div>
                            ) : null}
                        </td>
                    ))}

                    {/* COMPOSITION */}
                    <td style={getFooterCellStyle(FROZEN_COUNT)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* FINISH DIA */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 1)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* SHADE (%) */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 2)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* Y/D COLOR NAME */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 3)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* COLOR WISE ORDER QTY */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 4)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.colorQty)}
                        </div>
                    </td>

                    {/* YARN DELIVERY FOR Y/D */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 5)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.delivered)}
                        </div>
                    </td>

                    {/* DEL. SHORT & EXCESS */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 6)}>
                        <div
                            className={`${cellPad} font-bold text-white`}
                            style={{ color: "white" }}
                        >
                            {Number(totals.delShortExcess.toFixed(2)) > 0
                                ? `(${formatNumber(Math.abs(totals.delShortExcess))})`
                                : formatNumber(Math.abs(totals.delShortExcess))}
                        </div>
                    </td>

                    {/* YARN RETURN RECEIVED */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 7)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.returned)}
                        </div>
                    </td>

                    {/* YARN RECEIVED FROM Y/D */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 8)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.received)}
                        </div>
                    </td>

                    {/* FINISH YARN RECEIVED */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 9)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.finishReceived)}
                        </div>
                    </td>

                    {/* FINISH RETURN */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 10)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.finishReturn)}
                        </div>
                    </td>

                    {/* YARN STOCK */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 11)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.yarnStock)}
                        </div>
                    </td>

                    {/* PRICE PER KG */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 12)}>
                        <div className={`${cellPad} text-white`} />
                    </td>

                    {/* PAYABLE AMOUNT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 13)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.payable)}
                        </div>
                    </td>

                    {/* PAID BILLING AMOUNT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 14)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* PENDING BILLING AMOUNT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 15)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>
                </tr>
            </tfoot>

            {/* WORK ORDER PREVIEW MODAL */}
            {previewTarget &&
                createPortal(
                    <WorkOrderPreviewModal
                        data={previewTarget}
                        orderType="yarnDyeingOrder"
                        revisionCount={
                            getRevisionCount ? getRevisionCount(previewTarget.wo) : 0
                        }
                        onClose={closePreview}
                    />,
                    document.body
                )}

            {/* CANCELLATION TOOLTIP (portal: a <div> is not valid inside a table) */}
            {hoveredCancellation &&
                createPortal(
                    <div
                        className="fixed z-[99999] pointer-events-none w-[280px] rounded-lg border border-red-200 bg-white p-3 shadow-xl"
                        style={{
                            left: `${hoveredCancellation.left}px`,
                            top: `${hoveredCancellation.top}px`,
                        }}
                    >
                        <div className="mb-2 flex items-center gap-2 border-b border-red-100 pb-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-100 text-red-600">
                                !
                            </span>
                            <span className="text-sm font-bold text-red-700">
                                Cancellation Details
                            </span>
                        </div>

                        <div className="mb-2">
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                                Reason
                            </p>
                            <p className="break-words text-sm font-medium text-gray-800">
                                {hoveredCancellation.reason}
                            </p>
                        </div>

                        <div>
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                                Remarks
                            </p>
                            <p className="break-words text-sm text-gray-700">
                                {hoveredCancellation.remarks}
                            </p>
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
};

export default YarnDyeOrders;