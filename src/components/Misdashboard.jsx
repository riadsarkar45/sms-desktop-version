import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle, ArrowLeft, ArrowUpRight, Banknote, Boxes, Clock,
  FileSpreadsheet, Layers, Loader2, PackageCheck, RefreshCw, Scale, Scissors,
  ShieldCheck, Truck, Warehouse, X,
} from "lucide-react";
import useAxiosPrivate from "../hooks/UseAxiosPrivate";
import { useAuth } from "../auth/AuthContext";

/* ===================================================================
   DETAIL REPORTS (your existing pages, opened in a full-screen panel)
   The files are found by name anywhere under /src, so you do not need
   to write any import path. Needs Vite (import.meta.glob).
   =================================================================== */
const DETAIL_MODULES = import.meta.glob(
  "/src/**/{PartyStock,DailyTransaction,In-Transit,QuaterlyBalanceRep,Reconciliation,ExpensesReport,AssetSummary}.jsx"
);

const MissingFile = ({ name }) => (
  <div className="m-6 rounded-xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-800">
    <b>{name}.jsx</b> was not found under <code>/src</code>. Check the file name.
  </div>
);

const lazyDetail = (name) =>
  React.lazy(() => {
    const path = Object.keys(DETAIL_MODULES).find((p) => p.endsWith(`/${name}.jsx`));
    return path ? DETAIL_MODULES[path]() : Promise.resolve({ default: () => <MissingFile name={name} /> });
  });

const DETAILS = {
  partyStock: { title: "Party Stock - Glance", icon: Layers, Comp: lazyDetail("PartyStock") },
  inTransit: { title: "In-Transit Challans", icon: Truck, Comp: lazyDetail("In-Transit") },
  daily: { title: "Daily Transaction", icon: Clock, Comp: lazyDetail("DailyTransaction") },
  balance: { title: "Quarterly Party Balance", icon: Scale, Comp: lazyDetail("QuaterlyBalanceRep") },
  production: { title: "Factory Production (Daily / Weekly / Monthly)", icon: Scissors, Comp: FactoryProductionReport },
  reconciliation: { title: "Job Reconciliation", icon: ShieldCheck, Comp: lazyDetail("Reconciliation") },
  salary: { title: "Factory Salary & Expenses", icon: Banknote, Comp: lazyDetail("ExpensesReport") },
  assets: { title: "Asset Summary", icon: Boxes, Comp: lazyDetail("AssetSummary") },
};

/* ===================================================================
   HELPERS
   =================================================================== */
const num = (v) => {
  const n = Number(typeof v === "string" ? v.replace(/,/g, "") : v);
  return Number.isFinite(n) ? n : 0;
};
const round2 = (v) => {
  const n = Math.round(num(v) * 100) / 100;
  return Math.abs(n) < 0.005 ? 0 : n;
};
const fmt = (v) => num(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const compact = (v) => compactFmt.format(num(v));
const pct = (a, b) => (num(b) > 0 ? Math.round((num(a) / num(b)) * 1000) / 10 : 0);
const pad2 = (n) => String(n).padStart(2, "0");
const localDayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const utcDayKey = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};
const daysSince = (v) => {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return 0;
  const t = new Date();
  const today = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const then = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return Math.max(0, Math.round((today - then) / 864e5));
};
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isCanceled = (e) => e?.code === "ERR_CANCELED" || e?.name === "CanceledError" || e?.name === "AbortError";
const errText = (e) =>
  e?.response?.status === 403
    ? "Permission denied"
    : e?.response?.data?.message || e?.response?.data?.msg || e?.message || "Failed to load";

const extractBody = (res) => {
  const data = res?.data || res;
  if (Array.isArray(data)) return { data };
  if (data && typeof data === "object" && "data" in data && !Array.isArray(data.data)) return data.data;
  return data || {};
};
const pickRows = (body) =>
  Array.isArray(body?.data) ? body.data : Array.isArray(body?.rows) ? body.rows : Array.isArray(body?.table) ? body.table : [];

const unwrapPage = (res) => {
  const body = res?.data !== undefined && !Array.isArray(res) ? res.data : res;
  if (Array.isArray(body)) return { items: body, nextCursor: null, hasMore: false };
  if (Array.isArray(body?.data)) return { items: body.data, nextCursor: body.nextCursor ?? null, hasMore: !!body.hasMore };
  if (Array.isArray(body?.data?.data))
    return { items: body.data.data, nextCursor: body.data.nextCursor ?? null, hasMore: !!body.data.hasMore };
  return { items: [], nextCursor: null, hasMore: false };
};

/* ===================================================================
   CONFIG
   =================================================================== */
const TYPES = [
  {
    key: "knittingOrder", label: "Knitting", bar: "bg-sky-500", text: "text-sky-600",
    out: ["yarndelivery"], ret: ["yarnreturn"], recv: ["greyfabricreceived"],
  },
  {
    key: "yarnDyeingOrder", label: "Yarn Dyed", bar: "bg-violet-500", text: "text-violet-600",
    out: ["yarndeliveryforyarndye"], ret: ["yarnreturnfromyarndye"], recv: ["yarnreceivedfromyarndye"],
  },
  {
    key: "dyeingOrder", label: "Dyeing", bar: "bg-emerald-500", text: "text-emerald-600",
    out: ["greydelivery"], ret: ["greyreturn"], recv: ["greyreceived"],
  },
  {
    key: "aopOrder", label: "AOP", bar: "bg-amber-500", text: "text-amber-600",
    out: ["sentforaop"], ret: ["returnfromaop"], recv: ["receivedfromaop"],
  },
];

const YARN_STOCK_API = "/api/yarn-stock/table";
const YARN_STOCK_START_DATE = "2026-11-21"; // same as Yarn Stock Status page
const SALARY_STORAGE_KEY = "factory-salary-expenses-v1";
const MAX_ROWS = 5000;
const DELAY_DAYS = 7; // in-transit challans older than this are shown as "delayed"
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const SALARY_FACTORIES = { act: "Advanced", atl: "Apparel", mango: "Mango", sm: "SM" };

/* zoom choices of the full-screen detail panel (smaller zoom = more table rows on the screen) */
const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1];
const ZOOM_STORAGE_KEY = "mis-dashboard-detail-zoom";
const readZoom = () => {
  try {
    const v = Number(window.localStorage.getItem(ZOOM_STORAGE_KEY));
    return ZOOMS.includes(v) ? v : 1;
  } catch (e) {
    return 1;
  }
};

/* ===================================================================
   DATA LOADERS (same APIs and same rules as your pages)
   =================================================================== */

/* ---------- 1. PARTY STOCK ---------- */
const buildTotals = (f) => {
  const out = {};
  if (Array.isArray(f?.deliveryTypeWiseTotal)) {
    f.deliveryTypeWiseTotal.forEach((d) => {
      const k = norm(d?.deliveryType);
      if (k) out[k] = (out[k] || 0) + num(d?.totalQty);
    });
  } else if (f?.deliveryTotals && typeof f.deliveryTotals === "object") {
    Object.entries(f.deliveryTotals).forEach(([key, val]) => {
      const k = norm(key);
      out[k] = (out[k] || 0) + num(val);
    });
  }
  return out;
};
const pickMetric = (totals, aliases) => {
  for (const a of aliases) if (totals[a] !== undefined && num(totals[a])) return num(totals[a]);
  return 0;
};

