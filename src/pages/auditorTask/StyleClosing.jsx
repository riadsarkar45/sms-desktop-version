import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FilterX,
  Layers,
  Loader2,
  Lock,
  Package,
  Printer,
  Save,
  Truck,
  X,
} from 'lucide-react'

// --------------------------------------------------
// HOW THIS SCREEN WORKS
//
//   1. JOBS FOR CLOSING      every job that is not closed yet.
//                            "Close Job" opens the Style Closing Report
//                            (same design as the printed / scanned format)
//                            in a modal.
//   2. CLOSING MODAL         the report is prefilled with the job info.
//                            One report row per color of the job (1 color =
//                            1 row, 5 colors = 5 rows, rows adjust by
//                            themselves). Type / correct the numbers,
//                            press Update to save, or Close Job to close it.
//                            Short / excess, balances, cutting %, stock and
//                            totals are calculated automatically.
//   3. FACTORY WISE SAVE     there are 4 factories. Every job belongs to one
//                            factory (you can change it in the modal). The
//                            report heading (company name + address) and the
//                            saved record follow that factory.
//   4. CLOSING JOBS SUMMARY  every closed job with its result. "Preview"
//                            opens the full report (read only).
//
// Saved data layout (localStorage, this browser):
//   { act: [jobs], atl: [jobs], mango: [jobs], sm: [jobs] }
// To use a real API, replace the three functions inside `api` below.
// --------------------------------------------------

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

// The 4 factories. The report heading uses `company` and `address`.
const FACTORIES = [
  {
    key: 'act',
    name: 'Advanced Composite Tex. Ltd.',
    short: 'ADVANCED',
    company: 'Advanced Composite Textile Limited',
    address: 'Kashor, Master Bari, Bhaluka, Mymensingh',
  },
  {
    key: 'atl',
    name: 'Apparel Today Ltd.',
    short: 'APPAREL',
    company: 'Apparel Today Ltd',
    address: 'Machinepar, Gohailbari, Shimulia, Ashulia, Savar Dhaka',
  },
  {
    key: 'mango',
    name: 'Mango Tex.',
    short: 'MANGO',
    company: 'Mango Tex Limited',
    address: 'Tonga Bari, Ashulia, Savar, Dhaka-1341',
  },
  {
    key: 'sm',
    name: 'SM Sourcing',
    short: 'SM',
    company: 'SM Sourcing',
    address: 'Baimile, Konabari, Gazipur',
  },
]

const FACTORY_KEYS = FACTORIES.map((factory) => factory.key)
const FACTORY_MAP = Object.fromEntries(
  FACTORIES.map((factory) => [factory.key, factory]),
)

const DEFAULT_FACTORY = 'atl'

const STORAGE_KEY = 'style-closing-v1'

const REPORT_TITLE = 'Style Closing Report At A Glance'

const SIGNATURES = [
  'Audited By',
  'Store Manager',
  'Cutting Manager',
  'Finishing Manager',
  'Production Manager',
  'General Manager',
]

// Store stock status groups (each one = Received / Delivery / Stock).
// To rename or add a group, edit this list only.
const TRIM_GROUPS = [
  { key: 'thread', label: 'Sewing Thread' },
  { key: 'elastic', label: 'Elastic' },
  { key: 'button', label: 'Button' },
  { key: 'label', label: 'Main Label' },
  { key: 'polybag', label: 'Poly Bag' },
]

const TRIM_FIELDS = TRIM_GROUPS.flatMap((group) => [
  `${group.key}_rcv`,
  `${group.key}_dlv`,
])

// One color row of a job = these fields (the order is used by colorRow()).
const FIELD_KEYS = [
  'color',
  'orderQty',
  'requiredFabric',
  'fabricReceived',
  'fabricIssued',
  'cutpcsWeight',
  'juteWeight',
  'actualCutting',
  'printSent',
  'printReceived',
  'cuttingToSewing',
  'rejectFound',
  'sewingInput',
  'sewingOutput',
  'finishingReceived',
  'shipmentQty',
  'gradeA',
  'gradeB',
  'gradeC',
  'remarks',
]

// carton / bag counts printed beside the grade columns
const PACK_KEYS = ['gradeACtn', 'gradeBBag', 'gradeCBag']

// every typed number of a color row
const NUMBER_KEYS = [
  ...FIELD_KEYS.filter((key) => key !== 'color' && key !== 'remarks'),
  ...PACK_KEYS,
  ...TRIM_FIELDS,
]

const CARD_COLORS = {
  blue: 'bg-blue-100 text-blue-600',
  emerald: 'bg-emerald-100 text-emerald-600',
  teal: 'bg-teal-100 text-teal-600',
  amber: 'bg-amber-100 text-amber-600',
  purple: 'bg-purple-100 text-purple-600',
}

const MAIN_TABS = [
  { key: 'pending', label: 'Jobs For Closing', icon: Clock },
  { key: 'closed', label: 'Closing Jobs Summary', icon: CheckCircle2 },
]

// --------------------------------------------------
// STATIC BACKEND DATA
//   colorRow([20 values in FIELD_KEYS order], [10 store values], [3 packs])
//   store values = thread rcv/dlv, elastic rcv/dlv, button rcv/dlv,
//                  label rcv/dlv, poly bag rcv/dlv
//   packs        = A-grade CTN, B-grade BAG, C-grade BAG
// --------------------------------------------------

const colorRow = (values, trims = [], packs = []) => {
  const row = {}

  FIELD_KEYS.forEach((key, index) => {
    row[key] = values[index] ?? ''
  })

  PACK_KEYS.forEach((key, index) => {
    row[key] = packs[index] ?? ''
  })

  TRIM_FIELDS.forEach((key, index) => {
    row[key] = trims[index] ?? ''
  })

  return row
}

