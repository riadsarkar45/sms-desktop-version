import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useFetchData } from '../../hooks/fetch';
import useAxiosPrivate from '../../hooks/UseAxiosPrivate';

const SPINNING_URL = '/api/spinning-movement-challan';
const KNITTING_URL = '/api/challan-movement/knittingOrder';
const KNITTING_PAGE_LIMIT = 100;
const KNITTING_MAX_PAGES = 600;

// Rows shown when the page opens, and rows added each time the user scrolls near the bottom
const INITIAL_ROWS = 40;
const LOAD_MORE_ROWS = 40;

const COLUMNS = [
  { key: 'date', label: 'DATE', type: 'date', width: 110 },
  { key: 'challanNo', label: 'CHALLAN NO.', type: 'text', width: 110 },
  { key: 'piNo', label: 'PI NO', type: 'text', width: 90 },
  { key: 'lcNumber', label: 'LC NUMBER', type: 'text', width: 110 },
  { key: 'supplierName', label: 'SUPPLIER NAME', type: 'text', width: 160 },
  { key: 'jobNumber', label: 'JOB NUMBER', type: 'text', width: 110 },
  { key: 'order', label: 'ORDER', type: 'text', width: 100 },
  { key: 'color', label: 'COLOR', type: 'text', width: 90 },
  { key: 'fabricComposition', label: 'FABRIC COMPOSITION', type: 'text', width: 170 },
  { key: 'fabricWidth', label: 'FABRIC WIDTH', type: 'text', width: 110 },
  { key: 'yarnCount', label: 'YARN COUNT', type: 'text', width: 100 },
  { key: 'composition', label: 'COMPOSITION', type: 'text', width: 120 },
  { key: 'lot', label: 'LOT', type: 'text', width: 90 },
  { key: 'yarnReceivedQty', label: 'YARN RECEIVED QTY (SPINNING)', type: 'numeric', width: 150 },
  { key: 'yarnReturnQty', label: 'YARN RETURN QTY (SPINNING)', type: 'numeric', width: 150 },
  { key: 'yarnDeliveryQty', label: 'YARN DELIVERY QTY (KNITTING)', type: 'numeric', width: 150 },
  { key: 'returnReceivedQty', label: 'RETURN RECEIVED QTY (FROM KNITTING)', type: 'numeric', width: 160 },
  { key: 'from', label: 'FROM', type: 'text', width: 100 },
  { key: 'to', label: 'TO', type: 'text', width: 100 },
  { key: 'remarks', label: 'REMARKS', type: 'text', width: 160 },
];

const NUMERIC_KEYS = ['yarnReceivedQty', 'yarnReturnQty', 'yarnDeliveryQty', 'returnReceivedQty'];

// FIXED ORDER: Spinning first, then Knitting
const SUMMARY_CARDS = [
  { key: 'yarnReceivedQty', label: 'TOTAL RECEIVED (SPINNING)', color: '#2e7d32' },
  { key: 'yarnReturnQty', label: 'TOTAL RETURN (SPINNING)', color: '#f57c00' },
  { key: 'yarnDeliveryQty', label: 'TOTAL DELIVERY (KNITTING)', color: '#1a73e8' },
  { key: 'returnReceivedQty', label: 'TOTAL RETURN FROM KNITTING', color: '#7b1fa2' },
];

/* ----------------------------- Excel export ----------------------------- */
const XL_NUM = '#,##0.00;[Red]-#,##0.00;"-"';
const argb = (hex) => `FF${hex.replace('#', '').toUpperCase()}`;
const xlFill = (hex) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } });
const xlLine = (hex, style = 'thin') => ({ style, color: { argb: argb(hex) } });
const xlBox = (hex) => ({ top: xlLine(hex), left: xlLine(hex), bottom: xlLine(hex), right: xlLine(hex) });
const xlDate = (key) => {
  if (!key) return '';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

// columns: { key, label, width (px), numeric, date, align, bg, color, numFmt }
// cards: { label, value, color }
const exportExcel = async ({ fileName, sheetName, title, info, columns, rows, cards = [], totalLabel }) => {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  const n = columns.length;
  const middle = { vertical: 'middle', horizontal: 'center', wrapText: true };
  ws.columns = columns.map((c) => ({ width: Math.max(8, Math.round(c.width / 7)) }));

  const band = (rowNo, text, height, font, bg) => {
    ws.mergeCells(rowNo, 1, rowNo, n);
    const cell = ws.getCell(rowNo, 1);
    cell.value = text;
    cell.font = font;
    cell.fill = xlFill(bg);
    cell.alignment = middle;
    ws.getRow(rowNo).height = height;
  };
  band(1, title, 32, { bold: true, size: 18, color: { argb: 'FFFFFFFF' } }, '#1F4E78');
  band(2, info, 30, { italic: true, size: 10, color: { argb: 'FF1F4E78' } }, '#DDEBF7');

  let headerNo = 4;
  if (cards.length) {
    const span = Math.floor(n / cards.length);
    cards.forEach((card, i) => {
      const from = i * span + 1;
      const to = i === cards.length - 1 ? n : from + span - 1;
      [[4, card.label, { bold: true, size: 9, color: { argb: 'FFFFFFFF' } }],
        [5, card.value, { bold: true, size: 16, color: { argb: argb(card.color) } }]].forEach(([r, value, font]) => {
        ws.mergeCells(r, from, r, to);
        const cell = ws.getCell(r, from);
        cell.value = value;
        cell.font = font;
        cell.alignment = middle;
        cell.fill = xlFill(r === 4 ? card.color : '#F8FAFC');
        cell.border = xlBox(card.color);
        if (r === 5) cell.numFmt = '#,##0.00';
      });
    });
    ws.getRow(4).height = 20;
    ws.getRow(5).height = 28;
    headerNo = 7;
  }

  const head = ws.getRow(headerNo);
  head.height = 42;
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.label;
    cell.font = { bold: true, size: 10, color: { argb: argb(c.color || '#FFFFFF') } };
    cell.fill = xlFill(c.bg || '#1F4E78');
    cell.alignment = middle;
    cell.border = xlBox('#7F8C9A');
  });

  rows.forEach((row, ri) => {
    const xr = ws.getRow(headerNo + 1 + ri);
    columns.forEach((c, i) => {
      const cell = xr.getCell(i + 1);
      cell.value = c.date ? xlDate(row[c.key]) : row[c.key];
      if (c.date) cell.numFmt = 'dd-mmm-yy';
      if (c.numeric) cell.numFmt = c.numFmt || XL_NUM;
      cell.font = { size: 10 };
      cell.fill = xlFill(ri % 2 ? '#F3F6FA' : '#FFFFFF');
      cell.border = xlBox('#D1D5DB');
      cell.alignment = { vertical: 'middle', horizontal: c.numeric ? 'right' : c.align || 'center', wrapText: true };
    });
  });

  // SUBTOTAL formulas follow any filter the reader applies inside Excel
  const lastNo = headerNo + rows.length;
  const total = ws.getRow(lastNo + 1);
  total.height = 24;
  columns.forEach((c, i) => {
    const cell = total.getCell(i + 1);
    if (c.numeric) {
      const letter = ws.getColumn(i + 1).letter;
      cell.value = {
        formula: `SUBTOTAL(109,${letter}${headerNo + 1}:${letter}${lastNo})`,
        result: rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0),
      };
      cell.numFmt = '#,##0.00';
    } else if (i === 0) {
      cell.value = totalLabel;
    }
    cell.font = { bold: true, size: 11, color: { argb: 'FF7030A0' } };
    cell.fill = xlFill('#F8CBAD');
    cell.border = { ...xlBox('#D1D5DB'), top: xlLine('#000000', 'medium'), bottom: xlLine('#000000', 'medium') };
    cell.alignment = { vertical: 'middle', horizontal: c.numeric ? 'right' : 'center' };
  });

  ws.views = [{ state: 'frozen', ySplit: headerNo, showGridLines: false }];
  ws.autoFilter = { from: { row: headerNo, column: 1 }, to: { row: lastNo, column: n } };
  ws.pageSetup = {
    orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
    printTitlesRow: `${headerNo}:${headerNo}`,
    margins: { left: 0.2, right: 0.2, top: 0.4, bottom: 0.5, header: 0.1, footer: 0.2 },
  };
  ws.headerFooter.oddFooter = '&RPage &P of &N';

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName}_${toDayKey(new Date())}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// shared button: shows "Exporting..." and reports a failure
const ExportButton = ({ onExport, disabled }) => {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      await onExport();
    } catch (e) {
      console.error('Excel export failed', e);
      alert('Excel export failed');
    } finally {
      setBusy(false);
    }
  };
  const off = busy || disabled;
  return (
    <button
      type="button"
      onClick={run}
      disabled={off}
      style={{ background: '#1e7e34', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: 4, fontWeight: 600, fontSize: 13, cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.5 : 1 }}
    >
      {busy ? 'Exporting...' : '⬇ Export Excel'}
    </button>
  );
};

/* ----------------------------- API helpers ----------------------------- */
// "2026-09-12T00:00:00.000Z" -> "2026-09-12" (so the month filter / sorting keep working)
const toDateKey = (val) => {
  if (!val) return '';
  const m = String(val).match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : '';
};

