import { useEffect, useState, useMemo, useCallback, useRef, useLayoutEffect } from "react";
import {
  Loader2,
  Save,
  X,
  Plus,
  Copy,
  Sparkles,
  Package,
  FileText,
  ClipboardList,
  Factory,
  Layers,
  RefreshCw,
  ToggleLeft,
  ToggleRight,
  Building2,
  Building,
  Search,
  CheckCircle2,
  AlertCircle,
  Pin,
  PinOff,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import DashboardLayout from "../../components/DashboardLayout";
import Input from "../../components/InputText/Input";
import Toast from "../../components/tost/Tost";
import { useNavigate, useParams } from "react-router-dom";
import useAxiosPrivate from "../../hooks/UseAxiosPrivate";

// ---------------------------------------------------------
// Helpers
// ---------------------------------------------------------
const toNum = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};
const str = (value) => String(value ?? "").trim();
const toList = (value) => (Array.isArray(value) ? value : []);
// Keeps only digits and a single decimal point
const sanitizeDecimal = (value) =>
  String(value ?? "")
    .replace(/[^\d.]/g, "")
    .replace(/(\..*)\./g, "$1");
// Yarn composition from the backend: the "NULL" default of the column is blank
const cleanComposition = (value) => {
  const text = str(value);
  return text.toLowerCase() === "null" ? "" : text;
};
const formatKg = (value) =>
  toNum(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const formatMoney = (value) =>
  toNum(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
// Fields in a yarn color row that must be numeric
const NUMERIC_YARN_FIELDS = new Set(["qty", "price"]);
// Fields in a work order line that must be numeric
const NUMERIC_LOT_FIELDS = new Set(["workOrderQty"]);
// Composition-level fields (shared by all lines) that must be numeric
const NUMERIC_ROW_FIELDS = new Set(["unitPrice", "shadePercent"]);
// Fields driven by the PI / Lot / Count inventory
const INVENTORY_FIELDS = new Set(["lotNo", "yarnCount", "piNo"]);
// ---------------------------------------------------------
// Default lot / count / PI (ALL order types)
// ---------------------------------------------------------
const DEFAULT_LOT = "DEFAULT LOT";
const DEFAULT_COUNT = "DEFAULT COUNT";
const DEFAULT_PI = "DEFAULT PI";
const isDefaultItem = (item) =>
  item?.lotNo === DEFAULT_LOT || item?.yarnCount === DEFAULT_COUNT;
// PI No that is sent to the backend for one line / color
const getPiForPayload = (item) =>
  isDefaultItem(item) ? DEFAULT_PI : String(item?.piNo ?? "").trim();
// Yarn composition that is sent to the backend for one line / color
const getCompositionForPayload = (item) =>
  isDefaultItem(item) ? "" : str(item?.yarnComposition);
// Stable ids so React keys stay correct when yarn colors are removed
// `prefilled` = the line was filled automatically from the composition's base work order
let yarnColorCounter = 0;
const defaultYarnColor = (init = {}) => ({
  uid: ++yarnColorCounter,
  color: "",
  qty: "",
  price: "",
  lotNo: "",
  yarnCount: "",
  yarnComposition: "",
  piNo: "",
  prefilled: false,
  ...init,
});
// Stable ids so React keys stay correct when work order lines are removed.
let lotCounter = 0;
const defaultLot = (init = {}) => ({
  uid: ++lotCounter,
  workOrderQty: "",
  lotNo: "",
  ydBatch: "",
  yarnCount: "",
  yarnComposition: "",
  piNo: "",
  prefilled: false,
  ...init,
});
const getFactoryName = (factory) => {
  if (typeof factory === "string") return factory;
  return (
    factory?.factoryName ||
    factory?.name ||
    factory?.factory ||
    ""
  );
};
// ---------------------------------------------------------
// Yarn inventory helpers (one entry = PI + Lot No + Yarn Count, with its yarn composition)
// ---------------------------------------------------------
const uniqSorted = (values) => [...new Set(values)].sort();
const inventoryKey = (piNo, lotNo, yarnCount, scope = "") =>
  JSON.stringify([scope, piNo, lotNo, yarnCount]);
// 
const getAllLots = (inventory) => [
  ...new Set([
    ...uniqSorted(inventory.filter((e) => e.base).map((e) => e.lotNo)),
    ...uniqSorted(inventory.map((e) => e.lotNo)),
  ]),
];
const getAllCounts = (inventory) =>
  uniqSorted(inventory.map((entry) => entry.yarnCount));
const getAllPis = (inventory) =>
  uniqSorted(inventory.map((entry) => entry.piNo));
const getCountsForLot = (inventory, lotNo) =>
  uniqSorted(
    inventory
      .filter((entry) => entry.lotNo === lotNo)
      .map((entry) => entry.yarnCount)
  );
const getPisForPair = (inventory, lotNo, yarnCount) =>
  inventory
    .filter(
      (entry) => entry.lotNo === lotNo && entry.yarnCount === yarnCount
    )
    .sort((a, b) => a.piNo.localeCompare(b.piNo));
const getAvailableQty = (inventory, piNo, lotNo, yarnCount) =>
  inventory.find(
    (entry) =>
      entry.piNo === piNo &&
      entry.lotNo === lotNo &&
      entry.yarnCount === yarnCount
  )?.totalQuantity ?? 0;
const hasInventoryEntry = (inventory, piNo, lotNo, yarnCount) =>
  inventory.some(
    (entry) =>
      entry.piNo === piNo &&
      entry.lotNo === lotNo &&
      entry.yarnCount === yarnCount
  );
// The yarn compositions that fit what is already chosen.
const getCompositionOptions = (
  inventory,
  { lotNo = "", yarnCount = "", piNo = "" } = {}
) =>
  uniqSorted(
    inventory
      .filter(
        (entry) =>
          (!lotNo || entry.lotNo === lotNo) &&
          (!yarnCount || entry.yarnCount === yarnCount) &&
          (!piNo || entry.piNo === piNo)
      )
      .map((entry) => entry.yarnComposition)
      .filter(Boolean)
  );
// QTY FILTER: only stock entries whose available qty covers the typed qty
// const filterInventoryByQty = (inventory, qty) => {
//   const need = toNum(qty);
//   if (!(need > 0)) return inventory;
//   return inventory.filter((entry) => toNum(entry.totalQuantity) >= need);
// };
const filterInventoryByQty = (inventory, qty) => {
  const need = toNum(qty);
  if (!(need > 0)) return inventory;
  return inventory.filter(
    (entry) => entry.base || toNum(entry.totalQuantity) >= need
  );
};
const pickPiForPair = (inventory, lotNo, yarnCount, currentPi) => {
  if (!lotNo || !yarnCount) return "";
  const pis = getPisForPair(inventory, lotNo, yarnCount).map(
    (entry) => entry.piNo
  );
  if (pis.length === 0) return currentPi;
  if (pis.includes(currentPi)) return currentPi;
  return pis.length === 1 ? pis[0] : "";
};
const pickCompositionForLine = (inventory, item) => {
  const current = item.yarnComposition ?? "";
  if (!item.lotNo || !item.yarnCount) return current;
  const options = getCompositionOptions(inventory, item);
  if (options.length === 0) return current;
  if (options.includes(current)) return current;
  return options.length === 1 ? options[0] : "";
};
// Applies a Lot / Count / PI change to a line or yarn color.
const applyInventoryChange = (item, field, value, inventory = []) => {
  if (
    (field === "lotNo" && value === DEFAULT_LOT) ||
    (field === "yarnCount" && value === DEFAULT_COUNT)
  ) {
    return {
      ...item,
      lotNo: DEFAULT_LOT,
      yarnCount: DEFAULT_COUNT,
      yarnComposition: "",
      piNo: DEFAULT_PI,
    };
  }
  const next = { ...item, [field]: value };
  if (isDefaultItem(item)) {
    if (field !== "lotNo" && next.lotNo === DEFAULT_LOT) next.lotNo = "";
    if (field !== "yarnCount" && next.yarnCount === DEFAULT_COUNT) next.yarnCount = "";
    if (field !== "piNo" && next.piNo === DEFAULT_PI) next.piNo = "";
  }
  if (field === "lotNo" && value) {
    const counts = getCountsForLot(inventory, value);
    if (counts.length > 0) {
      const yarnCount = counts.includes(next.yarnCount)
        ? next.yarnCount
        : counts.length === 1
          ? counts[0]
          : "";
      next.yarnCount = yarnCount;
      next.piNo = pickPiForPair(inventory, value, yarnCount, next.piNo);
    }
  }
  if (
    field === "yarnCount" &&
    value &&
    next.lotNo &&
    next.lotNo !== DEFAULT_LOT
  ) {
    next.piNo = pickPiForPair(inventory, next.lotNo, value, next.piNo);
  }
  if (field === "lotNo" || field === "yarnCount" || field === "piNo") {
    next.yarnComposition = pickCompositionForLine(inventory, next);
  }
  return next;
};
// ---------------------------------------------------------
// Yarn dyeing (Y/D) lot helpers (knitting orders)
// ---------------------------------------------------------
const getYdCounts = (ydLots, ydBatch) =>
  uniqSorted(
    ydLots
      .filter((entry) => entry.ydBatch === ydBatch)
      .map((entry) => entry.yarnCount)
      .filter(Boolean)
  );
const getYdCompositions = (ydLots, ydBatch, yarnCount = "") =>
  uniqSorted(
    ydLots
      .filter(
        (entry) =>
          entry.ydBatch === ydBatch &&
          (!yarnCount || entry.yarnCount === yarnCount)
      )
      .flatMap((entry) => entry.yarnCompositions ?? [])
      .filter(Boolean)
  );
// Available quantity belongs to the Finish Received batch itself.
const getYdAvailableQty = (ydLots, ydBatch) =>
  ydLots
    .filter((entry) => entry.ydBatch === ydBatch)
    .reduce((max, entry) => Math.max(max, toNum(entry.availableQuantity)), 0);
const compositionRequired = (item, inventory, ydLots = []) => {
  if (isDefaultItem(item)) return false;
  const ydHasComposition = str(item.ydBatch)
    ? getYdCompositions(ydLots, item.ydBatch, item.yarnCount).length > 0
    : false;
  const lotHasComposition = str(item.lotNo) && item.lotNo !== DEFAULT_LOT
    ? getCompositionOptions(inventory, item).length > 0
    : false;
  return ydHasComposition || lotHasComposition;
};
const hasValue = (value) =>
  value !== "" && value !== null && value !== undefined;
// ---------------------------------------------------------
// PER COMPOSITION stock helpers
// ---------------------------------------------------------
const normalizeStock = (list) =>
  toList(list)
    .map((item) => ({
      piNo: str(item?.piNo),
      lotNo: str(item?.lotNo),
      yarnCount: str(item?.yarnCount),
      yarnComposition: cleanComposition(item?.yarnComposition),
      totalQuantity: toNum(item?.totalQuantity),
    }))
    .filter(
      (item) =>
        item.piNo &&
        item.lotNo &&
        item.yarnCount &&
        item.totalQuantity > 0
    )
    .filter(
      (item) =>
        item.lotNo !== DEFAULT_LOT &&
        item.yarnCount !== DEFAULT_COUNT &&
        item.piNo !== DEFAULT_PI
    );
const rowKey = (row) => Number(row?.styleRequirementRowId ?? row?.id);
const isRowRestricted = (row, byRow) => rowKey(row) in byRow;
const getRowInventory = (row, full, byRow) => byRow[rowKey(row)] ?? full;
const getRowScope = (row, byRow) =>
  isRowRestricted(row, byRow) ? `row:${rowKey(row)}` : "stock";
// Yarn requirement for one composition.
const calcRequireQty = (row, styleLoss) => {
  const loss = hasValue(styleLoss)
    ? toNum(styleLoss)
    : toNum(row.processLoss);
  return (
    toNum(row.finishRequiredQty) * (1 + loss / 100) +
    toNum(row.additional)
  );
};
const sumLotQty = (row) =>
  (row.lots || []).reduce((sum, lot) => sum + toNum(lot.workOrderQty), 0);
const sumLotAmount = (row) => sumLotQty(row) * toNum(row.unitPrice);
const ORDER_TYPE_RULES = {
  knittingOrder: {
    lotNo: true,
    yarnCount: true,
    stichLength: true,
    machineDia: true,
  },
  aopOrder: {
    compact: true,
    lotNo: true,
    yarnCount: true,
    stichLength: true,
    machineDia: false,
  },
  dyeingOrder: {
    compact: true,
    lotNo: true,
    yarnCount: true,
    stichLength: true,
    machineDia: false,
  },
  yarnDyeingOrder: {
    lotNo: false,
    yarnCount: false,
    stichLength: false,
    machineDia: false,
  },
};
const ORDER_TYPE_OPTIONS = [
  { value: "knittingOrder", label: "Knitting", dot: "bg-indigo-500" },
  { value: "aopOrder", label: "AOP", dot: "bg-fuchsia-500" },
  { value: "dyeingOrder", label: "Dyeing", dot: "bg-sky-500" },
  { value: "yarnDyeingOrder", label: "Yarn dyeing", dot: "bg-amber-500" },
];
const getOrderTypeLabel = (value) =>
  ORDER_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? "";
const MONTH_OPTIONS = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];
// Yesterday as YYYY-MM-DD in the user's LOCAL time
const getYesterdayISO = () => {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const getRules = (orderType) =>
  ORDER_TYPE_RULES[orderType] || {};
// ---------------------------------------------------------
// AOP / Dyeing lot helpers
// ---------------------------------------------------------
const getAllCompactLots = (inventory) => getAllLots(inventory);
const getAllCompactCounts = (inventory) => getAllCounts(inventory);
const getCompactCountOptions = (inventory, lotNo) => {
  if (lotNo) {
    const counts = getCountsForLot(inventory, lotNo);
    if (counts.length > 0) return counts;
  }
  return getAllCompactCounts(inventory);
};
const getCompactPiOptions = (inventory, lotNo, yarnCount) => {
  if (lotNo && yarnCount) {
    const pairEntries = getPisForPair(inventory, lotNo, yarnCount);
    if (pairEntries.length > 0) {
      return pairEntries.map((entry) => ({
        piNo: entry.piNo,
        totalQuantity: entry.totalQuantity,
      }));
    }
  }
  return getAllPis(inventory)
    .map((piNo) => ({ piNo, totalQuantity: null }))
    .sort((a, b) => a.piNo.localeCompare(b.piNo));
};
// ---------------------------------------------------------
// DEFAULT LOT / DEFAULT COUNT / DEFAULT PI sync (ALL order types)
// ---------------------------------------------------------
const clearDefaultLotValues = (rows) => {
  const fix = (item) => {
    if (!isDefaultItem(item) && item.piNo !== DEFAULT_PI) return item;
    return {
      ...item,
      lotNo: item.lotNo === DEFAULT_LOT ? "" : item.lotNo,
      yarnCount: item.yarnCount === DEFAULT_COUNT ? "" : item.yarnCount,
      piNo: item.piNo === DEFAULT_PI ? "" : item.piNo,
    };
  };
  return rows.map((row) => ({
    ...row,
    lots: row.lots ? row.lots.map(fix) : row.lots,
    yarnColors: row.yarnColors ? row.yarnColors.map(fix) : row.yarnColors,
  }));
};
const fillDefaultLotValues = (rows, orderType) => {
  const fill = (item) => {
    if (item.ydBatch) return item;
    const lotNo = item.lotNo || DEFAULT_LOT;
    const yarnCount = item.yarnCount || DEFAULT_COUNT;
    const usesDefault = lotNo === DEFAULT_LOT || yarnCount === DEFAULT_COUNT;
    return {
      ...item,
      lotNo,
      yarnCount,
      yarnComposition: usesDefault ? "" : item.yarnComposition,
      piNo: usesDefault ? DEFAULT_PI : item.piNo,
    };
  };
  return rows.map((row) =>
    orderType === "yarnDyeingOrder"
      ? { ...row, yarnColors: (row.yarnColors ?? []).map(fill) }
      : { ...row, lots: (row.lots ?? []).map(fill) }
  );
};
const syncDefaultLots = (rows, orderType, noLotsForRow) => {
  if (!orderType) return rows;
  const compact = Boolean(getRules(orderType).compact);
  return rows.map((row) => {
    const useDefault =
      !compact && (orderType === "knittingOrder" || noLotsForRow(row));
    const [fixed] = useDefault
      ? fillDefaultLotValues([row], orderType)
      : clearDefaultLotValues([row]);
    return fixed;
  });
};
// ---------------------------------------------------------
// PREFILL from each composition's BASE work order
// ---------------------------------------------------------
const EMPTY_PREFILL = { key: "", version: 0, sourceOrderType: null, rows: [] };
const EMPTY_LOT_SOURCE = { key: "", baseOrderType: null };
const isBlankLine = (item, isYD) =>
  !hasValue(isYD ? item.qty : item.workOrderQty) &&
  !str(item.color) &&
  !hasValue(item.price) &&
  !str(item.ydBatch) &&
  !str(item.yarnComposition) &&
  (!str(item.lotNo) || item.lotNo === DEFAULT_LOT) &&
  (!str(item.yarnCount) || item.yarnCount === DEFAULT_COUNT) &&
  (!str(item.piNo) || item.piNo === DEFAULT_PI);
const canPrefillLines = (items, isYD) =>
  items.every((item) => item.prefilled || isBlankLine(item, isYD));
const qtyText = (qty) =>
  toNum(qty) > 0 ? String(Number(toNum(qty).toFixed(3))) : "";
const piForLine = (line) =>
  isDefaultItem(line) ? DEFAULT_PI : str(line.piNo);
const compositionForLine = (line) =>
  isDefaultItem(line) ? "" : cleanComposition(line.yarnComposition);
const applyPrefillToRows = (rows, prefill, orderType) => {
  if (!Array.isArray(prefill?.rows) || prefill.rows.length === 0) {
    return rows;
  }
  const byRow = new Map(
    prefill.rows.map((item) => [Number(item.styleRequirementRowId), item])
  );
  const isYD = orderType === "yarnDyeingOrder";
  const isKnitting = orderType === "knittingOrder";
  const isCompact = Boolean(getRules(orderType).compact);
  return rows.map((row) => {
    const source = byRow.get(Number(row.styleRequirementRowId ?? row.id));
    const sourceLines = source?.lines ?? [];
    if (sourceLines.length === 0) return row;
    const sourceType = source?.sourceOrderType ?? prefill.sourceOrderType;
    if (!sourceType) return row;
    const fromYd = sourceType === "yarnDyeingOrder";
    const current = (isYD ? row.yarnColors : row.lots) ?? [];
    if (!canPrefillLines(current, isYD)) return row;
    // Knitting: yarn dyeing lot -> Y/D Batch, merged by lot + count
    // if (isKnitting) {
    //   const merged = new Map();
    //   sourceLines.forEach((line) => {
    //     const key = JSON.stringify([
    //       str(line.lotNo).toLowerCase(),
    //       str(line.yarnCount).toLowerCase(),
    //     ]);
    //     const entry = merged.get(key) ?? { ...line, qty: 0 };
    //     entry.qty += toNum(line.qty);
    //     if (!entry.yarnComposition && line.yarnComposition) {
    //       entry.yarnComposition = line.yarnComposition;
    //     }
    //     merged.set(key, entry);
    //   });
    //   const lots = [...merged.values()].map((line) =>

    //      fromYd && !isDefaultItem(line)
    //       ? defaultLot({
    //         ydBatch: str(line.lotNo),
    //         lotNo: str(line.lotNo),
    //         piNo: str(line.piNo),
    //         yarnCount: str(line.yarnCount),
    //       })
        
    //     // fromYd
    //     //   ? defaultLot({
    //     //     ydBatch: str(line.lotNo),
    //     //     yarnCount: str(line.yarnCount),
    //     //     yarnComposition: compositionForLine(line),
    //     //     workOrderQty: qtyText(line.qty),
    //     //     prefilled: true,
    //     //   })
    //       : defaultLot({
    //         lotNo: str(line.lotNo),
    //         yarnCount: str(line.yarnCount),
    //         yarnComposition: compositionForLine(line),
    //         piNo: piForLine(line),
    //         workOrderQty: qtyText(line.qty),
    //         prefilled: true,
    //       })
    //   );
    //   return lots.length ? { ...row, lots } : row;
    // }
        // Knitting: yarn dyeing lot -> Y/D Batch, merged by lot + count
    if (isKnitting) {
      const merged = new Map();
      sourceLines.forEach((line) => {
        const key = JSON.stringify([
          str(line.lotNo).toLowerCase(),
          str(line.yarnCount).toLowerCase(),
        ]);
        const entry = merged.get(key) ?? { ...line, qty: 0 };
        entry.qty += toNum(line.qty);
        if (!entry.yarnComposition && line.yarnComposition) {
          entry.yarnComposition = line.yarnComposition;
        }
        merged.set(key, entry);
      });
      const lots = [...merged.values()].map((line) =>
        fromYd && !isDefaultItem(line)
          ? defaultLot({
            ydBatch: str(line.lotNo),
            lotNo: str(line.lotNo),
            piNo: str(line.piNo),
            yarnCount: str(line.yarnCount),
            yarnComposition: compositionForLine(line),
            prefilled: true,
          })
          : defaultLot({
            lotNo: str(line.lotNo),
            yarnCount: str(line.yarnCount),
            yarnComposition: compositionForLine(line),
            piNo: piForLine(line),
            workOrderQty: qtyText(line.qty),
            prefilled: true,
          })
      );
      return lots.length ? { ...row, lots } : row;
    }
    // Yarn dyeing: one color line per source lot
    if (isYD) {
      const yarnColors = sourceLines.map((line) =>
        defaultYarnColor({
          lotNo: str(line.lotNo),
          yarnCount: str(line.yarnCount),
          yarnComposition: compositionForLine(line),
          piNo: piForLine(line),
          qty: qtyText(line.qty),
          prefilled: true,
        })
      );
      return yarnColors.length ? { ...row, yarnColors } : row;
    }
    // AOP / Dyeing: ONE set of details, real values only
    if (isCompact) {
      const line = sourceLines.find((item) => !isDefaultItem(item));
      if (!line) return row;
      return {
        ...row,
        lots: [
          defaultLot({
            lotNo: str(line.lotNo),
            yarnCount: str(line.yarnCount),
            yarnComposition: cleanComposition(line.yarnComposition),
            piNo: str(line.piNo),
            workOrderQty: qtyText(line.qty),
            prefilled: true,
          }),
        ],
      };
    }
    return row;
  });
};
const resetPrefilledLines = (rows) =>
  rows.map((row) => {
    const hasPrefilled = (list) => (list ?? []).some((item) => item.prefilled);
    if (!hasPrefilled(row.lots) && !hasPrefilled(row.yarnColors)) return row;
    const keep = (list, make) => {
      const kept = (list ?? []).filter((item) => !item.prefilled);
      return kept.length > 0 ? kept : [make()];
    };
    return {
      ...row,
      lots: keep(row.lots, defaultLot),
      yarnColors: keep(row.yarnColors, defaultYarnColor),
    };
  });
// ===== AUTO-FIT LAYOUT CONFIG (same as Summary) =====
const MIN_TABLE_HEIGHT = 300;
const BOTTOM_RESERVE = 70;
const getZoomScale = (el) => {
  const rect = el.getBoundingClientRect();
  const w = el.offsetWidth;
  if (!w || !rect.width) return 1;
  const scale = rect.width / w;
  return scale > 0.2 && scale < 5 ? scale : 1;
};
// ===== END AUTO-FIT LAYOUT CONFIG =====
const buildRowsFromStyle = (style) => {
  const initialRows = (style?.rows || []).map((row, index) => ({
    ...row,
    id: row.id || Date.now() + index,
    composition: row.composition || "",
    color: row.color || "",
    orderQty: row.orderQty || "",
    finishRequiredQty: row.finishRequiredQty || "",
    finishDia: row.finishDia || "",
    processLoss: row.processLoss || "",
    additional: row.additional || "",
    compBreakdown: row.compBreakdown || [],
    unitPrice: row.unitPrice || "",
    stichLength: "",
    machineDia: "",
    pkg: "",
    shadePercent: "",
    lots: [defaultLot()],
    yarnColors: [defaultYarnColor()],
  }));
  return initialRows.length
    ? initialRows
    : [{
      id: Date.now(),
      composition: "",
      color: "",
      orderQty: "",
      finishRequiredQty: "",
      finishDia: "",
      processLoss: "",
      additional: "",
      unitPrice: "",
      stichLength: "",
      machineDia: "",
      pkg: "",
      shadePercent: "",
      lots: [defaultLot()],
      yarnColors: [defaultYarnColor()],
    }];
};
const SectionCard = ({
  icon: Icon,
  title,
  description,
  children,
  aside,
}) => (
  <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
    <header className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600">
          <Icon size={16} />
        </span>
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-slate-800">
            {title}
          </h3>
          {description && (
            <p className="mt-0.5 text-xs text-slate-500">
              {description}
            </p>
          )}
        </div>
      </div>
      {aside}
    </header>
    <div className="p-5 sm:p-6">{children}</div>
  </section>
);
const SELECT_CLASS =
  "h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-sm text-slate-800 outline-none transition focus:border-indigo-500 focus:ring-1 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100";
const JobLotSelect = ({
  label,
  value,
  onChange,
  options,
  loading,
  placeholder,
  emptyText,
  required = true,
}) => {
  const shownOptions =
    value && !options.includes(value) ? [...options, value] : options;
  return (
    <div className="min-w-0">
      <label className="mb-1 block text-[11px] font-medium text-slate-600">
        {label} {required && <span className="text-red-500">*</span>}
      </label>
      <select
        value={value ?? ""}
        disabled={loading || shownOptions.length === 0}
        onChange={(e) => onChange(e.target.value)}
        className={SELECT_CLASS}
      >
        <option value="">
          {loading
            ? "Loading..."
            : shownOptions.length === 0
              ? emptyText
              : placeholder}
        </option>
        {shownOptions.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
};
const CompactPiField = ({ item, options, loading, usage, scope = "", onChange }) => {
  const shownOptions =
    item.piNo && !options.some((option) => option.piNo === item.piNo)
      ? [...options, { piNo: item.piNo, totalQuantity: null }]
      : options;
  const picked = shownOptions.find((option) => option.piNo === item.piNo);
  const availableQty = picked?.totalQuantity ?? null;
  const usedQty =
    item.piNo && availableQty !== null
      ? usage?.get(inventoryKey(item.piNo, item.lotNo, item.yarnCount, scope)) ?? 0
      : 0;
  const isOver = availableQty !== null && usedQty > availableQty;
  return (
    <div className="min-w-0">
      <label className="mb-1 block text-[11px] font-medium text-slate-600">
        PI No <span className="text-red-500">*</span>
      </label>
      {shownOptions.length > 0 ? (
        <select
          value={item.piNo ?? ""}
          disabled={loading}
          onChange={(e) => onChange(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">
            {loading ? "Loading..." : "Select PI No"}
          </option>
          {shownOptions.map((option) => (
            <option key={option.piNo} value={option.piNo}>
              {option.piNo}
              {option.totalQuantity !== null
                ? ` — ${option.totalQuantity.toLocaleString()} KG`
                : ""}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={item.piNo ?? ""}
          disabled={loading}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type PI No"
          autoComplete="off"
          className={SELECT_CLASS}
        />
      )}
      {availableQty !== null && (
        <p
          className={`mt-0.5 text-[10px] ${isOver ? "font-medium text-red-600" : "text-slate-500"}`}
        >
          {isOver
            ? `Over by ${formatKg(usedQty - availableQty)} KG. `
            : ""}
          {formatKg(usedQty)} of {formatKg(availableQty)} KG used
        </p>
      )}
    </div>
  );
};
// Lot No + Yarn Count + Yarn Composition + PI No selects.
// Renders grid cells, so put it directly inside a grid container.
const LotCountPiFields = ({
  item,
  onChange,
  inventory,
  loading,
  usage,
  scope = "",
  qty = "",
  noLots = false,
  showYdBatch = false,
  ydLots = [],
  ydBatchLoading = false,
}) => {
  const hasYd = showYdBatch && String(item.ydBatch ?? "").trim() !== "";
  const isDefault = isDefaultItem(item);
  // QTY FILTER: only stock that can cover the typed qty
  const needQty = toNum(qty);
  const stock = filterInventoryByQty(inventory, qty);
  const isFiltered = needQty > 0 && inventory.length > 0 && !hasYd && !isDefault;
  const nothingFits = isFiltered && stock.length === 0;
  const ydOptions = uniqSorted(ydLots.map((entry) => entry.ydBatch));
  const ydLabel = (batch) => {
    const counts = getYdCounts(ydLots, batch);
    const available = getYdAvailableQty(ydLots, batch);
    const type = ydLots.find((entry) => entry.ydBatch === batch)?.batchType;
    const prefix = type === "lot" ? "Lot" : "Batch";
    return (
      `${prefix}: ${batch}` +
      (counts.length ? ` — ${counts.join(", ")}` : "") +
      (available > 0 ? ` (${formatKg(available)} KG available)` : "")
    );
  };
  let lotOptions = getAllLots(stock);
  const ydCounts = hasYd ? getYdCounts(ydLots, item.ydBatch) : [];
  const lotCounts =
    item.lotNo && !isDefault && !hasYd
      ? getCountsForLot(stock, item.lotNo)
      : [];
  let countOptions =
    ydCounts.length > 0 && lotCounts.length > 0
      ? ydCounts.filter((count) => lotCounts.includes(count))
      : ydCounts.length > 0
        ? ydCounts
        : lotCounts.length > 0
          ? lotCounts
          : getAllCounts(stock);
  // Knitting lines without a Y/D batch can always choose the default lot
  const allowDefault = noLots || (showYdBatch && !hasYd);
  if ((allowDefault || item.lotNo === DEFAULT_LOT) && !lotOptions.includes(DEFAULT_LOT)) {
    lotOptions = [...lotOptions, DEFAULT_LOT];
  }
  if (
    (allowDefault || item.yarnCount === DEFAULT_COUNT) &&
    !countOptions.includes(DEFAULT_COUNT)
  ) {
    countOptions = [...countOptions, DEFAULT_COUNT];
  } if (item.lotNo && !lotOptions.includes(item.lotNo)) {
    lotOptions = [...lotOptions, item.lotNo];
  }
  if (item.yarnCount && !countOptions.includes(item.yarnCount)) {
    countOptions = [...countOptions, item.yarnCount];
  }
  const lotCompositionOptions = isDefault
    ? []
    : getCompositionOptions(stock, {
      lotNo: item.lotNo,
      yarnCount: item.yarnCount,
      piNo: item.piNo,
    });
  const ydCompositionOptions = hasYd
    ? getYdCompositions(ydLots, item.ydBatch, item.yarnCount)
    : [];
  const baseCompositionOptions = hasYd && item.lotNo && item.lotNo !== DEFAULT_LOT
    ? ydCompositionOptions.filter((composition) => lotCompositionOptions.includes(composition))
    : hasYd
      ? ydCompositionOptions
      : lotCompositionOptions;
  const compositionOptions =
    !isDefault &&
      item.yarnComposition &&
      !baseCompositionOptions.includes(item.yarnComposition)
      ? [...baseCompositionOptions, item.yarnComposition]
      : baseCompositionOptions;
  const compositionIsRequired = compositionRequired(item, inventory, ydLots);
  const pairInStock =
    !isDefault && item.lotNo && item.yarnCount
      ? getPisForPair(inventory, item.lotNo, item.yarnCount)
      : [];
  const pairEntries =
    pairInStock.length > 0
      ? getPisForPair(stock, item.lotNo, item.yarnCount)
      : [];
  const basePiOptions = isDefault
    ? []
    : pairInStock.length > 0
      ? pairEntries.map((entry) => ({
        piNo: entry.piNo,
        totalQuantity: entry.totalQuantity,
      }))
      : getAllPis(stock).map((piNo) => ({
        piNo,
        totalQuantity: null,
      }));
  const piOptions =
    !isDefault &&
      item.piNo &&
      !basePiOptions.some((entry) => entry.piNo === item.piNo)
      ? [...basePiOptions, { piNo: item.piNo, totalQuantity: null }]
      : basePiOptions;
  const hasFullKey = Boolean(
    item.piNo && item.lotNo && item.yarnCount && !isDefault
  );
  const hasEntry =
    hasFullKey &&
    hasInventoryEntry(inventory, item.piNo, item.lotNo, item.yarnCount);
  const noMatch = hasFullKey && !hasEntry && !loading && !hasYd;
  const availableQty = hasEntry
    ? getAvailableQty(inventory, item.piNo, item.lotNo, item.yarnCount)
    : null;
  const usedQty = hasFullKey
    ? usage?.get(inventoryKey(item.piNo, item.lotNo, item.yarnCount, scope)) ?? 0
    : 0;
  const isOver = availableQty !== null && usedQty > availableQty;
  const usedPercent =
    availableQty && availableQty > 0
      ? Math.min(100, (usedQty / availableQty) * 100)
      : 0;
  const noStock = !loading && inventory.length === 0;
  return (
    <>
      {isFiltered && !loading && (
        <div className="col-span-2 min-w-0">
          <p
            className={`flex items-center gap-1 text-[10px] font-medium ${nothingFits ? "text-red-600" : "text-indigo-600"}`}
          >
            {nothingFits ? (
              <AlertCircle size={12} className="shrink-0" />
            ) : (
              <Sparkles size={12} className="shrink-0" />
            )}
            {nothingFits
              ? `No lot has ${formatKg(needQty)} KG or more available.`
              : `Only lot, count, composition and PI with ${formatKg(needQty)} KG or more available are shown.`}
          </p>
        </div>
      )}
      <div className="min-w-0">
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          Lot No {!hasYd && <span className="text-red-500">*</span>}
        </label>
        <select
          value={item.lotNo}
          disabled={loading || (noStock && !noLots && !hasYd)}
          onChange={(e) => onChange("lotNo", e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">
            {loading ? "Loading..." : "Select lot"}
          </option>
          {lotOptions.map((lotNo) => (
            <option key={lotNo} value={lotNo}>
              {lotNo}
            </option>
          ))}
        </select>
      </div>
      {showYdBatch && (
        <div className="min-w-0">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">
            Y/D Batch <span className="text-slate-400">(Optional)</span>
          </label>
          <select
            value={item.ydBatch ?? ""}
            disabled={
              ydBatchLoading ||
              (ydOptions.length === 0 && !item.ydBatch)
            }
            onChange={(e) => onChange("ydBatch", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">
              {ydBatchLoading
                ? "Loading..."
                : ydOptions.length === 0
                  ? "N/A"
                  : "Select Y/D batch"}
            </option>
            {ydOptions.map((batch) => (
              <option key={batch} value={batch}>
                {ydLabel(batch)}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className={showYdBatch ? "col-span-2 min-w-0" : "min-w-0"}>
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          Yarn Count <span className="text-red-500">*</span>
        </label>
        <select
          value={item.yarnCount}
          disabled={loading || (noStock && !hasYd && !noLots)}
          onChange={(e) => onChange("yarnCount", e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">
            {loading ? "Loading..." : "Select count"}
          </option>
          {countOptions.map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </div>
      <div className="col-span-2 min-w-0">
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          Yarn Composition{" "}
          {compositionIsRequired && <span className="text-red-500">*</span>}
        </label>
        {isDefault ? (
          <input
            type="text"
            value=""
            placeholder="Not needed for default lot"
            disabled
            readOnly
            className={SELECT_CLASS}
          />
        ) : (
          <select
            value={item.yarnComposition ?? ""}
            disabled={loading || compositionOptions.length === 0}
            onChange={(e) => onChange("yarnComposition", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">
              {loading
                ? "Loading..."
                : compositionOptions.length === 0
                  ? isFiltered
                    ? "N/A"
                    : "No composition found"
                  : "Select composition"}
            </option>
            {compositionOptions.map((composition) => (
              <option key={composition} value={composition}>
                {composition}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="col-span-2 min-w-0">
        <label className="mb-1 block text-[11px] font-medium text-slate-600">
          PI No {!hasYd && <span className="text-red-500">*</span>}
        </label>
        {isDefault ? (
          <input
            type="text"
            value={DEFAULT_PI}
            disabled
            readOnly
            className={SELECT_CLASS}
          />
        ) : (
          <select
            value={item.piNo}
            disabled={loading || hasYd || piOptions.length === 0}
            onChange={(e) => onChange("piNo", e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">
              {hasYd
                ? "Not needed for Y/D batch"
                : piOptions.length === 0 && isFiltered
                  ? "N/A"
                  : "Select PI No"}
            </option>
            {piOptions.map((entry) => (
              <option key={entry.piNo} value={entry.piNo}>
                {entry.piNo}
                {entry.totalQuantity !== null
                  ? ` — ${entry.totalQuantity.toLocaleString()} KG`
                  : ""}
              </option>
            ))}
          </select>
        )}
        {noMatch && (
          <p className="mt-1 text-[10px] font-medium text-amber-600">
            This PI has no available qty for the selected Lot + Count.
          </p>
        )}
        {availableQty !== null && (
          <div className="mt-1.5">
            <div className="h-1 overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${isOver ? "bg-red-500" : usedPercent > 85 ? "bg-amber-500" : "bg-emerald-500"}`}
                style={{ width: `${usedPercent}%` }}
              />
            </div>
            <p
              className={`mt-0.5 text-[10px] ${isOver ? "font-medium text-red-600" : "text-slate-500"}`}
            >
              {isOver
                ? `Over by ${formatKg(usedQty - availableQty)} KG. `
                : ""}
              {formatKg(usedQty)} of {formatKg(availableQty)} KG used
            </p>
          </div>
        )}
      </div>
    </>
  );
};
// ---------------------------------------------------------
// One line card (used for work order lines AND yarn colors)
// ---------------------------------------------------------
const CARD_ACCENTS = [
  "border-l-emerald-500",
  "border-l-amber-500",
  "border-l-sky-500",
  "border-l-rose-500",
  "border-l-violet-500",
  "border-l-teal-500",
];
const BADGE_ACCENTS = [
  "bg-emerald-50 text-emerald-700",
  "bg-amber-50 text-amber-700",
  "bg-sky-50 text-sky-700",
  "bg-rose-50 text-rose-700",
  "bg-violet-50 text-violet-700",
  "bg-teal-50 text-teal-700",
];
const IconButton = ({ title, onClick, disabled, danger, children }) => (
  <button
    type="button"
    title={title}
    aria-label={title}
    onClick={onClick}
    disabled={disabled}
    className={`flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:cursor-not-allowed disabled:opacity-50 ${danger
      ? "hover:border-red-200 hover:bg-red-50 hover:text-red-600"
      : "hover:border-slate-300 hover:bg-slate-100 hover:text-slate-800"
      }`}
  >
    {children}
  </button>
);
const LineCard = ({
  position,
  label,
  isMain,
  isPrefilled,
  canRemove,
  onDuplicate,
  onRemove,
  amount,
  children,
}) => {
  const accentIndex = Math.max(0, position - 1) % CARD_ACCENTS.length;
  return (
    <div
      className={`flex flex-col rounded-lg border bg-white transition hover:shadow-md ${isMain
        ? "border-indigo-200 bg-gradient-to-b from-indigo-50/70 to-white shadow-sm ring-1 ring-indigo-100"
        : `border-slate-200 border-l-4 ${CARD_ACCENTS[accentIndex]}`
        }`}
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-md px-1 text-[10px] font-bold ${isMain
              ? "bg-indigo-600 text-white"
              : BADGE_ACCENTS[accentIndex]
              }`}
          >
            {position}
          </span>
          <span className="text-[11px] font-semibold text-slate-700">
            {isMain ? `${label} (main)` : label}
          </span>
          {isPrefilled && (
            <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-700">
              <Sparkles size={8} />
              Auto
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <IconButton
            title="Duplicate with same lot, count, composition and PI"
            onClick={onDuplicate}
          >
            <Copy size={11} />
          </IconButton>
          {canRemove && (
            <IconButton title="Remove" onClick={onRemove} danger>
              <X size={12} />
            </IconButton>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 px-3 pb-2.5 pt-2.5">
        {children}
      </div>
      <div className="mt-auto flex items-center justify-between rounded-b-lg border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[10px] text-slate-500">
        <span>Line amount</span>
        <span className="font-semibold tabular-nums text-slate-800">
          {formatMoney(amount)} BDT
        </span>
      </div>
    </div>
  );
};
// ---------------------------------------------------------
// Lines board: main line on the left, extra lines in a swipeable rail
// ---------------------------------------------------------
const LinesBoard = ({
  items,
  isYarnDyeing,
  unitPrice,
  inventory,
  loading,
  usage,
  scope = "",
  noLots = false,
  restrictedNote = "",
  showYdBatch = false,
  ydLots = [],
  ydBatchLoading = false,
  onAdd,
  onChange,
  onRemove,
  onDuplicate,
}) => {
  const railRef = useRef(null);
  const previousLength = useRef(items.length);
  useEffect(() => {
    if (items.length > previousLength.current && railRef.current) {
      railRef.current.scrollTo({
        left: railRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
    previousLength.current = items.length;
  }, [items.length]);
  const label = isYarnDyeing ? "Color" : "Line";
  const canRemove = items.length > 1;
  const getQty = (item) =>
    isYarnDyeing ? toNum(item.qty) : toNum(item.workOrderQty);
  const getAmount = (item) =>
    isYarnDyeing
      ? toNum(item.qty) * toNum(item.price)
      : toNum(item.workOrderQty) * toNum(unitPrice);
  const totalQty = items.reduce((sum, item) => sum + getQty(item), 0);
  const totalAmount = items.reduce((sum, item) => sum + getAmount(item), 0);
  const renderFields = (item, itemIndex) => (
    <>
      {isYarnDyeing && (
        <div className="col-span-2">
          <Input
            label="Booking Color"
            placeholder="Yarn booking color"
            value={item.color}
            onChange={(e) =>
              onChange(itemIndex, "color", e.target.value)
            }
            required
            isShowOutLabel
          />
        </div>
      )}
      <div className={isYarnDyeing ? "" : "col-span-2"}>
        <Input
          label={isYarnDyeing ? "Qty (KG)" : "Work Order Qty (KG)"}
          placeholder="Qty"
          value={isYarnDyeing ? item.qty : item.workOrderQty}
          onChange={(e) =>
            onChange(
              itemIndex,
              isYarnDyeing ? "qty" : "workOrderQty",
              e.target.value
            )
          }
          required
          isShowOutLabel
        />
      </div>
      {isYarnDyeing && (
        <div>
          <Input
            label="Price Per Kg"
            placeholder="Unit Price"
            value={item.price}
            onChange={(e) =>
              onChange(itemIndex, "price", e.target.value)
            }
            required
            isShowOutLabel
          />
        </div>
      )}
      <LotCountPiFields
        item={item}
        inventory={inventory}
        loading={loading}
        usage={usage}
        scope={scope}
        qty={isYarnDyeing ? item.qty : item.workOrderQty}
        noLots={noLots}
        showYdBatch={showYdBatch}
        ydLots={ydLots}
        ydBatchLoading={ydBatchLoading}
        onChange={(field, value) => onChange(itemIndex, field, value)}
      />
    </>
  );
  const [mainItem, ...extraItems] = items;
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="text-sm font-semibold text-slate-800">
            {isYarnDyeing
              ? "Yarn colors, lots and quantities"
              : "Lots, yarn counts and quantities"}
          </h5>
          {restrictedNote && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-indigo-600">
              <Sparkles size={10} className="shrink-0" />
              {restrictedNote}
            </p>
          )}
          {noLots && (
            <p className="mt-1 flex items-center gap-1 text-[10px] font-medium text-amber-600">
              <AlertCircle size={10} className="shrink-0" />
              No lot or yarn count found. Using defaults.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600">
            {items.length} {items.length === 1 ? label.toLowerCase() : `${label.toLowerCase()}s`}
          </span>
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 active:scale-[0.98]"
          >
            <Plus size={12} />
            Add {label.toLowerCase()}
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
        <div className="w-full shrink-0 lg:w-[280px]">
          <LineCard
            position={1}
            label={label}
            isMain
            isPrefilled={Boolean(mainItem.prefilled)}
            canRemove={canRemove}
            onDuplicate={() => onDuplicate(0)}
            onRemove={() => onRemove(0)}
            amount={getAmount(mainItem)}
          >
            {renderFields(mainItem, 0)}
          </LineCard>
        </div>
        <div
          ref={railRef}
          className="flex min-w-0 flex-1 snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1.5 [scrollbar-width:thin]"
        >
          {extraItems.map((item, extraIndex) => {
            const itemIndex = extraIndex + 1;
            return (
              <div
                key={item.uid ?? itemIndex}
                className="w-[260px] shrink-0 snap-start"
              >
                <LineCard
                  position={itemIndex + 1}
                  label={label}
                  isPrefilled={Boolean(item.prefilled)}
                  canRemove={canRemove}
                  onDuplicate={() => onDuplicate(itemIndex)}
                  onRemove={() => onRemove(itemIndex)}
                  amount={getAmount(item)}
                >
                  {renderFields(item, itemIndex)}
                </LineCard>
              </div>
            );
          })}
          <button
            type="button"
            onClick={onAdd}
            className={`group flex min-h-[180px] snap-start flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white/60 px-3 text-center transition hover:border-indigo-400 hover:bg-indigo-50/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${extraItems.length === 0 ? "flex-1" : "w-[180px] shrink-0"
              }`}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 transition group-hover:bg-indigo-600 group-hover:text-white">
              <Plus size={16} />
            </span>
            <span className="text-xs font-semibold text-slate-700">
              Add another {label.toLowerCase()}
            </span>
          </button>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
        <span>
          Total:{" "}
          <span className="font-semibold tabular-nums text-slate-800">
            {formatKg(totalQty)} KG
          </span>
        </span>
        <span>
          Amount:{" "}
          <span className="font-semibold tabular-nums text-slate-800">
            {formatMoney(totalAmount)} BDT
          </span>
        </span>
      </div>
    </div>
  );
};
const NewOrder = () => {
  // The URL is the single source of truth for the active Job No.
  const { jobNumber } = useParams();
  const navigate = useNavigate();
  const axiosPrivate = useAxiosPrivate();
  // Toast
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState("success");
  const [toastId, setToastId] = useState(0);
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [styleData, setStyleData] = useState(null);
  const [rows, setRows] = useState([]);
  const [orderType, setOrderType] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  // Job search states
  const [searchJobNo, setSearchJobNo] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearchingJobs, setIsSearchingJobs] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  // Factory states
  const [factoryData, setFactoryData] = useState([]);
  const [factories, setFactories] = useState([]);
  const [isFactoryDataLoading, setFactoryLoading] = useState(false);
  const [isFactoriesLoading, setIsFactoriesLoading] = useState(false);
  const [autoRedirect, setAutoRedirect] = useState(true);
  // Right-side summary panel
  const [isSummaryPinned, setIsSummaryPinned] = useState(true);
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const handleToggleSummaryPin = () => {
    setIsSummaryPinned((prev) => !prev);
    setIsSummaryOpen(false);
  };
  useEffect(() => {
    if (!isSummaryOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setIsSummaryOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isSummaryOpen]);
  // Lots data (see backend /api/lots-work-orders/:orderType)
  const [lotsAndCounts, setLotsAndCounts] = useState([]);
  const [baseStockByRow, setBaseStockByRow] = useState({});
  const [baseTypeByRow, setBaseTypeByRow] = useState({});
  const [ydLots, setYdLots] = useState([]);
  const [jobLots, setJobLots] = useState([]);
  const [prefill, setPrefill] = useState(EMPTY_PREFILL);
  const [lotSource, setLotSource] = useState(EMPTY_LOT_SOURCE);
  const [isLotsAndCountsLoading, setIsLotsAndCountsLoading] = useState(false);
  const [lotQtyAlert, setLotQtyAlert] = useState("");
  // Refs
  const redirectTimerRef = useRef(null);
  const submitLockRef = useRef(false);
  const searchBoxRef = useRef(null);
  const prefillVersionRef = useRef(0);
  const appliedPrefillVersionRef = useRef(0);
  // ===== AUTO-FIT (screen size) REFS + STATE =====
  const topRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const viewportProbeRef = useRef(null);
  const [fit, setFit] = useState({ height: 560, width: 1400 });
  const [formData, setFormData] = useState({
    workOrderPlaceDate: getYesterdayISO(),
    workOrderNo: "",
    month: "",
    salesContractNo: "",
    buyer: "",
    jobNo: "",
    poNo: "",
    style: "",
    orderType: "",
    factoryName: "",
  });
  // Which compositions are expanded (accordion) - NOW AN ARRAY FOR MULTIPLE OPEN
  const [expandedRowIndices, setExpandedRowIndices] = useState([]);
  // SELECTED = the compositions that are currently open (expanded).
  // ALL open compositions are validated, summed and sent to the server.
  const selectedKeys = useMemo(() => {
    const keys = new Set();
    expandedRowIndices.forEach(index => {
      if (rows[index]) keys.add(rowKey(rows[index]));
    });
    return keys;
  }, [expandedRowIndices, rows]);
  const activeJobNo = styleData?.jobNo || jobNumber || "";
  const isBusy = isSubmitting || isSaved;
  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target)
      ) {
        setShowSearchResults(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);
  // ===== AUTO-FIT MEASURING =====
  const measureFit = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const applied = parseFloat(el.style.height);
    let k = applied > 0 && rect.height > 0 ? rect.height / applied : getZoomScale(el);
    if (!(k > 0.2 && k < 5)) k = 1;
    const probe = viewportProbeRef.current;
    const probeRect = probe ? probe.getBoundingClientRect() : null;
    const viewH = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
    const viewportBottom = probeRect && probeRect.height > 0 ? probeRect.bottom : viewH;
    const docTop = document.documentElement.getBoundingClientRect().top;
    let top = rect.top - docTop;
    if (document.body.scrollTop) top += document.body.scrollTop * k;
    let node = el.parentElement;
    while (node && node !== document.body && node !== document.documentElement) {
      if (node.scrollTop) top += node.scrollTop * k;
      node = node.parentElement;
    }
    const height = Math.max(MIN_TABLE_HEIGHT, Math.floor((viewportBottom - top) / k - BOTTOM_RESERVE));
    const width = el.clientWidth;
    setFit((prev) => (prev.height === height && prev.width === width ? prev : { height, width }));
  }, []);
  useLayoutEffect(() => {
    measureFit();
    const t1 = setTimeout(measureFit, 100);
    const t2 = setTimeout(measureFit, 500);
    const t3 = setTimeout(measureFit, 1500);
    window.addEventListener("resize", measureFit);
    window.addEventListener("orientationchange", measureFit);
    window.addEventListener("load", measureFit);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", measureFit);
    let mo = null;
    if (typeof MutationObserver !== "undefined") {
      mo = new MutationObserver(() => measureFit());
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
      mo.observe(document.body, { attributes: true, attributeFilter: ["style", "class"] });
    }
    const poll = setInterval(measureFit, 800);
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measureFit());
      if (topRef.current) ro.observe(topRef.current);
      if (scrollContainerRef.current) ro.observe(scrollContainerRef.current);
      ro.observe(document.documentElement);
      ro.observe(document.body);
    }
    return () => {
      clearTimeout(t1); clearTimeout(t2); clearTimeout(t3);
      clearInterval(poll);
      if (mo) mo.disconnect();
      window.removeEventListener("resize", measureFit);
      window.removeEventListener("orientationchange", measureFit);
      window.removeEventListener("load", measureFit);
      if (window.visualViewport) window.visualViewport.removeEventListener("resize", measureFit);
      if (ro) ro.disconnect();
    };
  }, [measureFit, isLoading, styleData]);
  // ======================================================
  const showNotification = useCallback((message, type = "success") => {
    setToastMessage(message);
    setToastType(type);
    setToastId((prev) => prev + 1);
    setShowToast(true);
  }, []);
  // Load the lots for the selected order type + job.
  useEffect(() => {
    if (!orderType || !activeJobNo) {
      setLotsAndCounts([]);
      setBaseStockByRow({});
      setBaseTypeByRow({});
      setYdLots([]);
      setJobLots([]);
      setPrefill(EMPTY_PREFILL);
      setLotSource(EMPTY_LOT_SOURCE);
      setIsLotsAndCountsLoading(false);
      return undefined;
    }
    let isMounted = true;
    const controller = new AbortController();
    const loadKey = `${activeJobNo}|${orderType}`;
    const fetchLots = async () => {
      setIsLotsAndCountsLoading(true);
      setLotsAndCounts([]);
      setBaseStockByRow({});
      setBaseTypeByRow({});
      setYdLots([]);
      setJobLots([]);
      setPrefill(EMPTY_PREFILL);
      setLotSource(EMPTY_LOT_SOURCE);
      try {
        const response = await axiosPrivate.get(
          `/api/lots-work-orders/${encodeURIComponent(orderType)}`,
          {
            params: { jobNo: activeJobNo },
            signal: controller.signal,
          }
        );
        if (!isMounted) return;
        const body = response.data ?? {};
        const isCompactType = Boolean(getRules(orderType).compact);
        const allStock = normalizeStock(body.data);
        const stockKey = (e) => inventoryKey(e.piNo, e.lotNo, e.yarnCount);
        const baseRows = toList(body.baseRows)
          .map((item) => {
            const baseLots = normalizeStock(item?.lots);
            const used = new Set(baseLots.map(stockKey));
                        const others = allStock
              .filter((e) => !used.has(stockKey(e)))
              .map((e) => ({ ...e, shared: true }));
            return {
              id: Number(item?.styleRequirementRowId),
              type: item?.baseOrderType ?? null,
              lots: [...baseLots.map((e) => ({ ...e, base: true })), ...others],
            };
            return {
              id: Number(item?.styleRequirementRowId),
              type: item?.baseOrderType ?? null,
              lots: [...baseLots, ...others],
            };
            
          })
          .filter((item) => Number.isFinite(item.id));
             
        setLotsAndCounts(allStock);   // 👈 ADD THIS LINE

        setBaseStockByRow(
          Object.fromEntries(baseRows.map((item) => [item.id, item.lots]))
        );
        setBaseTypeByRow(
          Object.fromEntries(baseRows.map((item) => [item.id, item.type]))
        );


        setBaseStockByRow(
          Object.fromEntries(baseRows.map((item) => [item.id, item.lots]))
        );
        setBaseTypeByRow(
          Object.fromEntries(baseRows.map((item) => [item.id, item.type]))
        );
        const finishReceivedBatches = toList(body.ydBatches)
          .map((batch) => {
            const batchNo = String(batch?.batchNo ?? batch?.lotNo ?? "").trim();
            if (!batchNo) return [];
            const batchType = String(batch?.batchType ?? (batch?.batchNo ? "batch" : "lot"))
              .trim()
              .toLowerCase();
            const finishQty = toNum(batch?.finishReceivedQuantity);
            const batchLots = toList(batch?.lots);
            const rowIds = toList(batch?.styleRequirementRowIds)
              .map(Number)
              .filter(Number.isFinite);
            const details = batchLots.length ? batchLots : [{
              lotNo: batch?.lotNo ?? "",
              yarnCount: "",
              yarnComposition: "",
              piNo: batch?.piNo ?? "",
            }];
            return details.map((lot) => ({
              ydBatch: batchNo,
              batchType: batchType === "lot" ? "lot" : "batch",
              lotNo: String(lot?.lotNo ?? batch?.lotNo ?? "").trim(),
              yarnCount: String(lot?.yarnCount ?? "").trim(),
              yarnCompositions: uniqSorted(
                [lot?.yarnComposition, ...toList(lot?.yarnCompositions)]
                  .map(cleanComposition)
                  .filter(Boolean)
              ),
              piNo: String(lot?.piNo ?? batch?.piNo ?? "").trim(),
              colors: [],
              styleRequirementRowIds: rowIds,
              bookedQuantity: finishQty,
              availableQuantity: finishQty,
            }));
          })
          .flat()
          .filter((item) => item.ydBatch);
        const legacyYdLots = toList(body.ydLots)
          .map((item) => {
            const booked = toNum(item?.bookedQuantity);
            return {
              ydBatch: String(item?.ydBatch ?? item?.lotNo ?? "").trim(),
              batchType: String(item?.batchType ?? "lot").trim().toLowerCase(),
              lotNo: String(item?.lotNo ?? "").trim(),
              yarnCount: String(item?.yarnCount ?? "").trim(),
              yarnCompositions: uniqSorted(
                [item?.yarnComposition, ...toList(item?.yarnCompositions)]
                  .map(cleanComposition)
                  .filter(Boolean)
              ),
              piNo: String(item?.piNo ?? "").trim(),
              colors: toList(item?.colors)
                .map((color) => String(color).trim())
                .filter(Boolean),
              styleRequirementRowIds: toList(item?.styleRequirementRowIds)
                .map(Number)
                .filter(Number.isFinite),
              bookedQuantity: booked,
              availableQuantity:
                item?.availableQuantity === undefined ||
                  item?.availableQuantity === null
                  ? booked
                  : toNum(item.availableQuantity),
            };
          })
          .filter((item) => item.ydBatch);
        setYdLots(finishReceivedBatches.length ? finishReceivedBatches : legacyYdLots);
        setJobLots(
          toList(body.jobLots)
            .map((item) => ({
              lotNo: String(item?.lotNo ?? "").trim(),
              yarnCount: String(item?.yarnCount ?? "").trim(),
              yarnCompositions: uniqSorted(
                [item?.yarnComposition, ...toList(item?.yarnCompositions)]
                  .map(cleanComposition)
                  .filter(Boolean)
              ),
              piNos: uniqSorted(
                [item?.piNo, ...toList(item?.piNos)]
                  .map((pi) => String(pi ?? "").trim())
                  .filter(Boolean)
              ),
              sources: toList(item?.sources),
              styleRequirementRowIds: toList(item?.styleRequirementRowIds)
                .map(Number)
                .filter(Number.isFinite),
            }))
            .filter((item) => item.lotNo)
        );
        setLotSource({
          key: loadKey,
          baseOrderType: body.baseOrderType ?? null,
        });
        const prefillBody = body.prefill ?? {};
        prefillVersionRef.current += 1;
        setPrefill({
          key: loadKey,
          version: prefillVersionRef.current,
          sourceOrderType: prefillBody.sourceOrderType ?? null,
          rows: toList(prefillBody.rows)
            .map((item) => ({
              styleRequirementRowId: Number(item?.styleRequirementRowId),
              sourceOrderType: item?.sourceOrderType ?? null,
              lines: toList(item?.lines)
                .map((line) => ({
                  lotNo: str(line?.lotNo),
                  yarnCount: str(line?.yarnCount),
                  yarnComposition: cleanComposition(line?.yarnComposition),
                  piNo: str(line?.piNo),
                  qty: toNum(line?.qty),
                }))
                .filter((line) => line.lotNo)
                .filter(
                  (line) =>
                    !isCompactType ||
                    (line.lotNo !== DEFAULT_LOT &&
                      line.yarnCount !== DEFAULT_COUNT &&
                      line.piNo !== DEFAULT_PI)
                ),
            }))
            .filter(
              (item) =>
                Number.isFinite(item.styleRequirementRowId) &&
                item.lines.length > 0
            ),
        });
        if (toList(body.warnings).length > 0) {
          console.warn("Yarn stock warnings:", body.warnings);
        }
      } catch (error) {
        if (controller.signal.aborted || error?.code === "ERR_CANCELED") return;
        console.error("Failed to fetch available lots and yarn counts:", error);
        if (isMounted) {
          setLotsAndCounts([]);
          setBaseStockByRow({});
          setBaseTypeByRow({});
          setYdLots([]);
          setJobLots([]);
          setPrefill(EMPTY_PREFILL);
          setLotSource({ key: loadKey, baseOrderType: null });
          showNotification(
            error?.response?.data?.message || "Failed to load available lots and yarn counts",
            "error"
          );
        }
      } finally {
        if (isMounted) setIsLotsAndCountsLoading(false);
      }
    };
    fetchLots();
    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [axiosPrivate, showNotification, reloadKey, orderType, activeJobNo]);
  // Y/D lots / batches that belong to ONE composition.
  const getRowYdLots = useCallback(
    (row) =>
      ydLots.filter(
        (batch) =>
          !batch.styleRequirementRowIds?.length ||
          batch.styleRequirementRowIds.includes(rowKey(row))
      ),
    [ydLots]
  );
  // TRUE when ONE composition has no lot / yarn count to choose from.
  const noLotsForRow = useCallback(
    (row) => {
      if (!orderType || !activeJobNo || isLotsAndCountsLoading) return false;
      if (lotSource.key !== `${activeJobNo}|${orderType}`) return false;
      if (getRules(orderType).compact) return false;
      if (isRowRestricted(row, baseStockByRow)) return false;
      if (orderType === "knittingOrder") {
        return lotsAndCounts.length === 0 && getRowYdLots(row).length === 0;
      }
      return lotsAndCounts.length === 0;
    },
    [
      orderType,
      activeJobNo,
      isLotsAndCountsLoading,
      lotSource,
      baseStockByRow,
      lotsAndCounts,
      getRowYdLots,
    ]
  );
  useEffect(() => {
    setRows((prev) => syncDefaultLots(prev, orderType, noLotsForRow));
  }, [lotsAndCounts, baseStockByRow, orderType, noLotsForRow]);
  useEffect(() => {
    if (!orderType || !activeJobNo || isLotsAndCountsLoading) return;
    if (!prefill.version || prefill.key !== `${activeJobNo}|${orderType}`) return;
    if (appliedPrefillVersionRef.current === prefill.version) return;
    appliedPrefillVersionRef.current = prefill.version;
    setRows((prev) => applyPrefillToRows(prev, prefill, orderType));
  }, [prefill, orderType, activeJobNo, isLotsAndCountsLoading]);
  const DEFAULT_LINE_INIT = {
    lotNo: DEFAULT_LOT,
    yarnCount: DEFAULT_COUNT,
    piNo: DEFAULT_PI,
  };
  // ---------------------------------------------------------
  // Apply selected style data to the form
  // ---------------------------------------------------------
  const applyStyleData = useCallback((style) => {
    if (!style) return;
    setStyleData(style);
    setFormError("");
    setIsSaved(false);
    setFormData({
      workOrderPlaceDate: getYesterdayISO(),
      workOrderNo: "",
      month: "",
      salesContractNo: style.salesContractNo || "",
      buyer: style.buyerName || "",
      jobNo: style.jobNo || "",
      poNo: style.poNo || "",
      style: style.styleNo || "",
      orderType: "",
      factoryName: "",
    });
    setOrderType("");
    setFactories([]);
    setFactoryData([]);
    setRows(buildRowsFromStyle(style));
    setExpandedRowIndices([]);
  }, []);
  // ---------------------------------------------------------
  // Style fetch
  // ---------------------------------------------------------
  useEffect(() => {
    let isMounted = true;
    const fetchStyleData = async () => {
      if (!jobNumber) {
        setStyleData(null);
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      try {
        const response = await axiosPrivate.get(
          `/api/styles/${encodeURIComponent(jobNumber)}`,
          {
            params: {
              reconciliation: false,
              styleRequirement: true,
            },
          }
        );
        if (!isMounted) return;
        const data = response.data?.data;
        const style = Array.isArray(data) ? data[0] : data;
        if (!style) {
          showNotification("Style not found", "error");
          setStyleData(null);
          return;
        }
        applyStyleData(style);
      } catch (error) {
        if (!isMounted) return;
        console.error("Failed to fetch style data:", error);
        showNotification(
          error?.response?.data?.message || "Failed to load style data",
          "error"
        );
        setStyleData(null);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };
    fetchStyleData();
    return () => {
      isMounted = false;
    };
  }, [jobNumber, reloadKey, axiosPrivate, applyStyleData, showNotification]);
  // ---------------------------------------------------------
  // Job No search (debounced 1s)
  // ---------------------------------------------------------
  useEffect(() => {
    const searchValue = searchJobNo.trim();
    if (!searchValue) {
      setSearchResults([]);
      setIsSearchingJobs(false);
      setShowSearchResults(false);
      return undefined;
    }
    setShowSearchResults(true);
    setIsSearchingJobs(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await axiosPrivate.get(
          "/api/search-job-for-work-order",
          {
            params: { jobNo: searchValue },
            signal: controller.signal,
          }
        );
        if (controller.signal.aborted) return;
        const results = response.data?.data;
        setSearchResults(Array.isArray(results) ? results : []);
      } catch (error) {
        if (
          controller.signal.aborted ||
          error?.code === "ERR_CANCELED" ||
          error?.name === "CanceledError"
        ) {
          return;
        }
        console.error("Job search failed:", error);
        setSearchResults([]);
        showNotification(
          error?.response?.data?.message || "Job search failed",
          "error"
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingJobs(false);
        }
      }
    }, 1000);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchJobNo, axiosPrivate, showNotification]);
  const handleSelectSearchJob = (selectedJob) => {
    if (!selectedJob?.jobNo || isBusy) return;
    setShowSearchResults(false);
    setSearchJobNo("");
    setSearchResults([]);
    if (selectedJob.jobNo === (jobNumber || "")) {
      showNotification(`Job ${selectedJob.jobNo} is already loaded`, "success");
      return;
    }
    navigate(
      `/dashboard/new-order/${encodeURIComponent(selectedJob.jobNo)}`
    );
  };
  const filteredFactories = useMemo(() => {
    const search = formData.factoryName.trim().toLowerCase();
    const uniqueFactories = [
      ...new Set(
        factories
          .map(getFactoryName)
          .map((name) => name.trim())
          .filter(Boolean)
      ),
    ];
    if (!search) return uniqueFactories;
    return uniqueFactories.filter((name) =>
      name.toLowerCase().includes(search)
    );
  }, [factories, formData.factoryName]);
  const alreadyBookedTotal = useMemo(() => {
    if (!styleData?.compBreakdown || !orderType) return 0;
    return styleData.compBreakdown.reduce(
      (sum, item) =>
        sum +
        (parseFloat(
          item[`${orderType}_workOrderQty`]
        ) || 0),
      0
    );
  }, [styleData, orderType]);
  const styleTotals = useMemo(() => {
    const sourceRows = styleData?.rows || [];
    const styleLoss = styleData?.processLoss;
    let totalOrderQty = 0;
    let totalRequireQty = 0;
    sourceRows.forEach((row) => {
      totalOrderQty += Number(row.orderQty) || 0;
      totalRequireQty += calcRequireQty(row, styleLoss);
    });
    return {
      totalOrderQty,
      totalRequireQty,
      processLoss: styleLoss,
    };
  }, [styleData]);
  // Current order totals (SELECTED compositions only)
  const totals = useMemo(() => {
    let totalWorkOrderQty = 0;
    let totalAmount = 0;
    let compositionsWithWorkOrder = 0;
    rows.forEach((row) => {
      if (!selectedKeys.has(rowKey(row))) return;
      if (orderType === "yarnDyeingOrder") {
        const yarnColors = row.yarnColors || [];
        if (yarnColors.some((item) => Number(item.qty) > 0)) {
          compositionsWithWorkOrder += 1;
        }
        yarnColors.forEach((item) => {
          const qty = Number(item.qty) || 0;
          const price = Number(item.price) || 0;
          totalWorkOrderQty += qty;
          totalAmount += qty * price;
        });
      } else {
        const qty = sumLotQty(row);
        if (qty > 0) compositionsWithWorkOrder += 1;
        totalWorkOrderQty += qty;
        totalAmount += sumLotAmount(row);
      }
    });
    return {
      totalWorkOrderQty,
      totalAmount,
      totalRows: rows.length,
      compositionsWithWorkOrder,
    };
  }, [rows, orderType, selectedKeys]);
  const prefilledLineCount = useMemo(() => {
    if (!orderType) return 0;
    return rows.reduce((sum, row) => {
      const list = orderType === "yarnDyeingOrder" ? row.yarnColors : row.lots;
      return sum + (list ?? []).filter((item) => item.prefilled).length;
    }, 0);
  }, [rows, orderType]);
  // Live usage per PI + Lot + Count across SELECTED lines / colors
  const bucketUsage = useMemo(() => {
    const usage = new Map();
    rows.forEach((row) => {
      if (!selectedKeys.has(rowKey(row))) return;
      const scope = getRowScope(row, baseStockByRow);
      const add = (item, qty) => {
        if (!item.piNo || !item.lotNo || !item.yarnCount) return;
        if (isDefaultItem(item)) return;
        const key = inventoryKey(item.piNo, item.lotNo, item.yarnCount, scope);
        usage.set(key, (usage.get(key) ?? 0) + toNum(qty));
      };
      if (orderType === "yarnDyeingOrder") {
        (row.yarnColors ?? []).forEach((item) => add(item, item.qty));
      } else {
        (row.lots ?? []).forEach((item) => add(item, item.workOrderQty));
      }
    });
    return usage;
  }, [rows, orderType, baseStockByRow, selectedKeys]);
  const compBreakdownObj = useMemo(
    () =>
      Object.fromEntries(
        (styleData?.compBreakdown ?? []).map((item) => [
          item.styleRequirementRowId,
          item,
        ])
      ),
    [styleData?.compBreakdown]
  );
  // Fetch factory names based on selected order type
  useEffect(() => {
    let isMounted = true;
    const fetchFactories = async () => {
      if (!orderType) {
        setFactories([]);
        setIsFactoriesLoading(false);
        return;
      }
      setIsFactoriesLoading(true);
      try {
        const response = await axiosPrivate.get(
          `/api/party-view-report/${orderType}`
        );
        if (!isMounted) return;
        const responseData =
          response.data?.data ?? response.data;
        const factoryNames = responseData?.factoryNames || [];
        setFactories(
          Array.isArray(factoryNames) ? factoryNames : []
        );
      } catch (error) {
        if (!isMounted) return;
        console.error("Failed to fetch factory names:", error);
        setFactories([]);
        showNotification("Failed to load factory names", "error");
      } finally {
        if (isMounted) setIsFactoriesLoading(false);
      }
    };
    fetchFactories();
    return () => {
      isMounted = false;
    };
  }, [orderType, axiosPrivate, showNotification]);
  // Fetch factory-wise work order totals
  useEffect(() => {
    let isMounted = true;
    if (!orderType || !activeJobNo) {
      setFactoryData([]);
      setFactoryLoading(false);
      return undefined;
    }
    const fetchFactoryWiseWorkOrderTotal = async () => {
      setFactoryLoading(true);
      try {
        const response = await axiosPrivate.get(
          `/api/factories/workOrder/totals/${encodeURIComponent(activeJobNo)}/${orderType}`
        );
        if (isMounted) {
          setFactoryData(
            Array.isArray(response.data)
              ? response.data
              : response.data?.data || []
          );
        }
      } catch (error) {
        if (isMounted) {
          console.error("Failed to fetch factory totals:", error);
          setFactoryData([]);
        }
      } finally {
        if (isMounted) setFactoryLoading(false);
      }
    };
    fetchFactoryWiseWorkOrderTotal();
    return () => {
      isMounted = false;
    };
  }, [axiosPrivate, activeJobNo, orderType]);
  // ---------------------------------------------------------
  // General form changes
  // ---------------------------------------------------------
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormError("");
    if (name === "orderType") {
      setOrderType(value);
      setFactories([]);
      setFactoryData([]);
      setFormData((prev) => ({
        ...prev,
        orderType: value,
        factoryName: "",
      }));
      setRows((prev) => resetPrefilledLines(clearDefaultLotValues(prev)));
      if (value === "yarnDyeingOrder") {
        setRows((prev) =>
          prev.map((row) => ({
            ...row,
            yarnColors:
              row.yarnColors?.length
                ? row.yarnColors
                : [defaultYarnColor()],
          }))
        );
      }
      if (getRules(value).compact) {
        setRows((prev) =>
          prev.map((row) => ({
            ...row,
            lots: row.lots?.length
              ? [row.lots[0]]
              : [defaultLot()],
          }))
        );
      }
      return;
    }
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };
  const handleSelectOrderType = (value) => {
    if (isBusy) return;
    handleChange({ target: { name: "orderType", value } });
  };
  const handleSelectFactory = (factoryName) => {
    setFormError("");
    setFormData((prev) => ({
      ...prev,
      factoryName,
    }));
  };
  // ---------------------------------------------------------
  // Composition changes
  // ---------------------------------------------------------
  const handleRemoveRow = (index) => {
    if (rows.length <= 1) {
      showNotification(
        "At least one composition is required",
        "error"
      );
      return;
    }
    setRows((prev) => prev.filter((_, i) => i !== index));
    // Update expanded indices to remove the deleted one and shift higher ones down
    setExpandedRowIndices((prev) =>
      prev
        .filter((i) => i !== index)
        .map((i) => (i > index ? i - 1 : i))
    );
  };
  const handleRefreshRows = useCallback(() => {
    if (!styleData) return;
    const fresh = syncDefaultLots(
      buildRowsFromStyle(styleData),
      orderType,
      noLotsForRow
    );
    const restored =
      orderType && prefill.key === `${activeJobNo}|${orderType}`
        ? applyPrefillToRows(fresh, prefill, orderType)
        : fresh;
    setRows(restored);
    setExpandedRowIndices([]);
    setFormError("");
    showNotification("Compositions restored", "success");
  }, [styleData, orderType, noLotsForRow, prefill, activeJobNo, showNotification]);
  // TOGGLE MULTIPLE OPEN COMPOSITIONS
  const toggleRowExpansion = (index) => {
    setExpandedRowIndices((prev) => {
      if (prev.includes(index)) {
        return prev.filter((i) => i !== index);
      } else {
        return [...prev, index];
      }
    });
  };
  // Composition-level fields shared by ALL lines of that composition
  const handleRowFieldChange = (rowIndex, field, value) => {
    setFormError("");
    setRows((prev) =>
      prev.map((row, i) =>
        i === rowIndex
          ? {
            ...row,
            [field]: NUMERIC_ROW_FIELDS.has(field)
              ? sanitizeDecimal(value)
              : value,
          }
          : row
      )
    );
  };
  // ---------------------------------------------------------
  // Work order line handlers
  // ---------------------------------------------------------
  const handleAddLot = (rowIndex) => {
    setRows((prev) =>
      prev.map((row, i) =>
        i === rowIndex
          ? {
            ...row,
            lots: [
              ...(row.lots ?? []),
              defaultLot(
                orderType === "knittingOrder" || noLotsForRow(row)
                  ? DEFAULT_LINE_INIT
                  : {}
              ),
            ],
          }
          : row
      )
    );
  };
  const handleDuplicateLot = (rowIndex, lotIndex) => {
    setFormError("");
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        const current = row.lots ?? [];
        const source = current[lotIndex];
        if (!source) return row;
        const copy = defaultLot({
          lotNo: source.lotNo,
          ydBatch: source.ydBatch,
          yarnCount: source.yarnCount,
          yarnComposition: source.yarnComposition,
          piNo: source.piNo,
        });
        return {
          ...row,
          lots: [
            ...current.slice(0, lotIndex + 1),
            copy,
            ...current.slice(lotIndex + 1),
          ],
        };
      })
    );
  };
  const handleLotChange = (rowIndex, lotIndex, field, value) => {
    setFormError("");
    setLotQtyAlert("");
    const targetRow = rows[rowIndex];
    const inventory = getRowInventory(targetRow, lotsAndCounts, baseStockByRow);
    const rowYd = getRowYdLots(targetRow);
    const updateLot = (lot) => {
      if (field === "ydBatch") {
        const base = isDefaultItem(lot)
          ? { ...lot, lotNo: "", yarnCount: "", piNo: "" }
          : lot;
        if (!value) return { ...base, ydBatch: "", yarnComposition: "" };
        const counts = getYdCounts(rowYd, value);
        const yarnCount = counts.includes(base.yarnCount)
          ? base.yarnCount
          : counts.length === 1
            ? counts[0]
            : "";
        const compositions = getYdCompositions(rowYd, value, yarnCount);
        return {
          ...base,
          ydBatch: value,
          yarnCount,
          yarnComposition: compositions.includes(base.yarnComposition)
            ? base.yarnComposition
            : compositions.length === 1
              ? compositions[0]
              : "",
        };
      }
      if (lot.ydBatch && field === "yarnCount") {
        const compositions = getYdCompositions(rowYd, lot.ydBatch, value);
        return {
          ...lot,
          yarnCount: value,
          yarnComposition: compositions.includes(lot.yarnComposition)
            ? lot.yarnComposition
            : compositions.length === 1
              ? compositions[0]
              : "",
        };
      }
            // 👇 ADD THIS BLOCK
      // user picked another lot: drop the Y/D batch that came with the old lot
      if (field === "lotNo" && lot.ydBatch && lot.ydBatch === lot.lotNo && value !== lot.lotNo) {
        return applyInventoryChange(
          { ...lot, ydBatch: "" },
          field,
          value,
          filterInventoryByQty(inventory, lot.workOrderQty)
        );
      }
      // 👆 END OF NEW BLOCK

      if (INVENTORY_FIELDS.has(field)) {   // already in your file
        return applyInventoryChange(
          lot,
          field,
          value,
          filterInventoryByQty(inventory, lot.workOrderQty)
        );
      }
      if (INVENTORY_FIELDS.has(field)) {
        return applyInventoryChange(
          lot,
          field,
          value,
          filterInventoryByQty(inventory, lot.workOrderQty)
        );
      }
      return {
        ...lot,
        [field]: NUMERIC_LOT_FIELDS.has(field)
          ? sanitizeDecimal(value)
          : value,
      };
    };
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        return {
          ...row,
          lots: (row.lots ?? [defaultLot()]).map((lot, li) =>
            li === lotIndex
              ? { ...updateLot(lot), prefilled: false }
              : lot
          ),
        };
      })
    );
  };
  const handleRemoveLot = (rowIndex, lotIndex) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        const current = row.lots ?? [];
        if (current.length <= 1) return row;
        return {
          ...row,
          lots: current.filter((_, li) => li !== lotIndex),
        };
      })
    );
  };
  // ---------------------------------------------------------
  // Yarn color handlers (yarn dyeing)
  // ---------------------------------------------------------
  const handleAddYarnColor = (rowIndex) => {
    setRows((prev) =>
      prev.map((row, i) =>
        i === rowIndex
          ? {
            ...row,
            yarnColors: [
              ...(row.yarnColors ?? [defaultYarnColor()]),
              defaultYarnColor(noLotsForRow(row) ? DEFAULT_LINE_INIT : {}),
            ],
          }
          : row
      )
    );
  };
  const handleDuplicateYarnColor = (rowIndex, colorIndex) => {
    setFormError("");
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        const current = row.yarnColors ?? [];
        const source = current[colorIndex];
        if (!source) return row;
        const copy = defaultYarnColor({
          price: source.price,
          lotNo: source.lotNo,
          yarnCount: source.yarnCount,
          yarnComposition: source.yarnComposition,
          piNo: source.piNo,
        });
        return {
          ...row,
          yarnColors: [
            ...current.slice(0, colorIndex + 1),
            copy,
            ...current.slice(colorIndex + 1),
          ],
        };
      })
    );
  };
  const handleYarnColorChange = (
    rowIndex,
    colorIndex,
    field,
    value
  ) => {
    setFormError("");
    setLotQtyAlert("");
    const inventory = getRowInventory(rows[rowIndex], lotsAndCounts, baseStockByRow);
    const updateColor = (color) => {
      if (INVENTORY_FIELDS.has(field)) {
        return applyInventoryChange(
          color,
          field,
          value,
          filterInventoryByQty(inventory, color.qty)
        );
      }
      return {
        ...color,
        [field]: NUMERIC_YARN_FIELDS.has(field)
          ? sanitizeDecimal(value)
          : value,
      };
    };
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        return {
          ...row,
          yarnColors: (row.yarnColors ?? [defaultYarnColor()]).map(
            (color, ci) =>
              ci === colorIndex
                ? { ...updateColor(color), prefilled: false }
                : color
          ),
        };
      })
    );
  };
  const handleRemoveYarnColor = (rowIndex, colorIndex) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIndex) return row;
        const current = row.yarnColors ?? [];
        if (current.length <= 1) return row;
        return {
          ...row,
          yarnColors: current.filter((_, ci) => ci !== colorIndex),
        };
      })
    );
  };
  // ---------------------------------------------------------
  // Form validation (ONLY the selected / open compositions)
  // ---------------------------------------------------------
  const validateForm = () => {
    const fail = (message) => {
      setFormError(message);
      showNotification(message, "error");
      return false;
    };
    if (!formData.workOrderPlaceDate) {
      return fail("Work Order Place Date is required");
    }
    if (!formData.workOrderNo.trim()) {
      return fail("Work Order No is required");
    }
    if (!formData.orderType) {
      return fail("Order Type is required");
    }
    if (!formData.factoryName.trim()) {
      return fail("Factory Name is required");
    }
    if (!rows.length) {
      return fail("At least one composition is required");
    }
    if (selectedKeys.size === 0) {
      return fail("Open at least one composition before saving");
    }
    const rules = getRules(orderType);
    const isYD = orderType === "yarnDyeingOrder";
    const isCompact = Boolean(rules.compact);
    const requestedByBucket = new Map();

    const addRequested = (piNo, lotNo, yarnCount, qty, scope, inventory) => {
      const shared = inventory.find(
        (e) => e.piNo === piNo && e.lotNo === lotNo && e.yarnCount === yarnCount
      )?.shared;
      const key = inventoryKey(piNo, lotNo, yarnCount, shared ? "stock" : scope);
      const current = requestedByBucket.get(key) ?? {
        piNo,
        lotNo,
        yarnCount,
        requestedQty: 0,
        inventory,
      };
      current.requestedQty += qty;
      requestedByBucket.set(key, current);
    };


    const requestedByYd = new Map();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      // collapsed / untouched compositions are not validated
      if (!selectedKeys.has(rowKey(row))) continue;
      const inventory = getRowInventory(row, lotsAndCounts, baseStockByRow);
      const scope = getRowScope(row, baseStockByRow);
      const rowYd = getRowYdLots(row);
      if (!row.composition || !row.color) {
        return fail(
          `Composition and Color are required for Composition ${i + 1}`
        );
      }
      if (isCompact) {
        const lot = row.lots?.[0] ?? {};
        const where = `Composition ${i + 1}`;
        const usesDefault = isDefaultItem(lot);
        if (!(toNum(row.unitPrice) > 0)) {
          return fail(`Price Per Kg must be greater than 0 for ${where}`);
        }
        if (!(toNum(lot.workOrderQty) > 0)) {
          return fail(`Work Order Qty must be greater than 0 for ${where}`);
        }
        if (!String(lot.yarnCount ?? "").trim()) {
          return fail(`Yarn Count is required for ${where}`);
        }
        if (!String(lot.lotNo ?? "").trim()) {
          return fail(`Yarn Lot is required for ${where}`);
        }
        if (
          compositionRequired(lot, inventory) &&
          !str(lot.yarnComposition)
        ) {
          return fail(`Yarn Composition is required for ${where}`);
        }
        if (!getPiForPayload(lot)) {
          return fail(`PI No is required for ${where}`);
        }
        if (!String(row.stichLength ?? "").trim()) {
          return fail(`Stitch Length is required for ${where}`);
        }
        if (!usesDefault) {
          const piNo = String(lot.piNo).trim();
          const lotNo = String(lot.lotNo).trim();
          const yarnCount = String(lot.yarnCount).trim();
          if (hasInventoryEntry(inventory, piNo, lotNo, yarnCount)) {
            addRequested(
              piNo,
              lotNo,
              yarnCount,
              toNum(lot.workOrderQty),
              scope,
              inventory
            );
          }
        }
      } else if (!isYD) {
        if (!(toNum(row.unitPrice) > 0)) {
          return fail(
            `Price Per Kg must be greater than 0 for Composition ${i + 1}`
          );
        }
        if (rules.stichLength && !String(row.stichLength).trim()) {
          return fail(`Stich Length is required for Composition ${i + 1}`);
        }
        if (rules.machineDia && !String(row.machineDia).trim()) {
          return fail(`Machine Dia is required for Composition ${i + 1}`);
        }
        if (!row.lots?.length) {
          return fail(
            `At least one Work Order Qty line is required for Composition ${i + 1}`
          );
        }
        for (let j = 0; j < row.lots.length; j++) {
          const lot = row.lots[j];
          const where = `Composition ${i + 1}, Line ${j + 1}`;
          if (!(toNum(lot.workOrderQty) > 0)) {
            return fail(`Work Order Qty must be greater than 0 for ${where}`);
          }
          const usesYdBatch =
            orderType === "knittingOrder" &&
            String(lot.ydBatch ?? "").trim() !== "";
          const usesDefault = isDefaultItem(lot);
          const skipStock = usesDefault;
          if (rules.lotNo && !usesYdBatch && !String(lot.lotNo).trim()) {
            return fail(`Lot No is required for ${where}`);
          }
          if (rules.yarnCount && !String(lot.yarnCount).trim()) {
            return fail(`Yarn Count is required for ${where}`);
          }
          if (
            compositionRequired(lot, inventory, rowYd) &&
            !str(lot.yarnComposition)
          ) {
            return fail(`Yarn Composition is required for ${where}`);
          }
          if (!usesDefault && lot.lotNo && !getPiForPayload(lot)) {
            return fail(`PI No is required for ${where}`);
          }
          if (usesYdBatch) {
            const ydKey = JSON.stringify([
              str(lot.ydBatch),
              str(lot.yarnCount),
            ]);
            const entry = requestedByYd.get(ydKey) ?? {
              ydBatch: str(lot.ydBatch),
              yarnCount: str(lot.yarnCount),
              requestedQty: 0,
            };
            entry.requestedQty += toNum(lot.workOrderQty);
            requestedByYd.set(ydKey, entry);
          }
          if (!skipStock && lot.lotNo && lot.lotNo !== DEFAULT_LOT) {
            addRequested(
              String(lot.piNo).trim(),
              String(lot.lotNo).trim(),
              String(lot.yarnCount).trim(),
              toNum(lot.workOrderQty),
              scope,
              inventory
            );
          }
        }
      } else {
        if (!row.yarnColors?.length) {
          return fail(
            `At least one yarn color is required for Composition ${i + 1}`
          );
        }
        for (let j = 0; j < row.yarnColors.length; j++) {
          const yarnColor = row.yarnColors[j];
          const where = `Composition ${i + 1}, Color ${j + 1}`;
          const usesDefault = isDefaultItem(yarnColor);
          if (!String(yarnColor.color).trim()) {
            return fail(`Yarn color is required for ${where}`);
          }
          if (!(toNum(yarnColor.qty) > 0)) {
            return fail(`Qty must be greater than 0 for ${where}`);
          }
          if (!(toNum(yarnColor.price) > 0)) {
            return fail(`Price must be greater than 0 for ${where}`);
          }
          if (!String(yarnColor.lotNo).trim()) {
            return fail(`Lot No is required for ${where}`);
          }
          if (!String(yarnColor.yarnCount).trim()) {
            return fail(`Yarn Count is required for ${where}`);
          }
          if (
            compositionRequired(yarnColor, inventory) &&
            !str(yarnColor.yarnComposition)
          ) {
            return fail(`Yarn Composition is required for ${where}`);
          }
          if (!getPiForPayload(yarnColor)) {
            return fail(`PI No is required for ${where}`);
          }
          if (!usesDefault) {
            addRequested(
              String(yarnColor.piNo).trim(),
              String(yarnColor.lotNo).trim(),
              String(yarnColor.yarnCount).trim(),
              toNum(yarnColor.qty),
              scope,
              inventory
            );
          }
        }
      }
    }
    for (const requested of requestedByYd.values()) {
      const entry =
        ydLots.find(
          (item) =>
            item.ydBatch === requested.ydBatch &&
            item.yarnCount === requested.yarnCount
        ) ?? ydLots.find((item) => item.ydBatch === requested.ydBatch);
      if (!entry) continue;
      if (requested.requestedQty > entry.availableQuantity) {
        const message =
          `Insufficient quantity for Y/D Batch ${requested.ydBatch}` +
          `${requested.yarnCount ? ` / Yarn Count ${requested.yarnCount}` : ""}. ` +
          `Available: ${entry.availableQuantity.toLocaleString()} KG, ` +
          `Requested: ${requested.requestedQty.toLocaleString()} KG.`;
        setLotQtyAlert(message);
        return fail(message);
      }
    }
    if (requestedByBucket.size > 0 && isLotsAndCountsLoading) {
      return fail("Available lot quantities are still loading. Please wait and try again.");
    }
    for (const requested of requestedByBucket.values()) {
      const label = `PI ${requested.piNo} / Lot ${requested.lotNo} / Yarn Count ${requested.yarnCount}`;
      const availableQty = getAvailableQty(
        requested.inventory,
        requested.piNo,
        requested.lotNo,
        requested.yarnCount
      );
      if (availableQty <= 0) {
        const message = `No available quantity found for ${label}.`;
        setLotQtyAlert(message);
        return fail(message);
      }
      if (requested.requestedQty > availableQty) {
        const message =
          `Insufficient quantity for ${label}. ` +
          `Available: ${availableQty.toLocaleString()} KG, ` +
          `Requested: ${requested.requestedQty.toLocaleString()} KG.`;
        setLotQtyAlert(message);
        return fail(message);
      }
    }
    setFormError("");
    setLotQtyAlert("");
    return true;
  };
  // ---------------------------------------------------------
  // Submit work order (ONLY the selected / open compositions)
  // ---------------------------------------------------------
  const handleSubmit = async () => {
    if (submitLockRef.current || isSaved) return;
    if (!validateForm()) return;
    if (!styleData) {
      setFormError("Style data not loaded");
      showNotification("Style data not loaded", "error");
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const baseComposition = (row) => ({
        styleRequirementRowId: Number(
          row.styleRequirementRowId ?? row.id
        ),
        composition: row.composition,
        color: row.color,
        orderQty: row.orderQty,
      });
      // Only the selected (open) compositions are sent to the server
      const rowsToSubmit = rows.filter((row) => selectedKeys.has(rowKey(row)));
      if (rowsToSubmit.length === 0) {
        const message = "Open at least one composition before saving";
        setFormError(message);
        showNotification(message, "error");
        return;
      }
      for (const row of rowsToSubmit) {
        const position = rows.indexOf(row) + 1;
        if (!row.composition || !row.color) {
          const message = `Composition and Color are required for Composition ${position}`;
          setFormError(message);
          showNotification(message, "error");
          return;
        }
        const styleRowId = row.styleRequirementRowId ?? row.id;
        if (
          styleRowId === null ||
          styleRowId === undefined ||
          String(styleRowId).trim() === "" ||
          !Number.isInteger(Number(styleRowId))
        ) {
          const message = `Composition ${position} has no valid style row id. Click "Refresh Items" and try again.`;
          setFormError(message);
          showNotification(message, "error");
          return;
        }
      }
      const compositions = rowsToSubmit.flatMap((row) => {
        if (orderType === "yarnDyeingOrder") {
          const yarnColors = (row.yarnColors ?? []).map((yc) => ({
            color: String(yc.color).trim(),
            qty: yc.qty,
            price: yc.price,
            lotNo: String(yc.lotNo).trim(),
            yarnCount: String(yc.yarnCount).trim(),
            yarnComposition: getCompositionForPayload(yc),
            piNo: getPiForPayload(yc),
          }));
          return [
            {
              ...baseComposition(row),
              workOrderQty: "",
              unitPrice: "",
              lotNo: "",
              yarnCount: "",
              stichLength: "",
              machineDia: "",
              yarnComposition:
                yarnColors[0]?.yarnComposition ?? "",
              piNo: yarnColors[0]?.piNo ?? "",
              yarnColors,
            },
          ];
        }
        if (getRules(orderType).compact) {
          const lot = row.lots?.[0] ?? {};
          return [
            {
              ...baseComposition(row),
              workOrderQty: lot.workOrderQty,
              unitPrice: row.unitPrice,
              lotNo: String(lot.lotNo ?? "").trim(),
              yarnCount: String(lot.yarnCount ?? "").trim(),
              yarnComposition: getCompositionForPayload(lot),
              piNo: getPiForPayload(lot),
              stichLength: String(row.stichLength ?? "").trim(),
              machineDia: "",
              package: String(row.pkg ?? "").trim(),
              shadePercent: row.shadePercent,
            },
          ];
        }
        return (row.lots ?? []).map((lot) => ({
          ...baseComposition(row),
          workOrderQty: lot.workOrderQty,
          unitPrice: row.unitPrice,
          lotNo: String(lot.lotNo).trim(),
          yarnCount: String(lot.yarnCount).trim(),
          yarnComposition: getCompositionForPayload(lot),
          piNo: getPiForPayload(lot),
          stichLength: String(row.stichLength ?? "").trim(),
          machineDia: String(row.machineDia ?? "").trim(),
          ...(orderType === "knittingOrder" &&
            String(lot.ydBatch ?? "").trim()
            ? { ydBatch: String(lot.ydBatch).trim() }
            : {}),
        }));
      });
      const payload = {
        workOrderPlaceDate: formData.workOrderPlaceDate,
        workOrderNo: formData.workOrderNo.trim(),
        month: formData.month,
        jobNo: formData.jobNo,
        factoryName: formData.factoryName.trim(),
        orderType: formData.orderType,
        styleNo: styleData.styleNo,
        compositions,
      };
      console.log(payload, "payload for creating job");
      const response = await axiosPrivate.post(
        "/api/create-job",
        payload,
        { timeout: 30000 }
      );
      const responseType = response.data?.type;
      const isSuccess = responseType
        ? responseType === "success"
        : true;
      if (isSuccess) {
        setFormError("");
        showNotification(
          response.data?.message || "Order created successfully",
          "success"
        );
        if (autoRedirect) {
          setIsSaved(true);
          redirectTimerRef.current = setTimeout(() => {
            navigate("/dashboard/style-requirement");
          }, 1500);
        } else {
          setReloadKey((prev) => prev + 1);
        }
      } else {
        const message =
          response.data?.message || "Failed to create order";
        setFormError(message);
        showNotification(message, "error");
      }
    } catch (error) {
      console.error("Submit error:", error);
      const message =
        error?.code === "ECONNABORTED"
          ? "Request timed out. Please check the order list before trying again."
          : error?.response?.data?.message ||
          "Failed to create order. Please try again.";
      setFormError(message);
      showNotification(message, "error");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };
  const handleCancel = () => navigate(-1);
  const currentRules = getRules(orderType);
  const isYarnDyeing = orderType === "yarnDyeingOrder";
  const isCompact = Boolean(currentRules.compact);
  const totalRequireQty = styleTotals.totalRequireQty.toFixed(2);
  const currentOrderLabel = getOrderTypeLabel(orderType);
  const restrictedIdx = rows
    .map((row, index) => (isRowRestricted(row, baseStockByRow) ? index + 1 : null))
    .filter(Boolean);
  const restrictedBaseLabels = [
    ...new Set(
      rows
        .filter((row) => isRowRestricted(row, baseStockByRow))
        .map((row) => getOrderTypeLabel(baseTypeByRow[rowKey(row)]))
        .filter(Boolean)
    ),
  ];
  const restrictedBaseLabelText = restrictedBaseLabels.join(" / ");
  const getRestrictedNote = (row) => {
    if (!isRowRestricted(row, baseStockByRow)) return "";
    const baseLabel = getOrderTypeLabel(baseTypeByRow[rowKey(row)]) || "base";
    return `Limited to this composition's ${baseLabel} work order lots. Available qty = ${baseLabel} qty minus qty already used by earlier ${currentOrderLabel} work orders.`;
  };
  const prefillSourceLabels = [
    ...new Set(
      prefill.rows
        .map((item) => getOrderTypeLabel(item.sourceOrderType ?? prefill.sourceOrderType))
        .filter(Boolean)
    ),
  ];
  const prefillSourceLabel = prefillSourceLabels.join(" / ");
  const toastElement = showToast ? (
    <Toast
      key={toastId}
      message={toastMessage}
      type={toastType}
      onClose={() => setShowToast(false)}
      duration={3000}
    />
  ) : null;
  if (isLoading) {
    return (
      <DashboardLayout title="Add New Order">
        {toastElement}
        <div className="flex min-h-[400px] items-center justify-center">
          <Loader2
            size={32}
            className="animate-spin text-primary-500"
          />
          <span className="ml-3 text-slate-600">
            Loading style data...
          </span>
        </div>
      </DashboardLayout>
    );
  }
  if (!styleData) {
    return (
      <DashboardLayout title="Add New Order">
        {toastElement}
        <div className="flex min-h-[400px] flex-col items-center justify-center">
          <p className="mb-4 text-slate-600">
            No style data found
          </p>
          <button
            onClick={() => navigate(-1)}
            className="rounded-md bg-primary-500 px-4 py-2 text-white hover:bg-primary-600"
          >
            Go Back
          </button>
        </div>
      </DashboardLayout>
    );
  }
  const summaryHeader = (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
      <span className="text-xs font-semibold text-slate-700">
        Summary panel
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleToggleSummaryPin}
          aria-pressed={isSummaryPinned}
          title={
            isSummaryPinned
              ? "Unpin: hide this panel until you need it"
              : "Pin: keep this panel open beside the form"
          }
          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${isSummaryPinned
            ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
        >
          {isSummaryPinned ? <PinOff size={13} /> : <Pin size={13} />}
          {isSummaryPinned ? "Unpin" : "Pin"}
        </button>
        {!isSummaryPinned && (
          <IconButton
            title="Close panel"
            onClick={() => setIsSummaryOpen(false)}
          >
            <X size={14} />
          </IconButton>
        )}
      </div>
    </div>
  );
  const sidebarBody = (
    <>
      {/* Job Search */}
      <div
        ref={searchBoxRef}
        className="relative mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="mb-3 flex items-center gap-2">
          <Search size={16} className="text-slate-500" />
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Search Job
          </h4>
        </div>
        <div className="relative">
          <input
            type="text"
            value={searchJobNo}
            disabled={isBusy}
            onChange={(e) => {
              setSearchJobNo(e.target.value);
              setShowSearchResults(true);
            }}
            onFocus={() => {
              if (searchJobNo.trim()) {
                setShowSearchResults(true);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setShowSearchResults(false);
              }
            }}
            placeholder="Type Job No..."
            autoComplete="off"
            className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 pr-10 text-sm text-slate-800 outline-none transition focus:border-slate-400 focus:ring-2 focus:ring-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
            {isSearchingJobs ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Search size={17} />
            )}
          </span>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">
          Search by Job No only. Results load 1 second after typing stops.
        </p>
        {showSearchResults && searchJobNo.trim() && (
          <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
            {isSearchingJobs ? (
              <div className="flex items-center justify-center gap-2 px-4 py-5 text-xs text-slate-500">
                <Loader2 size={16} className="animate-spin" />
                Searching Job No...
              </div>
            ) : searchResults.length > 0 ? (
              <div className="max-h-80 overflow-y-auto">
                <div className="border-b border-slate-100 bg-slate-50 px-4 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {searchResults.length} matching job(s)
                  </p>
                </div>
                {searchResults.map((job, index) => (
                  <button
                    key={job.id || `${job.jobNo}-${index}`}
                    type="button"
                    onClick={() => handleSelectSearchJob(job)}
                    className="flex w-full items-start justify-between gap-3 border-b border-slate-50 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {job.jobNo}
                      </p>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        Buyer: {job.buyerName || "—"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        Style: {job.styleNo || "—"}
                      </p>
                    </div>
                    <span className="mt-1 shrink-0 text-slate-400">
                      <CheckCircle2 size={16} />
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-4 py-6 text-center">
                <Search
                  size={22}
                  className="mx-auto mb-2 text-slate-300"
                />
                <p className="text-xs font-medium text-slate-600">
                  No matching Job No found
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Try another Job No.
                </p>
              </div>
            )}
          </div>
        )}
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
          <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
            Currently selected
          </p>
          <p className="mt-1 truncate text-sm font-semibold text-slate-800">
            {activeJobNo || "No Job selected"}
          </p>
        </div>
      </div>
      {/* Order Summary */}
      <div className="mb-8 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <FileText size={15} className="text-slate-500" />
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            Order Summary
          </h4>
        </div>
        <div className="space-y-3 px-5 py-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-slate-600">
              <Package size={14} className="text-slate-400" />
              Total Order Qty
            </span>
            <span className="text-sm font-medium tabular-nums text-slate-900">
              {styleTotals.totalOrderQty.toLocaleString()}
              <span className="ml-1 text-xs text-slate-400">PCS</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-slate-600">
              <Package size={14} className="text-slate-400" />
              Yarn Required Qty
              {hasValue(styleData?.processLoss) && (
                <span className="text-[11px] text-slate-400">
                  (+{toNum(styleData.processLoss)}% loss)
                </span>
              )}
            </span>
            <span className="text-sm font-medium tabular-nums text-slate-900">
              {totalRequireQty}
              <span className="ml-1 text-xs text-slate-400">KG</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-slate-600">
              <Package size={14} className="text-slate-400" />
              Previous Work Order Qty
            </span>
            <span className="text-sm font-medium tabular-nums text-slate-900">
              {alreadyBookedTotal.toLocaleString()}
              <span className="ml-1 text-xs text-slate-400">KG</span>
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-slate-600">
              <Package size={14} className="text-slate-400" />
              New Work Order Qty
            </span>
            <span className="text-sm font-medium tabular-nums text-slate-900">
              {totals.totalWorkOrderQty.toLocaleString()}
              <span className="ml-1 text-xs text-slate-400">KG</span>
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2">
            <span className="text-xs text-slate-500">
              Work Short &amp; Excess
            </span>
            <span
              className={`text-xs font-semibold tabular-nums ${alreadyBookedTotal -
                Number(totalRequireQty) +
                totals.totalWorkOrderQty < 0
                ? "text-green-600"
                : "text-red-600"
                }`}
            >
              {Math.abs(
                alreadyBookedTotal -
                Number(totalRequireQty) +
                totals.totalWorkOrderQty
              ).toFixed(2)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 pt-2">
            <span className="text-xs text-slate-500">
              Work Orders Created
            </span>
            <span className="text-xs font-semibold tabular-nums text-slate-700">
              {totals.compositionsWithWorkOrder} / {totals.totalRows} compositions
            </span>
          </div>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Estimated Total
          </p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
            {totals.totalAmount.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
            <span className="ml-1.5 text-xs font-medium text-slate-400">
              BDT
            </span>
          </p>
        </div>
      </div>
      {/* Factory Wise Total */}
      <div className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <Building2 size={15} className="text-slate-500" />
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
            Factory wise total work order qty
          </h4>
        </div>
        {isFactoryDataLoading ? (
          <div className="space-y-4 px-5 py-4">
            {[...Array(3)].map((_, index) => (
              <div
                key={index}
                className="flex animate-pulse items-center justify-between"
              >
                <div className="h-3.5 w-28 rounded bg-slate-200" />
                <div className="h-3.5 w-16 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : factoryData.length ? (
          factoryData.map((fact, index) => (
            <div
              key={fact.factoryName || index}
              className="px-5 py-4"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm text-slate-600">
                  <Building size={14} className="text-slate-400" />
                  {fact.factoryName}
                </span>
                <span className="text-sm font-medium tabular-nums text-slate-900">
                  {Number(fact.workOrderQty).toFixed(2)}
                  <span className="ml-1 text-xs text-slate-400">KG</span>
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="px-5 py-6 text-center text-xs text-slate-400">
            No factory data available
          </div>
        )}
      </div>
      {/* Factory Names */}
      <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <div className="flex items-center gap-2">
            <Building2 size={15} className="text-slate-500" />
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              Factory Names
            </h4>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-slate-400">
            {filteredFactories.length}
            {formData.factoryName.trim()
              ? ` / ${factories.length}`
              : ""}
          </span>
        </div>
        {isFactoriesLoading ? (
          <div className="space-y-4 px-5 py-4">
            {[...Array(3)].map((_, index) => (
              <div
                key={index}
                className="h-3.5 w-32 animate-pulse rounded bg-slate-200"
              />
            ))}
          </div>
        ) : filteredFactories.length > 0 ? (
          <div className="max-h-72 divide-y divide-slate-50 overflow-y-auto">
            {filteredFactories.map((factoryName, index) => (
              <button
                key={`${factoryName}-${index}`}
                type="button"
                disabled={isBusy}
                onClick={() => handleSelectFactory(factoryName)}
                title={`Use ${factoryName}`}
                className="flex w-full items-center gap-2 px-5 py-3 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Building size={14} className="shrink-0 text-slate-400" />
                <span className="truncate text-xs text-slate-600">
                  {factoryName}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="px-5 py-6 text-center">
            <Building2 size={22} className="mx-auto mb-2 text-slate-300" />
            <p className="text-xs text-slate-400">
              {!orderType
                ? "Select an order type to load factories"
                : formData.factoryName.trim()
                  ? "No matching factory found"
                  : "No factory names available"}
            </p>
          </div>
        )}
      </div>
    </>
  );
  return (
    <DashboardLayout title="Add New Order">
      {toastElement}
      <div className="pb-2">
        {/* Invisible screen-height probe */}
        <div
          ref={viewportProbeRef}
          aria-hidden="true"
          style={{ position: "fixed", top: 0, bottom: 0, left: 0, width: 1, pointerEvents: "none", visibility: "hidden" }}
        />
        {/* Page Header */}
        <div ref={topRef}>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="mt-1 text-sm text-slate-500">
                Job{" "}
                <span className="font-medium text-slate-700">
                  {formData.jobNo || "—"}
                </span>
                <span className="mx-2 text-slate-300">/</span>
                Style{" "}
                <span className="font-medium text-slate-700">
                  {formData.style || "—"}
                </span>
                <span className="mx-2 text-slate-300">/</span>
                Buyer{" "}
                <span className="font-medium text-slate-700">
                  {formData.buyer || "—"}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              {orderType && (
                <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
                  {orderType
                    .replace(/([A-Z])/g, " $1")
                    .replace(/^./, (c) => c.toUpperCase())}
                </span>
              )}
              <button
                type="button"
                onClick={handleRefreshRows}
                disabled={isBusy}
                title="Restore original compositions"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw size={13} />
                Refresh Items
              </button>
              <button
                type="button"
                onClick={() => setAutoRedirect((prev) => !prev)}
                disabled={isBusy}
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50 ${autoRedirect
                  ? "border-primary-200 bg-primary-50 text-primary-700"
                  : "border-slate-200 bg-white text-slate-500"
                  }`}
              >
                {autoRedirect
                  ? <ToggleRight size={15} />
                  : <ToggleLeft size={15} />}
                Redirect after save: {autoRedirect ? "On" : "Off"}
              </button>
              <button
                type="button"
                onClick={handleToggleSummaryPin}
                aria-pressed={isSummaryPinned}
                title={
                  isSummaryPinned
                    ? "Unpin the summary panel"
                    : "Pin the summary panel"
                }
                className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition ${isSummaryPinned
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                  }`}
              >
                {isSummaryPinned ? <Pin size={13} /> : <PinOff size={13} />}
                Summary: {isSummaryPinned ? "Pinned" : "Unpinned"}
              </button>
            </div>
          </div>
        </div>
        {/* The box height is calculated from the screen */}
        <div
          ref={scrollContainerRef}
          className="overflow-y-auto overflow-x-hidden"
          style={{ height: fit.height, boxSizing: "border-box" }}
        >
          <div
            className={`grid grid-cols-1 items-start gap-6 ${isSummaryPinned ? "xl:grid-cols-[minmax(0,1fr)_390px]" : ""}`}
          >
            {/* Main Content */}
            <div
              className={`min-w-0 space-y-6 ${isBusy ? "pointer-events-none opacity-70" : ""}`}
              aria-busy={isBusy}
            >
              {/* Work Order Details */}
              <SectionCard
                icon={ClipboardList}
                title="Work Order Details"
                description="Basic identification for this work order"
              >
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                  <Input
                    label="Work Order Place Date"
                    name="workOrderPlaceDate"
                    type="date"
                    value={formData.workOrderPlaceDate}
                    onChange={handleChange}
                    required
                    isShowOutLabel
                  />
                  <Input
                    label="Work Order No"
                    name="workOrderNo"
                    type="text"
                    value={formData.workOrderNo}
                    onChange={handleChange}
                    placeholder="Enter work order number"
                    isShowOutLabel
                    required
                  />
                  <Input
                    label="Month"
                    name="month"
                    type="select"
                    value={formData.month}
                    onChange={handleChange}
                    placeholder="Select Month"
                    options={MONTH_OPTIONS}
                    isShowOutLabel
                    required
                  />
                  <Input
                    label="Job No"
                    name="jobNo"
                    readOnly
                    value={formData.jobNo}
                    placeholder="e.g. SM26-3429/JAN"
                    isShowOutLabel
                  />
                  <div className="sm:col-span-2 xl:col-span-4">
                    <label className="mb-1.5 block text-xs font-medium text-slate-600">
                      Order Type <span className="text-red-500">*</span>
                    </label>
                    <div
                      role="radiogroup"
                      aria-label="Order type"
                      className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                    >
                      {ORDER_TYPE_OPTIONS.map((option) => {
                        const selected = orderType === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => handleSelectOrderType(option.value)}
                            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${selected
                              ? "border-indigo-500 bg-indigo-50 text-indigo-700 shadow-sm ring-1 ring-indigo-200"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                              }`}
                          >
                            <span className={`h-2 w-2 rounded-full ${option.dot}`} />
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </SectionCard>
              {/* Compositions */}
              <SectionCard
                icon={Layers}
                title="Compositions"
                description="Click a composition to open its form. Multiple compositions can be open and edited simultaneously."
                aside={
                  <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold tracking-wide text-slate-500">
                    {totals.totalRows}{" "}
                    {totals.totalRows === 1 ? "ITEM" : "ITEMS"}
                  </span>
                }
              >
                <div className="space-y-5">
                  {orderType && restrictedIdx.length > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                      <AlertCircle size={14} className="mt-0.5 shrink-0" />
                      <p>
                        Composition {restrictedIdx.join(", ")} already{" "}
                        {restrictedIdx.length === 1 ? "has" : "have"} a{" "}
                        <span className="font-semibold">{restrictedBaseLabelText}</span>{" "}
                        work order, so only their own lots, yarn counts, yarn
                        compositions and PI numbers can be selected. The available qty of
                        a lot is that base qty minus what earlier {currentOrderLabel} work
                        orders already used, and your selected qty is deducted from it.
                        Other compositions use the full yarn stock.
                        {orderType === "knittingOrder" &&
                          Object.values(baseTypeByRow).includes("yarnDyeingOrder") &&
                          " Pick the Y/D batch on each line."}
                      </p>
                    </div>
                  )}
                  {prefilledLineCount > 0 && prefillSourceLabel && (
                    <div className="flex items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs text-indigo-800">
                      <Sparkles size={14} className="mt-0.5 shrink-0" />
                      <p>
                        Lot, yarn count, yarn composition, PI No and qty were selected automatically from the{" "}
                        <span className="font-semibold">{prefillSourceLabel}</span>{" "}
                        work order already created for these compositions. Review them and change
                        anything you need before saving.
                      </p>
                    </div>
                  )}
                  {rows.map((styleRow, index) => {
                    const comp =
                      compBreakdownObj[
                      styleRow.styleRequirementRowId ??
                      styleRow.id
                      ];
                    const dyeingQty =
                      comp?.dyeingOrder_workOrderQty ?? 0;
                    const knittingQty =
                      comp?.knittingOrder_workOrderQty ?? 0;
                    const aopQty =
                      comp?.aopOrder_workOrderQty ?? 0;
                    const requireQty = calcRequireQty(
                      styleRow,
                      styleTotals.processLoss
                    ).toFixed(2);
                    const lotList = styleRow.lots ?? [defaultLot()];
                    const colorList =
                      styleRow.yarnColors ?? [defaultYarnColor()];
                    const rowInventory = getRowInventory(
                      styleRow,
                      lotsAndCounts,
                      baseStockByRow
                    );
                    const rowScope = getRowScope(styleRow, baseStockByRow);
                    const rowRestricted = isRowRestricted(styleRow, baseStockByRow);
                    const rowNoLots = noLotsForRow(styleRow);
                    const rowYdLots = getRowYdLots(styleRow);
                    const rowBaseLabel =
                      getOrderTypeLabel(baseTypeByRow[rowKey(styleRow)]) || "base";
                    const isExpanded = expandedRowIndices.includes(index);
                    const compactQty = lotList[0]?.workOrderQty;
                    const compactNeedQty = toNum(compactQty);
                    const compactStock = isCompact
                      ? filterInventoryByQty(rowInventory, compactQty)
                      : [];
                    const compactFilterActive =
                      isCompact &&
                      compactNeedQty > 0 &&
                      rowInventory.length > 0 &&
                      !isLotsAndCountsLoading;
                    const chosenCompactLot = String(lotList[0]?.lotNo ?? "").trim();
                    const chosenCompactCount = String(lotList[0]?.yarnCount ?? "").trim();
                    const compactCountOptions = isCompact
                      ? getCompactCountOptions(compactStock, chosenCompactLot)
                      : [];
                    const compactLotOptions = isCompact
                      ? getAllCompactLots(compactStock)
                      : [];
                    const compactCompositionOptions = isCompact
                      ? getCompositionOptions(compactStock, {
                        lotNo: chosenCompactLot,
                        yarnCount: chosenCompactCount,
                        piNo: String(lotList[0]?.piNo ?? "").trim(),
                      })
                      : [];
                    const compactCompositionRequired =
                      isCompact &&
                      compositionRequired(lotList[0] ?? {}, rowInventory);
                    const compactPiOptions = isCompact
                      ? getCompactPiOptions(
                        compactStock,
                        chosenCompactLot,
                        chosenCompactCount
                      )
                      : [];
                    const renderRemaining = (qty) => {
                      const remaining =
                        Number(qty) - Number(requireQty);
                      return (
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${remaining < 0
                            ? "border-green-200 bg-green-50 text-green-700"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                            }`}
                        >
                          Remaining Work Order:{" "}
                          {remaining.toFixed(2)}
                        </span>
                      );
                    };
                    return (
                      <div
                        key={styleRow.id || index}
                        className={`overflow-hidden rounded-xl border bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-slate-300 ${isExpanded ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"
                          }`}
                      >
                        {/* Composition Header - CLICKABLE */}
                        <div
                          onClick={() => toggleRowExpansion(index)}
                          className="flex cursor-pointer items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5 transition-colors hover:bg-slate-100"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                              {index + 1}
                            </span>
                            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <h3 className="truncate text-sm font-semibold text-slate-800">
                                  {styleRow.composition || "Composition"}
                                </h3>
                                {styleRow.color && (
                                  <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
                                    {styleRow.color}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {toNum(styleRow.finishRequiredQty) > 0 && (
                                  <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                    Yarn Req: {requireQty}
                                  </span>
                                )}
                                {styleRow.finishDia ? (
                                  <span className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                    Dia: {styleRow.finishDia}
                                  </span>
                                ) : (
                                  <span className="text-[11px] italic text-slate-400">
                                    No finish dia
                                  </span>
                                )}
                                {styleRow.additional && (
                                  <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                    + {styleRow.additional}
                                  </span>
                                )}
                                {orderType && rowRestricted && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                                    Base: {rowBaseLabel}
                                  </span>
                                )}
                                {orderType === "aopOrder" && aopQty > 0 && (
                                  <>
                                    <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                      AOP Work Order: {aopQty}
                                    </span>
                                    {renderRemaining(aopQty)}
                                  </>
                                )}
                                {orderType === "dyeingOrder" && dyeingQty > 0 && (
                                  <>
                                    <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                      Dyeing Work Order: {dyeingQty}
                                    </span>
                                    {renderRemaining(dyeingQty)}
                                  </>
                                )}
                                {orderType === "knittingOrder" && knittingQty > 0 && (
                                  <>
                                    <span className="rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                      Knitting Work Order: {knittingQty}
                                    </span>
                                    {renderRemaining(knittingQty)}
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {isExpanded
                              ? <ChevronUp size={18} className="text-indigo-600" />
                              : <ChevronDown size={18} className="text-slate-500" />}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveRow(index);
                              }}
                              title="Remove composition"
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                            >
                              <X size={15} />
                            </button>
                          </div>
                        </div>
                        {/* Composition inputs only when expanded */}
                        {isExpanded && (
                          <div className="p-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                              <Input
                                label="Composition"
                                readOnly
                                value={styleRow.composition}
                                isShowOutLabel
                              />
                              <Input
                                label="Color"
                                readOnly
                                value={styleRow.color}
                                isShowOutLabel
                              />
                              <Input
                                label="Order Qty (PCS)"
                                readOnly
                                value={styleRow.orderQty}
                                isShowOutLabel
                              />
                            </div>
                            {!orderType && (
                              <div className="mt-5 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-6 py-8 text-center">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-indigo-500 shadow-sm ring-1 ring-slate-200">
                                  <Sparkles size={18} />
                                </span>
                                <p className="text-sm font-semibold text-slate-700">
                                  Pick an order type to start booking
                                </p>
                                <p className="max-w-sm text-xs text-slate-500">
                                  Choose Knitting, AOP, Dyeing or Yarn dyeing above. You can then
                                  add as many lots, yarn counts and quantities as you need.
                                </p>
                              </div>
                            )}
                            {/* AOP / Dyeing: compact design */}
                            {isCompact && (
                              <div className="mt-5 rounded-xl border border-slate-200 bg-gradient-to-b from-slate-50/80 to-white p-4">
                                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                                  <div>
                                    <h5 className="text-sm font-semibold text-slate-800">
                                      Booking details
                                    </h5>
                                    <p className="mt-0.5 text-xs text-slate-500">
                                      {isLotsAndCountsLoading
                                        ? "Loading yarn lots for this job..."
                                        : rowRestricted
                                          ? `Limited to this composition's ${rowBaseLabel} work order lots. Available qty = ${rowBaseLabel} qty minus qty already used by earlier ${currentOrderLabel} work orders.`
                                          : rowInventory.length > 0
                                            ? "One set of details for this composition. Type the Work Order Qty first: only lots, counts, compositions and PIs with that qty or more available are shown. Pick the yarn lot next: its yarn count, yarn composition and PI No are selected automatically."
                                            : "No yarn lot found in the yarn stock."}
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {lotList[0]?.prefilled && (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700">
                                        <Sparkles size={11} />
                                        Auto-filled
                                      </span>
                                    )}
                                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700">
                                      {ORDER_TYPE_OPTIONS.find((option) => option.value === orderType)?.label}
                                    </span>
                                  </div>
                                </div>
                                {/* Line 1 */}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                                  <Input
                                    label="Price Per Kg"
                                    placeholder="Unit Price"
                                    value={styleRow.unitPrice}
                                    onChange={(e) =>
                                      handleRowFieldChange(index, "unitPrice", e.target.value)
                                    }
                                    required
                                    isShowOutLabel
                                  />
                                  <Input
                                    label="Work Order Qty (KG)"
                                    placeholder="Work Order Qty"
                                    value={lotList[0]?.workOrderQty ?? ""}
                                    onChange={(e) =>
                                      handleLotChange(index, 0, "workOrderQty", e.target.value)
                                    }
                                    required
                                    isShowOutLabel
                                  />
                                  <JobLotSelect
                                    label="Yarn Lot"
                                    value={lotList[0]?.lotNo ?? ""}
                                    options={compactLotOptions}
                                    loading={isLotsAndCountsLoading}
                                    placeholder="Select lot"
                                    emptyText={
                                      compactFilterActive
                                        ? `No lot with ${formatKg(compactNeedQty)} KG or more`
                                        : "No yarn lot in stock"
                                    }
                                    onChange={(value) =>
                                      handleLotChange(index, 0, "lotNo", value)
                                    }
                                  />
                                  <JobLotSelect
                                    label="Yarn Count"
                                    value={lotList[0]?.yarnCount ?? ""}
                                    options={compactCountOptions}
                                    loading={isLotsAndCountsLoading}
                                    placeholder="Select count"
                                    emptyText={
                                      compactFilterActive
                                        ? `No count with ${formatKg(compactNeedQty)} KG or more`
                                        : "No yarn count in stock"
                                    }
                                    onChange={(value) =>
                                      handleLotChange(index, 0, "yarnCount", value)
                                    }
                                  />
                                  <JobLotSelect
                                    label="Yarn Composition"
                                    value={lotList[0]?.yarnComposition ?? ""}
                                    options={compactCompositionOptions}
                                    loading={isLotsAndCountsLoading}
                                    required={compactCompositionRequired}
                                    placeholder="Select composition"
                                    emptyText={
                                      compactFilterActive
                                        ? `No composition with ${formatKg(compactNeedQty)} KG or more`
                                        : "No yarn composition found"
                                    }
                                    onChange={(value) =>
                                      handleLotChange(index, 0, "yarnComposition", value)
                                    }
                                  />
                                </div>
                                {compactFilterActive && (
                                  <p
                                    className={`mt-2 flex items-center gap-1 text-[11px] font-medium ${compactStock.length === 0 ? "text-red-600" : "text-indigo-600"}`}
                                  >
                                    {compactStock.length === 0 ? (
                                      <AlertCircle size={12} className="shrink-0" />
                                    ) : (
                                      <Sparkles size={12} className="shrink-0" />
                                    )}
                                    {compactStock.length === 0
                                      ? `No lot has ${formatKg(compactNeedQty)} KG or more available.`
                                      : `Only lot, count, composition and PI with ${formatKg(compactNeedQty)} KG or more available are shown.`}
                                  </p>
                                )}
                                {/* Line 2 */}
                                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                  <CompactPiField
                                    item={lotList[0] ?? {}}
                                    options={compactPiOptions}
                                    loading={isLotsAndCountsLoading}
                                    usage={bucketUsage}
                                    scope={rowScope}
                                    onChange={(value) =>
                                      handleLotChange(index, 0, "piNo", value)
                                    }
                                  />
                                  <Input
                                    label="Stitch Length"
                                    placeholder="Stitch Length"
                                    value={styleRow.stichLength}
                                    onChange={(e) =>
                                      handleRowFieldChange(index, "stichLength", e.target.value)
                                    }
                                    required
                                    isShowOutLabel
                                  />
                                  <Input
                                    label="Package"
                                    placeholder="Package"
                                    value={styleRow.pkg}
                                    onChange={(e) =>
                                      handleRowFieldChange(index, "pkg", e.target.value)
                                    }
                                    isShowOutLabel
                                  />
                                  <Input
                                    label="Shade %"
                                    placeholder="Shade %"
                                    value={styleRow.shadePercent}
                                    onChange={(e) =>
                                      handleRowFieldChange(index, "shadePercent", e.target.value)
                                    }
                                    isShowOutLabel
                                  />
                                </div>
                                <div className="mt-3 flex items-center justify-end gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
                                  <span>Amount</span>
                                  <span className="text-sm font-semibold tabular-nums text-slate-900">
                                    {formatMoney(sumLotAmount(styleRow))}
                                    <span className="ml-1 text-[11px] font-medium text-slate-400">BDT</span>
                                  </span>
                                </div>
                              </div>
                            )}
                            {/* Common details (shared by ALL lines) */}
                            {orderType && !isYarnDyeing && !isCompact && (
                              <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
                                <div className="mb-3">
                                  <h5 className="text-sm font-semibold text-slate-800">
                                    Common details
                                  </h5>
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    Entered once, applied to every line of this composition
                                  </p>
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                  <Input
                                    label="Price Per Kg"
                                    placeholder="Unit Price"
                                    value={styleRow.unitPrice}
                                    onChange={(e) =>
                                      handleRowFieldChange(
                                        index,
                                        "unitPrice",
                                        e.target.value
                                      )
                                    }
                                    required
                                    isShowOutLabel
                                  />
                                  {currentRules.stichLength && (
                                    <Input
                                      label="Stich Length"
                                      placeholder="Stich Length"
                                      value={styleRow.stichLength}
                                      onChange={(e) =>
                                        handleRowFieldChange(
                                          index,
                                          "stichLength",
                                          e.target.value
                                        )
                                      }
                                      required
                                      isShowOutLabel
                                    />
                                  )}
                                  {currentRules.machineDia && (
                                    <Input
                                      label="Machine Dia"
                                      placeholder="Machine Dia"
                                      value={styleRow.machineDia}
                                      onChange={(e) =>
                                        handleRowFieldChange(
                                          index,
                                          "machineDia",
                                          e.target.value
                                        )
                                      }
                                      required
                                      isShowOutLabel
                                    />
                                  )}
                                </div>
                              </div>
                            )}
                            {/* Lines board */}
                            {orderType && !isCompact && (
                              <div className="mt-4">
                                <LinesBoard
                                  items={isYarnDyeing ? colorList : lotList}
                                  isYarnDyeing={isYarnDyeing}
                                  unitPrice={styleRow.unitPrice}
                                  inventory={rowInventory}
                                  loading={isLotsAndCountsLoading}
                                  usage={bucketUsage}
                                  scope={rowScope}
                                  noLots={rowNoLots}
                                  restrictedNote={getRestrictedNote(styleRow)}
                                  showYdBatch={orderType === "knittingOrder"}
                                  ydLots={rowYdLots}
                                  ydBatchLoading={isLotsAndCountsLoading}
                                  onAdd={() =>
                                    isYarnDyeing
                                      ? handleAddYarnColor(index)
                                      : handleAddLot(index)
                                  }
                                  onChange={(itemIndex, field, value) =>
                                    isYarnDyeing
                                      ? handleYarnColorChange(index, itemIndex, field, value)
                                      : handleLotChange(index, itemIndex, field, value)
                                  }
                                  onRemove={(itemIndex) =>
                                    isYarnDyeing
                                      ? handleRemoveYarnColor(index, itemIndex)
                                      : handleRemoveLot(index, itemIndex)
                                  }
                                  onDuplicate={(itemIndex) =>
                                    isYarnDyeing
                                      ? handleDuplicateYarnColor(index, itemIndex)
                                      : handleDuplicateLot(index, itemIndex)
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </SectionCard>
              {/* Factory Input */}
              <SectionCard
                icon={Factory}
                title="Factory"
                description="Where this work order will be produced"
              >
                <div className="max-w-md">
                  <Input
                    label="Factory Name"
                    name="factoryName"
                    value={formData.factoryName}
                    onChange={handleChange}
                    placeholder="Type factory name..."
                    required
                    isShowOutLabel
                  />
                </div>
              </SectionCard>
            </div>
            {isSummaryPinned && (
              <aside
                className="xl:sticky xl:top-0 xl:overflow-y-auto"
                style={{ maxHeight: fit.height }}
              >
                {summaryHeader}
                {sidebarBody}
              </aside>
            )}
          </div>
        </div>
      </div>
      {/* Unpinned summary panel */}
      {!isSummaryPinned && (
        <>
          {!isSummaryOpen && (
            <button
              type="button"
              onClick={() => setIsSummaryOpen(true)}
              title="Open summary panel"
              className="fixed right-0 top-1/3 z-20 flex flex-col items-center gap-2 rounded-l-xl border border-r-0 border-slate-200 bg-white px-2 py-3 text-slate-600 shadow-lg transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
            >
              <ChevronLeft size={16} />
              <span className="text-[11px] font-semibold [writing-mode:vertical-rl]">
                Summary
              </span>
              {totals.totalWorkOrderQty > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                  {formatKg(totals.totalWorkOrderQty)}
                </span>
              )}
            </button>
          )}
          {isSummaryOpen && (
            <>
              <div
                className="fixed inset-0 z-20 bg-slate-900/20"
                onMouseDown={() => setIsSummaryOpen(false)}
                aria-hidden="true"
              />
              <aside
                aria-label="Order summary panel"
                className="fixed bottom-0 right-0 top-16 z-20 w-[400px] max-w-full overflow-y-auto border-l border-slate-200 bg-slate-50 p-4 pb-24 shadow-2xl"
              >
                {summaryHeader}
                {sidebarBody}
              </aside>
            </>
          )}
        </>
      )}
      {/* Fixed Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 pr-24 shadow-[0_-4px_12px_rgba(15,23,42,0.05)] backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            {formError ? (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-red-600"
              >
                <AlertCircle size={14} className="shrink-0" />
                <span className="truncate">{formError}</span>
              </p>
            ) : isSaved ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-green-600">
                <CheckCircle2 size={14} className="shrink-0" />
                <span className="truncate">
                  Order saved successfully. Redirecting...
                </span>
              </p>
            ) : (
              <p className="truncate text-xs text-slate-500">
                {expandedRowIndices.length > 0
                  ? `${expandedRowIndices.length} composition${expandedRowIndices.length === 1 ? '' : 's'} selected · only these will be saved`
                  : "No composition selected · open one to save it"}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSubmitting}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X size={15} />
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || isSaved || isLoading}
              aria-busy={isSubmitting}
              className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-md px-5 text-sm font-semibold text-white shadow-sm transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70 ${isSaved
                ? "bg-green-600 hover:bg-green-600"
                : "bg-slate-900 hover:bg-slate-800"
                }`}
            >
              {isSubmitting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : isSaved ? (
                <CheckCircle2 size={15} />
              ) : (
                <Save size={15} />
              )}
              {isSubmitting
                ? "Saving..."
                : isSaved
                  ? "Saved"
                  : "Create Order"}
            </button>
          </div>
        </div>
      </div>
      {/* Custom quantity alert */}
      {lotQtyAlert && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setLotQtyAlert("");
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="lot-quantity-alert-title"
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                <AlertCircle size={21} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 id="lot-quantity-alert-title" className="text-base font-semibold text-slate-900">
                  Lot quantity unavailable
                </h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {lotQtyAlert}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLotQtyAlert("")}
                aria-label="Close alert"
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setLotQtyAlert("")}
                className="h-9 rounded-md bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800"
              >
                Okay
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
};
export default NewOrder;