const STATIC_JOBS = [
  {
    id: 1,
    factory: 'atl',
    jobNo: 'SM-25-2398/APR',
    buyer: 'LPP',
    style: '215 FM',
    shipmentDate: '2025-05-25',
    closingDate: '2025-05-27',
    status: 'closed',
    colors: [
      colorRow(
        ['01X 12-1108 TCX', 34864, 7952, 7904, 7926, 38.5, 112.4, 35744, 35744, 35616, 35369, 362, 35369, 35011, 35011, 34864, 480, 25, 0, 'Leftover kept in store'],
        [140, 132, 36500, 35900, 71000, 70728, 35500, 35369, 35200, 34864],
      ),
    ],
  },
  {
    id: 2,
    factory: 'act',
    jobNo: 'SM-25-2187/MAR',
    buyer: 'C&A',
    style: 'CA-902',
    shipmentDate: '2025-03-10',
    closingDate: '2025-03-18',
    status: 'closed',
    colors: [
      colorRow(
        ['Navy 19-3923 TCX', 12000, 3150, 3180, 3165, 22.4, 96.8, 12290, '', '', 12240, 41, 12240, 12118, 12118, 12000, 190, 38, 12, ''],
        [90, 86, 24500, 24100, 49000, 48820, 24400, 24240, 24300, 24000],
      ),
      colorRow(
        ['Off White 11-0602 TCX', 8000, 2100, 2090, 2095, 15.2, 61.3, 8176, '', '', 8150, 19, 8150, 8071, 8071, 8000, 120, 25, 5, 'B and C grade sent to outlet'],
        [64, 60, 16300, 16150, 32500, 32360, 16200, 16150, 16100, 16000],
      ),
    ],
  },
  {
    id: 3,
    factory: 'mango',
    jobNo: 'SM-25-2610/JUN',
    buyer: 'Primark',
    style: 'PR-4471 Tee',
    shipmentDate: '2025-06-28',
    closingDate: '',
    status: 'open',
    colors: [
      colorRow(
        ['Black 19-0303 TCX', 18000, 4820, 4850, 4835, '', '', 18420, 18420, 18310, 18290, '', 18290, 18105, 18020, 17900, '', '', '', ''],
        [120, 118, 37000, 36800, 73000, 72600, 36800, 36600, 36500, 36300],
      ),
      colorRow(
        ['Grey Melange', 15000, 4010, 3990, 4005, '', '', 15350, 15350, 15280, 15260, '', 15260, 15190, 15190, 15000, '', '', '', ''],
        [100, 96, 30800, 30500, 61000, 60400, 30500, 30300, 30400, 30100],
      ),
      colorRow(
        ['Optic White', 9000, 2390, 2400, 2395, '', '', 9210, 9210, 9170, 9160, '', 9160, 9120, 9120, 9000, '', '', '', ''],
        [62, 60, 18500, 18400, 36500, 36400, 18300, 18250, 18200, 18150],
      ),
    ],
  },
  {
    id: 4,
    factory: 'sm',
    jobNo: 'SM-25-2644/JUN',
    buyer: 'H&M',
    style: 'HM-318 Kids Jogger',
    shipmentDate: '2025-07-05',
    closingDate: '',
    status: 'open',
    colors: [
      colorRow(
        ['Dark Blue', 22000, 7480, 7500, 7490, '', '', 22540, '', '', 22480, '', 22480, 22310, 22310, 22000, '', '', '', ''],
        [130, 125, 44500, 44300, 88000, 87600, 44200, 44000, 44100, 43900],
      ),
      colorRow(
        ['Melange Grey', 14000, 4760, 4740, 4755, '', '', 14310, '', '', 14280, '', 14280, 14170, 14170, 14000, '', '', '', ''],
        [84, 80, 28400, 28200, 56000, 55800, 28200, 28050, 28100, 27950],
      ),
    ],
  },
  {
    id: 5,
    factory: 'atl',
    jobNo: 'SM-25-2702/JUL',
    buyer: 'LPP',
    style: '301 BR',
    shipmentDate: '2025-07-20',
    closingDate: '',
    status: 'open',
    colors: [
      colorRow(
        ['Pink 13-2806 TCX', 26000, 5980, 5950, 5965, '', '', 26480, 26480, 26390, 26360, '', 26360, 26190, 26190, 26000, '', '', '', ''],
        [150, 144, 52500, 52200, 52000, 51800, 52400, 52200, 52100, 51900],
      ),
    ],
  },
  {
    // the scanned reference report (Apparel Today Ltd)
    id: 6,
    factory: 'atl',
    jobNo: 'SM-26-5374-OCT',
    buyer: 'kik',
    style: 'A344712XL',
    shipmentDate: '2026-11-18',
    closingDate: '2026-11-26',
    status: 'closed',
    colors: [
      colorRow(
        ['White', 6600, 270, 265, 265, '', '', 6740, '', '', 6740, '', 6740, 6643, 6643, 6600, '', 135, '', ''],
        [103, 103, 6027, 6027],
      ),
    ],
  },
]

// --------------------------------------------------
// FACTORY WISE STORE
//   { act: [jobs], atl: [jobs], mango: [jobs], sm: [jobs] }
//   Kept in localStorage. Replace `api` with real API calls if needed.
// --------------------------------------------------

const clone = (value) => JSON.parse(JSON.stringify(value))

const emptyStore = () =>
  Object.fromEntries(FACTORY_KEYS.map((key) => [key, []]))

const seedStore = () => {
  const store = emptyStore()

  STATIC_JOBS.forEach((job) => {
    const key = FACTORY_MAP[job.factory] ? job.factory : DEFAULT_FACTORY

    store[key].push(clone({ ...job, factory: key }))
  })

  return store
}

const readStore = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)

    if (raw) {
      const saved = JSON.parse(raw)

      if (saved && typeof saved === 'object') {
        const store = emptyStore()

        FACTORY_KEYS.forEach((key) => {
          if (Array.isArray(saved[key])) store[key] = saved[key]
        })

        return store
      }
    }
  } catch (error) {
    console.error(error)
  }

  return seedStore()
}

const writeStore = (store) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch (error) {
    console.error(error)
  }
}

const flattenStore = (store) =>
  FACTORY_KEYS.flatMap((key) =>
    store[key].map((job) => ({ ...job, factory: key })),
  ).sort((a, b) => a.id - b.id)

// put the job in the bucket of its factory (moves it if the factory changed)
const putJob = (job) => {
  const store = readStore()

  FACTORY_KEYS.forEach((key) => {
    store[key] = store[key].filter((item) => item.id !== job.id)
  })

  const key = FACTORY_MAP[job.factory] ? job.factory : DEFAULT_FACTORY

  store[key].push(clone({ ...job, factory: key }))
  store[key].sort((a, b) => a.id - b.id)

  writeStore(store)

  return { ...job, factory: key }
}

// Replace these three functions with real API calls.
const api = {
  // GET /api/style-closing/jobs  -> all jobs (each has `factory`) with colors
  getJobs: async () => flattenStore(readStore()),

  // PUT /api/style-closing/factories/:factory/jobs/:id  -> save the report
  saveJob: async (job) => putJob(job),

  // POST /api/style-closing/factories/:factory/jobs/:id/close  -> close it
  closeJob: async (job) => putJob({ ...job, status: 'closed' }),
}

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const fmtNum = (value) =>
  (num(value) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })

const fmtPct = (value) => `${((num(value) || 0) * 100).toFixed(2)}%`

const pad = (n) => String(n).padStart(2, '0')

const todayISO = () => {
  const date = new Date()

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// "2025-05-25" -> "25/05/2025"
const fmtDate = (iso) => {
  if (!iso) return ''

  const [year, month, day] = iso.split('-')

  return `${day}/${month}/${year}`
}

const cleanNumber = (text) => {
  const clean = text.replace(/[^0-9.]/g, '')
  const dot = clean.indexOf('.')

  if (dot === -1) return clean

  return clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '')
}

const negClass = (value) => (value < 0 ? 'text-red-600' : 'text-slate-900')

const factoryOf = (job) => FACTORY_MAP[job.factory] || FACTORY_MAP[DEFAULT_FACTORY]

// --------------------------------------------------
// CALCULATIONS (same formulas as the Excel format)
// --------------------------------------------------

