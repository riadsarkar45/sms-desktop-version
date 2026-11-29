import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Edit, Eye } from "lucide-react";
import WorkOrderPreviewModal from "./WorkOrderPreviewModal";

const KnittingOrder = ({
    orders,
    handleEditRowData,
    handleRedirect,
    handleInlineEdit,
    updatedFields,
    handleOnChange,
    isEdit,
    FROZEN_COUNT,
    currentFrozenWidths,
    currentFrozenLefts,
    getDataForCancellation,
    handlePreview,
    getRevisionCount,
    setWorkOrderReviseModal,
    handleReviseWorkOrder
}) => {
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const [searchTerm, setSearchTerm] = useState("");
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
        setPreviewKey({ jobNo: job?.jobNo, woId: wo.id });
    };

    const closePreview = () => setPreviewKey(null);

    const cellPad = "px-3 py-2";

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

    const stickyTd = (colIndex, isHovered) => ({
        ...baseTd,
        position: "sticky",
        left: `${currentFrozenLefts[colIndex]}px`,
        zIndex: 3,
        backgroundColor: isHovered ? "#bbf7d0" : "#ffffff",
        width: `${currentFrozenWidths[colIndex]}px`,
        minWidth: `${currentFrozenWidths[colIndex]}px`,
        maxWidth: `${currentFrozenWidths[colIndex]}px`,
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
                left: `${currentFrozenLefts[index]}px`,
                zIndex: 20,
                backgroundColor: "#657582",
                width: `${currentFrozenWidths[index]}px`,
                minWidth: `${currentFrozenWidths[index]}px`,
                maxWidth: `${currentFrozenWidths[index]}px`,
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

    // ───────── Line-level field helpers (yarnCount, lotNo, stichLength, machineDia) ─────────

    const isEmptyValue = (v) =>
        v === null ||
        v === undefined ||
        String(v).trim() === "" ||
        String(v).trim().toUpperCase() === "NULL";

    // Composition value first; fall back to the old work-order value for old data
    const getLineValue = (wo, comp, field) => {
        if (!isEmptyValue(comp?.[field])) return comp[field];
        if (!isEmptyValue(wo?.[field])) return wo[field];
        return "";
    };

    // One editable cell per composition row
    const renderLineCell = (field, wo, comp, isHovered, textStyle) => {
        const value = getLineValue(wo, comp, field);
        const isEditing =
            isEdit.updatedFieldName === field && isEdit.compId === comp?.id;

        return (
            <td style={plainTd(isHovered)}>
                <div className={cellPad} style={textStyle}>
                    {!wo || !comp || isEmptyValue(value) ? (
                        <span>-</span>
                    ) : (
                        <div
                            onDoubleClick={() =>
                                handleInlineEdit(
                                    wo.id,
                                    value,
                                    "workOrder",
                                    field,
                                    comp.id
                                )
                            }
                            className="cursor-pointer"
                        >
                            {isEditing ? (
                                <input
                                    type="text"
                                    name={field}
                                    className="p-2 outline-none border rounded-md w-full"
                                    value={updatedFields.currentValue}
                                    onChange={(e) => handleOnChange(e)}
                                />
                            ) : (
                                <span>{value}</span>
                            )}
                        </div>
                    )}
                </div>
            </td>
        );
    };

    const getFinishDia = (wo, comp) => {
        if (!wo?.styleRequirement?.rows || !comp) return "-";

        const matchingRow = wo.styleRequirement.rows.find(
            (row) =>
                row.composition === comp.composition &&
                row.color === comp.color
        );

        return matchingRow?.finishDia || "-";
    };

    // Search filter
    const filteredOrders = useMemo(() => {
        if (!searchTerm.trim()) return orders || [];

        const lowerSearch = searchTerm.toLowerCase();

        return (orders || [])
            .map((job) => {
                const filteredWorkOrders = (job.workOrders || [])
                    .map((wo) => {
                        const filteredComps = (wo.compositions || []).filter(
                            (comp) => {
                                const searchableValues = [
                                    job?.jobNo,
                                    wo?.factoryName,
                                    wo?.workOrderNo,
                                    wo?.styleRequirement?.buyerName,
                                    wo?.styleRequirement?.styleNo,
                                    wo?.month,
                                    comp?.composition,
                                    comp?.color,
                                    getLineValue(wo, comp, "yarnCount"),
                                    getLineValue(wo, comp, "lotNo"),
                                    getLineValue(wo, comp, "stichLength"),
                                    getLineValue(wo, comp, "machineDia"),
                                    comp?.workOrderQty,
                                ].map((val) =>
                                    String(val || "").toLowerCase()
                                );

                                return searchableValues.some((val) =>
                                    val.includes(lowerSearch)
                                );
                            }
                        );

                        return {
                            ...wo,
                            compositions: filteredComps,
                        };
                    })
                    .filter((wo) => wo.compositions.length > 0);

                return {
                    ...job,
                    workOrders: filteredWorkOrders,
                };
            })
            .filter((job) => job.workOrders.length > 0);
    }, [orders, searchTerm]);

    // Totals — calculated from the visible (filtered) rows, using the SAME formulas as the rows
    const totals = useMemo(() => {
        const acc = {
            orderQty: 0,
            workOrderQty: 0,
            totalYarnDelivery: 0, // delivered - returned (same as row)
            delShortExcess: 0, // workOrderQty - delivered + returned (same as row)
            yarnReturn: 0,
            GreyFabricReceived: 0,
            rcvdShortExcess: 0, // received + returned - delivered (same as row)
            payableAmount: 0,
        };

        (filteredOrders || []).forEach((job) => {
            (job.workOrders || []).forEach((wo) => {
                (wo.compositions || []).forEach((comp) => {
                    const orderQty = Number(comp.orderQty) || 0;
                    const workOrderQty = Number(comp.workOrderQty) || 0;
                    const delivered =
                        Number(comp.yarnDeliveriesWithColor?.YarnDelivery) || 0;
                    const returned =
                        Number(comp.yarnDeliveriesWithColor?.YarnReturn) || 0;
                    const received =
                        Number(comp.yarnDeliveriesWithColor?.GreyFabricReceived) || 0;
                    const price = Number(comp.unitePrice) || 0;

                    acc.orderQty += orderQty;
                    acc.workOrderQty += workOrderQty;
                    acc.totalYarnDelivery += delivered - returned;
                    acc.delShortExcess += workOrderQty - delivered + returned;
                    acc.yarnReturn += returned;
                    acc.GreyFabricReceived += received;
                    acc.rcvdShortExcess += received + returned - delivered;
                    acc.payableAmount += received * price;
                });
            });
        });

        return acc;
    }, [filteredOrders]);

    // Flatten rows
    const flatRows = useMemo(() => {
        const out = [];

        (filteredOrders || []).forEach((job, jobIndex) => {
            const workOrders = job.workOrders || [];

            const jobCompCount =
                workOrders.reduce(
                    (sum, wo) => sum + (wo.compositions?.length || 1),
                    0
                ) || 1;

            let jobRowSeen = false;

            if (workOrders.length === 0) {
                out.push({
                    jobIndex,
                    job,
                    wo: null,
                    comp: null,
                    isFirstOfJob: true,
                    jobRowSpan: 1,
                    isFirstOfWo: true,
                    woRowSpan: 1,
                });

                return;
            }

            workOrders.forEach((wo) => {
                const comps =
                    wo.compositions && wo.compositions.length > 0
                        ? wo.compositions
                        : [null];

                comps.forEach((comp, compIndex) => {
                    out.push({
                        jobIndex,
                        job,
                        wo,
                        comp,
                        isFirstOfJob: !jobRowSeen,
                        jobRowSpan: jobCompCount,
                        isFirstOfWo: compIndex === 0,
                        woRowSpan: comps.length,
                    });

                    jobRowSeen = true;
                });
            });
        });

        return out;
    }, [filteredOrders]);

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
                        isFirstOfJob,
                        jobRowSpan,
                        isFirstOfWo,
                        woRowSpan,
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

                    const workOrderQty = Number(comp?.workOrderQty) || 0;

                    const totalYarnDelivery =
                        Number(comp?.yarnDeliveriesWithColor?.YarnDelivery) || 0;

                    const totalYarnReturn =
                        Number(comp?.yarnDeliveriesWithColor?.YarnReturn) || 0;

                    const totalDelivered =
                        totalYarnDelivery - totalYarnReturn || 0;

                    const delDiff =
                        workOrderQty - totalYarnDelivery + totalYarnReturn;

                    const delExceeded = delDiff.toFixed(2) > 0;

                    // Merged Grey Received: sum of all compositions of this work order
                    const greyReceivedWoTotal = (wo?.compositions || []).reduce(
                        (sum, c) =>
                            sum +
                            (Number(c?.yarnDeliveriesWithColor?.GreyFabricReceived) || 0),
                        0
                    );

                    // Merged Rcvd Short & Excess: sum of (received + returned - delivered) of all compositions
                    const rcvdDiffWoTotal = (wo?.compositions || []).reduce(
                        (sum, c) => {
                            const received =
                                Number(c?.yarnDeliveriesWithColor?.GreyFabricReceived) || 0;
                            const returned =
                                Number(c?.yarnDeliveriesWithColor?.YarnReturn) || 0;
                            const delivered =
                                Number(c?.yarnDeliveriesWithColor?.YarnDelivery) || 0;
                            return sum + (received + returned - delivered);
                        },
                        0
                    );

                    const rcvdExceeded = Number(rcvdDiffWoTotal.toFixed(2)) < 0;

                    // Merged Unit Price: ONE price per work order (not a sum).
                    // Uses the first composition that has a price.
                    const priceComp =
                        (wo?.compositions || []).find(
                            (c) => Number(c?.unitePrice) > 0
                        ) ||
                        (wo?.compositions || [])[0] ||
                        null;
                    const woUnitPrice = Number(priceComp?.unitePrice) || 0;

                    // Merged Payable Amount: sum of (grey received x unit price) of all compositions
                    const payableWoTotal = (wo?.compositions || []).reduce(
                        (sum, c) =>
                            sum +
                            (Number(c?.yarnDeliveriesWithColor?.GreyFabricReceived) || 0) *
                            (Number(c?.unitePrice) || 0),
                        0
                    );

                    const currentFinishDia = getFinishDia(wo, comp);

                    return (
                        <tr
                            key={`${wo?.id || job?.jobNo || "job"}-${comp?.id || rowIndex}`}
                            onClick={() => setHoveredIndex(jobIndex)}
                            onMouseEnter={(e) =>
                                handleCancellationHover(e, wo, comp)
                            }
                            onMouseLeave={() => setHoveredCancellation(null)}
                        >
                            {/* COL 0 — PREVIEW (frozen) */}
                            {isFirstOfWo && (
                                <td style={stickyTd(0, isHovered)} rowSpan={woRowSpan}>
                                    {wo ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={(e) => openPreview(e, job, wo)}
                                                className="bg-slate-500 mb-3 rounded-md mx-auto flex items-center justify-center gap-2 px-2 py-1 text-sm font-medium text-white hover:text-blue-800 cursor-pointer"
                                                title="Preview work order"
                                            >
                                                Preview
                                                <Eye size={16} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleReviseWorkOrder(wo.id)}
                                                className="mx-auto bg-yellow-300 flex items-center rounded-md justify-center gap-2 px-2 py-1 text-sm font-medium text-yellow-600 hover:text-blue-800 cursor-pointer"
                                                title="Revise work order"
                                            >
                                                Revise
                                                <Edit size={16} />
                                            </button>
                                        </>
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
                                                    <span onClick={() => handleEditRowData(wo.id, "knittingOrder")}>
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
                                    onDoubleClick={() => handleRedirect(job.jobNo)}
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

                            {/* COL 8 — COLOR */}
                            <td style={stickyTd(8, isHovered)}>
                                <div
                                    className={`${cellPad} cursor-pointer hover:text-blue-500`}
                                    style={cancellationTextStyle}
                                >
                                    {comp?.color || "-"}
                                </div>
                            </td>

                            {/* COL 9 — COMPOSITION (not frozen) */}
                            <td style={plainTd(isHovered)}>
                                <div className={cellPad} style={cancellationTextStyle}>
                                    {comp?.composition || "-"}
                                </div>
                            </td>

                            {/* FINISH DIA */}
                            <td style={plainTd(isHovered)}>
                                <div className={cellPad} style={cancellationTextStyle}>
                                    {currentFinishDia}
                                </div>
                            </td>

                            {/* YARN COUNT (per composition) */}
                            {renderLineCell("yarnCount", wo, comp, isHovered, cancellationTextStyle)}

                            {/* YARN LOT (per composition) */}
                            {renderLineCell("lotNo", wo, comp, isHovered, cancellationTextStyle)}

                            {/* STITCH LENGTH (per composition) */}
                            {renderLineCell("stichLength", wo, comp, isHovered, cancellationTextStyle)}

                            {/* MACHINE DIA (per composition) */}
                            {renderLineCell("machineDia", wo, comp, isHovered, cancellationTextStyle)}

                            {/* WORK ORDER QTY */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    onDoubleClick={() =>
                                        wo &&
                                        handleInlineEdit(
                                            wo.id,
                                            comp?.workOrderQty,
                                            "workOrder",
                                            "workOrderQty",
                                            comp?.id
                                        )
                                    }
                                    className={`${cellPad} cursor-pointer`}
                                    style={cancellationTextStyle}
                                >
                                    {isEdit.updatedFieldName === "workOrderQty" &&
                                        isEdit.compId === comp?.id ? (
                                        <input
                                            type="text"
                                            className="p-2 outline-none border rounded-md w-full"
                                            name="workOrderQty"
                                            value={updatedFields.currentValue}
                                            onChange={(e) => handleOnChange(e)}
                                        />
                                    ) : (
                                        comp?.workOrderQty?.toFixed(2) || "-"
                                    )}
                                </div>
                            </td>

                            {/* TOTAL YARN DELIVERY */}
                            <td style={plainTd(isHovered)}>
                                <div className={cellPad} style={cancellationTextStyle}>
                                    {totalDelivered.toFixed(2)}
                                </div>
                            </td>

                            {/* DEL SHORT & EXCESS */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    className={`${cellPad} font-bold`}
                                    style={{
                                        color: delExceeded ? "green" : "red",
                                        ...cancellationTextStyle,
                                    }}
                                >
                                    {delExceeded
                                        ? `(${Math.abs(delDiff.toFixed(2))})`
                                        : Math.abs(delDiff.toFixed(2))}
                                </div>
                            </td>

                            {/* YARN RETURN */}
                            <td style={plainTd(isHovered)}>
                                <div
                                    className={`${cellPad} text-red-600 font-extrabold`}
                                    style={cancellationTextStyle}
                                >
                                    {comp?.yarnDeliveriesWithColor?.YarnReturn?.toFixed(2) || "-"}
                                </div>
                            </td>

                            {/* GREY RECEIVED — merged per work order (sum of all compositions) */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div className={cellPad} style={workOrderTextStyle}>
                                        {wo && greyReceivedWoTotal > 0
                                            ? greyReceivedWoTotal.toFixed(2)
                                            : "-"}
                                    </div>
                                </td>
                            )}

                            {/* RCVD SHORT & EXCESS — merged per work order (sum of all compositions) */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div
                                        className={`${cellPad} font-bold`}
                                        style={{
                                            color: rcvdExceeded ? "red" : "green",
                                            ...workOrderTextStyle,
                                        }}
                                    >
                                        {!wo
                                            ? "-"
                                            : rcvdExceeded
                                                ? `(${Math.abs(rcvdDiffWoTotal).toFixed(2)})`
                                                : rcvdDiffWoTotal.toFixed(2)}
                                    </div>
                                </td>
                            )}

                            {/* UNIT PRICE (PRICE PER KG) — merged per work order, ONE price (not a sum) */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div
                                        onDoubleClick={() =>
                                            priceComp &&
                                            handleInlineEdit(
                                                priceComp.id,
                                                priceComp.unitePrice,
                                                "workOrder",
                                                "unitePrice",
                                                priceComp.id
                                            )
                                        }
                                        className={`${cellPad} cursor-pointer`}
                                        style={workOrderTextStyle}
                                    >
                                        {isEdit.updatedFieldName === "unitePrice" &&
                                            priceComp &&
                                            isEdit.rowId === priceComp.id ? (
                                            <input
                                                type="text"
                                                className="p-2 outline-none border rounded-md w-full"
                                                name="unitePrice"
                                                value={updatedFields.currentValue}
                                                onChange={(e) => handleOnChange(e)}
                                            />
                                        ) : woUnitPrice > 0 ? (
                                            woUnitPrice.toFixed(2)
                                        ) : (
                                            "-"
                                        )}
                                    </div>
                                </td>
                            )}

                            {/* PAYABLE AMOUNT — merged per work order (sum of received x price) */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={workOrderTextStyle}
                                    >
                                        {wo && payableWoTotal > 0
                                            ? payableWoTotal.toFixed(2)
                                            : "-"}
                                    </div>
                                </td>
                            )}

                            {/* PAID BILLING AMOUNT — merged per work order */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={workOrderTextStyle}
                                    >
                                        -
                                    </div>
                                </td>
                            )}

                            {/* PENDING BILLING AMOUNT — merged per work order */}
                            {isFirstOfWo && (
                                <td style={plainTd(isHovered)} rowSpan={woRowSpan}>
                                    <div
                                        className={`${cellPad} text-red-600 font-extrabold`}
                                        style={workOrderTextStyle}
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

                    {/* COMPOSITION — non-frozen column placeholder */}
                    <td style={getFooterCellStyle(FROZEN_COUNT)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* FINISH DIA */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 1)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* YARN COUNT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 2)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* YARN LOT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 3)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* STITCH LENGTH */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 4)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* MACHINE DIA */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 5)}>
                        <div className={`${cellPad} text-white`}>-</div>
                    </td>

                    {/* WORK ORDER QTY */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 6)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.workOrderQty)}
                        </div>
                    </td>

                    {/* TOTAL YARN DELIVERY (delivered - returned, same as rows) */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 7)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.totalYarnDelivery)}
                        </div>
                    </td>

                    {/* DEL SHORT & EXCESS (includes yarn return, same as rows) */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 8)}>
                        <div
                            className={`${cellPad} font-bold text-white`}
                            style={{ color: "white" }}
                        >
                            {Number(totals.delShortExcess.toFixed(2)) > 0
                                ? `(${formatNumber(Math.abs(totals.delShortExcess))})`
                                : formatNumber(Math.abs(totals.delShortExcess))}
                        </div>
                    </td>

                    {/* YARN RETURN */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 9)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.yarnReturn)}
                        </div>
                    </td>

                    {/* GREY RECEIVED */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 10)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.GreyFabricReceived)}
                        </div>
                    </td>

                    {/* RCVD SHORT & EXCESS */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 11)}>
                        <div
                            className={`${cellPad} font-bold text-white`}
                            style={{ color: "white" }}
                        >
                            {Number(totals.rcvdShortExcess.toFixed(2)) < 0
                                ? `(${formatNumber(Math.abs(totals.rcvdShortExcess))})`
                                : formatNumber(Math.abs(totals.rcvdShortExcess))}
                        </div>
                    </td>

                    {/* UNIT PRICE */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 12)}>
                        <div className={`${cellPad} text-white`} />
                    </td>

                    {/* PAYABLE AMOUNT */}
                    <td style={getFooterCellStyle(FROZEN_COUNT + 13)}>
                        <div className={`${cellPad} text-white`}>
                            {formatNumber(totals.payableAmount)}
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

            {/* WORK ORDER PREVIEW MODAL (renders through its own portal to document.body) */}
            {previewTarget && (
                <WorkOrderPreviewModal
                    data={previewTarget}
                    orderType="knittingOrder"
                    revisionCount={
                        getRevisionCount ? getRevisionCount(previewTarget.wo) : 0
                    }
                    onClose={closePreview}
                />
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

export default KnittingOrder;