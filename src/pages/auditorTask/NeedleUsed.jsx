import React, {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { GiSewingNeedle } from 'react-icons/gi'

import {
  AlertCircle,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  FilterX,
  Layers,
  Loader2,
  RotateCcw,
  Send,
  Tag,
  TrendingUp,
  Undo2,
  X,
} from 'lucide-react'
import useAxiosPrivate from '../../hooks/UseAxiosPrivate'

// Export libraries are loaded only when the user clicks PDF / Excel.
// Install once:  npm install exceljs jspdf jspdf-autotable react-icons

// --------------------------------------------------
// HOW THIS SCREEN WORKS
//
//   1. DATA ENTRY      one sheet per factory (months x needle types).
//                      Everything typed here is saved in ONE store.
//   2. COMPARISON      needle wise / needle size wise comparison of the
//                      4 factories for a month, a year or a custom period.
//   3. MONTH WISE      one item (total, group, size or needle) by month,
//                      4 factories side by side.
//
// Comparison and Month Wise are calculated from the same store, so the
// moment a cell is changed in a factory sheet, every report changes too.
// The saved records are loaded from the server when the screen opens
// (loadRecords). Edits not submitted yet are kept in localStorage.
//
// SUBMIT: edits are NOT sent automatically. The "Submit" button in the
// header sends only the EDITED cells (see buildPayload) to the server with
// sendToServer(). Set API_URL below to your real endpoint.
// Until the server confirms, the changes stay "pending" (also after a
// page reload) and can be discarded with the "Discard" button.
// --------------------------------------------------

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

// >>> put your real endpoint here <<<
// Final URL = baseURL of your axiosPrivate instance + this path.
// (if the baseURL already ends with /api, use '/save-needle-records')
const API_URL = '/api/save-needle-records'

// GET: loads everything that was saved (same baseURL rule as above)
const GET_API_URL = '/api/get-saved-records'

// Same four factories (and tab design) as the Salary / Petty Cash screens.
//   short = column title in the comparison
const FACTORIES = [
  {
    key: 'act',
    name: 'Advanced Composite Tex. Ltd.',
    short: 'ADVANCED',
    company: 'ADVANCED COMPOSITE TEXTILE LIMITED',
    address: 'KASHOR, MASTER BARI, BHALUKA, MYMENSHING',
  },
  {
    key: 'atl',
    name: 'Apparel Today Ltd.',
    short: 'APPAREL',
    company: 'APPAREL TODAY LTD.',
    address: 'GOHAILBARI, MACHINEPAR, JIRANI, SAVAR, ASHULIYA',
  },
  {
    key: 'mango',
    name: 'Mango Tex.',
    short: 'MANGO',
    company: 'MANGO TEX LIMITED',
    address: 'TONGA BARI, ASHULIA, SAVAR, DHAKA-1341',
  },
  {
    key: 'sm',
    name: 'SM Sourcing',
    short: 'SM',
    company: 'SM SOURCING',
    address: 'BAIMILE, KONABARI, GAZIPUR',
  },
]

// printed on top of the comparison / month wise files
const GROUP = {
  company: 'APPAREL TODAY LTD.',
  address: 'GOHAILBARI, MACHINEPAR, ASHULIA, SAVAR, DHAKA',
}

const DEFAULT_FACTORY = 'sm'
const DEFAULT_YEAR = 2026 // year opened first (restored by "Clear Filter")
const DEFAULT_MONTH = '2026-12' // month opened first in the comparison
const YEAR_OPTIONS = Array.from({ length: 9 }, (_, i) => 2022 + i)

const STORAGE_KEY = 'factory-needle-used-v1'
const SYNCED_KEY = 'factory-needle-used-synced-v1'

// Needle types, in the same order / groups as the Needle Status sheet.
//   code = column title, size = needle size (used by the size wise report)
const NEEDLE_GROUPS = [
  {
    key: 'DB',
    label: 'PLLAIN M/C',
    needles: [
      { code: 'DB-8', size: 8 },
      { code: 'DB-9', size: 9 },
      { code: 'DB-11', size: 11 },
      { code: 'DB-12', size: 12 },
      { code: 'DB-14', size: 14 },
    ],
  },
  {
    key: 'DC',
    label: 'OVERLOCK M/C',
    needles: [
      { code: 'DC-8', size: 8 },
      { code: 'DC-9', size: 9 },
      { code: 'DC-10', size: 10 },
      { code: 'DC-11', size: 11 },
      { code: 'DC-12', size: 12 },
    ],
  },
  {
    key: 'UY',
    label: 'FLATLOCK M/C',
    needles: [
      { code: 'UY-8', size: 8 },
      { code: 'UY-9', size: 9 },
      { code: 'UY-11', size: 11 },
      { code: 'UY-12', size: 12 },
      { code: 'UY-14', size: 14 },
    ],
  },
  {
    key: 'OTHERS',
    label: 'OTHERS M/C',
    needles: [
      { code: 'DPX5-11', size: 11 },
      { code: 'DPX5-12', size: 12 },
      { code: 'DPX17-09', size: 9 },
      { code: 'DPX17-11', size: 11 },
      { code: 'DPX17-12', size: 12 },
      { code: 'DPX17-14', size: 14 },
      { code: 'DPX5-9', size: 9 },
      { code: 'TVX5-11', size: 11 },
      { code: 'UOX11', size: 11 },
      { code: 'UOX14', size: 14 },
      { code: 'UOX16', size: 16 },
      { code: 'TVX11', size: 11 },
    ],
  },
]

const NEEDLES = NEEDLE_GROUPS.flatMap((group) =>
  group.needles.map((needle) => ({ ...needle, group: group.key })),
)

const SIZES = Array.from(new Set(NEEDLES.map((needle) => needle.size))).sort(
  (a, b) => a - b,
)

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const CARD_COLORS = {
  blue: 'bg-blue-100 text-blue-600',
  emerald: 'bg-emerald-100 text-emerald-600',
  red: 'bg-red-100 text-red-600',
  teal: 'bg-teal-100 text-teal-600',
  amber: 'bg-amber-100 text-amber-600',
  purple: 'bg-purple-100 text-purple-600',
}

const COMPARE_TITLE = 'NEEDLE USED COMPARISON - ALL FACTORIES'
const MONTHWISE_TITLE = 'MONTH WISE NEEDLE USED - ALL FACTORIES'

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const fmtMoney = (value) =>
  num(value).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

// show nothing for zero (keeps big sheets readable)
const fmtBlank = (value) => (num(value) ? fmtMoney(value) : '')

const pad = (n) => String(n).padStart(2, '0')

const fileSafe = (text) =>
  text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// month helpers: a month is always the text "YYYY-MM"
const ymAdd = (ym, count) => {
  const [year, month] = ym.split('-').map(Number)
  const date = new Date(year, month - 1 + count, 1)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

const monthsBetween = (from, to) => {
  const list = []
  let current = from

  while (current <= to && list.length < 600) {
    list.push(current)
    current = ymAdd(current, 1)
  }

  return list
}

const yearMonths = (year) => MONTHS.map((_, i) => `${year}-${pad(i + 1)}`)

const monthLabel = (ym) =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1]}-${ym.slice(2, 4)}`

const periodLabel = (from, to) => {
  if (!from || !to) return ''

  if (from === to) return monthLabel(from).toUpperCase()

  if (
    from.slice(0, 4) === to.slice(0, 4) &&
    from.endsWith('-01') &&
    to.endsWith('-12')
  ) {
    return `YEAR ${from.slice(0, 4)}`
  }

  return `${monthLabel(from).toUpperCase()} TO ${monthLabel(to).toUpperCase()}`
}

const cellKey = (factoryKey, ym, code) => `${factoryKey}|${ym}|${code}`

// "1,234.5" -> 1234.5 | "" or "-" -> null (empty) | not a number -> undefined
const parseAmount = (text) => {
  const clean = String(text ?? '').replace(/,/g, '').trim()

  if (clean === '' || clean === '-') return null

  const value = Number(clean)

  return Number.isFinite(value) ? value : undefined
}

// --------------------------------------------------
// STORE (all factories, all months)
//   cells = { 'factory|YYYY-MM|NEEDLE-CODE': quantity }
// --------------------------------------------------

const buildSeedStore = () => {
  const cells = {}

  Object.entries(SEED).forEach(([factoryKey, monthsData]) => {
    Object.entries(monthsData).forEach(([ym, values]) => {
      Object.entries(values).forEach(([code, value]) => {
        if (value) cells[cellKey(factoryKey, ym, code)] = value
      })
    })
  })

  return { cells }
}

const loadStore = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)

    if (raw) {
      const saved = JSON.parse(raw)

      if (saved && saved.cells) return { cells: saved.cells }
    }
  } catch (error) {
    console.error(error)
  }

  return { cells: {} } // real data comes from the server
}

// The cells as they were when last submitted to the server.
// Kept in localStorage too, so pending edits survive a page reload.
const loadSynced = (fallbackCells) => {
  try {
    const raw = window.localStorage.getItem(SYNCED_KEY)

    if (raw) {
      const saved = JSON.parse(raw)

      if (saved && saved.cells) return saved.cells
    }
  } catch (error) {
    console.error(error)
  }

  return fallbackCells
}

// --------------------------------------------------
// PAYLOAD (only the EDITED cells go to the server)
//   synced  = cells as they were when last sent / loaded
//   current = cells now
//   quantity: null  ->  the cell was cleared
//
//   result: { changes: [ { factory, month, needle, quantity } ] }
//   or null when nothing was really changed
// --------------------------------------------------

const buildPayload = (synced, current) => {
  const keys = new Set([...Object.keys(synced), ...Object.keys(current)])
  const changes = []

  keys.forEach((key) => {
    const before = num(synced[key])
    const after = num(current[key])

    if (before === after) return

    const [factory, month, needle] = key.split('|')

    changes.push({
      factory, // 'act' | 'atl' | 'mango' | 'sm'
      month, // 'YYYY-MM'
      needle, // e.g. 'DB-11'
      quantity: after === 0 ? null : after,
    })
  })

  return changes.length ? { changes } : null
}

// The ONE place that talks to the server. Throws an error when it fails.
// axiosPrivate comes from the component (hooks cannot be called here).
// axios throws on 4xx / 5xx by itself and stringifies the body by itself.
const sendToServer = async (axiosPrivate, payload) => {
  console.log('PAYLOAD TO SERVER:', JSON.stringify(payload, null, 2))

  const { data } = await axiosPrivate.post(API_URL, payload)

  return data
}

// --------------------------------------------------
// CALCULATIONS (used by every screen)
// --------------------------------------------------

const emptyCalc = () => ({ byNeedle: {}, byGroup: {}, bySize: {}, total: 0 })

const addTo = (calc, needle, value) => {
  calc.byNeedle[needle.code] = (calc.byNeedle[needle.code] || 0) + value
  calc.byGroup[needle.group] = (calc.byGroup[needle.group] || 0) + value
  calc.bySize[needle.size] = (calc.bySize[needle.size] || 0) + value
  calc.total += value
}

// Totals of one factory for a list of months.
const calcFactory = (cells, factoryKey, months) => {
  const calc = emptyCalc()

  months.forEach((ym) => {
    NEEDLES.forEach((needle) => {
      const value = num(cells[cellKey(factoryKey, ym, needle.code)])

      if (value) addTo(calc, needle, value)
    })
  })

  return calc
}

// All factories together.
const combineCalcs = (calcs) => {
  const all = emptyCalc()

  NEEDLES.forEach((needle) => {
    const value = calcs.reduce(
      (sum, calc) => sum + (calc.byNeedle[needle.code] || 0),
      0,
    )

    if (value) addTo(all, needle, value)
  })

  return all
}

// --------------------------------------------------
// EXPORT (one Excel + one PDF writer for every table)
//   columns = [{ header, width, fmt: 'money' | 'pct', align, pdfWidth }]
//   rows    = [{ cells: [...], bold, shade }]
// --------------------------------------------------

const XL_BORDER = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
}

const exportExcel = async ({
  company,
  address,
  title,
  subtitle,
  sheetName,
  columns,
  rows,
  fileName,
  landscape,
  freezeCols = 1,
}) => {
  const module = await import('exceljs')
  const ExcelJS = module.default || module

  const workbook = new ExcelJS.Workbook()

  const sheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9,
      orientation: landscape ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  })

  sheet.columns = columns.map((column) => ({ width: column.width }))

  ;[
    { text: company, font: { bold: true, size: 16 } },
    { text: address, font: { size: 10 } },
    { text: title, font: { bold: true, size: 12 } },
    { text: subtitle, font: { size: 10 } },
  ]
    .filter((line) => line.text)
    .forEach((line) => {
      const row = sheet.addRow([line.text])

      sheet.mergeCells(row.number, 1, row.number, columns.length)
      row.getCell(1).font = line.font
      row.getCell(1).alignment = { horizontal: 'center' }
    })

  const header = sheet.addRow(columns.map((column) => column.header))

  header.eachCell((cell) => {
    cell.font = { bold: true }
    cell.border = XL_BORDER
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    }
  })

  sheet.views = [{ state: 'frozen', ySplit: header.number, xSplit: freezeCols }]
  sheet.pageSetup.printTitlesRow = `${header.number}:${header.number}`

  rows.forEach((item) => {
    const row = sheet.addRow(item.cells)

    columns.forEach((column, index) => {
      const cell = row.getCell(index + 1)

      cell.border = XL_BORDER

      cell.alignment = {
        vertical: 'middle',
        horizontal: column.align || (column.fmt ? 'right' : 'left'),
      }

      if (item.bold) cell.font = { bold: true }

      if (item.shade) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF1F5F9' },
        }
      }

      if (column.fmt === 'money') cell.numFmt = '#,##0'
      if (column.fmt === 'pct') cell.numFmt = '0.0%'
    })
  })

  const buffer = await workbook.xlsx.writeBuffer()

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = `${fileName}.xlsx`
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const pdfText = (value, column) => {
  if (value === null || value === undefined || value === '') return ''

  if (typeof value === 'number') {
    return column.fmt === 'pct' ? `${(value * 100).toFixed(1)}%` : fmtMoney(value)
  }

  return String(value)
}

const exportPdf = async ({
  company,
  address,
  title,
  subtitle,
  columns,
  rows,
  fileName,
  landscape,
  format = 'a4',
  fontSize = 8,
}) => {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format,
  })

  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()

  let y = 12

  const write = (text, size, style, gap) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.text(text, width / 2, y, { align: 'center' })
    y += gap
  }

  write(company, 15, 'bold', 5)
  if (address) write(address, 9, 'normal', 6)
  write(title, 11, 'bold', 5)
  if (subtitle) write(subtitle, 9, 'normal', 4)

  const columnStyles = {}

  columns.forEach((column, index) => {
    columnStyles[index] = {
      halign: column.align || (column.fmt ? 'right' : 'left'),
      ...(column.pdfWidth ? { cellWidth: column.pdfWidth } : {}),
    }
  })

  autoTable(doc, {
    theme: 'grid',
    startY: y,
    margin: { left: 8, right: 8, top: 10, bottom: 12 },
    styles: {
      fontSize,
      cellPadding: 1.2,
      lineColor: [148, 163, 184],
      lineWidth: 0.1,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [226, 232, 240],
      fontStyle: 'bold',
      halign: 'center',
    },
    head: [columns.map((column) => column.header)],
    body: rows.map((item) =>
      item.cells.map((value, index) => pdfText(value, columns[index])),
    ),
    columnStyles,
    didParseCell: (data) => {
      if (data.section !== 'body') return

      const item = rows[data.row.index]

      if (item.bold) data.cell.styles.fontStyle = 'bold'
      if (item.shade) data.cell.styles.fillColor = [241, 245, 249]
    },
  })

  const pages = doc.getNumberOfPages()

  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setFontSize(8)
    doc.text(`Page ${page} of ${pages}`, width - 8, height - 6, {
      align: 'right',
    })
  }

  doc.save(`${fileName}.pdf`)
}

const useExporter = () => {
  const [exporting, setExporting] = useState('')
  const [error, setError] = useState('')

  const run = async (format, task) => {
    setExporting(format)
    setError('')

    try {
      await task()
    } catch (err) {
      console.error(err)
      setError('Export failed. Please try again.')
    } finally {
      setExporting('')
    }
  }

  return { exporting, error, run }
}

// --------------------------------------------------
// SMALL UI PARTS
// --------------------------------------------------

const SummaryCards = ({ cards }) => (
  <div className="flex flex-wrap gap-2 mb-2">
    {cards.map((card) => {
      const Icon = card.icon
      const value = card.text ?? fmtMoney(card.value)
      const tooltip = [card.label, value, card.sub].filter(Boolean).join(' | ')

      return (
        <div
          key={card.key}
          title={tooltip}
          className="flex-1 min-w-[200px] bg-white px-4 py-2 rounded-lg border border-slate-200 shadow-sm flex items-center gap-3"
        >
          <div className={`p-1.5 rounded-md shrink-0 ${CARD_COLORS[card.color]}`}>
            <Icon size={16} />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide leading-tight truncate">
              {card.label}
            </p>

            <p className="text-lg font-bold text-slate-800 leading-tight truncate">
              {value}
              {card.sub && (
                <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                  {card.sub}
                </span>
              )}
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

    while (
      node &&
      node !== document.body &&
      node !== document.documentElement
    ) {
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

const ExportButtons = ({ onExcel, onPdf, disabled, busy }) => (
  <div className="flex items-center gap-2 shrink-0">
    <button
      onClick={onExcel}
      disabled={disabled || Boolean(busy)}
      className="flex items-center gap-1.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {busy === 'excel' ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <FileSpreadsheet size={15} />
      )}
      Excel
    </button>

    <button
      onClick={onPdf}
      disabled={disabled || Boolean(busy)}
      className="flex items-center gap-1.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 px-3 py-2 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {busy === 'pdf' ? (
        <Loader2 size={15} className="animate-spin" />
      ) : (
        <FileDown size={15} />
      )}
      PDF
    </button>
  </div>
)

const ReportHeader = ({ title, period }) => (
  <div className="text-center border border-slate-300 rounded-t-xl bg-white px-4 py-1.5">
    <p className="text-sm font-bold text-slate-900">
      {title}
      {period ? ` (${period})` : ''}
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

// Result of the last Submit click (success / error).
const SubmitStatusBar = ({ status, message }) => {
  if (!message || (status !== 'success' && status !== 'error')) return null

  const ok = status === 'success'

  return (
    <div
      className={`mb-2 flex items-center gap-2 text-sm rounded-lg px-3 py-2 border ${
        ok
          ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
          : 'text-red-700 bg-red-50 border-red-200'
      }`}
    >
      {ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
      {message}
    </div>
  )
}

// Shown while the saved records are loading, or when loading failed.
const LoadStatusBar = ({ status, message, onRetry }) => {
  if (status === 'loading') {
    return (
      <div className="mb-2 flex items-center gap-2 text-sm rounded-lg px-3 py-2 border text-slate-700 bg-slate-50 border-slate-200">
        <Loader2 size={16} className="animate-spin" />
        Loading saved records...
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="mb-2 flex items-center gap-2 text-sm rounded-lg px-3 py-2 border text-red-700 bg-red-50 border-red-200">
        <AlertCircle size={16} />
        <span className="flex-1">{message}</span>
        <button
          onClick={onRetry}
          className="font-semibold underline hover:no-underline"
        >
          Retry
        </button>
      </div>
    )
  }

  return null
}

const YearPicker = ({ value, onChange }) => (
  <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0 bg-slate-50">
    <button
      onClick={() => onChange(value - 1)}
      className="px-2 py-2 text-slate-600 hover:bg-slate-200"
      aria-label="Previous year"
    >
      <ChevronLeft size={16} />
    </button>

    <select
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      aria-label="Year"
      className="text-sm font-semibold bg-transparent text-slate-800 px-2 py-2 focus:outline-none"
    >
      {Array.from(new Set([...YEAR_OPTIONS, value]))
        .sort((a, b) => a - b)
        .map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
    </select>

    <button
      onClick={() => onChange(value + 1)}
      className="px-2 py-2 text-slate-600 hover:bg-slate-200"
      aria-label="Next year"
    >
      <ChevronRight size={16} />
    </button>
  </div>
)

const dateInputClass =
  'text-sm border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400'

const thClass =
  'sticky top-0 z-20 bg-slate-100 text-slate-900 font-bold px-2 py-2.5 border-b-2 border-b-slate-400 border-r border-r-slate-300 text-center text-[11px] uppercase'

// One editable number cell of the factory sheet.
//   shows the formatted number; while typing it shows the raw text.
//   Enter / Arrow keys move up and down.
//   edited = true when the value is different from the last submitted one
const NumCell = memo(({ id, value, row, col, onCommit, edited }) => {
  const [draft, setDraft] = useState(null)

  const shown = draft !== null ? draft : fmtBlank(value)

  const move = (step) => {
    const next = document.querySelector(
      `input[data-r="${row + step}"][data-c="${col}"]`,
    )

    if (next) next.focus()
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      data-r={row}
      data-c={col}
      value={shown}
      onFocus={(event) => {
        const el = event.target

        setDraft(value ? String(value) : '')
        setTimeout(() => el.select(), 0)
      }}
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        const text = event.target.value.replace(/[^0-9.,-]/g, '')

        setDraft(text)
        onCommit([[id, text]])
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(event.shiftKey ? -1 : 1)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        }
      }}
      className={`w-full h-full text-right font-mono text-[12px] text-slate-800 px-2 py-1.5 outline-none focus:bg-amber-50 focus:ring-1 focus:ring-inset focus:ring-amber-400 ${
        edited ? 'bg-yellow-100' : 'bg-transparent'
      }`}
    />
  )
})

// --------------------------------------------------
// 1. FACTORY DATA ENTRY SHEET (months x needles)
// --------------------------------------------------

const MONTH_WIDTH = 90
const NEEDLE_WIDTH = 66
const TOTAL_WIDTH = 100
const GROUP_ROW_HEIGHT = 30

const EntryView = ({
  factory,
  factoryTabs,
  store,
  synced,
  year,
  setYear,
  onCells,
}) => {
  const { cells } = store
  const factoryKey = factory.key

  const { exporting, error: exportError, run } = useExporter()

  const months = useMemo(() => yearMonths(year), [year])

  const monthCalcs = useMemo(
    () => months.map((ym) => calcFactory(cells, factoryKey, [ym])),
    [cells, factoryKey, months],
  )

  const yearCalc = useMemo(
    () => calcFactory(cells, factoryKey, months),
    [cells, factoryKey, months],
  )

  const filtered = year !== DEFAULT_YEAR

  // ----- cards -----

  const monthsWithData = monthCalcs.filter((calc) => calc.total > 0)

  const bestMonth = monthCalcs.reduce(
    (best, calc, index) =>
      calc.total > best.total ? { total: calc.total, ym: months[index] } : best,
    { total: 0, ym: '' },
  )

  const topNeedle = NEEDLES.reduce(
    (best, needle) =>
      (yearCalc.byNeedle[needle.code] || 0) > best.amount
        ? { name: needle.code, amount: yearCalc.byNeedle[needle.code] }
        : best,
    { name: '', amount: 0 },
  )

  const topGroup = NEEDLE_GROUPS.reduce(
    (best, group) =>
      (yearCalc.byGroup[group.key] || 0) > best.amount
        ? { name: group.label, amount: yearCalc.byGroup[group.key] }
        : best,
    { name: '', amount: 0 },
  )

  const cards = [
    {
      key: 'total',
      label: `Total Needle Used ${year}`,
      icon: GiSewingNeedle,
      color: 'blue',
      value: yearCalc.total,
    },
    {
      key: 'avg',
      label: 'Monthly Average',
      icon: TrendingUp,
      color: 'emerald',
      value: monthsWithData.length
        ? Math.round(yearCalc.total / monthsWithData.length)
        : 0,
      sub: `${monthsWithData.length} month(s)`,
    },
    {
      key: 'month',
      label: 'Highest Month',
      icon: CalendarDays,
      color: 'red',
      text: bestMonth.ym ? monthLabel(bestMonth.ym) : '-',
      sub: bestMonth.ym ? fmtMoney(bestMonth.total) : null,
    },
    {
      key: 'needle',
      label: 'Highest Needle',
      icon: Tag,
      color: 'amber',
      text: topNeedle.name || '-',
      sub: topNeedle.name ? fmtMoney(topNeedle.amount) : null,
    },
    {
      key: 'group',
      label: 'Highest Group',
      icon: Layers,
      color: 'purple',
      text: topGroup.name || '-',
      sub: topGroup.name ? fmtMoney(topGroup.amount) : null,
    },
  ]

  // ----- paste a block copied from Excel -----

  const handlePaste = (event) => {
    const el = event.target

    if (el.dataset.r === undefined) return

    const text = event.clipboardData.getData('text')

    if (!/[\t\n]/.test(text.replace(/[\r\n]+$/, ''))) return

    event.preventDefault()

    const row0 = Number(el.dataset.r)
    const col0 = Number(el.dataset.c)

    const updates = []

    text
      .replace(/\r/g, '')
      .replace(/\n+$/, '')
      .split('\n')
      .forEach((line, i) =>
        line.split('\t').forEach((part, j) => {
          const ym = months[row0 + i]
          const needle = NEEDLES[col0 + j]

          if (ym && needle) {
            updates.push([cellKey(factoryKey, ym, needle.code), part])
          }
        }),
      )

    el.blur()
    onCells(updates)
  }

  // ----- export -----

  const exportTable = () => {
    const columns = [
      { header: 'MONTH', width: 10, pdfWidth: 15 },
      ...NEEDLES.map((needle) => ({
        header: needle.code,
        width: 9,
        fmt: 'money',
      })),
      { header: 'TOTAL', width: 11, fmt: 'money', pdfWidth: 14 },
    ]

    const rows = [
      ...monthCalcs.map((calc, index) => ({
        cells: [
          monthLabel(months[index]),
          ...NEEDLES.map((needle) => calc.byNeedle[needle.code] || null),
          calc.total || null,
        ],
      })),
      {
        cells: [
          'TOTAL',
          ...NEEDLES.map((needle) => yearCalc.byNeedle[needle.code] || null),
          yearCalc.total,
        ],
        bold: true,
        shade: true,
      },
    ]

    return {
      company: factory.company,
      address: factory.address,
      title: `NEEDLE STATUS DATA SHEET - ${year}`,
      subtitle: '',
      sheetName: 'Needle Status',
      columns,
      rows,
      landscape: true,
      format: 'a3',
      fontSize: 6,
      fileName: `${fileSafe(factory.name)}_Needle_Status_${year}`,
    }
  }

  // ----- render -----

  const footBase =
    'sticky bottom-0 z-20 h-10 px-2 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono'

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      {/* FILTERS */}

      <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <YearPicker value={year} onChange={setYear} />

        <ClearFilterButton
          onClick={() => setYear(DEFAULT_YEAR)}
          disabled={!filtered}
        />

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={yearCalc.total === 0}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </div>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`${factory.company} - NEEDLE STATUS`}
        period={String(year)}
      />

      <FitTableBox>
        <table
          onPaste={handlePaste}
          className="text-[12px]"
          style={{
            tableLayout: 'fixed',
            width: '100%',
            minWidth: MONTH_WIDTH + NEEDLES.length * NEEDLE_WIDTH + TOTAL_WIDTH,
            borderCollapse: 'separate',
            borderSpacing: 0,
          }}
        >
          <colgroup>
            <col style={{ width: MONTH_WIDTH }} />
            {NEEDLES.map((needle) => (
              <col key={needle.code} style={{ width: NEEDLE_WIDTH }} />
            ))}
            <col style={{ width: TOTAL_WIDTH }} />
          </colgroup>

          <thead>
            <tr style={{ height: GROUP_ROW_HEIGHT }}>
              <th
                rowSpan={2}
                style={{ left: 0 }}
                className={`${thClass} z-30`}
              >
                Month
              </th>

              {NEEDLE_GROUPS.map((group) => (
                <th
                  key={group.key}
                  colSpan={group.needles.length}
                  className={`${thClass} bg-yellow-200`}
                >
                  {group.label}
                </th>
              ))}

              <th rowSpan={2} className={`${thClass} border-r-0`}>
                Total
              </th>
            </tr>

            <tr>
              {NEEDLES.map((needle) => (
                <th
                  key={needle.code}
                  style={{ top: GROUP_ROW_HEIGHT }}
                  className={thClass}
                >
                  {needle.code}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {months.map((ym, rowIndex) => (
              <tr key={ym} className="hover:bg-amber-50/40">
                <td
                  style={{ left: 0 }}
                  className="sticky z-10 bg-white border-b border-r border-slate-300 px-2 py-1.5 text-center font-semibold text-blue-700"
                >
                  {monthLabel(ym)}
                </td>

                {NEEDLES.map((needle, colIndex) => {
                  const id = cellKey(factoryKey, ym, needle.code)

                  return (
                    <td
                      key={needle.code}
                      className="p-0 border-b border-r border-slate-200"
                    >
                      <NumCell
                        id={id}
                        value={cells[id]}
                        row={rowIndex}
                        col={colIndex}
                        onCommit={onCells}
                        edited={num(cells[id]) !== num(synced[id])}
                      />
                    </td>
                  )
                })}

                <td className="border-b border-slate-300 bg-slate-50 px-2 text-right font-mono font-bold text-slate-800">
                  {fmtBlank(monthCalcs[rowIndex].total)}
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="font-bold text-slate-900">
              <td
                style={{ left: 0 }}
                className="sticky bottom-0 z-30 h-10 bg-amber-50 px-2 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center"
              >
                TOTAL
              </td>

              {NEEDLES.map((needle) => (
                <td key={needle.code} className={`${footBase} bg-amber-50`}>
                  {fmtBlank(yearCalc.byNeedle[needle.code])}
                </td>
              ))}

              <td className={`${footBase} bg-amber-100 border-r-0`}>
                {fmtMoney(yearCalc.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </FitTableBox>

      <p className="mt-1 text-[11px] text-slate-400 text-right">
        Tip: Enter / Arrow keys move between cells. You can also paste a block
        copied from Excel. Edited cells are highlighted in yellow. Press Submit
        (top right) to save them to the server. The Comparison and Month Wise
        reports update at once.
      </p>
    </>
  )
}

// --------------------------------------------------
// 2. NEEDLE COMPARISON (4 factories side by side)
// --------------------------------------------------

const CompareView = ({ store }) => {
  const { cells } = store

  const [mode, setMode] = useState('month') // period: month | year | custom
  const [view, setView] = useState('needle') // rows: needle | size
  const [month, setMonth] = useState(DEFAULT_MONTH)
  const [yearSel, setYearSel] = useState(DEFAULT_YEAR)
  const [from, setFrom] = useState(`${DEFAULT_YEAR}-01`)
  const [to, setTo] = useState(DEFAULT_MONTH)
  const [search, setSearch] = useState('')
  const [hideEmpty, setHideEmpty] = useState(true)

  const { exporting, error: exportError, run } = useExporter()

  const range = useMemo(() => {
    if (mode === 'month') return { from: month, to: month }
    if (mode === 'year') return { from: `${yearSel}-01`, to: `${yearSel}-12` }

    return { from, to }
  }, [mode, month, yearSel, from, to])

  const rangeInvalid = !range.from || !range.to || range.from > range.to
  const period = periodLabel(range.from, range.to)

  const filtered =
    mode !== 'month' ||
    view !== 'needle' ||
    month !== DEFAULT_MONTH ||
    search !== '' ||
    !hideEmpty

  const clearFilters = () => {
    setMode('month')
    setView('needle')
    setMonth(DEFAULT_MONTH)
    setYearSel(DEFAULT_YEAR)
    setFrom(`${DEFAULT_YEAR}-01`)
    setTo(DEFAULT_MONTH)
    setSearch('')
    setHideEmpty(true)
  }

  // THE live link: calculated straight from the store of the factory sheets
  const calcs = useMemo(() => {
    const months = rangeInvalid ? [] : monthsBetween(range.from, range.to)

    return FACTORIES.map((factory) => calcFactory(cells, factory.key, months))
  }, [cells, range, rangeInvalid])

  const combined = useMemo(() => combineCalcs(calcs), [calcs])

  // one model, used by the screen and by Excel / PDF
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()

    const items =
      view === 'needle'
        ? NEEDLES.map((needle) => ({
            key: needle.code,
            label: needle.code,
            values: calcs.map((calc) => calc.byNeedle[needle.code] || 0),
            combined: combined.byNeedle[needle.code] || 0,
          }))
        : SIZES.map((size) => ({
            key: `size-${size}`,
            label: `Size ${size}`,
            values: calcs.map((calc) => calc.bySize[size] || 0),
            combined: combined.bySize[size] || 0,
          }))

    return items
      .filter((item) => !query || item.label.toLowerCase().includes(query))
      .filter((item) => !hideEmpty || item.combined > 0)
      .map((item, index) => ({
        ...item,
        sl: index + 1,
        share: combined.total > 0 ? item.combined / combined.total : 0,
      }))
  }, [calcs, combined, view, search, hideEmpty])

  // ----- cards -----

  const topFactory = calcs.reduce(
    (best, calc, index) =>
      calc.total > best.amount
        ? { name: FACTORIES[index].short, amount: calc.total }
        : best,
    { name: '', amount: 0 },
  )

  const topNeedle = NEEDLES.reduce(
    (best, needle) =>
      (combined.byNeedle[needle.code] || 0) > best.amount
        ? { name: needle.code, amount: combined.byNeedle[needle.code] }
        : best,
    { name: '', amount: 0 },
  )

  const topSize = SIZES.reduce(
    (best, size) =>
      (combined.bySize[size] || 0) > best.amount
        ? { name: `Size ${size}`, amount: combined.bySize[size] }
        : best,
    { name: '', amount: 0 },
  )

  const activeNeedles = NEEDLES.filter(
    (needle) => (combined.byNeedle[needle.code] || 0) > 0,
  ).length

  const cards = [
    {
      key: 'total',
      label: 'Combined Needle Used',
      icon: GiSewingNeedle,
      color: 'blue',
      value: combined.total,
    },
    {
      key: 'factory',
      label: 'Highest Using Factory',
      icon: Building2,
      color: 'red',
      text: topFactory.name || '-',
      sub: topFactory.name ? fmtMoney(topFactory.amount) : null,
    },
    {
      key: 'needle',
      label: 'Highest Needle',
      icon: Tag,
      color: 'amber',
      text: topNeedle.name || '-',
      sub: topNeedle.name ? fmtMoney(topNeedle.amount) : null,
    },
    {
      key: 'size',
      label: 'Highest Size',
      icon: Layers,
      color: 'purple',
      text: topSize.name || '-',
      sub: topSize.name ? fmtMoney(topSize.amount) : null,
    },
    {
      key: 'active',
      label: 'Needles Used',
      icon: TrendingUp,
      color: 'teal',
      text: `${activeNeedles} / ${NEEDLES.length}`,
    },
  ]

  // ----- export -----

  const viewTitle = `${COMPARE_TITLE} - ${view === 'needle' ? 'BY NEEDLE' : 'BY SIZE'}`

  const exportTable = () => {
    const columns = [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 9 },
      { header: view === 'needle' ? 'NEEDLE' : 'SIZE', width: 22 },
      ...FACTORIES.map((factory) => ({
        header: factory.short,
        width: 17,
        fmt: 'money',
        pdfWidth: 24,
      })),
      { header: 'TOTAL', width: 18, fmt: 'money', pdfWidth: 26 },
      { header: '% OF TOTAL', width: 11, fmt: 'pct', pdfWidth: 18 },
    ]

    const exportRows = [
      ...rows.map((row) => ({
        cells: [
          row.sl,
          row.label,
          ...row.values.map((value) => value || null),
          row.combined || null,
          row.combined ? row.share : null,
        ],
      })),
      {
        cells: [
          '',
          'TOTAL NEEDLE USED',
          ...calcs.map((calc) => calc.total),
          combined.total,
          combined.total > 0 ? 1 : null,
        ],
        bold: true,
        shade: true,
      },
    ]

    return {
      ...GROUP,
      title: viewTitle,
      subtitle: `Period: ${period}${search.trim() ? `  |  Search: ${search.trim()}` : ''}`,
      sheetName: 'Comparison',
      columns,
      rows: exportRows,
      fileName: `Needle_Comparison_${view}_${range.from}_to_${range.to}`,
    }
  }

  // ----- render -----

  const rowBase = 'px-3 py-2 border-b border-r border-slate-200'

  const footCell = (extra) =>
    `sticky bottom-0 z-20 h-10 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 ${extra}`

  return (
    <>
      <SummaryCards cards={cards} />

      {/* FILTERS */}

      <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0">
          {[
            { key: 'month', label: 'Month' },
            { key: 'year', label: 'Year' },
            { key: 'custom', label: 'Custom' },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setMode(item.key)}
              className={`text-sm font-semibold px-4 py-2 ${
                mode === item.key
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {mode === 'month' && (
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className={dateInputClass}
          />
        )}

        {mode === 'year' && <YearPicker value={yearSel} onChange={setYearSel} />}

        {mode === 'custom' && (
          <>
            <input
              type="month"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className={dateInputClass}
            />

            <span className="text-sm text-slate-400">to</span>

            <input
              type="month"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className={dateInputClass}
            />
          </>
        )}

        <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0">
          {[
            { key: 'needle', label: 'By Needle' },
            { key: 'size', label: 'By Size' },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setView(item.key)}
              className={`text-sm font-semibold px-4 py-2 ${
                view === item.key
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 min-w-[180px]">
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={view === 'needle' ? 'Search needle...' : 'Search size...'}
            className="w-full text-sm border border-slate-300 rounded-lg pl-3 pr-9 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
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

        <label className="flex items-center gap-1.5 text-sm text-slate-600 shrink-0 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideEmpty}
            onChange={(event) => setHideEmpty(event.target.checked)}
            className="accent-amber-600"
          />
          Hide empty rows
        </label>

        <ClearFilterButton onClick={clearFilters} disabled={!filtered} />

        <ExportButtons
          busy={exporting}
          disabled={rangeInvalid || rows.length === 0}
          onExcel={() => run('excel', () => exportExcel(exportTable()))}
          onPdf={() => run('pdf', () => exportPdf(exportTable()))}
        />
      </div>

      <ErrorBar
        message={
          rangeInvalid
            ? 'Select a valid period. "From" must be before or equal to "To".'
            : exportError
        }
      />

      <ReportHeader title={viewTitle} period={period} />

      <FitTableBox>
        <table
          className="text-[12px]"
          style={{
            tableLayout: 'fixed',
            width: '100%',
            minWidth: 900,
            borderCollapse: 'separate',
            borderSpacing: 0,
          }}
        >
          <colgroup>
            <col style={{ width: '6%' }} />
            <col style={{ width: '26%' }} />
            {FACTORIES.map((factory) => (
              <col key={factory.key} style={{ width: '12%' }} />
            ))}
            <col style={{ width: '12%' }} />
            <col style={{ width: '8%' }} />
          </colgroup>

          <thead>
            <tr>
              <th className={thClass}>SL</th>
              <th className={thClass}>{view === 'needle' ? 'Needle' : 'Size'}</th>
              {FACTORIES.map((factory) => (
                <th key={factory.key} className={thClass} title={factory.name}>
                  {factory.short}
                </th>
              ))}
              <th className={thClass}>Total</th>
              <th className={`${thClass} border-r-0`}>% Of Total</th>
            </tr>
          </thead>

          <tbody>
            {rows.map((row) => {
              // highlight the factory that uses most of this needle
              const max = Math.max(...row.values)
              const filled = row.values.filter((value) => value > 0).length

              return (
                <tr key={row.key} className="hover:bg-amber-50/50">
                  <td className={`${rowBase} text-center text-slate-500`}>
                    {row.sl}
                  </td>

                  <td className={`${rowBase} font-semibold text-slate-700`}>
                    {row.label}
                  </td>

                  {row.values.map((value, index) => (
                    <td
                      key={FACTORIES[index].key}
                      className={`${rowBase} text-right font-mono ${
                        filled > 1 && value === max
                          ? 'bg-amber-50 font-bold text-amber-800'
                          : 'text-slate-800'
                      }`}
                    >
                      {fmtBlank(value)}
                    </td>
                  ))}

                  <td
                    className={`${rowBase} text-right font-mono font-semibold text-slate-900`}
                  >
                    {fmtBlank(row.combined)}
                  </td>

                  <td className="px-3 py-2 border-b border-slate-200 text-right font-mono text-slate-500">
                    {row.combined ? `${(row.share * 100).toFixed(1)}%` : ''}
                  </td>
                </tr>
              )
            })}

            {rows.length === 0 && (
              <tr>
                <td colSpan={8} className="text-center text-slate-400 py-10">
                  <p className="text-sm font-medium">
                    No needle data found for this period.
                  </p>
                </td>
              </tr>
            )}
          </tbody>

          {rows.length > 0 && (
            <tfoot>
              <tr className="font-bold text-slate-900">
                <td
                  colSpan={2}
                  className={footCell('bg-slate-100 text-center')}
                >
                  TOTAL NEEDLE USED
                </td>

                {calcs.map((calc, index) => (
                  <td
                    key={FACTORIES[index].key}
                    className={footCell('bg-slate-100 text-right font-mono')}
                  >
                    {fmtMoney(calc.total)}
                  </td>
                ))}

                <td className={footCell('bg-slate-200 text-right font-mono')}>
                  {fmtMoney(combined.total)}
                </td>

                <td className="sticky bottom-0 z-20 h-10 bg-slate-100 border-t-2 border-t-slate-400" />
              </tr>
            </tfoot>
          )}
        </table>
      </FitTableBox>

      <p className="mt-1 text-[11px] text-slate-400 text-right">
        Showing {rows.length} {view === 'needle' ? 'needle(s)' : 'size(s)'} for{' '}
        {period}. The highlighted amount is the highest factory of that row.
      </p>
    </>
  )
}

// --------------------------------------------------
// 3. MONTH WISE (one item, month by month, 4 factories)
//   selected = 'TOTAL' | 'G:<group>' | 'S:<size>' | 'N:<needle code>'
// --------------------------------------------------

const pickValue = (calc, selected) => {
  if (selected === 'TOTAL') return calc.total
  if (selected.startsWith('G:')) return calc.byGroup[selected.slice(2)] || 0
  if (selected.startsWith('S:')) return calc.bySize[selected.slice(2)] || 0

  return calc.byNeedle[selected.slice(2)] || 0
}

const selectionLabel = (selected) => {
  if (selected === 'TOTAL') return 'TOTAL NEEDLE USED'

  const value = selected.slice(2)

  if (selected.startsWith('G:')) {
    const group = NEEDLE_GROUPS.find((item) => item.key === value)

    return `${group ? group.label : value} (GROUP)`
  }

  if (selected.startsWith('S:')) return `SIZE ${value}`

  return value
}

const MonthWiseView = ({ store, year, setYear }) => {
  const { cells } = store

  const [selected, setSelected] = useState('TOTAL')

  const { exporting, error: exportError, run } = useExporter()

  const months = useMemo(() => yearMonths(year), [year])

  const selectedLabel = selectionLabel(selected)

  const matrix = useMemo(
    () =>
      months.map((ym) => {
        const values = FACTORIES.map((factory) =>
          pickValue(calcFactory(cells, factory.key, [ym]), selected),
        )

        return { ym, values, sum: values.reduce((a, b) => a + b, 0) }
      }),
    [months, cells, selected],
  )

  const footer = useMemo(
    () => ({
      values: FACTORIES.map((_, index) =>
        matrix.reduce((sum, row) => sum + row.values[index], 0),
      ),
      sum: matrix.reduce((sum, row) => sum + row.sum, 0),
    }),
    [matrix],
  )

  const hasData = matrix.some((row) => row.sum > 0)

  const cards = [
    ...FACTORIES.map((factory, index) => ({
      key: factory.key,
      label: factory.short,
      icon: Building2,
      color: ['blue', 'emerald', 'amber', 'purple'][index],
      value: footer.values[index],
    })),
    {
      key: 'all',
      label: 'All Factories',
      icon: Layers,
      color: 'teal',
      value: footer.sum,
    },
  ]

  const exportTable = () => ({
    ...GROUP,
    title: `${MONTHWISE_TITLE} - ${selectedLabel}`,
    subtitle: `Year: ${year}`,
    sheetName: 'Month Wise',
    columns: [
      { header: 'MONTH', width: 14, pdfWidth: 28 },
      ...FACTORIES.map((factory) => ({
        header: factory.short,
        width: 18,
        fmt: 'money',
        pdfWidth: 30,
      })),
      { header: 'TOTAL', width: 20, fmt: 'money', pdfWidth: 32 },
    ],
    rows: [
      ...matrix.map((row) => ({
        cells: [
          monthLabel(row.ym),
          ...row.values.map((value) => value || null),
          row.sum || null,
        ],
      })),
      {
        cells: ['TOTAL', ...footer.values, footer.sum],
        bold: true,
        shade: true,
      },
    ],
    fileName: `Needle_Month_Wise_${fileSafe(selectedLabel)}_${year}`,
  })

  const rowBase = 'px-3 py-2 border-b border-r border-slate-200'

  return (
    <>
      <SummaryCards cards={cards} />

      <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <YearPicker value={year} onChange={setYear} />

        <select
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          aria-label="Needle"
          className={`${dateInputClass} min-w-[240px]`}
        >
          <option value="TOTAL">TOTAL NEEDLE USED (all needles)</option>

          <optgroup label="Group wise">
            {NEEDLE_GROUPS.map((group) => (
              <option key={group.key} value={`G:${group.key}`}>
                {group.label}
              </option>
            ))}
          </optgroup>

          <optgroup label="Size wise">
            {SIZES.map((size) => (
              <option key={size} value={`S:${size}`}>
                Size {size}
              </option>
            ))}
          </optgroup>

          <optgroup label="Needle wise">
            {NEEDLES.map((needle) => (
              <option key={needle.code} value={`N:${needle.code}`}>
                {needle.code}
              </option>
            ))}
          </optgroup>
        </select>

        <ClearFilterButton
          onClick={() => {
            setYear(DEFAULT_YEAR)
            setSelected('TOTAL')
          }}
          disabled={year === DEFAULT_YEAR && selected === 'TOTAL'}
        />

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={!hasData}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </div>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`${MONTHWISE_TITLE} - ${selectedLabel}`}
        period={String(year)}
      />

      <FitTableBox>
        <table
          className="text-[12px]"
          style={{
            tableLayout: 'fixed',
            width: '100%',
            minWidth: 700,
            borderCollapse: 'separate',
            borderSpacing: 0,
          }}
        >
          <thead>
            <tr>
              <th className={thClass}>Month</th>
              {FACTORIES.map((factory) => (
                <th key={factory.key} className={thClass} title={factory.name}>
                  {factory.short}
                </th>
              ))}
              <th className={`${thClass} border-r-0`}>Total</th>
            </tr>
          </thead>

          <tbody>
            {matrix.map((row) => (
              <tr key={row.ym} className="hover:bg-amber-50/50">
                <td
                  className={`${rowBase} text-center font-semibold text-blue-700`}
                >
                  {monthLabel(row.ym)}
                </td>

                {row.values.map((value, index) => (
                  <td
                    key={FACTORIES[index].key}
                    className={`${rowBase} text-right font-mono text-slate-800`}
                  >
                    {fmtBlank(value)}
                  </td>
                ))}

                <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-semibold text-slate-900">
                  {fmtBlank(row.sum)}
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="font-bold text-slate-900">
              <td className="sticky bottom-0 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center">
                TOTAL
              </td>

              {footer.values.map((value, index) => (
                <td
                  key={FACTORIES[index].key}
                  className="sticky bottom-0 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono"
                >
                  {fmtMoney(value)}
                </td>
              ))}

              <td className="sticky bottom-0 z-20 h-10 bg-slate-200 px-3 border-t-2 border-t-slate-400 text-right font-mono">
                {fmtMoney(footer.sum)}
              </td>
            </tr>
          </tfoot>
        </table>
      </FitTableBox>
    </>
  )
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

const MAIN_TABS = [
  { key: 'entry', label: 'Factory Data Entry', icon: FileText },
  { key: 'compare', label: 'Needle Comparison', icon: Layers },
  { key: 'monthwise', label: 'Month Wise', icon: CalendarDays },
]

const NeddleUsed = () => {
  const axiosPrivate = useAxiosPrivate()

  const [store, setStore] = useState(loadStore)
  const [mainTab, setMainTab] = useState('entry')
  const [activeFactory, setActiveFactory] = useState(DEFAULT_FACTORY)
  const [year, setYear] = useState(DEFAULT_YEAR)

  // cells as they were when last submitted to the server (or loaded)
  const [synced, setSynced] = useState(() => loadSynced(store.cells))

  // result of the last Submit click: idle | saving | success | error
  const [submit, setSubmit] = useState({ status: 'idle', message: '' })

  // result of loading the saved records: loading | ready | error
  const [load, setLoad] = useState({ status: 'loading', message: '' })
  const loading = load.status === 'loading'

  // always-latest copies, so the loader never works with old values
  const axiosRef = useRef(axiosPrivate)
  const storeRef = useRef(store)
  const syncedRef = useRef(synced)

  axiosRef.current = axiosPrivate
  storeRef.current = store
  syncedRef.current = synced

  // LOAD: get the saved records from the server
  const loadRecords = useCallback(async () => {
    setLoad({ status: 'loading', message: '' })

    try {
      const { data } = await axiosRef.current.get(GET_API_URL)
      const serverCells = (data && data.cells) || {}

      // keep the edits that were not submitted yet (they stay pending)
      const pending = buildPayload(syncedRef.current, storeRef.current.cells)
      const merged = { ...serverCells }

      if (pending) {
        pending.changes.forEach(({ factory, month, needle, quantity }) => {
          const key = cellKey(factory, month, needle)

          if (quantity === null) delete merged[key]
          else merged[key] = quantity
        })
      }

      setSynced(serverCells) // what the server has
      setStore({ cells: merged }) // what is shown (server + pending edits)
      setLoad({ status: 'ready', message: '' })
    } catch (error) {
      console.error(error)

      setLoad({
        status: 'error',
        message:
          (error?.response?.data?.message || 'Could not load saved records.') +
          ' Showing the data stored in this browser.',
      })
    }
  }, [])

  // load once when the screen opens
  useEffect(() => {
    loadRecords()
  }, [loadRecords])

  // only the EDITED cells (null when nothing is pending)
  const payload = useMemo(
    () => buildPayload(synced, store.cells),
    [synced, store.cells],
  )

  const pendingCount = payload ? payload.changes.length : 0
  const saving = submit.status === 'saving'

  // keep both stores in localStorage (so pending edits survive a reload)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    } catch (error) {
      console.error(error)
    }
  }, [store])

  useEffect(() => {
    try {
      window.localStorage.setItem(SYNCED_KEY, JSON.stringify({ cells: synced }))
    } catch (error) {
      console.error(error)
    }
  }, [synced])

  // warn before closing the tab while there are unsaved edits
  useEffect(() => {
    if (!pendingCount) return undefined

    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warn)

    return () => window.removeEventListener('beforeunload', warn)
  }, [pendingCount])

  // a new edit hides the old "saved" message
  useEffect(() => {
    if (pendingCount && submit.status === 'success') {
      setSubmit({ status: 'idle', message: '' })
    }
  }, [pendingCount, submit.status])

  // updates = [[cellKey, text], ...]  (empty text clears the cell)
  const handleCells = useCallback((updates) => {
    setStore((previous) => {
      const cells = { ...previous.cells }

      updates.forEach(([key, text]) => {
        const value = parseAmount(text)

        if (value === null) delete cells[key]
        else if (value !== undefined) cells[key] = value
      })

      return { ...previous, cells }
    })

    setSubmit((previous) =>
      previous.status === 'error' ? { status: 'idle', message: '' } : previous,
    )
  }, [])

  // SUBMIT: send only the edited cells to the server
  const handleSubmit = async () => {
    if (!payload || saving) return

    const snapshot = store.cells // exactly what this payload was built from
    const count = payload.changes.length

    setSubmit({ status: 'saving', message: '' })

    try {
      await sendToServer(axiosPrivate, payload)

      setSynced(snapshot) // mark as synced only on success
      setSubmit({
        status: 'success',
        message: `${count} change(s) saved to the server.`,
      })
    } catch (error) {
      console.error(error)

      // stays pending, so Submit can be pressed again
      setSubmit({
        status: 'error',
        message:
          (error?.response?.data?.message ||
            'Could not save to the server.') +
          ' Your changes are kept - please try Submit again.',
      })
    }
  }

  // DISCARD: go back to the last submitted data
  const handleDiscard = () => {
    const ok = window.confirm(
      `Discard ${pendingCount} unsaved change(s)?\nThe data goes back to the last submitted version.`,
    )

    if (ok) {
      setStore({ cells: { ...synced } })
      setSubmit({ status: 'idle', message: '' })
    }
  }

  const handleReset = () => {
    const ok = window.confirm(
      'Reset all 4 factories to the sample data?\nEverything you typed will be lost.\n(You still need to press Submit to send it to the server.)',
    )

    if (ok) setStore(buildSeedStore())
  }

  const factory = FACTORIES.find((item) => item.key === activeFactory)

  const factoryTabs = (
    <div className="mb-2 grid grid-cols-2 lg:grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
      {FACTORIES.map((item) => (
        <button
          key={item.key}
          onClick={() => setActiveFactory(item.key)}
          aria-pressed={activeFactory === item.key}
          className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-lg transition ${
            activeFactory === item.key
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white hover:text-slate-900'
          }`}
        >
          <Building2 size={15} className="shrink-0" />
          {item.name}
        </button>
      ))}
    </div>
  )

  return (
    <div
      style={{ fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}
      className="w-full min-w-0 p-3"
    >
      {/* HEADER */}

      <div className="mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-lg md:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <GiSewingNeedle className="text-amber-600" size={24} />
          FACTORY NEEDLE USED
          {pendingCount > 0 && (
            <span className="ml-1 text-[11px] font-semibold text-amber-700 bg-amber-100 border border-amber-300 rounded-full px-2 py-0.5">
              {pendingCount} unsaved
            </span>
          )}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleReset}
            disabled={saving || loading}
            className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-300 bg-white disabled:opacity-50 disabled:cursor-not-allowed"
            title="Replace everything with the sample data"
          >
            <RotateCcw size={15} />
            Reset Sample Data
          </button>

          <button
            onClick={handleDiscard}
            disabled={!pendingCount || saving || loading}
            className="flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 px-4 py-2 rounded-lg border border-red-200 bg-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
            title="Throw away the changes that are not submitted yet"
          >
            <Undo2 size={15} />
            Discard
          </button>

          <button
            onClick={handleSubmit}
            disabled={!pendingCount || saving || loading}
            className="flex items-center gap-1.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 px-5 py-2 rounded-lg shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            title="Send the edited cells to the server"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Send size={15} />
            )}
            {saving ? 'Submitting...' : 'Submit'}
            {!saving && pendingCount > 0 ? ` (${pendingCount})` : ''}
          </button>
        </div>
      </div>

      <LoadStatusBar
        status={load.status}
        message={load.message}
        onRetry={loadRecords}
      />

      <SubmitStatusBar status={submit.status} message={submit.message} />

      {/* TABS */}

      <div className="mb-2 flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {MAIN_TABS.map((tab) => {
          const Icon = tab.icon
          const active = mainTab === tab.key

          return (
            <button
              key={tab.key}
              onClick={() => setMainTab(tab.key)}
              className={`flex items-center gap-1.5 text-sm font-semibold px-4 py-1.5 -mb-px border-b-2 transition whitespace-nowrap ${
                active
                  ? 'border-amber-600 text-amber-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          )
        })}
      </div>

      {mainTab === 'entry' && (
        <EntryView
          key={factory.key}
          factory={factory}
          factoryTabs={factoryTabs}
          store={store}
          synced={synced}
          year={year}
          setYear={setYear}
          onCells={handleCells}
        />
      )}

      {mainTab === 'compare' && <CompareView store={store} />}

      {mainTab === 'monthwise' && (
        <MonthWiseView store={store} year={year} setYear={setYear} />
      )}
    </div>
  )
}

export default NeddleUsed

// --------------------------------------------------
// SAMPLE DATA  (taken from the "NEEDLE STATUS SM SOURCING" screenshot)
// Only SM Sourcing has data for now; the other 3 factories start empty.
// Only filled cells are listed. To start empty set SEED = {}.
// --------------------------------------------------

const SEED = {
  sm: {
    '2026-05': {
      'DB-8': 47, 'DB-9': 349, 'DB-11': 774, 'DB-12': 72, 'DB-14': 2,
      'DC-8': 65, 'DC-9': 923, 'DC-10': 1, 'DC-11': 755, 'DC-12': 2,
      'UY-9': 132, 'UY-11': 1006, 'UY-14': 35,
      'DPX5-11': 44, 'DPX17-11': 11, 'DPX17-12': 3, 'DPX17-14': 1,
      'UOX11': 3, 'UOX14': 106,
    },
    '2026-06': {
      'DB-8': 33, 'DB-9': 305, 'DB-11': 565, 'DB-12': 75, 'DB-14': 9,
      'DC-8': 27, 'DC-9': 801, 'DC-11': 747, 'DC-12': 26,
      'UY-9': 111, 'UY-11': 2257, 'UY-12': 1, 'UY-14': 70,
      'DPX5-11': 58, 'DPX17-11': 79, 'DPX17-12': 16, 'DPX17-14': 13,
      'UOX14': 44,
    },
    '2026-07': {
      'DB-8': 30, 'DB-9': 388, 'DB-11': 916, 'DB-12': 122, 'DB-14': 10,
      'DC-8': 28, 'DC-9': 1008, 'DC-10': 7, 'DC-11': 1011, 'DC-12': 10,
      'UY-9': 94, 'UY-11': 1290, 'UY-14': 32,
      'DPX5-11': 121, 'DPX5-12': 2, 'DPX17-09': 32, 'DPX17-11': 57,
      'DPX17-12': 54, 'DPX17-14': 32,
      'UOX14': 42,
    },
    '2026-08': {
      'DB-8': 5, 'DB-9': 344, 'DB-11': 827, 'DB-12': 190, 'DB-14': 2,
      'DC-8': 7, 'DC-9': 836, 'DC-11': 1379, 'DC-12': 3,
      'UY-9': 82, 'UY-11': 1368, 'UY-14': 56,
      'DPX5-11': 114, 'DPX17-11': 26, 'DPX17-12': 16, 'DPX17-14': 1,
      'UOX11': 3, 'UOX14': 31, 'UOX16': 1,
    },
    '2026-09': {
      'DB-8': 11, 'DB-9': 297, 'DB-11': 496, 'DB-12': 67, 'DB-14': 3,
      'DC-8': 1, 'DC-9': 972, 'DC-11': 1720, 'DC-12': 26,
      'UY-9': 110, 'UY-11': 1570, 'UY-12': 94, 'UY-14': 51,
      'DPX5-11': 30, 'DPX17-11': 55, 'DPX17-12': 31, 'DPX17-14': 34,
      'UOX14': 75, 'TVX11': 13,
    },
    '2026-11': {
      'DB-8': 20, 'DB-9': 317, 'DB-11': 546, 'DB-12': 98, 'DB-14': 3,
      'DC-8': 49, 'DC-9': 997, 'DC-11': 1223, 'DC-12': 10,
      'UY-9': 181, 'UY-11': 1554, 'UY-12': 331, 'UY-14': 210,
      'DPX5-11': 17, 'DPX17-11': 36, 'DPX17-12': 17, 'DPX17-14': 62,
      'UOX14': 7,
    },
    '2026-12': {
      'DB-8': 20, 'DB-9': 336, 'DB-11': 590, 'DB-12': 56, 'DB-14': 4,
      'DC-8': 62, 'DC-9': 1281, 'DC-11': 1260, 'DC-12': 42,
      'UY-9': 112, 'UY-11': 1780, 'UY-12': 260, 'UY-14': 31,
      'DPX5-11': 44, 'DPX17-11': 27, 'DPX17-12': 50, 'DPX17-14': 58,
      'UOX14': 36,
    },
  },
}