const yarnRowStock = (row) => {
  const n = {};
  Object.keys(row || {}).forEach((k) => (n[norm(k)] = row[k]));
  const read = (aliases) => {
    for (const a of aliases) if (n[a] !== undefined && n[a] !== null && n[a] !== "") return num(n[a]);
    return 0;
  };
  const calc = row?.calculatedPhysicalBalance;
  if (calc !== undefined && calc !== null && calc !== "") return num(calc);
  return (
    read(["received", "yarnreceived", "yarnreceivedqty", "receivedqty"]) -
    read(["returnspinning", "returntospinning"]) -
    read(["deliveryknitting", "yarndeliveryqtyknitting", "yarndeliveryqty", "yarnissued"]) -
    read(["deliveryforyd"]) +
    read(["returnfromknitting", "returnreceivedqtyknitting", "returnreceivedqty", "yarnreturned"]) +
    read(["returnfromyd"])
  );
};

const loadPartyStock = async (axios, signal) => {
  const pairs = await Promise.all(
    TYPES.map(async (t) => {
      const res = await axios.get(`/api/mis-party-stock/${t.key}`, { signal });
      const body = extractBody(res);
      if (body.success === false) throw new Error(body.message || "Party stock API error");
      return [t, pickRows(body)];
    })
  );

  const types = pairs.map(([t, list]) => {
    const merged = new Map();
    list.forEach((f) => {
      const name = String(f?.factoryName ?? "").trim();
      const key = name.toLowerCase();
      if (!merged.has(key)) merged.set(key, { name, totals: {} });
      const e = merged.get(key);
      Object.entries(buildTotals(f)).forEach(([k, v]) => (e.totals[k] = (e.totals[k] || 0) + v));
    });
    const parties = [];
    merged.forEach(({ name, totals }) => {
      const out = pickMetric(totals, t.out);
      const ret = pickMetric(totals, t.ret);
      const recv = pickMetric(totals, t.recv);
      const stock = round2(out - ret - recv);
      if (out || ret || recv) parties.push({ name, stock, type: t.label, bar: t.bar });
    });
    return {
      ...t,
      stock: round2(parties.reduce((s, p) => s + p.stock, 0)),
      parties,
    };
  });

  // yarn warehouse (optional, like the Summary tab)
  let warehouse = null;
  try {
    const res = await axios.get(YARN_STOCK_API, { params: { fromDate: YARN_STOCK_START_DATE }, signal });
    const body = extractBody(res);
    const rows = pickRows(body);
    warehouse = round2(rows.reduce((s, r) => s + yarnRowStock(r), 0));
  } catch (e) {
    if (isCanceled(e)) throw e;
  }

  const topParties = types
    .flatMap((t) => t.parties)
    .filter((p) => p.stock !== 0)
    .sort((a, b) => Math.abs(b.stock) - Math.abs(a.stock))
    .slice(0, 8);

  return { types, warehouse, total: round2(types.reduce((s, t) => s + t.stock, 0)), topParties };
};

/* ---------- 2. IN-TRANSIT ---------- */
const TO_FACTORY_TYPES = ["Yarn Delivery", "Grey Delivery", "Sent For Aop"];
const isInTransit = (s) => String(s ?? "").toLowerCase().replace(/[\s_-]/g, "") === "intransit";
const FINISH_QTY_FIELDS = ["finishReceivedQty", "finishReceiveQty", "finishQty", "receivedQty", "receiveQty", "deliveryQty"];
const transitQty = (d, type) => {
  if (type === "dyeingOrder") {
    for (const f of FINISH_QTY_FIELDS) if (num(d?.[f]) > 0) return num(d[f]);
    return 0;
  }
  return num(d?.deliveryQty);
};

const flattenTransit = (items, type) => {
  const map = new Map();
  const add = (d, parent) => {
    if (!d) return;
    const status = d.deliveryStatus ?? d.status ?? parent?.deliveryStatus;
    if (!isInTransit(status)) return;
    const factory = TO_FACTORY_TYPES.includes(d.deliveryType) ? d.toFactory : d.fromFactory;
    map.set(`${d.deliveryType ?? "x"}-${d.id}`, {
      challanNo: String(d.challanNo ?? ""),
      date: d.deliveryDate,
      qty: transitQty(d, type),
      factory: String(factory || "Unknown").trim(),
    });
  };
  items.forEach((it) => (Array.isArray(it?.deliveries) ? it.deliveries.forEach((d) => add(d, it)) : add(it, null)));
  return [...map.values()];
};