const CALCS = {
  // Finish Fabric Received - Finish Fabric Issued To Cutting
  fabricShort: (r) => num(r.fabricReceived) - num(r.fabricIssued),

  // (Actual Cutting - Order Quantity) / Actual Cutting
  cuttingPct: (r) =>
    num(r.actualCutting)
      ? (num(r.actualCutting) - num(r.orderQty)) / num(r.actualCutting)
      : 0,

  // Print Sent - Print Received
  printBalance: (r) => num(r.printSent) - num(r.printReceived),

  // Actual Cutting - Cutting To Sewing Input
  cutPrintBalance: (r) => num(r.actualCutting) - num(r.cuttingToSewing),

  // Sewing Input - Sewing Output
  sewingWip: (r) => num(r.sewingInput) - num(r.sewingOutput),

  // Order Quantity - Shipment Quantity
  shipmentBalance: (r) => num(r.orderQty) - num(r.shipmentQty),

  // Sewing Input - Shipment Quantity
  plannedLeftover: (r) => num(r.sewingInput) - num(r.shipmentQty),

  // A + B + C grade
  leftoverFound: (r) => num(r.gradeA) + num(r.gradeB) + num(r.gradeC),

  // Planned Leftover - Physically Leftover Found
  leftoverBalance: (r) =>
    CALCS.plannedLeftover(r) - CALCS.leftoverFound(r),
}

// Stock Quantity = Received - Delivery
TRIM_GROUPS.forEach((group) => {
  CALCS[`${group.key}_stock`] = (r) =>
    num(r[`${group.key}_rcv`]) - num(r[`${group.key}_dlv`])
})

// A row whose typed numbers are the sum of all rows.
// The formulas above also work on it, so every total row is consistent.
const sumRows = (rows) => {
  const total = { color: 'Total' }

  NUMBER_KEYS.forEach((key) => {
    total[key] = rows.reduce((sum, row) => sum + num(row[key]), 0)
  })

  return total
}

// numbers shown in the two job lists
const statsOf = (rows) => {
  const t = sumRows(rows)

  return {
    orderQty: t.orderQty,
    actualCutting: t.actualCutting,
    cuttingPct: CALCS.cuttingPct(t),
    sewingOutput: t.sewingOutput,
    sewingWip: CALCS.sewingWip(t),
    shipmentQty: t.shipmentQty,
    shipmentBalance: CALCS.shipmentBalance(t),
    planned: CALCS.plannedLeftover(t),
    found: CALCS.leftoverFound(t),
    balance: CALCS.leftoverBalance(t),
  }
}

const normalizeRow = (row) => {
  const next = { ...row }

  NUMBER_KEYS.forEach((key) => {
    next[key] = next[key] === '' || next[key] === undefined ? '' : num(next[key])
  })

  return next
}

// --------------------------------------------------
// REPORT COLUMNS (calc = calculated, not typed)
// --------------------------------------------------

// Table 1: fabric, cutting & printing (15 columns after Color)
const FABRIC_COLS = [
  { key: 'orderQty' },
  { key: 'requiredFabric' },
  { key: 'fabricReceived' },
  { key: 'fabricIssued' },
  { key: 'fabricShort', calc: true },
  { key: 'cutpcsWeight' },
  { key: 'juteWeight' },
  { key: 'actualCutting' },
  { key: 'cuttingPct', calc: true, pct: true },
  { key: 'printSent' },
  { key: 'printReceived' },
  { key: 'printBalance', calc: true },
  { key: 'cuttingToSewing' },
  { key: 'cutPrintBalance', calc: true },
  { key: 'rejectFound' },
]

// Table 2: sewing, finishing & shipment, grade wise leftover (15 + remarks)
const SEWING_COLS = [
  { key: 'sewingInput' },
  { key: 'sewingOutput' },
  { key: 'sewingWip', calc: true },
  { key: 'finishingReceived' },
  { key: 'shipmentQty' },
  { key: 'shipmentBalance', calc: true },
  { key: 'plannedLeftover', calc: true },
  { key: 'gradeA' },
  { key: 'gradeACtn' },
  { key: 'gradeB' },
  { key: 'gradeBBag' },
  { key: 'gradeC' },
  { key: 'gradeCBag' },
  { key: 'leftoverFound', calc: true },
  { key: 'leftoverBalance', calc: true },
]

// Table 3: store stock status (15 columns after Color)
const STORE_COLS = TRIM_GROUPS.flatMap((group) => [
  { key: `${group.key}_rcv` },
  { key: `${group.key}_dlv` },
  { key: `${group.key}_stock`, calc: true },
])

// value of a column for a row (or for the total row)
const rawValue = (col, row) =>
  col.calc ? CALCS[col.key](row) : num(row[col.key])

const display = (col, row) => {
  if (col.calc) {
    const value = CALCS[col.key](row)

    return col.pct ? fmtPct(value) : fmtNum(value)
  }

  return row[col.key] === '' || row[col.key] === undefined
    ? ''
    : fmtNum(row[col.key])
}

// --------------------------------------------------
// SMALL UI PARTS
// --------------------------------------------------

const SummaryCards = ({ cards }) => (
  <div className="flex flex-wrap gap-2 mb-2">
    {cards.map((card) => {
      const Icon = card.icon

      return (
        <div
          key={card.key}
          title={`${card.label} | ${card.text}`}
          className="flex-1 min-w-[200px] bg-white px-4 py-2 rounded-lg border border-slate-200 shadow-sm flex items-center gap-3"
        >
          <div className={`p-1.5 rounded-md shrink-0 ${CARD_COLORS[card.color]}`}>
            <Icon size={16} />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide leading-tight truncate">
              {card.label}
            </p>

            <p className="text-lg font-bold leading-tight truncate text-slate-800">
              {card.text}
            </p>
          </div>
        </div>
      )
    })}
  </div>
)

// Table box that fits the screen: window height - top of the table.
const MIN_TABLE_HEIGHT = 300
const BOTTOM_RESERVE = 60

const getZoomScale = (el) => {
  const rect = el.getBoundingClientRect()

  if (!el.offsetWidth || !rect.width) return 1

  const scale = rect.width / el.offsetWidth

  return scale > 0.2 && scale < 5 ? scale : 1
}

const FitTableBox = ({ children }) => {
  const boxRef = useRef(null)
  const [height, setHeight] = useState(560)

  const measure = useCallback(() => {
    const el = boxRef.current

    if (!el || !el.offsetWidth) return

    const viewHeight =
      (window.visualViewport && window.visualViewport.height) ||
      window.innerHeight

    const scale = getZoomScale(el)

    let scrolled = window.scrollY || 0
    let node = el.parentElement

    while (node && node !== document.body && node !== document.documentElement) {
      if (node.scrollTop) scrolled += node.scrollTop * scale
      node = node.parentElement
    }

    const top = el.getBoundingClientRect().top + scrolled

    setHeight(
      Math.max(
        MIN_TABLE_HEIGHT,
        Math.floor((viewHeight - top) / scale - BOTTOM_RESERVE),
      ),
    )
  }, [])

  useLayoutEffect(() => {
    measure()

    window.addEventListener('resize', measure)

    const timer = setInterval(measure, 800)
    const observer = new ResizeObserver(measure)

    observer.observe(boxRef.current)
    observer.observe(document.body)

    return () => {
      window.removeEventListener('resize', measure)
      clearInterval(timer)
      observer.disconnect()
    }
  }, [measure])

  return (
    <div
      ref={boxRef}
      style={{ height, boxSizing: 'border-box' }}
      className="overflow-auto border border-t-0 border-slate-300 rounded-b-xl shadow-sm bg-white"
    >
      {children}
    </div>
  )
}

const FilterBar = ({ children }) => (
  <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
    {children}
  </div>
)

const ClearFilterButton = ({ onClick, disabled }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    className="flex items-center justify-center gap-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 px-3 py-2 rounded-lg border border-red-200 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent"
  >
    <FilterX size={15} />
    Clear Filter
  </button>
)

