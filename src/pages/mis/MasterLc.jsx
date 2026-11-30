import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

/* ------------------------------------------------------------------ */
/* Columns (first 4 are frozen: up to Job Number)                      */
/* ------------------------------------------------------------------ */
const BTN = 'cursor-pointer rounded-md border px-3.5 py-1.5 disabled:cursor-default disabled:opacity-50'
const BTN_PLAIN = `${BTN} border-slate-300 bg-white text-slate-900 hover:bg-slate-50`
const BTN_PRIMARY = `${BTN} border-blue-700 bg-blue-700 text-white hover:bg-blue-800`
const INPUT = 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-normal text-slate-900 outline-none focus:border-blue-600'
const MENU_ITEM = 'cursor-pointer rounded px-1.5 py-1 text-left enabled:hover:bg-blue-100 disabled:cursor-default disabled:opacity-50'
const ERROR = 'rounded-md bg-red-100 px-2.5 py-1.5 text-red-700'
const FORM_ROW = 'grid grid-cols-1 gap-2.5 sm:grid-cols-2'
const LABEL = 'flex flex-col gap-1 font-semibold'
const CELL = 'overflow-hidden text-ellipsis border-b border-slate-200 px-2 py-1.5'

const COLUMNS = [
  { key: 'lcNo', label: 'Sales Contract / Master LC', width: 190, frozen: true },
  { key: 'lcValue', label: 'LC Value', width: 120, frozen: true, type: 'money' },
  { key: 'style', label: 'Style / PDM', width: 140, frozen: true },
  { key: 'jobNo', label: 'Job Number', width: 120, frozen: true },
  { key: 'orderQty', label: 'Order Qty', width: 105, type: 'number' },
  { key: 'unitPrice', label: 'Unit Price', width: 128, type: 'money' },
  { key: 'totalPrice', label: 'Total Price', width: 125, type: 'money' },
  { key: 'yarnRequired', label: 'Yarn Required', width: 115, type: 'number' },
  { key: 'yarnRcvdSpinning', label: 'Yarn Rcvd From Spinning', width: 135, type: 'number' },
  { key: 'yarnDelivery', label: 'Yarn Delivery', width: 115, type: 'number' },
  { key: 'knitting', label: 'Knitting', width: 100, type: 'number' },
  { key: 'dyeing', label: 'Dyeing', width: 100, type: 'number' },
  { key: 'aop', label: 'AOP', width: 90, type: 'number' },
  { key: 'finishFabric', label: 'Finish Fabric Rcvd', width: 125, type: 'number' },
  { key: 'cutting', label: 'Cutting', width: 100, type: 'number' },
  { key: 'sewing', label: 'Sewing', width: 100, type: 'number' },
  { key: 'finishing', label: 'Finishing', width: 100, type: 'number' },
  { key: 'export', label: 'Export', width: 100, type: 'number' },
  { key: 'remarks', label: 'Remarks', width: 180 },
]
const TOTAL_WIDTH = COLUMNS.reduce((s, c) => s + c.width, 0)
const PROCESS_KEYS = ['yarnRequired', 'yarnRcvdSpinning', 'yarnDelivery', 'knitting', 'dyeing', 'aop', 'finishFabric', 'cutting', 'sewing', 'finishing', 'export']

/* ------------------------------------------------------------------ */
/* Data layer: replace these two functions with your API calls         */
/* ------------------------------------------------------------------ */
const STORAGE_KEY = 'masterLcData'

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const makeStyle = (style, jobNo, orderQty, unitPrice, process = [], remarks = '') => ({
  id: uid(),
  style,
  jobNo,
  orderQty,
  unitPrice,
  remarks,
  ...Object.fromEntries(PROCESS_KEYS.map((k, i) => [k, process[i] || 0])),
})

// Demo data only
const SAMPLE_DATA = [
  {
    id: 'demo-1', lcNo: 'DEMO-LC-001', lcValue: 250000,
    styles: [
      makeStyle('PDM-1001', 'JOB-501', 12000, 12.5, [3200, 3100, 3000, 2900, 2750, 500, 2600, 11000, 9800, 9200, 8000], 'Running'),
      makeStyle('PDM-1002', 'JOB-502', 8000, 11, [2100, 1950, 1800, 1600, 1400, 0, 1300, 5000, 3500, 3000, 0], 'Dyeing pending'),
    ],
  },
  {
    id: 'demo-2', lcNo: 'DEMO-SC-002', lcValue: 98000,
    styles: [makeStyle('PDM-2001', 'JOB-610', 6500, 14.75, [1700, 1700, 1700, 1700, 1700, 300, 1650, 6500, 6500, 6450, 6400], 'Shipped')],
  },
]