const pick = (...vals) => {
  for (const v of vals) {
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
};

const emptyRow = () => ({
  date: '', challanNo: '', piNo: '', lcNumber: '', supplierName: '', jobNumber: '', order: '',
  color: '', fabricComposition: '', fabricWidth: '', yarnCount: '', composition: '', lot: '',
  yarnReceivedQty: 0, yarnReturnQty: 0, yarnDeliveryQty: 0, returnReceivedQty: 0,
  from: '', to: '', remarks: '',
});

// Spinning movement -> rows (Received From Spinning / Return To Spinning)
const flattenSpinning = (apiData) => {
  if (!Array.isArray(apiData)) return [];
  return apiData.map((movement, index) => {
    const item = movement.yarnPoItems || {};
    const po = item.yarnPo || item.yarnPO || item.po || movement.yarnPo || movement.po || {};
    const comp = item.composition;
    const compositionName = (typeof comp === 'object' && comp !== null) ? (comp.name || comp.composition || '') : (comp || '');
    const qty = Number(movement.movementQty) || 0;
    const isReceived = movement.movementType === 'Received From Spinning';
    const isReturned = movement.movementType === 'Return To Spinning';
    return {
      ...emptyRow(),
      id: `spin-${movement.id ?? `${movement.challanNo ?? 'x'}-${movement.createdAt ?? ''}-${index}`}`,
      date: toDateKey(movement.movementDate),
      challanNo: String(movement.challanNo ?? ''),
      piNo: pick(po.piNo, item.piNo, movement.piNo),
      lcNumber: pick(po.lcNo, item.lcNo, movement.lcNo),
      supplierName: pick(po.supplierName, item.supplierName, movement.supplierName),
      yarnCount: item.yarnCount || '',
      composition: compositionName,
      yarnReceivedQty: isReceived ? qty : 0,
      yarnReturnQty: isReturned ? qty : 0,
      remarks: pick(po.remarks, item.remarks, movement.remarks),
    };
  });
};

// Knitting challan/delivery records -> rows (Yarn Delivery / Yarn Return)
const flattenKnitting = (apiData) => {
  if (!Array.isArray(apiData)) return [];
  const rows = [];
  const extractJobNo = (item) => item?.workOrder?.jobNo || (typeof item?.workOrder === 'string' ? item.workOrder : '') || '';

  const addRow = (source, parent, dv, index) => {
    const type = String(dv?.deliveryType || '').toLowerCase().replace(/[\s_-]+/g, '');
    const qty = Number(dv?.deliveryQty ?? dv?.totalQty) || 0;
    const isDelivery = type.includes('yarndelivery');
    const isReturn = type.includes('yarnreturn');
    if (!isDelivery && !isReturn) return; // greige received etc. are not yarn movement
    rows.push({
      ...emptyRow(),
      id: `knit-${dv?.id ?? parent?.id ?? 'x'}-${parent?.id ?? ''}-${index}`,
      date: toDateKey(dv?.deliveryDate || dv?.challanDate || parent?.deliveryDate || parent?.challanDate),
      challanNo: String(dv?.challanNo ?? parent?.challanNo ?? ''),
      jobNumber: String(extractJobNo(parent) || '-'),
      color: dv?.color || parent?.color || '',
      composition: dv?.composition || parent?.composition || '',
      yarnDeliveryQty: isDelivery ? qty : 0,
      returnReceivedQty: isReturn ? qty : 0,
      from: dv?.fromFactory || parent?.fromFactory || '',
      to: dv?.toFactory || parent?.toFactory || '',
    });
  };

  apiData.forEach((item, i) => {
    if (!item) return;
    if (Array.isArray(item.deliveries) && item.deliveries.length > 0) {
      item.deliveries.forEach((dv, j) => {
        if (dv?.challanNo === undefined || dv?.challanNo === null) return;
        addRow(dv, item, dv, `${i}-${j}`);
      });
    } else if (item.challanNo !== undefined && item.challanNo !== null) {
      addRow(item, item, item, `${i}`);
    }
  });
  return rows;
};

const unwrapPage = (res) => {
  // axios wraps the server body in res.data
  if (Array.isArray(res)) return { items: res, nextCursor: null, hasMore: false };
  if (Array.isArray(res?.data)) return { items: res.data, nextCursor: res.nextCursor ?? null, hasMore: !!res.hasMore };
  if (Array.isArray(res?.data?.data)) return { items: res.data.data, nextCursor: res.data.nextCursor ?? null, hasMore: !!res.data.hasMore };
  return { items: [], nextCursor: null, hasMore: false };
};

// Cell value as text (used by the column filters)
const cellText = (row, key) => String(row[key] ?? '');

/* ------------------------- Progressive loading ------------------------- */
const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
const errorText = (e) => e?.response?.data?.message || e?.response?.data?.msg || e?.message || 'Failed to load yarn movement data';

// Shows each batch as soon as it arrives. "Retry" resumes from the last loaded page.
// Months from the sheet's opening date to today, e.g. "2026-12,2027-01"
const monthsSinceOpening = () => {
  const [y, m] = DT_OPENING_DATE.split('-').map(Number);
  const now = new Date();
  const out = [];
  for (let d = new Date(y, m - 1, 1); d <= now; d.setMonth(d.getMonth() + 1)) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out.join(',');
};

const FLUSH_EVERY_PAGES = 5; // screen updates once per 5 pages (and for the first page)

// Loaded data lives outside the component, so switching views or leaving the page
// and coming back does not download it again. A browser reload or Refresh clears it.
const emptyEntry = () => ({ rows: [], spinDone: false, knitDone: false, cursor: null, pages: 0, loaded: 0, total: null });
const cache = { recent: emptyEntry(), all: emptyEntry() };
const isComplete = (e) => e.spinDone && e.knitDone;

function useProgressiveMovements(setData, setSavedData, allHistory) {
  const { fetchData } = useFetchData();
  const axiosPrivate = useAxiosPrivate();
  const axiosRef = useRef(axiosPrivate);
  axiosRef.current = axiosPrivate;

  const [status, setStatus] = useState(() => ({ loading: !isComplete(cache.recent), error: null, loaded: cache.recent.loaded, total: cache.recent.total }));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const entry = allHistory ? cache.all : cache.recent;

    // Show what is already downloaded for this view
    setData(entry.rows);
    setSavedData(entry.rows);
    setStatus({ loading: !isComplete(entry), error: null, loaded: entry.loaded, total: entry.total });
    if (isComplete(entry)) return undefined; // nothing to fetch

    const append = (rows) => {
      if (!rows.length) return;
      entry.rows = [...entry.rows, ...rows].sort(byDateDesc);
      const merge = (prev) => [...prev, ...rows].sort(byDateDesc); // keeps unsaved remarks
      setData(merge);
      setSavedData(merge);
    };

    const loadSpinning = async () => {
      if (entry.spinDone) return;
      const res = await fetchData(SPINNING_URL);
      if (signal.aborted) return;
      const rows = flattenSpinning(res?.data ? res.data : res);
      const firstMonth = DT_OPENING_DATE.slice(0, 7);
      append(allHistory ? rows : rows.filter((r) => r.date.slice(0, 7) >= firstMonth));
      entry.spinDone = true;
    };

    const loadKnitting = async () => {
      let buffer = [];
      let { cursor, pages, knitDone: done, loaded, total } = entry;
      // The cursor is saved only together with its rows, so resuming never skips any
      const flush = () => {
        append(buffer);
        buffer = [];
        Object.assign(entry, { cursor, pages, knitDone: done, loaded, total });
      };
      try {
        while (!done && pages < KNITTING_MAX_PAGES) {
          const params = { limit: KNITTING_PAGE_LIMIT };
          if (!allHistory) params.challanMonths = monthsSinceOpening();
          if (cursor !== null) params.cursor = cursor;
          const res = await axiosRef.current.get(KNITTING_URL, { params, signal });
          if (signal.aborted) return;

          const page = unwrapPage(res);
          flattenKnitting(page.items).forEach((row) => buffer.push(row));
          pages += 1;
          loaded += page.items.length;
          total = res?.data?.total ?? total; // sent with the first page
          setStatus((s) => ({ ...s, loaded, total }));
          cursor = page.nextCursor ?? null;
          done = !page.hasMore || cursor === null;
          if (pages === 1 || pages % FLUSH_EVERY_PAGES === 0) flush();
        }
      } finally {
        if (!signal.aborted) flush();
      }
      if (!done) throw new Error('Page limit reached. Some older records were not loaded.');
    };

    const run = async () => {
      const results = await Promise.allSettled([loadSpinning(), loadKnitting()]);
      if (signal.aborted) return;
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) console.error('Error loading yarn movement report:', failed.reason);
      setStatus((s) => ({ ...s, loading: false, error: failed ? errorText(failed.reason) : null }));
    };

    run();
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, allHistory]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const refresh = useCallback(() => {
    cache.recent = emptyEntry();
    cache.all = emptyEntry();
    setAttempt((n) => n + 1);
  }, []);
  // Saved remarks stay when switching views
  const remember = useCallback((rows) => {
    (allHistory ? cache.all : cache.recent).rows = rows;
  }, [allHistory]);

  return { ...status, retry, refresh, remember };
}

/* ======================================================================== */
/* ===============  DAILY TRANSACTION TAB (TABLE FILLS SCREEN)  =========== */
/* ======================================================================== */