const ReportHeader = ({ title, count }) => (
  <div className="text-center border border-slate-300 rounded-t-xl bg-white px-4 py-1.5">
    <p className="text-sm font-bold text-slate-900">
      {title} ({count})
    </p>
  </div>
)

const ErrorBar = ({ message }) =>
  message ? (
    <div className="mb-3 flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
      <AlertCircle size={16} />
      {message}
    </div>
  ) : null

const inputClass =
  'text-sm border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400'

const thClass =
  'sticky top-0 z-20 bg-slate-100 text-slate-900 font-bold px-2 py-2.5 border-b-2 border-b-slate-400 border-r border-r-slate-300 text-center text-[11px] uppercase'

const tdClass = 'px-3 py-1.5 border-b border-r border-slate-200'

const footBase =
  'sticky bottom-0 z-20 h-10 px-3 bg-slate-100 border-t-2 border-t-slate-400 border-r border-r-slate-300 font-bold'

const tableStyle = (minWidth) => ({
  tableLayout: 'fixed',
  width: '100%',
  minWidth,
  borderCollapse: 'separate',
  borderSpacing: 0,
})

const ALIGN = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right font-mono',
}

// --------------------------------------------------
// JOB LIST TABLE (used by both tabs)
//   columns = [{ id, label, width, align, cell(job, stats, index), foot(total) }]
// --------------------------------------------------

const numText = (value) => (
  <span className={negClass(value)}>{fmtNum(value)}</span>
)