async function fetchMasterLcs() {
  // e.g. return (await fetch('/api/master-lc')).json()
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved) return JSON.parse(saved)
  } catch (e) {
    console.warn('Could not read saved data', e)
  }
  return SAMPLE_DATA
}

async function saveMasterLcs(list) {
  // e.g. POST the new record to your API instead
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const fmtNum = (n) => Number(n || 0).toLocaleString('en-US')
const fmtMoney = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100
const pct = (a, b) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '0%')

const display = (col, value) => {
  if (value === '' || value === null || value === undefined) return ''
  if (col.type === 'money') return fmtMoney(value)
  if (col.type === 'number') return fmtNum(value)
  return String(value)
}
const filterKey = (value) => (value === null || value === undefined ? '' : String(value))

const compare = (a, b, col) =>
  col.type ? Number(a) - Number(b) : String(a).localeCompare(String(b), undefined, { numeric: true })

/* ------------------------------------------------------------------ */
/* Excel style filter popup                                            */
/* ------------------------------------------------------------------ */
function FilterMenu({ column, values, selected, anchor, sort, onSort, onApply, onClose }) {
  const ref = useRef(null)
  const [search, setSearch] = useState('')
  const [checked, setChecked] = useState(() => new Set(selected || values))
  const [pos, setPos] = useState({ top: anchor.bottom + 4, left: anchor.left })

  const shown = values.filter((v) =>
    (v === '' ? '(blanks)' : display(column, v)).toLowerCase().includes(search.trim().toLowerCase())
  )
  const allShownChecked = shown.length > 0 && shown.every((v) => checked.has(v))

  // keep the popup inside the screen
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current
    setPos({
      left: Math.max(8, Math.min(anchor.left, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(anchor.bottom + 4, window.innerHeight - h - 8)),
    })
  }, [anchor])

  useEffect(() => {
    const down = (e) => {
      if (!ref.current.contains(e.target) && !e.target.closest('[data-filter-btn]')) onClose()
    }
    const key = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [onClose])

  const toggle = (v) => {
    const next = new Set(checked)
    next.has(v) ? next.delete(v) : next.add(v)
    setChecked(next)
  }

  const toggleAll = () => {
    const next = new Set(checked)
    shown.forEach((v) => (allShownChecked ? next.delete(v) : next.add(v)))
    setChecked(next)
  }

  const apply = () => {
    // like Excel: when searching, keep only the checked search results
    const result = (search.trim() ? shown : values).filter((v) => checked.has(v))
    onApply(result.length === values.length ? null : result)
  }

  const canApply = (search.trim() ? shown : values).some((v) => checked.has(v))
  const sortDir = sort && sort.key === column.key ? sort.dir : null

  return (
    <div className="fixed z-[1000] flex max-h-[calc(100vh-16px)] w-60 flex-col gap-1 overflow-auto rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-900 shadow-xl" ref={ref} style={pos}>
      <button className={`${MENU_ITEM} ${sortDir === 'asc' ? 'bg-blue-100' : ''}`} onClick={() => onSort('asc')}>
        ↑ Sort {column.type ? 'Smallest to Largest' : 'A to Z'}
      </button>
      <button className={`${MENU_ITEM} ${sortDir === 'desc' ? 'bg-blue-100' : ''}`} onClick={() => onSort('desc')}>
        ↓ Sort {column.type ? 'Largest to Smallest' : 'Z to A'}
      </button>
      <button className={MENU_ITEM} onClick={() => onApply(null)} disabled={!selected}>
        ✕ Clear filter
      </button>
      <input
        className={INPUT}
        autoFocus
        placeholder="Search..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && canApply && apply()}
      />
      <div className="max-h-44 min-h-[60px] overflow-auto rounded border border-slate-200 p-1">
        <label className="flex cursor-pointer items-center gap-1.5 p-1">
          <input type="checkbox" checked={allShownChecked} onChange={toggleAll} />
          <b>(Select All)</b>
        </label>
        {shown.map((v) => (
          <label key={v} className="flex cursor-pointer items-center gap-1.5 p-1">
            <input type="checkbox" checked={checked.has(v)} onChange={() => toggle(v)} />
            <span>{v === '' ? '(Blanks)' : display(column, v)}</span>
          </label>
        ))}
        {!shown.length && <div className="text-slate-500">No match</div>}
      </div>
      <div className="mt-1 flex justify-end gap-1.5">
        <button className={BTN_PRIMARY} onClick={apply} disabled={!canApply}>OK</button>
        <button className={BTN_PLAIN} onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Add Master LC modal (one box per Style / PDM)                       */
/* ------------------------------------------------------------------ */
const emptyStyle = () => ({ id: uid(), style: '', orderQty: '', unitPrice: '' })
const lineTotal = (t) => round2((Number(t.orderQty) || 0) * (Number(t.unitPrice) || 0))

const TrashIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
  </svg>
)

function AddLcModal({ existing, onSave, onClose }) {
  const [lcNo, setLcNo] = useState('')
  const [lcValue, setLcValue] = useState('')
  const [styles, setStyles] = useState(() => [emptyStyle()])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const totalQty = styles.reduce((s, t) => s + (Number(t.orderQty) || 0), 0)
  const totalPrice = styles.reduce((s, t) => s + lineTotal(t), 0)
  const dirty = lcNo || lcValue || styles.some((t) => t.style || t.orderQty || t.unitPrice)

  const updateStyle = (id, field, value) => {
    setStyles((list) => list.map((t) => (t.id === id ? { ...t, [field]: value } : t)))
    setError('')
  }

  const addStyle = () => setStyles((list) => [...list, emptyStyle()])

  const removeStyle = (id) => {
    setStyles((list) => list.filter((t) => t.id !== id))
    setError('')
  }

  const discard = () => {
    if (!dirty || window.confirm('Discard this entry?')) onClose()
  }

  const save = async () => {
    const no = lcNo.trim()
    if (!no) return setError('Master LC No. is required.')
    if (existing.some((x) => x.lcNo.toLowerCase() === no.toLowerCase()))
      return setError('This Master LC No. already exists.')
    if (!(Number(lcValue) > 0)) return setError('LC Value must be greater than 0.')

    const seen = new Set()
    for (let i = 0; i < styles.length; i++) {
      const style = styles[i].style.trim()
      const qty = Number(styles[i].orderQty)
      let message = ''
      if (!style) message = 'PDM / Style is required'
      else if (seen.has(style.toLowerCase())) message = 'PDM / Style is repeated'
      else if (!(Number.isInteger(qty) && qty > 0)) message = 'Order Qty must be a whole number above 0'
      else if (!(Number(styles[i].unitPrice) > 0)) message = 'Unit Price must be greater than 0'
      if (message) return setError(`${message} (Style ${i + 1}).`)
      seen.add(style.toLowerCase())
    }

    setSaving(true)
    try {
      await onSave({
        id: uid(),
        lcNo: no,
        lcValue: Number(lcValue),
        styles: styles.map((t) => makeStyle(t.style.trim(), '', Number(t.orderQty), Number(t.unitPrice))),
      })
    } catch (e) {
      console.error(e)
      setError('Save failed. Please try again.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-900/55 p-3" onKeyDown={(e) => e.key === 'Escape' && discard()}>
      <div className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white text-sm text-slate-900" role="dialog" aria-modal="true" aria-label="Add Master LC">
        <div className="flex items-center justify-between bg-slate-800 px-4 py-3 text-base font-semibold text-white">
          <span>Add Master LC</span>
          <button onClick={discard} aria-label="Close">✕</button>
        </div>

        <div className="flex flex-col gap-3 overflow-auto p-4">
          <div className={FORM_ROW}>
            <label className={LABEL}>
              Master LC No. *
              <input className={INPUT} autoFocus value={lcNo}
                onChange={(e) => { setLcNo(e.target.value); setError('') }} />
            </label>
            <label className={LABEL}>
              LC Value (USD) *
              <input className={INPUT} type="number" min="0" step="0.01" value={lcValue}
                onChange={(e) => { setLcValue(e.target.value); setError('') }} />
            </label>
          </div>

          {styles.map((t, i) => (
            <div key={t.id} className="shrink-0 rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold text-blue-700">Style {i + 1}</span>
                <button type="button" onClick={() => removeStyle(t.id)} disabled={styles.length === 1}
                  title="Delete style" aria-label={`Delete style ${i + 1}`}
                  className="cursor-pointer rounded p-1 text-red-600 hover:bg-red-100 disabled:cursor-default disabled:opacity-30">
                  <TrashIcon />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <label className={LABEL}>
                  PDM / Style *
                  <input className={INPUT} autoFocus={i > 0} value={t.style}
                    onChange={(e) => updateStyle(t.id, 'style', e.target.value)} />
                </label>
                <label className={LABEL}>
                  Order Qty (pcs) *
                  <input className={INPUT} type="number" min="1" step="1" value={t.orderQty}
                    onChange={(e) => updateStyle(t.id, 'orderQty', e.target.value)} />
                </label>
                <label className={LABEL}>
                  Unit Price (USD) *
                  <input className={INPUT} type="number" min="0" step="0.01" value={t.unitPrice}
                    onChange={(e) => updateStyle(t.id, 'unitPrice', e.target.value)} />
                </label>
                <label className={LABEL}>
                  Total Price
                  <input className={`${INPUT} !bg-slate-200`} readOnly tabIndex={-1} value={fmtMoney(lineTotal(t))} />
                </label>
              </div>
            </div>
          ))}

          <button type="button" onClick={addStyle}
            className="shrink-0 cursor-pointer rounded-md border border-dashed border-blue-700 py-2 font-semibold text-blue-700 hover:bg-blue-50">
            + Add Style
          </button>

          <div className="text-slate-500">
            Styles: <b>{styles.length}</b> | Total Order Qty: <b>{fmtNum(totalQty)}</b> | Total Price: <b>{fmtMoney(totalPrice)}</b>
          </div>
          {error && <div className={ERROR} role="alert">{error}</div>}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button className={BTN_PLAIN} onClick={discard} disabled={saving}>Discard</button>
          <button className={BTN_PRIMARY} onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Main component                                                      */
/* ------------------------------------------------------------------ */
export default function MasterLc() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [filters, setFilters] = useState({})
  const [sort, setSort] = useState(null)
  const [menu, setMenu] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [size, setSize] = useState({ width: 1200, height: 600 })
  const pageRef = useRef(null)
  const wrapRef = useRef(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      setData(await fetchMasterLcs())
    } catch (e) {
      console.error(e)
      setLoadError('Could not load data. Press Refresh to try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  /* auto adjust to screen resolution */
  useLayoutEffect(() => {
    const measure = () => {
      const page = pageRef.current
      const top = page.getBoundingClientRect().top + window.scrollY
      setSize({
        width: wrapRef.current.clientWidth,
        height: Math.max(420, window.innerHeight - top - 8),
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(wrapRef.current)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  /* column widths + frozen offsets */
  const layout = useMemo(() => {
    const scale = Math.min(1.5, Math.max(0.85, size.width / TOTAL_WIDTH))
    const widths = COLUMNS.map((c) => Math.floor(c.width * scale))
    const frozenWidth = COLUMNS.reduce((s, c, i) => s + (c.frozen ? widths[i] : 0), 0)
    // on small screens freeze only the LC column, so the rest can still scroll
    const freezeAll = frozenWidth < size.width * 0.7
    let left = 0
    const cols = COLUMNS.map((c, i) => {
      const frozen = freezeAll ? !!c.frozen : i === 0
      const col = { ...c, width: widths[i], frozen, left: frozen ? left : undefined }
      if (frozen) left += widths[i]
      return col
    })
    const lastFrozen = cols.filter((c) => c.frozen).pop().key
    return { cols, lastFrozen, total: widths.reduce((s, w) => s + w, 0) }
  }, [size.width])

  /* one table row per style */
  const rows = useMemo(
    () => data.flatMap((lc) => lc.styles.map((s) => ({ ...s, unitPrice: Number(s.unitPrice) || 0, totalPrice: round2((Number(s.orderQty) || 0) * (Number(s.unitPrice) || 0)), yarnRcvdSpinning: Number(s.yarnRcvdSpinning) || 0, rowId: `${lc.id}-${s.id}`, lcId: lc.id, lcNo: lc.lcNo, lcValue: lc.lcValue }))),
    [data]
  )

  const passes = useCallback(
    (row, skipKey) =>
      Object.entries(filters).every(([key, list]) => key === skipKey || list.includes(filterKey(row[key]))),
    [filters]
  )

  const visible = useMemo(() => {
    const result = rows.filter((r) => passes(r))
    if (sort) {
      const col = COLUMNS.find((c) => c.key === sort.key)
      result.sort((a, b) => compare(a[sort.key], b[sort.key], col) * (sort.dir === 'asc' ? 1 : -1))
    }
    return result
  }, [rows, passes, sort])

  /* merge LC cells for neighbouring rows of the same LC */
  const spans = useMemo(() => {
    const result = new Array(visible.length).fill(0)
    let start = 0
    visible.forEach((row, i) => {
      if (row.lcId !== visible[start].lcId) start = i
      result[start] += 1
    })
    return result
  }, [visible])

  /* totals follow the filters; LC value is counted once per LC */
  const totals = useMemo(() => {
    const t = Object.fromEntries(['orderQty', 'totalPrice', ...PROCESS_KEYS].map((k) => [k, 0]))
    const lcValues = new Map()
    visible.forEach((r) => {
      Object.keys(t).forEach((k) => { t[k] += Number(r[k]) || 0 })
      lcValues.set(r.lcId, Number(r.lcValue) || 0)
    })
    t.lcValue = [...lcValues.values()].reduce((s, v) => s + v, 0)
    t.lcCount = lcValues.size
    t.styleCount = new Set(visible.map((r) => r.style)).size
    return t
  }, [visible])

  const menuValues = useMemo(() => {
    if (!menu) return []
    const col = COLUMNS.find((c) => c.key === menu.key)
    return [...new Set(rows.filter((r) => passes(r, menu.key)).map((r) => filterKey(r[menu.key])))]
      .sort((a, b) => compare(a, b, col))
  }, [menu, rows, passes])

  const closeMenu = useCallback(() => setMenu(null), [])

  const applyFilter = (key, list) => {
    setFilters((prev) => {
      const next = { ...prev }
      if (list) next[key] = list
      else delete next[key]
      return next
    })
    setMenu(null)
  }

  const handleSave = async (record) => {
    const next = [record, ...data]
    await saveMasterLcs(next)
    setData(next)
    setFilters({}) // make sure the new entry is visible
    setSort(null)
    setShowModal(false)
    if (wrapRef.current) wrapRef.current.scrollTo(0, 0)
  }

  // part: 'head' | 'body' | 'foot'
  const cellProps = (col, part, extra = '') => {
    const look = {
      head: `sticky top-0 bg-slate-800 align-middle font-semibold text-white ${col.frozen ? 'z-[4]' : 'z-[2]'}`,
      body: `whitespace-nowrap bg-white group-hover:bg-blue-50 ${col.frozen ? 'sticky z-[1]' : ''}`,
      foot: `whitespace-nowrap sticky bottom-0 border-t-2 border-t-amber-500 bg-amber-100 font-bold ${col.frozen ? 'z-[4]' : 'z-[2]'}`,
    }[part]
    const edge = col.key === layout.lastFrozen ? 'border-r-[3px] border-r-slate-500' : 'border-r border-r-slate-200'
    return {
      className: `${CELL} ${look} ${edge} ${col.type ? 'text-right tabular-nums' : 'text-left'} ${extra}`,
      style: col.frozen ? { left: col.left } : undefined,
    }
  }

  const footerValue = (col) => {
    if (col.key === 'lcNo') return `TOTAL (${totals.lcCount} LC)`
    if (col.key === 'style') return `${totals.styleCount} Styles`
    if (col.key === 'lcValue') return fmtMoney(totals.lcValue)
    if (col.key === 'unitPrice') return totals.orderQty ? `Avg ${fmtMoney(totals.totalPrice / totals.orderQty)}` : ''
    if (col.key === 'totalPrice') return fmtMoney(totals.totalPrice)
    return col.type === 'number' ? fmtNum(totals[col.key]) : ''
  }

  const cards = [
    ['Master LC / SC', fmtNum(totals.lcCount), `${totals.styleCount} styles`],
    ['LC Value', fmtMoney(totals.lcValue), 'USD'],
    ['Order Qty', fmtNum(totals.orderQty), 'pcs'],
    ['Total Price', fmtMoney(totals.totalPrice), `${pct(totals.totalPrice, totals.lcValue)} of LC value`],
    ['Yarn Rcvd (Spinning)', fmtNum(totals.yarnRcvdSpinning), `${pct(totals.yarnRcvdSpinning, totals.yarnRequired)} of required`],
    ['Yarn Delivery', fmtNum(totals.yarnDelivery), `${pct(totals.yarnDelivery, totals.yarnRequired)} of required`],
    ['Sewing', fmtNum(totals.sewing), `${pct(totals.sewing, totals.orderQty)} of order`],
    ['Export', fmtNum(totals.export), `${pct(totals.export, totals.orderQty)} of order`],
  ]

  const hasFilter = Object.keys(filters).length > 0 || sort

  return (
    <div className="flex w-full min-w-0 flex-col gap-2 bg-slate-100 p-2 text-left text-[length:clamp(11px,calc(0.45vw+7px),14px)] text-slate-900" ref={pageRef} style={{ height: size.height }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[1.4em] font-bold">Master LC</h2>
        <div className="flex flex-wrap gap-1.5">
          {hasFilter && (
            <button className={BTN_PLAIN} onClick={() => { setFilters({}); setSort(null); setMenu(null) }}>Clear Filters</button>
          )}
          <button className={BTN_PLAIN} onClick={load} disabled={loading}>
            <span className={`inline-block ${loading ? 'animate-spin' : ''}`}>⟳</span> Refresh
          </button>
          <button className={BTN_PRIMARY} onClick={() => setShowModal(true)} disabled={loading || !!loadError}>
            + Add Master LC
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
        {cards.map(([title, value, note]) => (
          <div className="flex flex-col rounded-md border border-l-4 border-slate-200 border-l-blue-700 bg-white px-2.5 py-1.5" key={title}>
            <span className="text-slate-500">{title}</span>
            <strong className="text-[1.35em]">{value}</strong>
            <small className="text-slate-500">{note}</small>
          </div>
        ))}
      </div>

      {loadError && <div className={ERROR} role="alert">{loadError}</div>}

      <div className="min-h-[200px] flex-1 overflow-auto rounded-md border border-slate-300 bg-white" ref={wrapRef} onScroll={closeMenu}>
        <table className="table-fixed border-separate border-spacing-0" style={{ width: layout.total }}>
          <colgroup>
            {layout.cols.map((c) => <col key={c.key} style={{ width: c.width }} />)}
          </colgroup>
          <thead>
            <tr>
              {layout.cols.map((col) => {
                const active = filters[col.key] || (sort && sort.key === col.key)
                return (
                  <th key={col.key} {...cellProps(col, 'head', 'whitespace-normal')}>
                    <div className="flex items-center justify-between gap-1">
                      <span>{col.label}</span>
                      <button
                        data-filter-btn
                        className={`h-5 w-5 flex-none cursor-pointer rounded text-[11px] leading-5 ${active ? 'bg-amber-500 text-black' : 'bg-white/20 text-white'}`}
                        aria-label={`Filter ${col.label}`}
                        onClick={(e) => {
                          const anchor = e.currentTarget.getBoundingClientRect()
                          setMenu(menu && menu.key === col.key ? null : { key: col.key, anchor })
                        }}
                      >
                        {filters[col.key] ? '▼' : sort && sort.key === col.key ? (sort.dir === 'asc' ? '↑' : '↓') : '▾'}
                      </button>
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr key={row.rowId} className="group">
                {layout.cols.map((col) => {
                  const merged = col.key === 'lcNo' || col.key === 'lcValue'
                  if (merged && !spans[i]) return null
                  return (
                    <td
                      key={col.key}
                      rowSpan={merged ? spans[i] : undefined}
                      title={display(col, row[col.key])}
                      {...cellProps(col, 'body', merged ? 'align-top font-semibold' : '')}
                    >
                      {display(col, row[col.key]) || '-'}
                    </td>
                  )
                })}
              </tr>
            ))}
            {!visible.length && (
              <tr>
                <td className="p-8 text-center text-slate-500" colSpan={COLUMNS.length}>{loading ? 'Loading...' : 'No data found'}</td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              {layout.cols.map((col) => (
                <td key={col.key} {...cellProps(col, 'foot')}>{footerValue(col)}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      {menu && (
        <FilterMenu
          key={menu.key}
          column={COLUMNS.find((c) => c.key === menu.key)}
          values={menuValues}
          selected={filters[menu.key]}
          anchor={menu.anchor}
          sort={sort}
          onSort={(dir) => { setSort({ key: menu.key, dir }); setMenu(null) }}
          onApply={(list) => applyFilter(menu.key, list)}
          onClose={closeMenu}
        />
      )}

      {showModal && <AddLcModal existing={data} onSave={handleSave} onClose={() => setShowModal(false)} />}
    </div>
  )
}