// Opening balance of the Daily Transaction sheet (kg) and the date the sheet starts from
const DT_OPENING_BALANCE = 0;
const DT_OPENING_DATE = '2026-12-11';

// First day of the week: 0 = Sunday, 1 = Monday, 6 = Saturday
const DT_WEEK_START_DAY = 1;

const DT_MONTH_FULL = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const DT_MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const DT_COLUMNS = [
  { key: 'slNo', label: 'SL NO', width: 70, bg: '#FFD966', color: '#1a73e8' },
  { key: 'month', label: 'MONTH', width: 140, bg: '#FFD966' },
  { key: 'dateLabel', label: 'DATE', width: 130, bg: '#FFD966' },
  { key: 'opening', label: 'OPENING BALANCE QTY', width: 130, bg: '#FFD966', numeric: true },
  { key: 'received', label: 'YARN RECEIVED QTY', width: 130, bg: '#00B050', numeric: true },
  { key: 'returnSpin', label: 'YARN RETURN TO SPINNING', width: 130, bg: '#FFD966', numeric: true },
  { key: 'returnKnit', label: 'RETURN FROM KNITTING FACTORY QTY', width: 150, bg: '#FFD966', numeric: true },
  { key: 'delivery', label: 'YARN DELIVERY KNITTING QTY', width: 150, bg: '#ED7D31', numeric: true },
  { key: 'physical', label: 'PHYSICAL YARN QTY', width: 150, bg: '#FFFF00', numeric: true },
  { key: 'remarks', label: 'REMARKS', width: 240, bg: '#FFD966' },
];

const DT_NUMERIC_KEYS = DT_COLUMNS.filter((c) => c.numeric).map((c) => c.key);
const DT_LABEL_SPAN = 3; // SL NO + MONTH + DATE
const DT_TABLE_MIN_WIDTH = DT_COLUMNS.reduce((s, c) => s + c.width, 0);

const DT_SUM_ROW_H = 28;
const DT_HEAD_ROW_H = 58;
const DT_FOOTER_ROW_H = 38;

// space kept below the table: page bottom padding + the "Showing x of y" line
const DT_BOTTOM_GAP = 44;

const DT_QUICK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'thisWeek', label: 'This Week' },
  { key: 'lastWeek', label: 'Last Week' },
  { key: 'thisMonth', label: 'This Month' },
  { key: 'lastMonth', label: 'Last Month' },
  { key: 'custom', label: 'Custom' },
];

const pad2 = (n) => String(n).padStart(2, '0');
const toDayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const getQuickRange = (key, customFrom, customTo) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

  if (key === 'today') return { from: toDayKey(today), to: toDayKey(today) };
  if (key === 'yesterday') { const y = addDays(today, -1); return { from: toDayKey(y), to: toDayKey(y) }; }
  if (key === 'thisWeek' || key === 'lastWeek') {
    const diff = (today.getDay() - DT_WEEK_START_DAY + 7) % 7;
    let start = addDays(today, -diff);
    if (key === 'lastWeek') start = addDays(start, -7);
    return { from: toDayKey(start), to: toDayKey(addDays(start, 6)) };
  }
  if (key === 'thisMonth') {
    return {
      from: toDayKey(new Date(today.getFullYear(), today.getMonth(), 1)),
      to: toDayKey(new Date(today.getFullYear(), today.getMonth() + 1, 0)),
    };
  }
  if (key === 'lastMonth') {
    return {
      from: toDayKey(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      to: toDayKey(new Date(today.getFullYear(), today.getMonth(), 0)),
    };
  }
  if (key === 'custom') return { from: customFrom || '', to: customTo || '' };
  return { from: '', to: '' };
};

// "2026-12-11" -> "11-Dec-26"
const fmtDay = (key) => {
  if (!key) return '-';
  const [y, m, d] = key.split('-');
  return `${d}-${DT_MONTH_SHORT[Number(m) - 1]}-${y.slice(2)}`;
};

// "2026-12-11" -> "DECEMBER'26"
const monthLabel = (key) => {
  const [y, m] = key.split('-');
  return `${DT_MONTH_FULL[Number(m) - 1]}'${y.slice(2)}`;
};

const fmtTotal = (n) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// zero shows as "-" like the sheet
const fmtQty = (n) => (!n ? '-' : fmtTotal(n));

// text of a cell, exactly as displayed (also used by search and header filters)
const dtCellText = (row, key) => {
  if (key === 'slNo') return String(row.slNo);
  if (key === 'opening') return row.slNo === 1 ? fmtTotal(row.opening) : '';
  if (DT_NUMERIC_KEYS.includes(key)) return fmtQty(row[key]);
  return String(row[key] ?? '');
};

/* ----------------------------- Filter popover ----------------------------- */
const POPOVER_W = 224;
const POPOVER_H = 330;
const POPOVER_MARGIN = 8;

function DtFilterPopover({ values, activeSet, anchorRect, onApply, onClose }) {
  const ref = useRef(null);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState(() => (activeSet ? new Set(activeSet) : new Set(values)));

  useEffect(() => {
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  if (!anchorRect) return null;

  // Clamp inside the viewport on both sides; open upward when there is no room below
  const left = Math.max(POPOVER_MARGIN, Math.min(anchorRect.left, window.innerWidth - POPOVER_W - POPOVER_MARGIN));
  const spaceBelow = window.innerHeight - anchorRect.bottom - POPOVER_MARGIN;
  const spaceAbove = anchorRect.top - POPOVER_MARGIN;
  const openUp = spaceBelow < POPOVER_H && spaceAbove > spaceBelow;
  const maxHeight = Math.min(POPOVER_H, openUp ? spaceAbove : spaceBelow);
  const style = openUp
    ? { position: 'fixed', left, bottom: window.innerHeight - anchorRect.top + 4, width: POPOVER_W, maxHeight }
    : { position: 'fixed', left, top: anchorRect.bottom + 4, width: POPOVER_W, maxHeight };

  const visible = values.filter((v) => v.toLowerCase().includes(search.toLowerCase()));
  const allChecked = visible.length > 0 && visible.every((v) => draft.has(v));

  const toggleAll = () => {
    setDraft((prev) => {
      const next = new Set(prev);
      if (allChecked) visible.forEach((v) => next.delete(v));
      else visible.forEach((v) => next.add(v));
      return next;
    });
  };

  const toggleOne = (v) => {
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v); else next.add(v);
      return next;
    });
  };

  return createPortal(
    <div
      ref={ref}
      onMouseDown={(e) => e.stopPropagation()}
      style={{ ...style, zIndex: 99999, background: '#fff', border: '1px solid #999', borderRadius: 4, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', padding: 10, display: 'flex', flexDirection: 'column', fontSize: 12, color: '#222', fontWeight: 400, textTransform: 'none' }}
    >
      <input
        autoFocus
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search items..."
        style={{ width: '100%', padding: '6px 8px', borderRadius: 3, border: '1px solid #d0d0d0', fontSize: 12, marginBottom: 8, boxSizing: 'border-box', outline: 'none' }}
      />
      <div style={{ overflowY: 'auto', flex: 1, minHeight: 60, border: '1px solid #d0d0d0', padding: 4, marginBottom: 8 }}>
        {visible.length === 0 ? (
          <div style={{ padding: 8, color: '#999', fontStyle: 'italic' }}>No matches</div>
        ) : (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 4, cursor: 'pointer', fontWeight: 700 }}>
              <input type="checkbox" checked={allChecked} onChange={toggleAll} />
              (Select All)
            </label>
            {visible.map((v) => (
              <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 4, cursor: 'pointer' }}>
                <input type="checkbox" checked={draft.has(v)} onChange={() => toggleOne(v)} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v === '' ? '(Blank)' : v}</span>
              </label>
            ))}
          </>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, borderTop: '1px solid #d0d0d0', paddingTop: 8 }}>
        <button onClick={onClose} style={{ padding: '5px 14px', borderRadius: 3, border: '1px solid #d0d0d0', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: '#fff', color: '#555' }}>Cancel</button>
        <button onClick={() => onApply(draft)} style={{ padding: '5px 14px', borderRadius: 3, border: '1px solid #1a73e8', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: '#1a73e8', color: '#fff' }}>APPLY</button>
      </div>
    </div>,
    document.body
  );
}

const DtFilterIcon = ({ active }) => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill={active ? '#1a73e8' : 'none'} stroke={active ? '#1a73e8' : '#444'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
  </svg>
);