const JobsTable = ({ columns, jobs, empty }) => {
  const total = useMemo(
    () => statsOf(jobs.flatMap((job) => job.colors)),
    [jobs],
  )

  const minWidth = columns.reduce((sum, column) => sum + column.width, 0)

  return (
    <FitTableBox>
      <table className="text-[12px]" style={tableStyle(minWidth)}>
        <colgroup>
          {columns.map((column) => (
            <col key={column.id} style={{ width: column.width }} />
          ))}
        </colgroup>

        <thead>
          <tr>
            {columns.map((column, index) => (
              <th
                key={column.id}
                className={`${thClass} ${
                  index === columns.length - 1 ? 'border-r-0' : ''
                }`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {jobs.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-3 py-12 text-center text-sm text-slate-400"
              >
                {empty}
              </td>
            </tr>
          ) : (
            jobs.map((job, index) => {
              const stats = statsOf(job.colors)

              return (
                <tr key={job.id} className="hover:bg-amber-50/50">
                  {columns.map((column) => (
                    <td
                      key={column.id}
                      className={`${tdClass} ${ALIGN[column.align || 'left']}`}
                    >
                      {column.cell(job, stats, index)}
                    </td>
                  ))}
                </tr>
              )
            })
          )}
        </tbody>

        {jobs.length > 0 && (
          <tfoot>
            <tr>
              {columns.map((column, index) => (
                <td
                  key={column.id}
                  className={`${footBase} ${
                    column.foot ? ALIGN.right : 'text-left'
                  } ${index === columns.length - 1 ? 'border-r-0' : ''}`}
                >
                  {column.foot
                    ? column.foot(total)
                    : index === 1
                      ? 'TOTAL'
                      : ''}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </FitTableBox>
  )
}

const factoryColumn = {
  id: 'factory',
  label: 'Factory',
  width: 120,
  cell: (job) => (
    <span title={factoryOf(job).name} className="font-semibold text-slate-700">
      {factoryOf(job).short}
    </span>
  ),
}

const pendingColumns = ({ onClose }) => [
  { id: 'sl', label: 'SL', width: 50, align: 'center', cell: (job, s, i) => i + 1 },
  {
    id: 'job',
    label: 'Job Number',
    width: 150,
    cell: (job) => (
      <span className="font-semibold text-blue-700">{job.jobNo}</span>
    ),
  },
  factoryColumn,
  { id: 'buyer', label: 'Buyer', width: 110, cell: (job) => job.buyer },
  { id: 'style', label: 'Style Name', width: 180, cell: (job) => job.style },
  {
    id: 'colors',
    label: 'Colors',
    width: 70,
    align: 'center',
    cell: (job) => job.colors.length,
  },
  {
    id: 'order',
    label: 'Order Quantity',
    width: 115,
    align: 'right',
    cell: (job, s) => fmtNum(s.orderQty),
    foot: (t) => fmtNum(t.orderQty),
  },
  {
    id: 'cutting',
    label: 'Actual Cutting',
    width: 115,
    align: 'right',
    cell: (job, s) => fmtNum(s.actualCutting),
    foot: (t) => fmtNum(t.actualCutting),
  },
  {
    id: 'sewing',
    label: 'Sewing Output',
    width: 115,
    align: 'right',
    cell: (job, s) => fmtNum(s.sewingOutput),
    foot: (t) => fmtNum(t.sewingOutput),
  },
  {
    id: 'shipment',
    label: 'Shipment Quantity',
    width: 125,
    align: 'right',
    cell: (job, s) => fmtNum(s.shipmentQty),
    foot: (t) => fmtNum(t.shipmentQty),
  },
  {
    id: 'balance',
    label: 'Shipment Balance',
    width: 125,
    align: 'right',
    cell: (job, s) => numText(s.shipmentBalance),
    foot: (t) => numText(t.shipmentBalance),
  },
  {
    id: 'date',
    label: 'Shipment Date',
    width: 115,
    align: 'center',
    cell: (job) => fmtDate(job.shipmentDate),
  },
  {
    id: 'action',
    label: 'Action',
    width: 130,
    align: 'center',
    cell: (job) => (
      <button
        onClick={() => onClose(job.id)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
      >
        <Lock size={13} />
        Close Job
      </button>
    ),
  },
]

const closedColumns = ({ onPreview }) => [
  { id: 'sl', label: 'SL', width: 50, align: 'center', cell: (job, s, i) => i + 1 },
  {
    id: 'job',
    label: 'Job Number',
    width: 150,
    cell: (job) => (
      <span className="font-semibold text-blue-700">{job.jobNo}</span>
    ),
  },
  factoryColumn,
  { id: 'buyer', label: 'Buyer', width: 100, cell: (job) => job.buyer },
  { id: 'style', label: 'Style Name', width: 160, cell: (job) => job.style },
  {
    id: 'order',
    label: 'Order Quantity',
    width: 110,
    align: 'right',
    cell: (job, s) => fmtNum(s.orderQty),
    foot: (t) => fmtNum(t.orderQty),
  },
  {
    id: 'cutting',
    label: 'Actual Cutting',
    width: 110,
    align: 'right',
    cell: (job, s) => fmtNum(s.actualCutting),
    foot: (t) => fmtNum(t.actualCutting),
  },
  {
    id: 'pct',
    label: 'Cutting (%)',
    width: 90,
    align: 'right',
    cell: (job, s) => fmtPct(s.cuttingPct),
    foot: (t) => fmtPct(t.cuttingPct),
  },
  {
    id: 'wip',
    label: 'Sewing WIP Or Reject',
    width: 120,
    align: 'right',
    cell: (job, s) => numText(s.sewingWip),
    foot: (t) => numText(t.sewingWip),
  },
  {
    id: 'shipment',
    label: 'Shipment Quantity',
    width: 120,
    align: 'right',
    cell: (job, s) => fmtNum(s.shipmentQty),
    foot: (t) => fmtNum(t.shipmentQty),
  },
  {
    id: 'planned',
    label: 'Planned Leftover',
    width: 115,
    align: 'right',
    cell: (job, s) => numText(s.planned),
    foot: (t) => numText(t.planned),
  },
  {
    id: 'found',
    label: 'Leftover Found',
    width: 115,
    align: 'right',
    cell: (job, s) => fmtNum(s.found),
    foot: (t) => fmtNum(t.found),
  },
  {
    id: 'leftBalance',
    label: 'Leftover Balance',
    width: 115,
    align: 'right',
    cell: (job, s) => numText(s.balance),
    foot: (t) => numText(t.balance),
  },
  {
    id: 'closing',
    label: 'Closing Date',
    width: 110,
    align: 'center',
    cell: (job) => fmtDate(job.closingDate),
  },
  {
    id: 'action',
    label: 'Action',
    width: 110,
    align: 'center',
    cell: (job) => (
      <button
        onClick={() => onPreview(job.id)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
      >
        <Eye size={13} />
        Preview
      </button>
    ),
  },
]

// --------------------------------------------------
// THE REPORT (same design as the scanned format)
//   Used by the closing modal (editable) and by the preview (read only).
//   Color rows = the colors of the job, so 1 color = 1 row, 4 colors = 4 rows.
//
//   Table 1  fabric, cutting & printing           Color + 15 columns
//   Table 2  sewing, finishing & shipment,        Color + 15 columns + Remarks
//            grade wise leftover (A / CTN / B / BAG / C / BAG)
//   Table 3  store stock status report            Color + 15 columns
//   All 3 tables have the same total width so they line up.
// --------------------------------------------------

const REPORT_COLOR_COL = 150
const REPORT_COL = 100
const REPORT_REMARKS_COL = 180
const REPORT_WIDTH = REPORT_COLOR_COL + 15 * REPORT_COL

// table 2 columns are narrower so that Remarks fits in the same total width
const SEWING_COL =
  (REPORT_WIDTH - REPORT_COLOR_COL - REPORT_REMARKS_COL) / 15

// Fixed pixel width (not 100%) so the column widths are always respected
// inside the shrink-to-fit modal body.
const reportTable = {
  tableLayout: 'fixed',
  width: REPORT_WIDTH,
  borderCollapse: 'collapse',
}

const rTh =
  'border border-slate-500 bg-slate-100 px-1 py-1.5 text-center align-middle text-[11px] font-bold leading-tight text-slate-900'

const rTd = 'border border-slate-500 py-1 text-[12px] text-slate-900'

const ReportCols = ({ remarks = false }) => (
  <colgroup>
    <col style={{ width: REPORT_COLOR_COL }} />
    {Array.from({ length: 15 }, (_, index) => (
      <col key={index} style={{ width: remarks ? SEWING_COL : REPORT_COL }} />
    ))}
    {remarks && <col style={{ width: REPORT_REMARKS_COL }} />}
  </colgroup>
)

// One typed number. Formatted when not selected, raw while typing.
const NumInput = ({ value, tableId, r, c, label, onChange }) => {
  const [focused, setFocused] = useState(false)

  const raw = value === undefined || value === null ? '' : String(value)

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      data-t={tableId}
      data-r={r}
      data-c={c}
      value={focused || raw === '' ? raw : fmtNum(raw)}
      onFocus={(event) => {
        const el = event.target

        setFocused(true)
        setTimeout(() => el.select(), 0)
      }}
      onBlur={() => setFocused(false)}
      onChange={(event) => onChange(cleanNumber(event.target.value))}
      className="h-7 w-full bg-white px-2 text-right font-mono text-[12px] text-slate-800 outline-none focus:bg-amber-50 focus:ring-1 focus:ring-inset focus:ring-amber-400"
    />
  )
}

const ReportCell = ({ col, row, tableId, r, c, editable, onCell }) => {
  if (col.calc) {
    return (
      <td
        className={`${rTd} bg-slate-50 px-2 text-right font-mono ${negClass(
          rawValue(col, row),
        )}`}
      >
        {display(col, row)}
      </td>
    )
  }

  if (!editable) {
    return (
      <td className={`${rTd} px-2 text-right font-mono`}>
        {display(col, row)}
      </td>
    )
  }

  return (
    <td className={`${rTd} p-0`}>
      <NumInput
        value={row[col.key]}
        tableId={tableId}
        r={r}
        c={c}
        label={`${row.color} ${col.key}`}
        onChange={(value) => onCell(r, col.key, value)}
      />
    </td>
  )
}

// colors + total row of one table
const BodyRows = ({
  tableId,
  cols,
  colors,
  total,
  showTotal = true,
  editable,
  onCell,
  extraCell,
}) => (
  <tbody>
    {colors.map((row, r) => (
      <tr key={r} className="hover:bg-amber-50/40">
        <td className={`${rTd} px-2 text-left font-semibold`}>{row.color}</td>

        {cols.map((col, c) => (
          <ReportCell
            key={col.key}
            col={col}
            row={row}
            tableId={tableId}
            r={r}
            c={c}
            editable={editable}
            onCell={onCell}
          />
        ))}

        {extraCell && extraCell(row, r)}
      </tr>
    ))}

    {showTotal && (
      <tr className="bg-slate-100 font-bold">
        <td className={`${rTd} px-2 text-left`}>Total</td>

        {cols.map((col) => (
          <td
            key={col.key}
            className={`${rTd} px-2 text-right font-mono ${negClass(
              rawValue(col, total),
            )}`}
          >
            {display(col, total)}
          </td>
        ))}

        {extraCell && <td className={rTd} />}
      </tr>
    )}
  </tbody>
)

// "Label : value" line of the report heading (boxed like the scan)
const InfoLine = ({ label, children }) => (
  <div className="flex items-stretch">
    <dt className="w-36 shrink-0 border border-slate-500 bg-slate-100 px-2 py-0.5 text-left font-bold">
      {label} :
    </dt>
    <dd className="min-h-[24px] min-w-[220px] border border-l-0 border-slate-500 px-2 py-0.5 font-semibold">
      {children}
    </dd>
  </div>
)

const ClosingReport = ({
  job,
  factory,
  colors,
  closingDate,
  editable,
  onCell,
  onClosingDate,
}) => {
  const total = useMemo(() => sumRows(colors), [colors])

  // Enter / Arrow keys move up and down inside the same column.
  const handleKeyDown = (event) => {
    const el = event.target

    if (el.dataset.t === undefined) return

    let step = 0

    if (event.key === 'Enter') step = event.shiftKey ? -1 : 1
    else if (event.key === 'ArrowDown') step = 1
    else if (event.key === 'ArrowUp') step = -1

    if (!step) return

    event.preventDefault()

    const next = document.querySelector(
      `input[data-t="${el.dataset.t}"][data-r="${
        Number(el.dataset.r) + step
      }"][data-c="${el.dataset.c}"]`,
    )

    if (next) next.focus()
  }

  const remarksCell = (row, r) => (
    <td className={`${rTd} p-0`}>
      {editable ? (
        <input
          type="text"
          placeholder="Remarks"
          aria-label={`${row.color} remarks`}
          data-t="sewing"
          data-r={r}
          data-c="rem"
          value={row.remarks || ''}
          onChange={(event) => onCell(r, 'remarks', event.target.value)}
          className="h-7 w-full bg-white px-2 text-left text-[12px] text-slate-800 outline-none placeholder:text-slate-300 focus:bg-amber-50 focus:ring-1 focus:ring-inset focus:ring-amber-400"
        />
      ) : (
        <span className="block px-2 text-left">{row.remarks}</span>
      )}
    </td>
  )

  return (
    <div
      data-closing-report="true"
      onKeyDown={editable ? handleKeyDown : undefined}
      style={{ width: REPORT_WIDTH + 32, boxSizing: 'border-box' }}
      className="bg-white p-4 text-slate-900"
    >
      {/* heading: factory name + address + report title */}
      <div className="text-center">
        <p className="text-2xl font-bold">{factory.company}</p>
        <p className="text-sm">{factory.address}</p>
        <p className="mt-0.5 text-base font-bold italic">{REPORT_TITLE}</p>
      </div>

      <div className="mt-3 mb-3 flex flex-wrap items-start justify-between gap-x-10 gap-y-2 text-[13px]">
        <dl>
          <InfoLine label="Buyer Name">{job.buyer}</InfoLine>
          <InfoLine label="Job Number">{job.jobNo}</InfoLine>
          <InfoLine label="Style Name">{job.style}</InfoLine>
        </dl>

        <dl>
          <InfoLine label="Shipment Date">{fmtDate(job.shipmentDate)}</InfoLine>
          <InfoLine label="Style Closing Date">
            {editable ? (
              <input
                type="date"
                aria-label="Style Closing Date"
                value={closingDate}
                onChange={(event) => onClosingDate(event.target.value)}
                className="w-full bg-white text-[13px] font-semibold text-slate-800 outline-none focus:bg-amber-50"
              />
            ) : (
              fmtDate(closingDate)
            )}
          </InfoLine>
        </dl>
      </div>

      {/* TABLE 1 : fabric, cutting & printing */}
      <table style={reportTable}>
        <ReportCols />

        <thead>
          <tr>
            <th rowSpan={2} className={rTh}>Color</th>
            <th rowSpan={2} className={rTh}>Order Quantity</th>
            <th rowSpan={2} className={rTh}>Required Finish Fabric</th>
            <th rowSpan={2} className={rTh}>Finish Fabric Received (Store)</th>
            <th rowSpan={2} className={rTh}>Finish Fabric Issued To Cutting</th>
            <th rowSpan={2} className={rTh}>Fabric Receive Short / Excess</th>
            <th colSpan={9} className={rTh}>Cutting &amp; Printing</th>
            <th rowSpan={2} className={rTh}>Physically Reject Part Found</th>
          </tr>

          <tr>
            <th className={rTh}>Cutpcs / Reject Part Weight</th>
            <th className={rTh}>Cutting Jute Weight</th>
            <th className={rTh}>Actual Cutting</th>
            <th className={rTh}>Cutting (%)</th>
            <th className={rTh}>Print Sent</th>
            <th className={rTh}>Print Received</th>
            <th className={rTh}>Print Balance</th>
            <th className={rTh}>Cutting To Sewing Input</th>
            <th className={rTh}>Cutting / Printing Balance &amp; Reject</th>
          </tr>
        </thead>

        <BodyRows
          tableId="fabric"
          cols={FABRIC_COLS}
          colors={colors}
          total={total}
          editable={editable}
          onCell={onCell}
        />
      </table>

      {/* TABLE 2 : sewing, finishing & shipment, grade wise leftover */}
      <table style={reportTable} className="mt-4">
        <ReportCols remarks />

        <thead>
          <tr>
            <th rowSpan={2} className={rTh}>Color</th>
            <th colSpan={3} className={rTh}>Sewing</th>
            <th colSpan={3} className={rTh}>Finishing &amp; Shipment Status</th>
            <th rowSpan={2} className={rTh}>Planned Leftover</th>
            <th colSpan={6} className={rTh}>Grade Wise Leftover Status</th>
            <th rowSpan={2} className={rTh}>Physically Leftover Found</th>
            <th rowSpan={2} className={rTh}>Balance</th>
            <th rowSpan={2} className={rTh}>Remarks</th>
          </tr>

          <tr>
            <th className={rTh}>Sewing Input</th>
            <th className={rTh}>Sewing Output</th>
            <th className={rTh}>Sewing WIP Or Reject</th>
            <th className={rTh}>Finishing Received</th>
            <th className={rTh}>Shipment Quantity</th>
            <th className={rTh}>Shipment Balance</th>
            <th className={rTh}>A-Grade</th>
            <th className={rTh}>CTN</th>
            <th className={rTh}>B-Grade</th>
            <th className={rTh}>BAG</th>
            <th className={rTh}>C-Grade</th>
            <th className={rTh}>BAG</th>
          </tr>
        </thead>

        <BodyRows
          tableId="sewing"
          cols={SEWING_COLS}
          colors={colors}
          total={total}
          editable={editable}
          onCell={onCell}
          extraCell={remarksCell}
        />
      </table>

      {/* TABLE 3 : store stock status */}
      <table style={reportTable} className="mt-4">
        <ReportCols />

        <thead>
          <tr>
            <th colSpan={16} className={`${rTh} bg-yellow-200 text-[13px]`}>
              Store Stock Status Report
            </th>
          </tr>

          <tr>
            <th rowSpan={2} className={rTh}>Color</th>
            {TRIM_GROUPS.map((group) => (
              <th key={group.key} colSpan={3} className={rTh}>
                {group.label}
              </th>
            ))}
          </tr>

          <tr>
            {TRIM_GROUPS.map((group) => (
              <React.Fragment key={group.key}>
                <th className={rTh}>Received Quantity</th>
                <th className={rTh}>Delivery Quantity</th>
                <th className={rTh}>Stock Quantity</th>
              </React.Fragment>
            ))}
          </tr>
        </thead>

        <BodyRows
          tableId="store"
          cols={STORE_COLS}
          colors={colors}
          total={total}
          showTotal={false}
          editable={editable}
          onCell={onCell}
        />
      </table>

      <div className="mt-16 grid grid-cols-6 gap-6 text-center text-[13px] font-bold">
        {SIGNATURES.map((name) => (
          <div key={name} className="border-t border-slate-700 pt-1">
            {name}
          </div>
        ))}
      </div>
    </div>
  )
}

// --------------------------------------------------
// PRINT / PDF
//   Copies the report into a hidden frame (inputs become plain text) and
//   opens the print dialog on A4 landscape. Choose "Save as PDF" there to
//   get a PDF file.
// --------------------------------------------------

const printReport = (job) => {
  const source = document.querySelector('[data-closing-report]')

  if (!source) return

  const clone = source.cloneNode(true)
  const fields = source.querySelectorAll('input, select')

  clone.querySelectorAll('input, select').forEach((node, index) => {
    const original = fields[index]
    const text = document.createElement('span')

    text.textContent =
      original.type === 'date' ? fmtDate(original.value) : original.value
    text.className = original.className.includes('text-right')
      ? 'block px-2 text-right font-mono'
      : 'block px-2 text-left'

    node.replaceWith(text)
  })

  const title = `Style_Closing_${String(job.jobNo).replace(/[^A-Za-z0-9]+/g, '_')}`

  const styles = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style'),
  )
    .map((node) => node.outerHTML)
    .join('')

  const frame = document.createElement('iframe')

  frame.style.cssText =
    'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)

  const doc = frame.contentWindow.document

  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8">
<base href="${document.baseURI}">
<title>${title}</title>
${styles}
<style>
  @page { size: A4 landscape; margin: 8mm; }
  html, body { margin: 0; background: #fff; }
  .print-wrap { zoom: 0.6; }
  table { break-inside: auto; }
  tr { break-inside: avoid; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
</style></head>
<body><div class="print-wrap">${clone.outerHTML}</div></body></html>`)
  doc.close()

  const cleanup = () => setTimeout(() => frame.remove(), 500)

  setTimeout(() => {
    try {
      frame.contentWindow.focus()
      frame.contentWindow.onafterprint = cleanup
      frame.contentWindow.print()
    } catch (error) {
      console.error(error)
      cleanup()
    }
  }, 600)
}

const PrintButton = ({ job, disabled }) => (
  <button
    onClick={() => printReport(job)}
    disabled={disabled}
    className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
  >
    <Printer size={15} />
    Print / PDF
  </button>
)

// --------------------------------------------------
// MODALS
// --------------------------------------------------

const ModalShell = ({
  title,
  subtitle,
  onClose,
  closeOnBackdrop,
  footer,
  children,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
    onMouseDown={(event) => {
      if (closeOnBackdrop && event.target === event.currentTarget) onClose()
    }}
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="flex max-h-[94vh] w-full max-w-[1560px] flex-col rounded-xl bg-white shadow-2xl"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>

          {subtitle && (
            <p className="truncate text-xs text-slate-500">{subtitle}</p>
          )}
        </div>

        <button
          onClick={onClose}
          className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-500"
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-auto bg-slate-100 p-3">
        <div className="w-max min-w-full rounded-lg border border-slate-300 bg-white shadow-sm">
          {children}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
        {footer}
      </div>
    </div>
  </div>
)

const makeDraft = (job) => ({
  factory: FACTORY_MAP[job.factory] ? job.factory : DEFAULT_FACTORY,
  closingDate: job.closingDate || todayISO(),
  colors: job.colors.map((row) => ({ ...row })),
})

// Close Job: the report is editable. Update saves, Close Job closes.
const ClosingModal = ({ job, onSave, onCloseJob, onDismiss }) => {
  const [draft, setDraft] = useState(() => makeDraft(job))
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(draft))
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState({ type: '', text: '' })

  const factory = FACTORY_MAP[draft.factory]

  const dirty = JSON.stringify(draft) !== savedJson
  const total = useMemo(() => sumRows(draft.colors), [draft.colors])

  const shipmentBalance = CALCS.shipmentBalance(total)
  const leftoverBalance = CALCS.leftoverBalance(total)

  const requestDismiss = useCallback(() => {
    if (busy) return

    if (
      dirty &&
      !window.confirm('You have changes that are not saved. Close without saving?')
    ) {
      return
    }

    onDismiss()
  }, [busy, dirty, onDismiss])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') requestDismiss()
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [requestDismiss])

  const handleCell = (rowIndex, key, value) => {
    setMessage({ type: '', text: '' })

    setDraft((previous) => ({
      ...previous,
      colors: previous.colors.map((row, index) =>
        index === rowIndex ? { ...row, [key]: value } : row,
      ),
    }))
  }

  const handleDate = (value) => {
    setMessage({ type: '', text: '' })
    setDraft((previous) => ({ ...previous, closingDate: value }))
  }

  const handleFactory = (value) => {
    setMessage({ type: '', text: '' })
    setDraft((previous) => ({ ...previous, factory: value }))
  }

  const buildJob = () => ({
    ...job,
    factory: draft.factory,
    closingDate: draft.closingDate,
    colors: draft.colors.map(normalizeRow),
  })

  const handleSave = async () => {
    setBusy('save')
    setMessage({ type: '', text: '' })

    try {
      await onSave(buildJob())
      setSavedJson(JSON.stringify(draft))
      setMessage({ type: 'ok', text: `Changes saved under ${factory.name}.` })
    } catch (error) {
      console.error(error)
      setMessage({ type: 'error', text: 'Could not save. Please try again.' })
    } finally {
      setBusy('')
    }
  }

  const handleClose = async () => {
    if (!draft.closingDate) {
      setMessage({
        type: 'error',
        text: 'Select the style closing date before closing the job.',
      })
      return
    }

    const warnings = []

    if (shipmentBalance > 0) {
      warnings.push(`Shipment balance: ${fmtNum(shipmentBalance)}`)
    }

    if (leftoverBalance !== 0) {
      warnings.push(`Leftover balance: ${fmtNum(leftoverBalance)}`)
    }

    const ok = window.confirm(
      `Close job ${job.jobNo} and save it under ${factory.name}?\nA closed job can no longer be edited.${
        warnings.length ? `\n\n${warnings.join('\n')}` : ''
      }`,
    )

    if (!ok) return

    setBusy('close')
    setMessage({ type: '', text: '' })

    try {
      await onCloseJob(buildJob())
    } catch (error) {
      console.error(error)
      setBusy('')
      setMessage({ type: 'error', text: 'Could not close the job. Please try again.' })
    }
  }

  return (
    <ModalShell
      title="Style Closing"
      subtitle={`${job.jobNo} | ${job.buyer} | ${job.style} | ${draft.colors.length} color${
        draft.colors.length === 1 ? '' : 's'
      }`}
      onClose={requestDismiss}
      footer={
        <>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-slate-700">
            <span>
              Shipment Balance:{' '}
              <b className={`font-mono ${negClass(shipmentBalance)}`}>
                {fmtNum(shipmentBalance)}
              </b>
            </span>

            <span>
              Leftover Balance:{' '}
              <b className={`font-mono ${negClass(leftoverBalance)}`}>
                {fmtNum(leftoverBalance)}
              </b>
            </span>

            {message.text && (
              <span
                className={`font-semibold ${
                  message.type === 'error' ? 'text-red-600' : 'text-emerald-600'
                }`}
              >
                {message.text}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <PrintButton job={job} disabled={Boolean(busy)} />

            <button
              onClick={requestDismiss}
              disabled={Boolean(busy)}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              onClick={handleSave}
              disabled={!dirty || Boolean(busy)}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-amber-600"
            >
              {busy === 'save' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Save size={15} />
              )}
              Update
            </button>

            <button
              onClick={handleClose}
              disabled={Boolean(busy)}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-emerald-600"
            >
              {busy === 'close' ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Lock size={15} />
              )}
              Close Job
            </button>
          </div>
        </>
      }
    >
      {/* the factory decides the report heading and where the job is saved */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-sm">
        <Building2 size={16} className="text-amber-600" />

        <label htmlFor="closing-factory" className="font-semibold text-slate-700">
          Save under factory:
        </label>

        <select
          id="closing-factory"
          value={draft.factory}
          onChange={(event) => handleFactory(event.target.value)}
          disabled={Boolean(busy)}
          className={`${inputClass} py-1.5`}
        >
          {FACTORIES.map((item) => (
            <option key={item.key} value={item.key}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      <ClosingReport
        job={job}
        factory={factory}
        colors={draft.colors}
        closingDate={draft.closingDate}
        editable
        onCell={handleCell}
        onClosingDate={handleDate}
      />
    </ModalShell>
  )
}

// Preview of a closed job: the full report, read only.
const PreviewModal = ({ job, onClose }) => {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <ModalShell
      title="Style Closing Report"
      subtitle={`${factoryOf(job).name} | ${job.jobNo} | ${job.buyer} | ${job.style}`}
      onClose={onClose}
      closeOnBackdrop
      footer={
        <>
          <span className="flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
            <CheckCircle2 size={16} />
            Closed on {fmtDate(job.closingDate)}
          </span>

          <div className="flex items-center gap-2">
            <PrintButton job={job} />

            <button
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </>
      }
    >
      <ClosingReport
        job={job}
        factory={factoryOf(job)}
        colors={job.colors}
        closingDate={job.closingDate}
        editable={false}
      />
    </ModalShell>
  )
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

const StyleClosing = () => {
  const [jobs, setJobs] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [tab, setTab] = useState('pending')
  const [factoryFilter, setFactoryFilter] = useState('all')
  const [search, setSearch] = useState('')

  const [closingId, setClosingId] = useState(null)
  const [previewId, setPreviewId] = useState(null)

  // load all the job info from the backend
  useEffect(() => {
    let alive = true

    api
      .getJobs()
      .then((data) => {
        if (alive) setJobs(data)
      })
      .catch((error) => {
        console.error(error)
        if (alive) setLoadError('Could not load the jobs. Please try again.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })

    return () => {
      alive = false
    }
  }, [])

  const replaceJob = useCallback((saved) => {
    setJobs((previous) =>
      previous.map((job) => (job.id === saved.id ? saved : job)),
    )
  }, [])

  const handleSave = useCallback(
    async (job) => {
      const saved = await api.saveJob(job)

      replaceJob(saved)
    },
    [replaceJob],
  )

  const handleCloseJob = useCallback(
    async (job) => {
      const closed = await api.closeJob(job)

      replaceJob(closed)
      setClosingId(null)
      setTab('closed')
      setFactoryFilter(closed.factory)
    },
    [replaceJob],
  )

  const dismissClosing = useCallback(() => setClosingId(null), [])
  const dismissPreview = useCallback(() => setPreviewId(null), [])

  const query = search.trim().toLowerCase()

  const matches = (job) =>
    !query ||
    [job.jobNo, job.buyer, job.style, factoryOf(job).name].some((text) =>
      text.toLowerCase().includes(query),
    )

  const isPending = tab === 'pending'

  // jobs of the selected factory (or all factories)
  const scopedJobs = jobs.filter(
    (job) => factoryFilter === 'all' || job.factory === factoryFilter,
  )

  const pendingJobs = scopedJobs.filter((job) => job.status !== 'closed')
  const closedJobs = scopedJobs.filter((job) => job.status === 'closed')

  const closedStats = statsOf(closedJobs.flatMap((job) => job.colors))

  // number shown on every factory button = jobs of the open tab
  const tabSource = jobs.filter((job) =>
    isPending ? job.status !== 'closed' : job.status === 'closed',
  )

  const factoryCount = (key) =>
    key === 'all'
      ? tabSource.length
      : tabSource.filter((job) => job.factory === key).length

  const cards = [
    {
      key: 'total',
      label: 'Total Jobs',
      icon: Layers,
      color: 'blue',
      text: fmtNum(scopedJobs.length),
    },
    {
      key: 'pending',
      label: 'Pending Closing',
      icon: Clock,
      color: 'amber',
      text: fmtNum(pendingJobs.length),
    },
    {
      key: 'closed',
      label: 'Closed Jobs',
      icon: CheckCircle2,
      color: 'emerald',
      text: fmtNum(closedJobs.length),
    },
    {
      key: 'shipped',
      label: 'Closed Shipment Qty',
      icon: Truck,
      color: 'purple',
      text: fmtNum(closedStats.shipmentQty),
    },
    {
      key: 'leftover',
      label: 'Closed Leftover Found',
      icon: Package,
      color: 'teal',
      text: fmtNum(closedStats.found),
    },
  ]

  const visibleJobs = (isPending ? pendingJobs : closedJobs).filter(matches)

  const closingJob = jobs.find((job) => job.id === closingId)
  const previewJob = jobs.find((job) => job.id === previewId)

  const factoryTabs = [{ key: 'all', name: 'All Factories' }, ...FACTORIES]

  return (
    <div
      style={{ fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}
      className="w-full min-w-0 p-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h1 className="text-lg md:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ClipboardCheck className="text-amber-600" size={24} />
          STYLE CLOSING
        </h1>
      </div>

      <SummaryCards cards={cards} />

      {/* factory wise tabs: all + the 4 factories */}
      <div className="mb-2 grid grid-cols-2 lg:grid-cols-5 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
        {factoryTabs.map((item) => (
          <button
            key={item.key}
            onClick={() => setFactoryFilter(item.key)}
            aria-pressed={factoryFilter === item.key}
            className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-lg transition ${
              factoryFilter === item.key
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            <Building2 size={15} className="shrink-0" />
            <span className="truncate">{item.name}</span>
            <span className="shrink-0 text-xs opacity-80">
              ({factoryCount(item.key)})
            </span>
          </button>
        ))}
      </div>

      <div className="mb-2 flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {MAIN_TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.key
          const count = item.key === 'pending' ? pendingJobs.length : closedJobs.length

          return (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex items-center gap-1.5 text-sm font-semibold px-4 py-1.5 -mb-px border-b-2 transition whitespace-nowrap ${
                active
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={15} />
              {item.label} ({count})
            </button>
          )
        })}
      </div>

      <FilterBar>
        <div className="relative flex-1 min-w-[220px]">
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search job number, buyer, style or factory..."
            className={`${inputClass} w-full pr-9`}
          />

          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 p-1 rounded-full"
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <ClearFilterButton
          onClick={() => {
            setSearch('')
            setFactoryFilter('all')
          }}
          disabled={!search && factoryFilter === 'all'}
        />
      </FilterBar>

      <ErrorBar message={loadError} />

      <ReportHeader
        title={`${isPending ? 'JOBS FOR CLOSING' : 'CLOSING JOBS SUMMARY'} - ${
          factoryFilter === 'all'
            ? 'ALL FACTORIES'
            : FACTORY_MAP[factoryFilter].name.toUpperCase()
        }`}
        count={visibleJobs.length}
      />

      {loading ? (
        <div className="flex items-center justify-center gap-2 border border-t-0 border-slate-300 rounded-b-xl bg-white py-16 text-sm text-slate-500">
          <Loader2 size={18} className="animate-spin" />
          Loading jobs...
        </div>
      ) : isPending ? (
        <JobsTable
          jobs={visibleJobs}
          columns={pendingColumns({ onClose: setClosingId })}
          empty={
            query
              ? 'No job matches your search.'
              : 'All jobs are closed. Nothing is waiting for closing.'
          }
        />
      ) : (
        <JobsTable
          jobs={visibleJobs}
          columns={closedColumns({ onPreview: setPreviewId })}
          empty={
            query
              ? 'No closed job matches your search.'
              : 'No job is closed yet. Closed jobs will appear here.'
          }
        />
      )}

      {closingJob && (
        <ClosingModal
          key={closingJob.id}
          job={closingJob}
          onSave={handleSave}
          onCloseJob={handleCloseJob}
          onDismiss={dismissClosing}
        />
      )}

      {previewJob && <PreviewModal job={previewJob} onClose={dismissPreview} />}
    </div>
  )
}

export default StyleClosing