const loadInTransit = async (axios, signal) => {
  const perType = await Promise.all(
    TYPES.map(async (t) => {
      const rows = new Map();
      let cursor = null;
      let capped = false;
      for (;;) {
        const params = { limit: 50 };
        if (cursor !== null && cursor !== undefined) params.cursor = cursor;
        const res = await axios.get(`/api/movement/${t.key}/inTransit`, { params, signal });
        const page = unwrapPage(res);
        flattenTransit(page.items, t.key).forEach((r) => rows.set(`${r.challanNo}|${r.factory}|${r.qty}|${r.date}`, r));
        if (!page.hasMore || page.nextCursor === null || page.nextCursor === undefined) break;
        if (rows.size >= MAX_ROWS) { capped = true; break; }
        cursor = page.nextCursor;
      }
      const list = [...rows.values()];
      const challans = new Set(list.map((r) => r.challanNo));
      const delayed = new Set(list.filter((r) => daysSince(r.date) > DELAY_DAYS).map((r) => r.challanNo));
      return {
        ...t,
        capped,
        challans: challans.size,
        qty: round2(list.reduce((s, r) => s + r.qty, 0)),
        delayedChallans: delayed.size,
        delayedQty: round2(list.filter((r) => daysSince(r.date) > DELAY_DAYS).reduce((s, r) => s + r.qty, 0)),
        list,
      };
    })
  );

  const byFactory = new Map();
  perType.forEach((t) => t.list.forEach((r) => byFactory.set(r.factory, (byFactory.get(r.factory) || 0) + r.qty)));
  const topFactories = [...byFactory.entries()]
    .map(([name, qty]) => ({ name, qty: round2(qty) }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  return {
    types: perType.map(({ list, ...rest }) => rest),
    challans: perType.reduce((s, t) => s + t.challans, 0),
    qty: round2(perType.reduce((s, t) => s + t.qty, 0)),
    delayedChallans: perType.reduce((s, t) => s + t.delayedChallans, 0),
    delayedQty: round2(perType.reduce((s, t) => s + t.delayedQty, 0)),
    capped: perType.some((t) => t.capped),
    topFactories,
  };
};

/* ---------- 3. QUARTERLY PARTY BALANCE (all time) ---------- */
const loadBalance = async (axios, signal) => {
  const perType = await Promise.all(
    TYPES.map(async (t) => {
      const res = await axios.get(`/api/quarterly-balance/${t.key}/summary`, {
        params: { start: "1900-01-01", next: "2999-01-01" },
        signal,
      });
      const list = Array.isArray(res?.data?.data) ? res.data.data : [];
      const parties = list.map((r) => ({ name: r.name || "Unknown", closing: round2(r.closing), challans: num(r.challans) }));
      return {
        ...t,
        parties,
        closing: round2(parties.reduce((s, p) => s + p.closing, 0)),
        challans: parties.reduce((s, p) => s + p.challans, 0),
        negative: parties.filter((p) => p.closing < -0.005).length,
      };
    })
  );
  const topParties = perType
    .flatMap((t) => t.parties.map((p) => ({ ...p, type: t.label, bar: t.bar })))
    .filter((p) => p.closing !== 0)
    .sort((a, b) => Math.abs(b.closing) - Math.abs(a.closing))
    .slice(0, 6);
  return {
    types: perType.map(({ parties, ...rest }) => ({ ...rest, partyCount: parties.length })),
    total: round2(perType.reduce((s, t) => s + t.closing, 0)),
    negative: perType.reduce((s, t) => s + t.negative, 0),
    topParties,
  };
};

/* ---------- 4. DAILY TRANSACTION (today + this month) ---------- */
const EXACT_KIND = {
  yarndelivery: "delivery", greydelivery: "delivery", sentforaop: "delivery", yarndeliveryforyarndye: "delivery",
  yarnreturn: "ret", greyreturn: "ret", aopreturn: "ret", returnfromaop: "ret", yarnreturnfromyarndye: "ret",
  greyfabricreceived: "recv", greigereceived: "recv", greyreceived: "recv", receivedfromaop: "recv", yarnreceivedfromyarndye: "recv",
};
const classifyKind = (dv) => {
  const t = norm(dv?.deliveryType);
  if (EXACT_KIND[t]) return EXACT_KIND[t];
  if (t.includes("finish")) return "other";
  if (t.includes("return")) return "ret";
  if (t.includes("received") || t.includes("rcvd")) return "recv";
  if (t.includes("delivery") || t.includes("sentfor")) return "delivery";
  return "recv";
};

const loadDaily = async (axios, signal) => {
  const now = new Date();
  const today = localDayKey(now);
  const y = new Date(now); y.setDate(y.getDate() - 1);
  const yesterday = localDayKey(y);
  const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  // the month before is also loaded when yesterday belongs to it
  const months = Array.from(new Set([month, yesterday.slice(0, 7)])).join(",");

  const perType = await Promise.all(
    TYPES.map(async (t) => {
      const agg = {
        today: { delivery: 0, ret: 0, recv: 0, challans: new Set() },
        yesterday: { delivery: 0, ret: 0, recv: 0, challans: new Set() },
        month: { delivery: 0, ret: 0, recv: 0, challans: new Set() },
      };
      let cursor = null;
      let pages = 0;
      do {
        const qp = new URLSearchParams();
        qp.append("limit", "100");
        if (cursor !== null && cursor !== undefined) qp.append("cursor", String(cursor));
        qp.append("challanMonths", months);
        const res = await axios.get(`/api/challan-movement/${t.key}?${qp.toString()}`, { signal });
        const page = unwrapPage(res);
        page.items.forEach((item) => {
          const dvs = Array.isArray(item?.deliveries) && item.deliveries.length ? item.deliveries : item?.challanNo != null ? [item] : [];
          dvs.forEach((dv) => {
            if (dv?.challanNo === undefined || dv?.challanNo === null) return;
            const kind = classifyKind(dv);
            if (kind === "other") return;
            const day = utcDayKey(dv.deliveryDate || dv.challanDate || item?.deliveryDate);
            if (!day) return;
            const qty = num(dv.deliveryQty ?? dv.totalQty ?? dv.qty);
            const id = `${day}|${dv.challanNo}`;
            if (day === today) { agg.today[kind] += qty; agg.today.challans.add(id); }
            if (day === yesterday) { agg.yesterday[kind] += qty; agg.yesterday.challans.add(id); }
            if (day.startsWith(month)) { agg.month[kind] += qty; agg.month.challans.add(id); }
          });
        });
        pages += 1;
        cursor = page.hasMore && page.nextCursor !== null && page.nextCursor !== undefined ? page.nextCursor : null;
      } while (cursor !== null && pages < 60);

      const shape = (a) => ({
        delivery: round2(a.delivery), ret: round2(a.ret), recv: round2(a.recv), challans: a.challans.size,
      });
      return { ...t, today: shape(agg.today), yesterday: shape(agg.yesterday), month: shape(agg.month) };
    })
  );

  const sum = (pick) => perType.reduce((s, t) => s + pick(t), 0);
  return {
    types: perType,
    todayChallans: sum((t) => t.today.challans),
    yesterdayChallans: sum((t) => t.yesterday.challans),
    monthChallans: sum((t) => t.month.challans),
    todayQty: round2(sum((t) => t.today.delivery + t.today.ret + t.today.recv)),
    monthQty: round2(sum((t) => t.month.delivery + t.month.ret + t.month.recv)),
  };
};

/* ---------- 5. PRODUCTION ---------- */
const loadProduction = async (axios, signal) => {
  const res = await axios.get("/api/production-data", { signal });
  const body = res?.data;
  const box = body?.data?.jobs ? body.data : body;
  const jobs = Array.isArray(box?.jobs) ? box.jobs : [];

  const t = { order: 0, cutting: 0, input: 0, sewing: 0, finishing: 0, shipment: 0, leftover: 0 };
  const d = { cutting: 0, input: 0, sewing: 0, finishing: 0, shipment: 0 };
  let colors = 0;
  let readyJobs = 0;

  jobs.forEach((job) => {
    const list = Array.isArray(job.colors) ? job.colors : Object.values(job.colors || {});
    let jobOrder = 0;
    let jobShip = 0;
    list.forEach((c) => {
      colors += 1;
      t.order += num(c.orderQty);
      t.cutting += num(c.total?.cuttingQty);
      t.input += num(c.total?.dailyInput);
      t.sewing += num(c.total?.dailyOutput);
      t.finishing += num(c.total?.finishDeptProdQty);
      t.shipment += num(c.total?.shipmentQty);
      t.leftover += num(c.total?.plannedLeftover);
      d.cutting += num(c.today?.cuttingQty);
      d.input += num(c.today?.dailyInput);
      d.sewing += num(c.today?.dailyOutput);
      d.finishing += num(c.today?.finishDeptProdQty);
      d.shipment += num(c.today?.shipmentQty);
      jobOrder += num(c.orderQty);
      jobShip += num(c.total?.shipmentQty);
    });
    if (jobOrder > 0 && jobShip >= jobOrder) readyJobs += 1;
  });

  return { jobs: jobs.length, colors, shippedJobs: readyJobs, total: t, today: d };
};

/* ---------- 6. ASSETS ---------- */
const loadAssets = async (axios, signal, station) => {
  if (!station) throw new Error("Working station not found for this user");
  const seen = new Map();
  let cursor = null;
  let capped = false;
  for (;;) {
    const params = { limit: 100 };
    if (cursor !== null && cursor !== undefined) params.cursor = cursor;
    const res = await axios.get(`/api/asset-items/${station}`, { params, signal });
    const page = unwrapPage(res);
    page.items.forEach((it, i) => seen.set(it.id ?? `r-${seen.size}-${i}`, it));
    if (!page.hasMore || page.nextCursor === null || page.nextCursor === undefined) break;
    if (seen.size >= MAX_ROWS) { capped = true; break; }
    cursor = page.nextCursor;
  }
  const a = { lines: 0, totalQty: 0, ownQty: 0, ownLines: 0, ownValue: 0, rentalQty: 0, rentalLines: 0, additions: 0 };
  const byType = new Map();
  seen.forEach((it) => {
    const src = String(it.source || it.category || "").trim().toUpperCase() === "RENTAL" ? "Rental" : "Own";
    const carrying =
      num(it.openingQty) + num(it.additionsQty) - num(it.disposedQty) - num(it.sentQty) + num(it.receivedQty);
    const price = num(it.pricePerPcs ?? it.priceValue);
    a.lines += 1;
    a.totalQty += carrying;
    a.additions += num(it.additionsQty);
    if (src === "Own") { a.ownQty += carrying; a.ownLines += 1; a.ownValue += carrying * price; }
    else { a.rentalQty += carrying; a.rentalLines += 1; }
    const type = String(it.assetType || "Other");
    byType.set(type, (byType.get(type) || 0) + carrying);
  });
  const topTypes = [...byType.entries()]
    .map(([name, qty]) => ({ name, qty }))
    .sort((x, y) => y.qty - x.qty)
    .slice(0, 5);
  return { ...a, capped, topTypes };
};

/* ---------- 7. SALARY & EXPENSES (kept in this browser by that page) ---------- */
const readSalary = (year) => {
  try {
    const raw = window.localStorage.getItem(SALARY_STORAGE_KEY);
    if (!raw) return null;
    const store = JSON.parse(raw);
    if (!store || !store.cells) return null;
    const byMonth = Array(12).fill(0);
    const byFactory = {};
    Object.entries(store.cells).forEach(([key, value]) => {
      const [factory, ym, rowId] = key.split("|");
      if (!ym || !ym.startsWith(`${year}-`) || String(rowId).startsWith("@")) return;
      const amount = num(value);
      byMonth[Number(ym.slice(5, 7)) - 1] += amount;
      byFactory[factory] = (byFactory[factory] || 0) + amount;
    });
    const total = byMonth.reduce((s, v) => s + v, 0);
    let last = -1;
    byMonth.forEach((v, i) => { if (v > 0) last = i; });
    return {
      year, byMonth, total,
      lastMonth: last,
      lastMonthTotal: last >= 0 ? byMonth[last] : 0,
      factories: Object.entries(byFactory)
        .map(([k, v]) => ({ name: SALARY_FACTORIES[k] || k, value: v }))
        .sort((a, b) => b.value - a.value),
    };
  } catch (e) {
    return null;
  }
};

/* ===================================================================
   FACTORY-WISE PRODUCTION REPORT (daily / weekly / monthly)
   Opens when the Production card / KPI is clicked. It replaces the old
   "Production Summary" page. Same 4 APIs as DailyCutting, DailySewing,
   DailyFinishing and DailyExport, grouped by the factory name.
   =================================================================== */
const PROD_FACTORIES = [
  { key: "sm", label: "SM SOURCING", dot: "bg-sky-500" },
  { key: "mango", label: "MANGO TEX", dot: "bg-amber-500" },
  { key: "apparel", label: "APPAREL TODAY LTD.", dot: "bg-emerald-500" },
  { key: "advanced", label: "ADVANCED COMPOSITE TEX. LTD.", dot: "bg-violet-500" },
];
const PROD_OTHER = { key: "other", label: "FACTORY NOT MATCHED", dot: "bg-slate-400" };
const PROD_METRICS = [
  { key: "cutting", label: "Cutting" },
  { key: "sewIn", label: "Sewing Input" },
  { key: "sewOut", label: "Sewing Output" },
  { key: "finRcvd", label: "Finish Rcvd" },
  { key: "finProd", label: "Finishing" },
  { key: "ship", label: "Shipment" },
];
const PROD_SOURCES = [
  { dept: "cutting", url: "/api/department-production-data/cutting" },
  { dept: "sewing", url: "/api/department-production-data/sewing-production-qty" },
  { dept: "finishing", url: "/api/department-production-data/finishing" },
  { dept: "shipment", url: "/api/department-production-data/shipment" },
];
/* where the factory name is read from in a production record (the first one found is used).
   If your API sends it somewhere else, add that path here. */
const FACTORY_NAME_PATHS = [
  ["factoryName"],
  ["factory"],
  ["styleRowId", "factoryName"],
  ["styleRowId", "factory"],
  ["styleRowId", "styleRequirement", "factoryName"],
  ["styleRowId", "styleRequirement", "factory"],
];

const readFactoryName = (item) => {
  for (const path of FACTORY_NAME_PATHS) {
    let v = item;
    for (const k of path) v = v?.[k];
    if (v && typeof v === "object") v = v.name ?? v.factoryName;
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
};

const matchFactory = (name) => {
  const n = norm(name);
  if (!n) return "other";
  if (n.includes("mango")) return "mango";
  if (n.includes("apparel") || n === "atl") return "apparel";
  if (n.includes("advanced") || n.includes("composite") || n === "act") return "advanced";
  if (n === "sm" || n.startsWith("sm")) return "sm";
  return "other";
};

const metricOf = (dept, item) => {
  const t = item?.productionType;
  if (dept === "cutting") return "cutting";
  if (dept === "sewing") {
    if (t === "sewingInputQty" || t === "dailyInput") return "sewIn";
    if (t === "sewingOutputQty" || t === "dailyOutput") return "sewOut";
    return null;
  }
  if (dept === "finishing") {
    if (t === "finishDeptRecvdQty") return "finRcvd";
    if (t === "finishDeptProdQty") return "finProd";
    return null;
  }
  if (dept === "shipment") return t === "shipmentQty" || !t ? "ship" : null;
  return null;
};

const emptyMetrics = () => ({ cutting: 0, sewIn: 0, sewOut: 0, finRcvd: 0, finProd: 0, ship: 0 });

const weekStartKey = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const diff = dt.getDay() === 0 ? 6 : dt.getDay() - 1; // week starts on Monday
  dt.setDate(dt.getDate() - diff);
  return localDayKey(dt);
};

const prettyDay = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const buildProductionReport = (datasets, ref) => {
  const keys = [...PROD_FACTORIES.map((f) => f.key), "other"];
  const make = () => Object.fromEntries(keys.map((k) => [k, emptyMetrics()]));
  const rep = { daily: make(), weekly: make(), monthly: make() };
  const wStart = weekStartKey(ref);
  const mPrefix = ref.slice(0, 7);
  const unmatched = new Set();

  datasets.forEach(({ dept, rows }) =>
    rows.forEach((item) => {
      const metric = metricOf(dept, item);
      if (!metric) return;
      const day = utcDayKey(item?.productionDate);
      if (!day || day > ref) return;
      const qty = num(item?.productionQty);
      if (!qty) return;
      const raw = readFactoryName(item);
      const f = matchFactory(raw);
      if (f === "other") unmatched.add(raw || "(blank)");
      if (day === ref) rep.daily[f][metric] += qty;
      if (day >= wStart) rep.weekly[f][metric] += qty;
      if (day.startsWith(mPrefix)) rep.monthly[f][metric] += qty;
    })
  );

  return { rep, weekStart: wStart, unmatched: [...unmatched] };
};

const prodQty = (v) => (v ? Math.round(v).toLocaleString("en-US") : "-");

const ProductionPeriodTable = ({ title, range, data }) => {
  const showOther = PROD_METRICS.some((m) => num(data.other[m.key]) > 0);
  const rows = showOther ? [...PROD_FACTORIES, PROD_OTHER] : PROD_FACTORIES;
  const totals = emptyMetrics();
  rows.forEach((f) => PROD_METRICS.forEach((m) => { totals[m.key] += data[f.key][m.key]; }));
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-slate-800">{title}</h3>
        <span className="text-xs font-semibold text-slate-500">{range}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-700 text-white">
              <th className="border border-slate-600 px-3 py-2 text-left font-semibold">FACTORY</th>
              {PROD_METRICS.map((m) => (
                <th key={m.key} className="whitespace-nowrap border border-slate-600 px-3 py-2 text-center font-semibold">
                  {m.label.toUpperCase()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((f, i) => (
              <tr key={f.key} className={i % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                <td className="whitespace-nowrap border border-slate-200 px-3 py-2.5 font-semibold text-slate-800">
                  <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${f.dot}`} />
                  {f.label}
                </td>
                {PROD_METRICS.map((m) => (
                  <td key={m.key} className="border border-slate-200 px-3 py-2.5 text-center font-semibold tabular-nums text-slate-800">
                    {prodQty(data[f.key][m.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-700 font-semibold text-white">
              <td className="border border-slate-600 px-3 py-2.5">TOTAL</td>
              {PROD_METRICS.map((m) => (
                <td key={m.key} className="border border-slate-600 px-3 py-2.5 text-center tabular-nums">
                  {prodQty(totals[m.key])}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
};

function FactoryProductionReport() {
  const axiosPrivate = useAxiosPrivate();
  const axiosRef = useRef(axiosPrivate);
  axiosRef.current = axiosPrivate;

  const [refDate, setRefDate] = useState(() => localDayKey(new Date()));
  const [reload, setReload] = useState(0);
  const [state, setState] = useState({ datasets: null, loading: true, error: "" });

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    setState((st) => ({ ...st, loading: true, error: "" }));
    Promise.all(
      PROD_SOURCES.map(async (src) => {
        const res = await axiosRef.current.get(src.url, { signal: ctrl.signal });
        const body = res?.data;
        const rows = Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [];
        return { dept: src.dept, rows };
      })
    )
      .then((datasets) => alive && setState({ datasets, loading: false, error: "" }))
      .catch((e) => {
        if (!alive || isCanceled(e)) return;
        setState({ datasets: null, loading: false, error: errText(e) });
      });
    return () => { alive = false; ctrl.abort(); };
  }, [reload]);

  const ref = refDate || localDayKey(new Date());
  const result = useMemo(
    () => (state.datasets ? buildProductionReport(state.datasets, ref) : null),
    [state.datasets, ref]
  );

  const monthName = new Date(Number(ref.slice(0, 4)), Number(ref.slice(5, 7)) - 1, 1).toLocaleDateString("en-GB", {
    month: "long", year: "numeric",
  });

  return (
    <div className="min-h-full bg-slate-100 p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Factory Wise Production</h2>
          <p className="text-sm text-slate-500">Daily, weekly and monthly report of all 4 factories</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            Report date
            <input
              type="date"
              value={refDate}
              max={localDayKey(new Date())}
              onChange={(e) => setRefDate(e.target.value)}
              className="rounded border border-slate-300 bg-white px-2 py-1.5 text-sm font-semibold text-slate-800 outline-none focus:border-emerald-500"
            />
          </label>
          <button
            type="button"
            onClick={() => setRefDate(localDayKey(new Date()))}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setReload((k) => k + 1)}
            disabled={state.loading}
            className="flex items-center gap-2 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw size={14} className={state.loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>
      </div>

      {state.error && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertTriangle size={16} /> {state.error}
          <button
            type="button"
            onClick={() => setReload((k) => k + 1)}
            className="rounded bg-red-600 px-2 py-1 text-xs font-semibold text-white hover:bg-red-700"
          >
            Retry
          </button>
        </div>
      )}

      {state.loading && !result ? (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Loader2 size={20} className="animate-spin" /> Loading production data...
        </div>
      ) : (
        result && (
          <div className="space-y-4">
            {result.unmatched.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Some records have a factory name that does not match the 4 factories, so they are shown in the
                "Factory not matched" row: <b>{result.unmatched.join(", ")}</b>
              </div>
            )}
            <ProductionPeriodTable title="Daily Report" range={prettyDay(ref)} data={result.rep.daily} />
            <ProductionPeriodTable
              title="Weekly Report"
              range={`${prettyDay(result.weekStart)} to ${prettyDay(ref)}`}
              data={result.rep.weekly}
            />
            <ProductionPeriodTable title="Monthly Report" range={monthName} data={result.rep.monthly} />
          </div>
        )
      )}
    </div>
  );
}

/* ===================================================================
   GENERIC HOOK
   =================================================================== */
const useSection = (loader, refreshKey) => {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: "" }));
    loaderRef
      .current(ctrl.signal)
      .then((data) => alive && setState({ data, loading: false, error: "" }))
      .catch((e) => {
        if (!alive || isCanceled(e)) return;
        setState({ data: null, loading: false, error: errText(e) });
      });
    return () => { alive = false; ctrl.abort(); };
  }, [refreshKey]);
  return state;
};

/* ===================================================================
   UI PARTS
   =================================================================== */
const Skeleton = () => (
  <div className="animate-pulse space-y-3 p-1">
    <div className="h-6 w-1/3 rounded bg-slate-200" />
    <div className="h-3 w-full rounded bg-slate-100" />
    <div className="h-3 w-5/6 rounded bg-slate-100" />
    <div className="h-3 w-4/6 rounded bg-slate-100" />
  </div>
);

const Panel = ({ title, subtitle, icon: Icon, tone = "text-slate-700", state, onOpen, onRetry, className = "", children }) => (
  <section
    onClick={onOpen}
    role="button"
    tabIndex={0}
    onKeyDown={(e) => e.key === "Enter" && onOpen()}
    className={`group flex cursor-pointer flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm outline-none transition hover:border-slate-300 hover:shadow-md focus:ring-2 focus:ring-emerald-300 ${className}`}
  >
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 ${tone}`}>
          <Icon size={20} />
        </div>
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
      </div>
      <span className="flex items-center gap-1 text-xs font-semibold text-slate-400 transition group-hover:text-emerald-600">
        Details <ArrowUpRight size={14} />
      </span>
    </div>
    {state.loading && !state.data ? (
      <Skeleton />
    ) : state.error ? (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
        <AlertTriangle size={14} /> {state.error}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRetry(); }}
          className="rounded bg-red-600 px-2 py-1 font-semibold text-white hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    ) : (
      children
    )}
  </section>
);

const Kpi = ({ label, value, sub, icon: Icon, color, onClick, warn }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-w-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
  >
    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white shadow ${color}`}>
      <Icon size={18} />
    </div>
    <div className="min-w-0 flex-1">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500" title={label}>{label}</p>
      <p className={`truncate text-lg font-bold leading-tight tabular-nums ${warn ? "text-rose-600" : "text-slate-900"}`}>{value}</p>
      <p className="truncate text-[10px] text-slate-500" title={typeof sub === "string" ? sub : undefined}>{sub}</p>
    </div>
  </button>
);

const HBars = ({ items, format = compact, empty = "No data" }) => {
  if (!items.length) return <p className="py-4 text-center text-xs text-slate-400">{empty}</p>;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  return (
    <div className="space-y-2.5">
      {items.map((i) => (
        <div key={i.label}>
          <div className="flex justify-between text-xs">
            <span className="truncate pr-2 text-slate-600" title={i.label}>{i.label}</span>
            <span className="font-semibold tabular-nums text-slate-800">{i.text ?? format(i.value)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-slate-100">
            <div
              className={`h-2 rounded-full ${i.value < 0 ? "bg-rose-500" : i.bar || "bg-emerald-500"}`}
              style={{ width: `${Math.max(2, (Math.abs(i.value) / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

const MiniStat = ({ label, value, tone = "text-slate-900" }) => (
  <div className="rounded-xl bg-slate-50 px-3 py-2">
    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className={`text-base font-bold tabular-nums ${tone}`}>{value}</p>
  </div>
);

const ColumnChart = ({ values, labels, highlight }) => {
  const max = Math.max(1, ...values);
  const W = 600, H = 170, base = 140, bw = 28;
  const step = W / values.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1="0" x2={W} y1={base - g * 120} y2={base - g * 120} stroke="#e2e8f0" strokeDasharray="3 3" />
      ))}
      {values.map((v, i) => {
        const h = (v / max) * 120;
        const x = i * step + (step - bw) / 2;
        return (
          <g key={i}>
            <rect x={x} y={base - h} width={bw} height={Math.max(h, v > 0 ? 2 : 0)} rx="4"
              fill={i === highlight ? "#d97706" : "#f59e0b"} opacity={v > 0 ? 1 : 0.2}>
              <title>{`${labels[i]}: ${fmt(v)}`}</title>
            </rect>
            {v > 0 && (
              <text x={x + bw / 2} y={base - h - 4} textAnchor="middle" fontSize="9" fill="#475569">{compact(v)}</text>
            )}
            <text x={x + bw / 2} y={base + 16} textAnchor="middle" fontSize="10" fill="#64748b">{labels[i]}</text>
          </g>
        );
      })}
    </svg>
  );
};

/* ===================================================================
   DETAIL PANEL (opens the existing report page)
   Drawn on document.body (portal), so it is outside the ERP layout and
   every report measures the real screen: full screen at any resolution.
   The Zoom selector shows more table rows on the same screen (the report
   pages already measure the zoom, so their tables refit automatically).
   =================================================================== */
const DetailDrawer = ({ detailKey, onClose }) => {
  const d = DETAILS[detailKey];
  const [zoom, setZoom] = useState(readZoom);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // zoom changed: remember it and ask every report to measure its table height again
  useEffect(() => {
    try {
      window.localStorage.setItem(ZOOM_STORAGE_KEY, String(zoom));
    } catch (e) {
      /* storage not available */
    }
    const t1 = setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
    const t2 = setTimeout(() => window.dispatchEvent(new Event("resize")), 400);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [zoom]);

  if (!d) return null;
  const { Comp, icon: Icon } = d;
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex flex-col bg-slate-100">
      <div className="flex shrink-0 items-center justify-between gap-3 bg-slate-900 px-5 py-3 text-white shadow">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/20"
          >
            <ArrowLeft size={16} /> Dashboard
          </button>
          <Icon size={18} className="text-emerald-400" />
          <h2 className="text-sm font-bold uppercase tracking-wide">{d.title}</h2>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            Zoom
            <select
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="rounded-md border border-white/20 bg-slate-800 px-2 py-1 text-sm font-semibold text-white outline-none focus:border-emerald-400"
            >
              {ZOOMS.map((z) => (
                <option key={z} value={z}>{Math.round(z * 100)}%</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-white/20">
            <X size={20} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <div style={zoom === 1 ? { height: "100%" } : { zoom, height: "100%" }}>
          <Suspense
            fallback={
              <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
                <Loader2 size={20} className="animate-spin" /> Loading report...
              </div>
            }
          >
            <Comp />
          </Suspense>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ===================================================================
   MIS DASHBOARD
   =================================================================== */
const Misdashboard = () => {
  const axiosPrivate = useAxiosPrivate();
  const axiosRef = useRef(axiosPrivate);
  axiosRef.current = axiosPrivate;
  const { user } = useAuth();
  const stationRef = useRef(user?.workingStation);
  stationRef.current = user?.workingStation;

  const [refreshKey, setRefreshKey] = useState(0);
  const [openKey, setOpenKey] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(new Date());

  const partyStock = useSection((s) => loadPartyStock(axiosRef.current, s), refreshKey);
  const inTransit = useSection((s) => loadInTransit(axiosRef.current, s), refreshKey);
  const balance = useSection((s) => loadBalance(axiosRef.current, s), refreshKey);
  const daily = useSection((s) => loadDaily(axiosRef.current, s), refreshKey);
  const production = useSection((s) => loadProduction(axiosRef.current, s), refreshKey);
  const assets = useSection((s) => loadAssets(axiosRef.current, s, stationRef.current), refreshKey);

  const year = new Date().getFullYear();
  const salaryData = useMemo(() => readSalary(year), [year, refreshKey, openKey]);
  const salary = { data: salaryData, loading: false, error: "" };

  const anyLoading = [partyStock, inTransit, balance, daily, production, assets].some((s) => s.loading);
  useEffect(() => {
    if (!anyLoading) setUpdatedAt(new Date());
  }, [anyLoading]);

  const refresh = useCallback(() => setRefreshKey((k) => k + 1), []);
  const open = (key) => () => setOpenKey(key);

  const ps = partyStock.data;
  const it = inTransit.data;
  const bl = balance.data;
  const dl = daily.data;
  const pr = production.data;
  const as = assets.data;
  const sl = salaryData;

  const todayLabel = new Date().toLocaleDateString("en-GB", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  });
  const dash = "-";

  return (
    <div className="min-h-screen w-full bg-slate-50 p-4 md:p-6">
      {/* ---------------- HEADER ---------------- */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Management Dashboard</h1>
          <p className="text-sm text-slate-500">
            {todayLabel} &bull; Updated {updatedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            <span className="ml-2 text-slate-400">Click any card to open the full report</span>
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          disabled={anyLoading}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-100 disabled:opacity-60"
        >
          <RefreshCw size={16} className={anyLoading ? "animate-spin" : ""} /> Refresh All
        </button>
      </div>

      {/* ---------------- HEADLINE KPIs ---------------- */}
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi
          label="Party Stock (Process)" icon={Layers} color="bg-gradient-to-br from-sky-500 to-sky-600"
          value={ps ? compact(ps.total) : dash} sub="Knit + Yarn Dye + Dyeing + AOP (kg)"
          onClick={open("partyStock")}
        />
        <Kpi
          label="Yarn Warehouse Stock" icon={Warehouse} color="bg-gradient-to-br from-indigo-500 to-indigo-600"
          value={ps && ps.warehouse !== null ? compact(ps.warehouse) : dash} sub="Physical stock (kg)"
          onClick={open("partyStock")}
        />
        <Kpi
          label="In-Transit" icon={Truck} color="bg-gradient-to-br from-amber-500 to-amber-600"
          value={it ? compact(it.qty) : dash} sub={it ? `${it.challans} challans waiting to be received` : "Loading"}
          onClick={open("inTransit")}
        />
        <Kpi
          label={`Delayed > ${DELAY_DAYS} days`} icon={AlertTriangle} color="bg-gradient-to-br from-rose-500 to-rose-600"
          value={it ? it.delayedChallans : dash} sub={it ? `${compact(it.delayedQty)} kg in transit` : "Loading"}
          warn={it && it.delayedChallans > 0} onClick={open("inTransit")}
        />
        <Kpi
          label="Today Shipment" icon={PackageCheck} color="bg-gradient-to-br from-emerald-500 to-emerald-600"
          value={pr ? compact(pr.today.shipment) : dash} sub={pr ? `${compact(pr.total.shipment)} pcs shipped in total` : "Loading"}
          onClick={open("production")}
        />
        <Kpi
          label="Order Shipped" icon={Scissors} color="bg-gradient-to-br from-teal-500 to-teal-600"
          value={pr ? `${pct(pr.total.shipment, pr.total.order)}%` : dash}
          sub={pr ? `${compact(pr.total.shipment)} of ${compact(pr.total.order)} pcs` : "Loading"}
          onClick={open("production")}
        />
        <Kpi
          label={`Cost ${year}`} icon={Banknote} color="bg-gradient-to-br from-orange-500 to-orange-600"
          value={sl ? compact(sl.total) : dash} sub={sl ? `Last month: ${compact(sl.lastMonthTotal)}` : "No expense data in this browser"}
          onClick={open("salary")}
        />
        <Kpi
          label="Assets (Carrying Qty)" icon={Boxes} color="bg-gradient-to-br from-violet-500 to-violet-600"
          value={as ? compact(as.totalQty) : dash} sub={as ? `${as.lines} item lines` : assets.error ? "Not available" : "Loading"}
          onClick={open("assets")}
        />
      </div>

      <div className="mb-5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-800">
          <FileSpreadsheet size={18} className="text-emerald-600" /> All Detailed Reports
        </h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
          {Object.entries(DETAILS).map(([key, d]) => {
            const Icon = d.icon;
            return (
              <button
                key={key}
                type="button"
                onClick={open(key)}
                title={d.title}
                className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50"
              >
                <Icon size={16} className="shrink-0 text-emerald-600" />
                <span className="truncate">{d.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ---------------- ROW 1: PARTY STOCK + IN-TRANSIT ---------------- */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Panel
          title="Party Stock" subtitle="Delivery - Return - Received, by process" icon={Layers} tone="text-sky-600"
          state={partyStock} onOpen={open("partyStock")} onRetry={refresh} className="xl:col-span-3"
        >
          {ps && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-3">
                {ps.types.map((t) => (
                  <div key={t.key} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className={`h-8 w-1.5 rounded-full ${t.bar}`} />
                      <div>
                        <p className="text-sm font-semibold text-slate-800">{t.label}</p>
                        <p className="text-xs text-slate-500">{t.parties.length} parties</p>
                      </div>
                    </div>
                    <p className={`text-lg font-bold tabular-nums ${t.stock < 0 ? "text-rose-600" : "text-slate-900"}`} title={fmt(t.stock)}>
                      {compact(t.stock)}
                    </p>
                  </div>
                ))}
                {ps.warehouse !== null && (
                  <div className="flex items-center justify-between rounded-xl bg-indigo-50 px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="h-8 w-1.5 rounded-full bg-indigo-500" />
                      <p className="text-sm font-semibold text-slate-800">Yarn Warehouse</p>
                    </div>
                    <p className="text-lg font-bold tabular-nums text-slate-900" title={fmt(ps.warehouse)}>{compact(ps.warehouse)}</p>
                  </div>
                )}
              </div>
              <div>
                <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Top parties holding stock</p>
                <HBars
                  items={ps.topParties.map((p) => ({ label: `${p.name} (${p.type})`, value: p.stock, bar: p.bar }))}
                  empty="No party stock"
                />
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title="In-Transit Challans" subtitle="Sent but not yet received" icon={Truck} tone="text-amber-600"
          state={inTransit} onOpen={open("inTransit")} onRetry={refresh} className="xl:col-span-2"
        >
          {it && (
            <>
              <div className="mb-4 grid grid-cols-3 gap-2">
                <MiniStat label="Challans" value={it.challans} />
                <MiniStat label="Qty (kg)" value={compact(it.qty)} />
                <MiniStat label={`> ${DELAY_DAYS} days`} value={it.delayedChallans} tone={it.delayedChallans ? "text-rose-600" : "text-slate-900"} />
              </div>
              <HBars
                items={it.types.map((t) => ({
                  label: `${t.label} (${t.challans} challans${t.delayedChallans ? `, ${t.delayedChallans} delayed` : ""})`,
                  value: t.qty, bar: t.bar,
                }))}
              />
              {it.topFactories.length > 0 && (
                <>
                  <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Most pending factories</p>
                  <HBars items={it.topFactories.map((f) => ({ label: f.name, value: f.qty, bar: "bg-amber-500" }))} />
                </>
              )}
              {it.capped && <p className="mt-3 text-[11px] text-amber-700">Large data: counts cover the first {MAX_ROWS} rows per type.</p>}
            </>
          )}
        </Panel>
      </div>

      {/* ---------------- ROW 2: PRODUCTION + DAILY ---------------- */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Panel
          title="Production Progress" subtitle="Order qty to shipment" icon={Scissors} tone="text-emerald-600"
          state={production} onOpen={open("production")} onRetry={refresh} className="xl:col-span-3"
        >
          {pr && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <HBars
                  format={(v) => `${compact(v)} pcs`}
                  items={[
                    { label: "Order Qty", value: pr.total.order, bar: "bg-slate-400", text: `${compact(pr.total.order)} pcs` },
                    { label: "Cutting", value: pr.total.cutting, bar: "bg-emerald-500", text: `${compact(pr.total.cutting)} (${pct(pr.total.cutting, pr.total.order)}%)` },
                    { label: "Sewing Input", value: pr.total.input, bar: "bg-teal-500", text: `${compact(pr.total.input)} (${pct(pr.total.input, pr.total.order)}%)` },
                    { label: "Sewing Output", value: pr.total.sewing, bar: "bg-sky-500", text: `${compact(pr.total.sewing)} (${pct(pr.total.sewing, pr.total.order)}%)` },
                    { label: "Finishing", value: pr.total.finishing, bar: "bg-indigo-500", text: `${compact(pr.total.finishing)} (${pct(pr.total.finishing, pr.total.order)}%)` },
                    { label: "Shipment", value: pr.total.shipment, bar: "bg-violet-500", text: `${compact(pr.total.shipment)} (${pct(pr.total.shipment, pr.total.order)}%)` },
                  ]}
                />
              </div>
              <div className="lg:col-span-2">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Today</p>
                <div className="grid grid-cols-2 gap-2">
                  <MiniStat label="Cutting" value={compact(pr.today.cutting)} />
                  <MiniStat label="Input" value={compact(pr.today.input)} />
                  <MiniStat label="Sewing" value={compact(pr.today.sewing)} />
                  <MiniStat label="Finishing" value={compact(pr.today.finishing)} />
                  <MiniStat label="Shipment" value={compact(pr.today.shipment)} tone="text-emerald-600" />
                  <MiniStat label="Leftover (planned)" value={compact(pr.total.leftover)} />
                </div>
                <p className="mt-3 text-xs text-slate-500">
                  {pr.jobs} jobs &bull; {pr.colors} colors &bull; {pr.shippedJobs} fully shipped
                </p>
              </div>
            </div>
          )}
        </Panel>

        <Panel
          title="Daily Transaction" subtitle="Challans of today and this month" icon={Clock} tone="text-sky-600"
          state={daily} onOpen={open("daily")} onRetry={refresh} className="xl:col-span-2"
        >
          {dl && (
            <>
              <div className="mb-4 grid grid-cols-3 gap-2">
                <MiniStat label="Today" value={`${dl.todayChallans} ch.`} />
                <MiniStat label="Yesterday" value={`${dl.yesterdayChallans} ch.`} />
                <MiniStat label="This month" value={`${dl.monthChallans} ch.`} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-[10px] uppercase tracking-wide text-slate-500">
                      <th className="pb-2">Process</th>
                      <th className="pb-2 text-right">Delivery</th>
                      <th className="pb-2 text-right">Return</th>
                      <th className="pb-2 text-right">Received</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dl.types.map((t) => (
                      <tr key={t.key} className="border-t border-slate-100">
                        <td className="py-2 font-semibold text-slate-700">
                          <span className={`mr-2 inline-block h-2 w-2 rounded-full ${t.bar}`} />{t.label}
                        </td>
                        <td className="py-2 text-right tabular-nums">{t.today.delivery ? compact(t.today.delivery) : "-"}</td>
                        <td className="py-2 text-right tabular-nums">{t.today.ret ? compact(t.today.ret) : "-"}</td>
                        <td className="py-2 text-right tabular-nums">{t.today.recv ? compact(t.today.recv) : "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Table shows today (kg). This month moved: {compact(dl.monthQty)} kg.</p>
            </>
          )}
        </Panel>
      </div>

      {/* ---------------- ROW 3: BALANCE + COST + ASSETS ---------------- */}
      <div className="mb-5 grid grid-cols-1 gap-5 xl:grid-cols-5">
        <Panel
          title="Party Balance" subtitle="Closing balance, all time" icon={Scale} tone="text-violet-600"
          state={balance} onOpen={open("balance")} onRetry={refresh} className="xl:col-span-2"
        >
          {bl && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-2">
                <MiniStat label="Total closing (kg)" value={compact(bl.total)} tone={bl.total < 0 ? "text-rose-600" : "text-slate-900"} />
                <MiniStat label="Parties with negative balance" value={bl.negative} tone={bl.negative ? "text-rose-600" : "text-slate-900"} />
              </div>
              <HBars
                items={bl.types.map((t) => ({ label: `${t.label} (${t.partyCount} parties)`, value: t.closing, bar: t.bar }))}
              />
              <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Highest balances</p>
              <HBars items={bl.topParties.map((p) => ({ label: `${p.name} (${p.type})`, value: p.closing, bar: p.bar }))} />
            </>
          )}
        </Panel>

        <Panel
          title={`Salary & Expenses ${year}`} subtitle="Month wise total cost, all 4 factories" icon={Banknote} tone="text-orange-600"
          state={salary} onOpen={open("salary")} onRetry={refresh} className="xl:col-span-2"
        >
          {sl ? (
            <>
              <ColumnChart values={sl.byMonth} labels={MONTH_SHORT} highlight={sl.lastMonth} />
              <div className="mt-2">
                <HBars items={sl.factories.map((f) => ({ label: f.name, value: f.value, bar: "bg-orange-500" }))} />
              </div>
            </>
          ) : (
            <p className="py-8 text-center text-sm text-slate-400">
              No salary &amp; expense data found in this browser. Enter it in the Salary &amp; Expenses report.
            </p>
          )}
        </Panel>

        <Panel
          title="Assets" subtitle="Carrying quantity of your station" icon={Boxes} tone="text-violet-600"
          state={assets} onOpen={open("assets")} onRetry={refresh} className="xl:col-span-1"
        >
          {as && (
            <>
              <div className="mb-3 space-y-2">
                <MiniStat label="Own qty" value={compact(as.ownQty)} />
                <MiniStat label="Own value (BDT)" value={compact(as.ownValue)} />
                <MiniStat label="Rental qty" value={compact(as.rentalQty)} />
                <MiniStat label="Added this year" value={compact(as.additions)} />
              </div>
              <HBars items={as.topTypes.map((t) => ({ label: t.name, value: t.qty, bar: "bg-violet-500" }))} />
              {as.capped && <p className="mt-2 text-[11px] text-amber-700">First {MAX_ROWS} rows only.</p>}
            </>
          )}
        </Panel>
      </div>

      {openKey && <DetailDrawer detailKey={openKey} onClose={() => setOpenKey(null)} />}
    </div>
  );
};

export default Misdashboard;