/* ----------------------------- Daily Transaction component ----------------------------- */
// `movements` = the merged spinning + knitting rows the page already loaded
const DailyTransactionTab = ({ movements, loading, loadError }) => {
  const [remarksMap, setRemarksMap] = useState({});
  const [savedRemarks, setSavedRemarks] = useState({});
  const [editingDate, setEditingDate] = useState(null);
  const [editingOriginal, setEditingOriginal] = useState('');
  const remarksInputRef = useRef(null);

  const [quickFilter, setQuickFilter] = useState('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [excelFilters, setExcelFilters] = useState({});
  const [openFilterCol, setOpenFilterCol] = useState(null);
  const [openValues, setOpenValues] = useState([]); // filter list frozen while the popover is open
  const [anchorRect, setAnchorRect] = useState(null);

  // The table box takes all the screen height that is left below the filter bars
  const wrapperRef = useRef(null);
  const [tableHeight, setTableHeight] = useState(480);

  const closeFilter = () => { setOpenFilterCol(null); setAnchorRect(null); };

  /* Date-wise rows with running balance. Balances are calculated on ALL dates,
     so filtering never changes them. Only dates from the opening date onward are used. */
  const allRows = useMemo(() => {
    const map = new Map();
    const bucket = (date) => {
      if (!map.has(date)) map.set(date, { date, received: 0, returnSpin: 0, returnKnit: 0, delivery: 0 });
      return map.get(date);
    };

    movements.forEach((m) => {
      if (!m.date || m.date < DT_OPENING_DATE) return;
      const b = bucket(m.date);
      b.received += Number(m.yarnReceivedQty) || 0;
      b.returnSpin += Number(m.yarnReturnQty) || 0;
      b.returnKnit += Number(m.returnReceivedQty) || 0;
      b.delivery += Number(m.yarnDeliveryQty) || 0;
    });
    bucket(DT_OPENING_DATE); // the opening row always exists

    const sorted = Array.from(map.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

    let running = DT_OPENING_BALANCE;
    return sorted.map((r, i) => {
      const physical = running + r.received - r.returnSpin + r.returnKnit - r.delivery;
      running = physical;
      return {
        ...r,
        slNo: i + 1,
        month: monthLabel(r.date),
        dateLabel: fmtDay(r.date),
        opening: i === 0 ? DT_OPENING_BALANCE : 0,
        physical,
        remarks: remarksMap[r.date] || '',
      };
    });
  }, [movements, remarksMap]);

  const quickRange = useMemo(() => getQuickRange(quickFilter, customFrom, customTo), [quickFilter, customFrom, customTo]);
  const quickActive = quickFilter !== 'all' && (quickRange.from !== '' || quickRange.to !== '');

  const uniqueValues = useMemo(() => {
    const vals = {};
    DT_COLUMNS.forEach((col) => {
      vals[col.key] = [...new Set(allRows.map((r) => dtCellText(r, col.key)))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    });
    return vals;
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return allRows.filter((row) => {
      if (quickActive) {
        if (quickRange.from && row.date < quickRange.from) return false;
        if (quickRange.to && row.date > quickRange.to) return false;
      }
      if (q && !DT_COLUMNS.some((c) => dtCellText(row, c.key).toLowerCase().includes(q))) return false;
      for (const key in excelFilters) {
        if (!excelFilters[key].has(dtCellText(row, key))) return false;
      }
      return true;
    });
  }, [allRows, quickActive, quickRange, globalSearch, excelFilters]);

  const sumRows = (rows) => {
    const t = {};
    DT_NUMERIC_KEYS.forEach((k) => { t[k] = rows.reduce((s, r) => s + (Number(r[k]) || 0), 0); });
    return t;
  };
  const totalSums = useMemo(() => sumRows(allRows), [allRows]);
  const filteredSums = useMemo(() => sumRows(filteredRows), [filteredRows]);

  const hasActiveFilter = quickActive || globalSearch.trim() !== '' || Object.keys(excelFilters).length > 0;

  const handleExport = () => {
    const filtered = DT_COLUMNS.filter((c) => excelFilters[c.key]).map((c) => c.label);
    const info = [
      `Generated: ${new Date().toLocaleString('en-GB')}`,
      `Days: ${filteredRows.length} of ${allRows.length}`,
      quickActive && `Period: ${quickRange.from ? fmtDay(quickRange.from) : 'Start'} to ${quickRange.to ? fmtDay(quickRange.to) : 'Today'}`,
      globalSearch.trim() && `Search: ${globalSearch.trim()}`,
      filtered.length > 0 && `Filtered by: ${filtered.join(', ')}`,
      loadError && 'WARNING: data is incomplete (loading failed)',
    ].filter(Boolean).join('   |   ');

    return exportExcel({
      fileName: 'Yarn_Daily_Transaction',
      sheetName: 'Daily Transaction',
      title: 'DAILY YARN TRANSACTION',
      info,
      totalLabel: 'TOTAL',
      columns: DT_COLUMNS.map((c) => ({
        ...c,
        key: c.key === 'dateLabel' ? 'date' : c.key,
        date: c.key === 'dateLabel',
        color: c.color || '#000000',
        align: c.key === 'remarks' ? 'left' : 'center',
        numFmt: c.key === 'opening' ? '#,##0.00' : undefined,
      })),
      // the opening balance belongs to the first day only
      rows: filteredRows.map((r) => ({ ...r, opening: r.slNo === 1 ? r.opening : null })),
    });
  };

  const applyFilter = (colKey, set) => {
    const all = openValues.length;
    setExcelFilters((prev) => {
      const next = { ...prev };
      if (set.size === 0 || set.size === all) delete next[colKey];
      else next[colKey] = set;
      return next;
    });
    closeFilter();
  };

  const handleClear = () => {
    setGlobalSearch('');
    setExcelFilters({});
    setQuickFilter('all');
    setCustomFrom('');
    setCustomTo('');
    closeFilter();
  };

  /* Remarks editing */
  const isDirty = useMemo(() => {
    const keys = new Set([...Object.keys(remarksMap), ...Object.keys(savedRemarks)]);
    for (const k of keys) if ((remarksMap[k] || '') !== (savedRemarks[k] || '')) return true;
    return false;
  }, [remarksMap, savedRemarks]);

  const startEdit = (date, current) => { setEditingOriginal(current || ''); setEditingDate(date); };
  const updateRemarks = (date, value) => setRemarksMap((prev) => ({ ...prev, [date]: value }));
  const commitEdit = () => setEditingDate(null);
  const cancelEdit = (date) => {
    setRemarksMap((prev) => ({ ...prev, [date]: editingOriginal }));
    setEditingDate(null);
  };
  const handleRemarksKey = (e, date) => {
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(date); }
  };
  const handleSave = () => setSavedRemarks(remarksMap);
  const handleDiscard = () => { setRemarksMap(savedRemarks); setEditingDate(null); };

  useEffect(() => {
    if (editingDate !== null && remarksInputRef.current) remarksInputRef.current.focus();
  }, [editingDate]);

  /* Make the table box reach the bottom of the screen (re-measured after every render and on resize) */
  const measureTable = useCallback(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    const h = Math.max(260, Math.floor(window.innerHeight - top - DT_BOTTOM_GAP));
    setTableHeight((prev) => (Math.abs(prev - h) > 1 ? h : prev));
  }, []);

  useLayoutEffect(() => {
    measureTable();
  });

  useEffect(() => {
    window.addEventListener('resize', measureTable);
    return () => window.removeEventListener('resize', measureTable);
  }, [measureTable]);

  const S = {
    panel: { background: '#fff', border: '1px solid #d0d0d0', borderRadius: 6, padding: '8px 12px', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
    quickLabel: { fontSize: 12, fontWeight: 700, color: '#666', textTransform: 'uppercase', letterSpacing: 0.5, marginRight: 4 },
    pill: (active) => ({ padding: '5px 14px', fontSize: 12, fontWeight: 600, borderRadius: 999, cursor: 'pointer', border: `1px solid ${active ? '#1a73e8' : '#d0d0d0'}`, background: active ? '#1a73e8' : '#fff', color: active ? '#fff' : '#444' }),
    dateInput: { padding: '4px 8px', border: '1px solid #d0d0d0', borderRadius: 4, fontSize: 12 },
    searchBox: { display: 'flex', alignItems: 'center', border: '1px solid #d0d0d0', borderRadius: 4, padding: '5px 12px', flex: 1, maxWidth: 380, background: '#fff' },
    searchInput: { border: 'none', outline: 'none', fontSize: 13, flex: 1, background: 'transparent' },
    btnGhost: { background: '#fff', color: '#555', border: '1px solid #d0d0d0', padding: '6px 16px', borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13 },
    btnSave: { background: '#1a73e8', color: '#fff', border: 'none', padding: '6px 16px', borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13 },
    btnDiscard: { background: '#fff', color: '#c0392b', border: '1px solid #e0b4b4', padding: '6px 16px', borderRadius: 4, cursor: 'pointer', fontWeight: 600, fontSize: 13 },
    // Table box: full width, height = rest of the screen
    wrapper: { height: tableHeight, overflow: 'auto', background: '#fff', border: '1px solid #000', position: 'relative' },
    table: { width: '100%', minWidth: DT_TABLE_MIN_WIDTH, tableLayout: 'fixed', borderCollapse: 'separate', borderSpacing: 0 },
    sumLabel: (top) => ({ position: 'sticky', top, zIndex: 4, height: DT_SUM_ROW_H, background: '#F4B183', color: '#7030A0', fontWeight: 700, fontSize: 12, textAlign: 'right', padding: '0 8px', borderRight: '1px solid #fff', borderBottom: '1px solid #fff', whiteSpace: 'nowrap' }),
    sumCell: (top) => ({ position: 'sticky', top, zIndex: 4, height: DT_SUM_ROW_H, background: '#F4B183', color: '#7030A0', fontWeight: 700, fontSize: 12, textAlign: 'center', padding: '0 4px', borderRight: '1px solid #fff', borderBottom: '1px solid #fff', whiteSpace: 'nowrap' }),
    sumBlank: (top) => ({ position: 'sticky', top, zIndex: 4, height: DT_SUM_ROW_H, background: '#fff', borderBottom: '1px solid #fff' }),
    th: (bg, color) => ({ position: 'sticky', top: DT_SUM_ROW_H * 2, zIndex: 3, height: DT_HEAD_ROW_H, background: bg, color: color || '#000', fontWeight: 700, fontSize: 12, textAlign: 'center', padding: '4px 4px', border: '1px solid #000', userSelect: 'none' }),
    thInner: { display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2, height: '100%' },
    filterBtn: (active) => ({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '2px 4px', borderRadius: 3, background: active ? '#e8f0fe' : '#fff', border: '1px solid #999', cursor: 'pointer', flexShrink: 0 }),
    td: { padding: '10px 6px', fontSize: 13, textAlign: 'center', color: '#000', fontWeight: 600, background: '#fff', border: '1px solid #000', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
    tdNum: { textAlign: 'right', paddingRight: 10, fontVariantNumeric: 'tabular-nums' },
    tdRemarks: { padding: 0, background: '#fff', border: '1px solid #000', cursor: 'text', textAlign: 'left' },
    footLabel: { position: 'sticky', bottom: 0, zIndex: 4, height: DT_FOOTER_ROW_H, background: '#F4B183', color: '#7030A0', fontWeight: 700, fontSize: 12, textAlign: 'right', padding: '0 10px', borderTop: '2px solid #000', borderRight: '1px solid #fff' },
    footCell: { position: 'sticky', bottom: 0, zIndex: 4, height: DT_FOOTER_ROW_H, background: '#F4B183', color: '#7030A0', fontWeight: 700, fontSize: 12, textAlign: 'right', padding: '0 10px', borderTop: '2px solid #000', borderRight: '1px solid #fff', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  };

  return (
    <>
      {/* Quick filter */}
      <div style={S.panel}>
        <span style={S.quickLabel}>Quick Filter:</span>
        {DT_QUICK_FILTERS.map((q) => (
          <button key={q.key} type="button" style={S.pill(quickFilter === q.key)} onClick={() => { closeFilter(); setQuickFilter(q.key); }}>
            {q.label}
          </button>
        ))}
        {quickFilter === 'custom' && (
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 8, fontSize: 12, fontWeight: 600, color: '#555' }}>
            From
            <input type="date" style={S.dateInput} value={customFrom} max={customTo || undefined} onChange={(e) => setCustomFrom(e.target.value)} />
            To
            <input type="date" style={S.dateInput} value={customTo} min={customFrom || undefined} onChange={(e) => setCustomTo(e.target.value)} />
          </span>
        )}
        {quickActive && (
          <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: '#1a73e8' }}>
            {quickRange.from ? fmtDay(quickRange.from) : 'Start'} – {quickRange.to ? fmtDay(quickRange.to) : 'Today'}
          </span>
        )}
      </div>

      {/* Search + Save/Discard + Export */}
      <div style={{ ...S.panel, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, flexWrap: 'wrap' }}>
          <div style={S.searchBox}>
            <span style={{ marginRight: 6, color: '#888' }}>🔍</span>
            <input
              type="text"
              placeholder="Search month, date, quantity, remarks..."
              style={S.searchInput}
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
            />
          </div>
          {hasActiveFilter && <button style={S.btnGhost} onClick={handleClear}>Clear</button>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {isDirty && (
            <>
              <span style={{ fontSize: 13, fontWeight: 600, color: '#dc2626' }}>● Unsaved Changes</span>
              <button style={S.btnDiscard} onClick={handleDiscard}>Discard</button>
              <button style={S.btnSave} onClick={handleSave}>Save</button>
            </>
          )}
          <ExportButton onExport={handleExport} disabled={loading || !filteredRows.length} />
        </div>
      </div>

      {/* Table (fills the remaining screen) */}
      <div ref={wrapperRef} style={S.wrapper} onScroll={closeFilter}>
        <table style={S.table}>
          <colgroup>
            {DT_COLUMNS.map((c, i) => (
              <col key={c.key} style={i === DT_COLUMNS.length - 1 ? undefined : { width: c.width }} />
            ))}
          </colgroup>

          <thead>
            {/* SUM OF TOTAL */}
            <tr>
              <td colSpan={DT_LABEL_SPAN - 1} style={S.sumBlank(0)} />
              <td style={S.sumLabel(0)}>SUM OF TOTAL &gt;&gt;</td>
              {DT_COLUMNS.slice(DT_LABEL_SPAN).map((c) => (
                <td key={c.key} style={c.numeric ? S.sumCell(0) : S.sumBlank(0)}>
                  {c.numeric ? fmtTotal(totalSums[c.key]) : ''}
                </td>
              ))}
            </tr>
            {/* SUM OF FILTERED */}
            <tr>
              <td colSpan={DT_LABEL_SPAN - 1} style={S.sumBlank(DT_SUM_ROW_H)} />
              <td style={S.sumLabel(DT_SUM_ROW_H)}>SUM OF FILTERED &gt;&gt;</td>
              {DT_COLUMNS.slice(DT_LABEL_SPAN).map((c) => (
                <td key={c.key} style={c.numeric ? S.sumCell(DT_SUM_ROW_H) : S.sumBlank(DT_SUM_ROW_H)}>
                  {c.numeric ? fmtTotal(filteredSums[c.key]) : ''}
                </td>
              ))}
            </tr>
            {/* Column headers */}
            <tr>
              {DT_COLUMNS.map((col) => {
                const hasFilter = !!excelFilters[col.key];
                return (
                  <th key={col.key} style={S.th(col.bg, col.color)}>
                    <div style={S.thInner}>
                      <span style={{ whiteSpace: 'normal', lineHeight: 1.25, alignSelf: 'center' }}>{col.label}</span>
                      <button
                        type="button"
                        style={S.filterBtn(hasFilter)}
                        title={`Filter ${col.label}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (openFilterCol === col.key) { closeFilter(); return; }
                          setAnchorRect(e.currentTarget.getBoundingClientRect());
                          setOpenValues(uniqueValues[col.key]);
                          setOpenFilterCol(col.key);
                        }}
                      >
                        <DtFilterIcon active={hasFilter} />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={DT_COLUMNS.length} style={{ textAlign: 'center', padding: 40, color: '#888', fontSize: 14, fontStyle: 'italic', background: '#fff' }}>
                  {loading ? 'No matches yet, still loading...' : 'No records found for the selected filters.'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr key={row.date}>
                  {DT_COLUMNS.map((col) => {
                    if (col.key === 'remarks') {
                      const isEditing = editingDate === row.date;
                      return (
                        <td
                          key={col.key}
                          style={S.tdRemarks}
                          title="Double-click to edit"
                          onDoubleClick={() => startEdit(row.date, row.remarks)}
                        >
                          {isEditing ? (
                            <input
                              ref={remarksInputRef}
                              type="text"
                              value={row.remarks}
                              onChange={(e) => updateRemarks(row.date, e.target.value)}
                              onBlur={commitEdit}
                              onKeyDown={(e) => handleRemarksKey(e, row.date)}
                              style={{ width: '100%', height: '100%', padding: '10px 8px', fontSize: 13, border: 'none', outline: 'none', background: '#eff6ff', boxSizing: 'border-box' }}
                            />
                          ) : (
                            <span style={{ display: 'block', padding: '10px 8px', minHeight: 20, fontSize: 13, fontWeight: 600 }}>{row.remarks}</span>
                          )}
                        </td>
                      );
                    }
                    return (
                      <td key={col.key} style={{ ...S.td, ...(col.numeric ? S.tdNum : {}) }}>
                        {dtCellText(row, col.key)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>

          <tfoot>
            <tr>
              <td colSpan={DT_LABEL_SPAN} style={S.footLabel}>
                {hasActiveFilter ? 'TOTAL (FILTERED) >>' : 'TOTAL >>'}
              </td>
              {DT_COLUMNS.slice(DT_LABEL_SPAN).map((c) => (
                <td key={c.key} style={S.footCell}>
                  {c.numeric ? fmtTotal(filteredSums[c.key]) : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <div style={{ paddingTop: 6, fontSize: 12, color: '#666', textAlign: 'right', fontWeight: 600 }}>
        Showing <strong>{filteredRows.length}</strong> of <strong>{allRows.length}</strong> days
      </div>

      {openFilterCol && (
        <DtFilterPopover
          key={openFilterCol}
          values={openValues}
          activeSet={excelFilters[openFilterCol]}
          anchorRect={anchorRect}
          onApply={(set) => applyFilter(openFilterCol, set)}
          onClose={closeFilter}
        />
      )}
    </>
  );
};

/* ======================================================================== */
/* ==========================  MAIN COMPONENT  ============================ */
/* ======================================================================== */

// percent is null until the API sends a total count
const ProgressBar = ({ percent, label }) => (
  <div style={{ width: '100%' }}>
    <style>{`
      @keyframes ymr-slide { from { transform: translateX(-100%); } to { transform: translateX(350%); } }
      .ymr-slide { animation: ymr-slide 1.3s linear infinite; }
      @media (prefers-reduced-motion: reduce) { .ymr-slide { animation: none; } }
    `}</style>
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? undefined} style={{ height: 8, borderRadius: 999, background: '#d2e3fc', overflow: 'hidden' }}>
      <div
        className={percent === null ? 'ymr-slide' : undefined}
        style={{ height: '100%', width: `${percent ?? 30}%`, background: percent === 100 ? '#2e7d32' : '#1a73e8', borderRadius: 999, transition: 'width 0.3s' }}
      />
    </div>
    <div style={{ marginTop: 6, fontSize: 13, fontWeight: 600, color: percent === 100 ? '#2e7d32' : '#1a73e8' }}>
      {percent === null ? '' : `${percent}% - `}{label}
    </div>
  </div>
);

const YarnMovementReport = () => {
  // Tabs (new)
  const [activeTab, setActiveTab] = useState('movement');

  // `data` is the working copy (includes any unsaved edits).
  // `savedData` is the last-saved baseline that Discard reverts back to.
  const [data, setData] = useState(() => cache.recent.rows);
  const [savedData, setSavedData] = useState(() => cache.recent.rows);
  const [isDirty, setIsDirty] = useState(false);
  const [allHistory, setAllHistory] = useState(false);
  const { loading, error: loadError, loaded, total, retry, refresh, remember } = useProgressiveMovements(setData, setSavedData, allHistory);

  const [wrapText, setWrapText] = useState(true);
  const [monthFilter, setMonthFilter] = useState('');
  const [globalSearch, setGlobalSearch] = useState('');
  const [excelFilters, setExcelFilters] = useState({});
  const [activeFilterCol, setActiveFilterCol] = useState(null);
  const [filterOptions, setFilterOptions] = useState([]); // filter list frozen while the dropdown is open
  const [filterSearchText, setFilterSearchText] = useState('');
  const [tempFilterSelection, setTempFilterSelection] = useState(null);
  const [dropdownCoords, setDropdownCoords] = useState({ x: 0, y: 0 });

  // Scroll loading: how many rows are rendered right now
  const [visibleCount, setVisibleCount] = useState(INITIAL_ROWS);
  const tableWrapRef = useRef(null);

  // Remarks inline editing
  const [editingRemarksId, setEditingRemarksId] = useState(null);
  const [editingOriginalRemarks, setEditingOriginalRemarks] = useState('');
  const remarksInputRef = useRef(null);

  // Filtering waits until typing pauses
  const [search, setSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearch(globalSearch), 250);
    return () => clearTimeout(t);
  }, [globalSearch]);

  // Built only for the column being opened, not for all columns on every update
  const getColumnValues = (key) =>
    [...new Set(data.map(d => cellText(d, key)))]
      .sort(new Intl.Collator(undefined, { numeric: true }).compare);

  const filteredData = useMemo(() => {
    return data.filter(row => {
      if (monthFilter) {
        const rowMonth = row.date.substring(0, 7);
        if (rowMonth !== monthFilter) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const match = COLUMNS.some(col =>
          String(row[col.key] || '').toLowerCase().includes(q)
        );
        if (!match) return false;
      }
      for (const key in excelFilters) {
        if (!excelFilters[key].has(cellText(row, key))) {
          return false;
        }
      }
      return true;
    });
  }, [data, monthFilter, search, excelFilters]);

  // Only this slice is rendered; more rows are added while scrolling
  const visibleRows = useMemo(() => filteredData.slice(0, visibleCount), [filteredData, visibleCount]);
  const hasMoreRows = visibleCount < filteredData.length;

  const calcTotals = (rows) => {
    const totals = {};
    NUMERIC_KEYS.forEach(k => {
      totals[k] = rows.reduce((sum, row) => sum + (parseFloat(row[k]) || 0), 0);
    });
    return totals;
  };

  // Footer sub-total reflects ALL currently filtered rows (not only the rendered ones).
  const filteredTotals = useMemo(() => calcTotals(filteredData), [filteredData]);
  // Quick Summary always reflects every record, regardless of search/filters.
  const grandTotals = useMemo(() => calcTotals(data), [data]);

  const monthOptions = useMemo(() => {
    return [...new Set(data.map(d => d.date.substring(0, 7)).filter(Boolean))].sort();
  }, [data]);

  // Exports every filtered row, not only the rows rendered so far
  const handleExport = () => {
    const filtered = COLUMNS.filter((c) => excelFilters[c.key]).map((c) => c.label);
    const info = [
      `Generated: ${new Date().toLocaleString('en-GB')}`,
      `Records: ${filteredData.length} of ${data.length}`,
      allHistory ? 'All history' : `From ${monthLabel(DT_OPENING_DATE)} onward`,
      monthFilter && `Month: ${monthFilter}`,
      search.trim() && `Search: ${search.trim()}`,
      filtered.length > 0 && `Filtered by: ${filtered.join(', ')}`,
      loadError && 'WARNING: data is incomplete (loading failed)',
    ].filter(Boolean).join('   |   ');
    const colorOf = (key) => SUMMARY_CARDS.find((s) => s.key === key)?.color;

    return exportExcel({
      fileName: 'Yarn_Movement_Report',
      sheetName: 'Yarn Movement',
      title: 'YARN MOVEMENT REPORT',
      info,
      totalLabel: 'SUB-TOTAL',
      cards: SUMMARY_CARDS.map((s) => ({ label: s.label, value: filteredTotals[s.key] || 0, color: s.color })),
      columns: COLUMNS.map((c) => ({
        ...c,
        numeric: c.type === 'numeric',
        date: c.type === 'date',
        bg: colorOf(c.key),
        align: c.key === 'remarks' || c.key === 'supplierName' ? 'left' : 'center',
      })),
      rows: filteredData,
    });
  };

  // A search / filter / month change starts again at the top (new pages arriving do not)
  useEffect(() => {
    setVisibleCount(INITIAL_ROWS);
    if (tableWrapRef.current) tableWrapRef.current.scrollTop = 0;
  }, [monthFilter, search, excelFilters]);

  const loadMoreIfNeeded = useCallback(() => {
    const el = tableWrapRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 250) {
      setVisibleCount((c) => (c < filteredData.length ? c + LOAD_MORE_ROWS : c));
    }
  }, [filteredData.length]);

  // if the rendered rows do not fill the box yet (tall screens), keep adding rows
  useEffect(() => {
    loadMoreIfNeeded();
  }, [visibleCount, loadMoreIfNeeded, activeTab]);

  const FILTER_DROPDOWN_WIDTH = 220;
  const FILTER_DROPDOWN_MAX_HEIGHT = 350;

  const openExcelFilter = (colKey, e) => {
    e.preventDefault();
    e.stopPropagation();

    const rect = e.currentTarget.getBoundingClientRect();

    // Clamp horizontally so the dropdown never runs off the right edge of the
    // viewport (this is what was pushing it "to the other side" on right-most columns).
    let x = rect.left;
    if (x + FILTER_DROPDOWN_WIDTH > window.innerWidth) {
      x = window.innerWidth - FILTER_DROPDOWN_WIDTH - 8;
    }
    if (x < 8) x = 8;

    // Flip above the button if there isn't enough room below.
    const spaceBelow = window.innerHeight - rect.bottom;
    let y;
    if (spaceBelow < FILTER_DROPDOWN_MAX_HEIGHT && rect.top > FILTER_DROPDOWN_MAX_HEIGHT) {
      y = rect.top - FILTER_DROPDOWN_MAX_HEIGHT - 5;
      if (y < 8) y = 8;
    } else {
      y = rect.bottom + 5;
    }

    setDropdownCoords({ x, y });

    const values = getColumnValues(colKey);
    const current = excelFilters[colKey] || new Set(values);
    setFilterOptions(values);
    setTempFilterSelection(new Set(current));
    setFilterSearchText('');
    setActiveFilterCol(colKey);
  };

  const applyExcelFilter = () => {
    if (activeFilterCol) {
      const allCount = filterOptions.length;
      const selected = new Set(tempFilterSelection);
      setExcelFilters(prev => {
        const next = { ...prev };
        // everything selected (or nothing selected) = no filter on this column
        if (selected.size === 0 || selected.size === allCount) delete next[activeFilterCol];
        else next[activeFilterCol] = selected;
        return next;
      });
    }
    setActiveFilterCol(null);
  };

  const cancelExcelFilter = () => {
    setActiveFilterCol(null);
    setTempFilterSelection(null);
  };

  const toggleTempValue = (value) => {
    setTempFilterSelection(prev => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const selectAllTemp = () => {
    if (tempFilterSelection.size === filterOptions.length) {
      setTempFilterSelection(new Set());
    } else {
      setTempFilterSelection(new Set(filterOptions));
    }
  };

  const clearAllFilters = () => {
    setExcelFilters({});
    setMonthFilter('');
    setGlobalSearch('');
  };

  /* ------------------------- Remarks editing ------------------------- */
  const startEditRemarks = (id, currentValue) => {
    setEditingOriginalRemarks(currentValue || '');
    setEditingRemarksId(id);
  };

  const updateRemarks = (id, value) => {
    setData(prev => prev.map(row => (row.id === id ? { ...row, remarks: value } : row)));
    setIsDirty(true);
  };

  const commitRemarksEdit = () => {
    setEditingRemarksId(null);
  };

  const cancelRemarksEdit = (id) => {
    setData(prev => prev.map(row => (row.id === id ? { ...row, remarks: editingOriginalRemarks } : row)));
    setEditingRemarksId(null);
  };

  const handleRemarksKeyDown = (e, id) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRemarksEdit();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRemarksEdit(id);
    }
  };

  /* --------------------------- Save / Discard --------------------------- */
  const handleSave = () => {
    setSavedData(data);
    remember(data);
    setIsDirty(false);
  };

  const handleDiscard = () => {
    setData(savedData);
    setIsDirty(false);
    setEditingRemarksId(null);
  };

  const FilterIcon = ({ active }) => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill={active ? '#1a73e8' : 'none'} stroke={active ? '#1a73e8' : '#666'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
  );

  const styles = {
    // Daily Transaction uses a tighter page padding so the table gets the full width
    container: { fontFamily: "'Segoe UI', Tahoma, sans-serif", padding: activeTab === 'dailyTransaction' ? '12px' : '24px', background: '#f5f7fa', minHeight: '100vh', boxSizing: 'border-box' },
    title: { fontSize: '26px', fontWeight: 700, color: '#000', marginBottom: activeTab === 'dailyTransaction' ? '8px' : '20px' },
    // Tabs (new)
    tabBar: { display: 'flex', alignItems: 'flex-end', gap: '4px', marginBottom: activeTab === 'dailyTransaction' ? '8px' : '16px', borderBottom: '1px solid #d0d0d0' },
    tab: (active) => ({
      padding: '9px 18px', fontSize: '13px', fontWeight: 700, cursor: 'pointer',
      borderRadius: '6px 6px 0 0', border: '1px solid', borderBottom: 'none',
      borderColor: active ? '#d0d0d0' : 'transparent',
      background: active ? '#fff' : '#eceff3',
      color: active ? '#1a73e8' : '#555',
      marginBottom: active ? '-1px' : 0,
    }),
    statusBar: (isError) => ({ padding: '8px 12px', marginBottom: '8px', borderRadius: '6px', fontSize: '13px', fontWeight: 600, background: isError ? '#fef2f2' : '#e8f0fe', color: isError ? '#991b1b' : '#1a73e8' }),
    summarySection: { marginBottom: '20px' },
    summaryTitle: { fontSize: '16px', fontWeight: 700, color: '#000', borderLeft: '4px solid #1a73e8', paddingLeft: '10px', marginBottom: '14px' },
    summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' },
    summaryCard: (color) => ({
      background: '#fff',
      borderRadius: '6px',
      padding: '18px 22px',
      border: '1px solid #d0d0d0',
      borderLeft: `5px solid ${color}`,
    }),
    summaryLabel: { fontSize: '11px', color: '#666', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '6px', fontWeight: 700 },
    summaryValue: { fontSize: '26px', fontWeight: 700, color: '#000' },
    toolbar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px', background: '#fff', padding: '12px 16px', borderRadius: '6px', border: '1px solid #d0d0d0' },
    toolbarLeft: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', flex: 1 },
    toolbarRight: { display: 'flex', alignItems: 'center', gap: '10px' },
    searchBox: { display: 'flex', alignItems: 'center', background: '#fff', borderRadius: '4px', border: '1px solid #d0d0d0', padding: '6px 12px', flex: 1, maxWidth: '400px' },
    searchInput: { border: 'none', background: 'transparent', outline: 'none', fontSize: '13px', flex: 1, padding: '4px' },
    searchBtn: { background: '#1a73e8', color: '#fff', border: 'none', padding: '8px 18px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' },
    clearBtn: { background: '#fff', color: '#555', border: '1px solid #d0d0d0', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' },
    saveBtn: { background: '#1a73e8', color: '#fff', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' },
    discardBtn: { background: '#fff', color: '#c0392b', border: '1px solid #e0b4b4', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' },
    wrapBtn: (active) => ({
      padding: '8px 16px', borderRadius: '4px', border: '1px solid #d0d0d0', cursor: 'pointer', fontWeight: 600, fontSize: '13px',
      background: active ? '#e8f5e9' : '#fff', color: active ? '#2e7d32' : '#555',
    }),
    monthSelect: { padding: '8px 12px', borderRadius: '4px', border: '1px solid #d0d0d0', fontSize: '13px', outline: 'none', background: '#fff', cursor: 'pointer' },
    // The table box scrolls inside itself, so the header (top) and footer (bottom) can stay fixed
    tableWrapper: { overflow: 'auto', maxHeight: 'calc(100vh - 220px)', minHeight: '320px', background: '#fff', borderRadius: '6px', border: '1px solid #d1d5db', position: 'relative' },
    table: { width: '100%', borderCollapse: 'separate', borderSpacing: 0, minWidth: '1900px' },
    th: { padding: '10px 6px', fontSize: '11px', fontWeight: 700, color: '#374151', textAlign: 'center', position: 'sticky', top: 0, zIndex: 3, userSelect: 'none', background: '#f3f4f6', borderRight: '1px solid #d1d5db', borderBottom: '2px solid #d1d5db' },
    thContent: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' },
    thLabel: (wrap) => ({ whiteSpace: wrap ? 'normal' : 'nowrap', lineHeight: '1.3' }),
    filterBtn: (active) => ({
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2px 4px',
      borderRadius: '3px',
      background: active ? '#e8f0fe' : 'transparent',
      cursor: 'pointer',
      border: 'none',
      marginLeft: '2px',
    }),
    filterDropdown: {
      position: 'fixed',
      top: dropdownCoords.y,
      left: dropdownCoords.x,
      background: '#fff',
      border: '1px solid #999',
      borderRadius: '4px',
      boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
      zIndex: 9999,
      padding: '10px',
      minWidth: '220px',
      display: 'flex',
      flexDirection: 'column',
      maxHeight: '350px',
    },
    filterSearch: { width: '100%', padding: '6px 8px', borderRadius: '3px', border: '1px solid #d0d0d0', fontSize: '12px', marginBottom: '8px', boxSizing: 'border-box', outline: 'none' },
    filterList: { overflowY: 'auto', flex: 1, maxHeight: '200px', marginBottom: '8px', border: '1px solid #d0d0d0', padding: '4px' },
    filterItem: { display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 4px', fontSize: '12px', cursor: 'pointer' },
    filterActions: { display: 'flex', justifyContent: 'flex-end', gap: '6px', borderTop: '1px solid #d0d0d0', paddingTop: '8px', marginTop: '4px' },
    filterBtnOk: { padding: '5px 14px', borderRadius: '3px', border: '1px solid #1a73e8', cursor: 'pointer', fontSize: '12px', fontWeight: 600, background: '#1a73e8', color: '#fff' },
    filterBtnCancel: { padding: '5px 14px', borderRadius: '3px', border: '1px solid #d0d0d0', cursor: 'pointer', fontSize: '12px', fontWeight: 600, background: '#fff', color: '#555' },
    td: { padding: '8px 6px', fontSize: '12px', textAlign: 'center', color: '#333', background: '#fff', borderRight: '1px solid #e5e7eb', borderBottom: '1px solid #e5e7eb' },
    tdNumeric: { fontWeight: 600, color: '#000' },
    remarksCell: { padding: 0, cursor: 'text' },
    remarksDisplay: { display: 'block', padding: '8px 6px', textAlign: 'left' },
    remarksInput: { width: '100%', height: '100%', padding: '8px 6px', fontSize: '12px', textAlign: 'left', border: 'none', outline: 'none', background: '#eff6ff', boxSizing: 'border-box' },
    footerRow: { background: '#f5f5f5' },
    footerTd: { padding: '10px 6px', fontSize: '12px', fontWeight: 700, textAlign: 'center', position: 'sticky', bottom: 0, zIndex: 3, borderTop: '2px solid #d0d0d0', borderRight: '1px solid #d1d5db', color: '#000', background: '#f5f5f5' },
    noData: { textAlign: 'center', padding: '40px', color: '#888', fontSize: '14px' },
    loadMoreRow: { textAlign: 'center', padding: '10px', color: '#1a73e8', fontSize: '12px', fontWeight: 600, background: '#fff' },
    activeFilterDot: { display: 'inline-block', width: '5px', height: '5px', background: '#1a73e8', borderRadius: '50%', marginLeft: '2px' },
    recordCount: { marginTop: '12px', fontSize: '13px', color: '#666', textAlign: 'right', fontWeight: 600 },
    overlay: {
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 9998,
      background: 'transparent',
    },
  };

  const hasActiveFilters = Object.keys(excelFilters).length > 0 || monthFilter || globalSearch;

  useEffect(() => {
    if (activeFilterCol) {
      const handleClick = (e) => {
        if (!e.target.closest('.filter-dropdown-content')) {
          setActiveFilterCol(null);
        }
      };
      const handleKey = (e) => {
        if (e.key === 'Escape') setActiveFilterCol(null);
      };
      const t = setTimeout(() => {
        document.addEventListener('mousedown', handleClick);
        document.addEventListener('keydown', handleKey);
      }, 100);
      return () => {
        clearTimeout(t);
        document.removeEventListener('mousedown', handleClick);
        document.removeEventListener('keydown', handleKey);
      };
    }
  }, [activeFilterCol]);

  useEffect(() => {
    if (editingRemarksId !== null && remarksInputRef.current) {
      remarksInputRef.current.focus();
    }
  }, [editingRemarksId]);

  // 100% only after both APIs finish
  let percent = null;
  if (!loading && !loadError) percent = 100;
  else if (total !== null) percent = total > 0 ? Math.min(99, Math.floor((loaded / total) * 100)) : 99;

  if (loading && data.length === 0) {
    return (
      <div style={{ ...styles.container, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 320, maxWidth: '100%' }}>
          <ProgressBar percent={percent} label="Loading yarn movement data..." />
        </div>
      </div>
    );
  }

  if (loadError && data.length === 0) {
    return (
      <div style={styles.container}>
        <div style={styles.statusBar(true)}>
          {loadError}
          <button style={{ ...styles.clearBtn, marginLeft: 12 }} onClick={retry}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <h1 style={styles.title}>Yarn Movement Report</h1>

      {/* Tabs */}
      <div style={styles.tabBar}>
        <button
          type="button"
          style={styles.tab(activeTab === 'movement')}
          onClick={() => { setActiveFilterCol(null); setActiveTab('movement'); }}
        >
          Yarn Movement
        </button>
        <button
          type="button"
          style={styles.tab(activeTab === 'dailyTransaction')}
          onClick={() => { setActiveFilterCol(null); setActiveTab('dailyTransaction'); }}
        >
          Daily Transaction
        </button>
      </div>

      {/* Loading progress: stays on screen after it reaches 100% */}
      {(loading || !loadError) && (
        <div role="status" style={{ marginBottom: 8 }}>
          <ProgressBar
            percent={percent}
            label={loading
              ? `${data.length.toLocaleString('en-US')} rows loaded. Totals are not final yet.`
              : `All ${data.length.toLocaleString('en-US')} rows loaded.`}
          />
        </div>
      )}
      {!loading && loadError && (
        <div role="alert" style={styles.statusBar(true)}>
          {loadError}. Totals are incomplete.
          <button style={{ ...styles.clearBtn, marginLeft: 12 }} onClick={retry}>Retry</button>
        </div>
      )}

      {activeTab === 'movement' && (
        <>
          <div style={{ marginBottom: 12, fontSize: 13, fontWeight: 600, color: '#555' }}>
            {allHistory ? 'Showing all history.' : `Showing records from ${monthLabel(DT_OPENING_DATE)} onward.`}
            <button
              style={{ ...styles.clearBtn, marginLeft: 10 }}
              onClick={() => { clearAllFilters(); setIsDirty(false); setEditingRemarksId(null); setAllHistory(!allHistory); }}
              disabled={isDirty}
              title={isDirty ? 'Save or discard your changes first' : undefined}
            >
              {allHistory ? 'Show recent only' : 'Load all history'}
            </button>
            <button style={{ ...styles.clearBtn, marginLeft: 8 }} onClick={refresh} disabled={loading || isDirty}>
              Refresh
            </button>
          </div>
          <div style={styles.summarySection}>
            <div style={styles.summaryTitle}>Quick Summary</div>
            <div style={styles.summaryGrid}>
              {SUMMARY_CARDS.map(card => (
                <div key={card.key} style={styles.summaryCard(card.color)}>
                  <div style={styles.summaryLabel}>{card.label}</div>
                  <div style={styles.summaryValue}>
                    {(grandTotals[card.key] || 0).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={styles.toolbar}>
            <div style={styles.toolbarLeft}>
              <div style={styles.searchBox}>
                <span style={{ marginRight: '6px', color: '#888' }}>🔍</span>
                <input type="text" placeholder="Search Challan, PI, Supplier, Job, Color..." style={styles.searchInput} value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} />
              </div>
              <button style={styles.searchBtn}>Search</button>
              <button style={styles.clearBtn} onClick={clearAllFilters}>Clear</button>
              {isDirty && (
                <>
                  <button style={styles.saveBtn} onClick={handleSave}>Save</button>
                  <button style={styles.discardBtn} onClick={handleDiscard}>Discard</button>
                </>
              )}
            </div>
            <div style={styles.toolbarRight}>
              <button style={styles.wrapBtn(wrapText)} onClick={() => setWrapText(!wrapText)}>
                {wrapText ? 'Wrap Text ON' : 'Wrap Text OFF'}
              </button>
              <label style={{ fontSize: '13px', color: '#555', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                Month Filter:
                <select style={styles.monthSelect} value={monthFilter} onChange={e => setMonthFilter(e.target.value)}>
                  <option value="">All Months</option>
                  {monthOptions.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <ExportButton onExport={handleExport} disabled={loading || !filteredData.length} />
            </div>
          </div>

          <div ref={tableWrapRef} style={styles.tableWrapper} onScroll={loadMoreIfNeeded}>
            <table style={styles.table}>
              <thead>
                <tr>
                  {COLUMNS.map(col => {
                    const hasFilter = !!excelFilters[col.key];
                    return (
                      <th key={col.key} style={{ ...styles.th, width: col.width }}>
                        <div style={styles.thContent}>
                          <span style={styles.thLabel(wrapText)}>{col.label}</span>
                          <button
                            style={styles.filterBtn(hasFilter)}
                            onClick={(e) => openExcelFilter(col.key, e)}
                            title="Filter"
                          >
                            <FilterIcon active={hasFilter} />
                          </button>
                          {hasFilter && <span style={styles.activeFilterDot} />}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {filteredData.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length} style={styles.noData}>
                      {loading ? 'No matches yet, still loading...' : 'No records found for the selected filters.'}
                    </td>
                  </tr>
                ) : (
                  visibleRows.map((row, idx) => (
                    <tr key={row.id} style={{ background: idx % 2 === 0 ? '#fff' : '#fafafa' }}>
                      {COLUMNS.map(col => {
                        if (col.key === 'remarks') {
                          const isEditing = editingRemarksId === row.id;
                          return (
                            <td
                              key={col.key}
                              style={{ ...styles.td, ...styles.remarksCell }}
                              onDoubleClick={() => startEditRemarks(row.id, row.remarks)}
                              title="Double-click to edit"
                            >
                              {isEditing ? (
                                <input
                                  ref={remarksInputRef}
                                  type="text"
                                  value={row.remarks || ''}
                                  onChange={(e) => updateRemarks(row.id, e.target.value)}
                                  onBlur={commitRemarksEdit}
                                  onKeyDown={(e) => handleRemarksKeyDown(e, row.id)}
                                  style={styles.remarksInput}
                                />
                              ) : (
                                <span style={{ ...styles.remarksDisplay, whiteSpace: wrapText ? 'normal' : 'nowrap' }}>{row.remarks || '-'}</span>
                              )}
                            </td>
                          );
                        }
                        return (
                          <td key={col.key} style={{ ...styles.td, ...(col.type === 'numeric' ? styles.tdNumeric : {}), whiteSpace: wrapText ? 'normal' : 'nowrap' }}>
                            {col.type === 'numeric' ? (parseFloat(row[col.key]) || 0).toFixed(2) : row[col.key] || '-'}
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
                {filteredData.length > 0 && (hasMoreRows || loading) && (
                  <tr>
                    <td colSpan={COLUMNS.length} style={styles.loadMoreRow}>
                      {hasMoreRows ? 'Scroll down for more rows' : 'Loading more records...'}
                    </td>
                  </tr>
                )}
              </tbody>

              {filteredData.length > 0 && (
                <tfoot>
                  <tr style={styles.footerRow}>
                    {COLUMNS.map(col => (
                      <td key={col.key} style={styles.footerTd}>
                        {col.key === 'date' ? <span style={{ fontWeight: 700, color: '#1a73e8' }}>SUB-TOTAL</span> :
                         NUMERIC_KEYS.includes(col.key) ? <span style={{ color: '#000', fontSize: '13px' }}>{(filteredTotals[col.key] || 0).toFixed(2)}</span> : '-'}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {activeFilterCol && tempFilterSelection && (
            <>
              <div style={styles.overlay} onClick={() => setActiveFilterCol(null)}></div>
              <div className="filter-dropdown-content" style={styles.filterDropdown}>
                <input type="text" placeholder="Search items..." style={styles.filterSearch} value={filterSearchText} onChange={e => setFilterSearchText(e.target.value)} autoFocus />
                <div style={styles.filterList}>
                  <label style={styles.filterItem}>
                    <input type="checkbox" checked={tempFilterSelection.size === filterOptions.length} onChange={selectAllTemp} />
                    <strong>(Select All)</strong>
                  </label>
                  {filterOptions.filter(v => String(v).toLowerCase().includes(filterSearchText.toLowerCase())).slice(0, 200).map(v => (
                    <label key={v} style={styles.filterItem}>
                      <input type="checkbox" checked={tempFilterSelection.has(v)} onChange={() => toggleTempValue(v)} />
                      <span>{v === '' ? '(Blank)' : v}</span>
                    </label>
                  ))}
                  {filterOptions.length > 200 && <div style={styles.filterItem}>Showing up to 200. Type to find others.</div>}
                </div>
                <div style={styles.filterActions}>
                  <button style={styles.filterBtnCancel} onClick={cancelExcelFilter}>Cancel</button>
                  <button style={styles.filterBtnOk} onClick={applyExcelFilter}>APPLY</button>
                </div>
              </div>
            </>
          )}

          <div style={styles.recordCount}>
            Showing <strong>{visibleRows.length}</strong> of <strong>{filteredData.length}</strong> records
            {hasActiveFilters && <span> (filtered from {data.length})</span>}
          </div>
        </>
      )}

      {activeTab === 'dailyTransaction' && <DailyTransactionTab movements={data} loading={loading} loadError={loadError} />}
    </div>
  );
};

export default YarnMovementReport;