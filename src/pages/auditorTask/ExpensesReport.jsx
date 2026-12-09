import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  Banknote,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  FilterX,
  Landmark,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  X,
  AlertCircle,
} from 'lucide-react'

// Export libraries are loaded only when the user clicks PDF / Excel.
// Install once:  npm install exceljs jspdf jspdf-autotable

// --------------------------------------------------
// HOW THIS SCREEN WORKS
//
//   1. FACTORY SHEET   view only, one sheet per factory (expense heads x months).
//                      Amounts are entered with the "Add / Update" button.
//   2. COMPARISON      expense wise comparison of the 4 factories.
//   3. MONTH WISE      one expense (or total cost) by month, 4 factories.
//
// Comparison and Month Wise are calculated from the same store, so the
// moment a cell is changed in a factory sheet, every summary changes too.
// The store is kept in localStorage (this browser). To use an API, replace
// loadStore() and the save effect in the main component.
// --------------------------------------------------

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

// Same four factories (and tab design) as the Petty Cash screen.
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

const DEFAULT_FACTORY = 'atl'
const DEFAULT_YEAR = 2026 // year opened first (restored by "Clear Filter")
const DEFAULT_MONTH = '2026-10' // month opened first in the comparison
const YEAR_OPTIONS = Array.from({ length: 9 }, (_, i) => 2022 + i)

const STORAGE_KEY = 'factory-salary-expenses-v1'
const HEADS_VERSION = 2

// two special rows of every factory sheet (not part of Total Cost)
const ROW_MANPOWER = '@MANPOWER'
const ROW_OT_HOUR = '@OTHOUR'

// used for "Average OT amount per hour"
const OT_AMOUNT_NAME = 'OT Amount'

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

const COMPARE_TITLE = 'SALARY & EXPENSES COMPARISON - ALL FACTORIES'
const MONTHWISE_TITLE = 'MONTH WISE SALARY & EXPENSES COMPARISON - ALL FACTORIES'

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const round2 = (value) => Math.round(num(value) * 100) / 100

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

const normalizeName = (value) =>
  String(value ?? '').replace(/\s+/g, ' ').trim()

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

const cellKey = (factoryKey, ym, rowId) => `${factoryKey}|${ym}|${rowId}`

// "1,234.5" -> 1234.5 | "" or "-" -> null (empty) | not a number -> undefined
const parseAmount = (text) => {
  const clean = String(text ?? '').replace(/,/g, '').trim()

  if (clean === '' || clean === '-') return null

  const value = Number(clean)

  return Number.isFinite(value) ? value : undefined
}

const findHeadId = (heads, name) => {
  const found = heads.find(
    (head) => head.name.toLowerCase() === name.toLowerCase(),
  )

  return found ? found.id : null
}

// --------------------------------------------------
// STORE (all factories, all months)
//   heads   = expense heads, shared by the 4 factories (rows of every sheet)
//   cells   = { 'factory|YYYY-MM|rowId': amount }
//   remarks = { 'factory|headId': 'text' }
// --------------------------------------------------

const buildSeedStore = () => {
  const heads = BASE_HEADS.map((name, index) => ({
    id: `h${index + 1}`,
    name,
  }))

  const idByName = Object.fromEntries(heads.map((head) => [head.name, head.id]))
  const cells = {}

  Object.entries(SEED).forEach(([factoryKey, rows]) => {
    Object.entries(rows).forEach(([name, values]) => {
      const rowId =
        name === '@MANPOWER'
          ? ROW_MANPOWER
          : name === '@OTHOUR'
            ? ROW_OT_HOUR
            : idByName[name]

      if (!rowId) return

      values.forEach((value, index) => {
        if (value) cells[cellKey(factoryKey, ymAdd(SEED_START, index), rowId)] = value
      })
    })
  })

  return {
    heads,
    cells,
    remarks: {},
    nextId: heads.length + 1,
    headsVersion: HEADS_VERSION,
  }
}

// Adds the new particulars to data saved by the earlier version (runs once,
// so a particular you delete later does not come back).
const addNewParticulars = (store) => {
  if (store.headsVersion === HEADS_VERSION) return store

  const heads = [...store.heads]
  let { nextId } = store

  EXPENSE_PARTICULARS.forEach((name) => {
    if (findHeadId(heads, name)) return

    heads.push({ id: `h${nextId}`, name })
    nextId += 1
  })

  return { ...store, heads, nextId, headsVersion: HEADS_VERSION }
}

const loadStore = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)

    if (raw) {
      const saved = JSON.parse(raw)

      if (saved && Array.isArray(saved.heads) && saved.cells) {
        return addNewParticulars({
          remarks: {},
          nextId: saved.heads.length + 1,
          ...saved,
        })
      }
    }
  } catch (error) {
    console.error(error)
  }

  return buildSeedStore()
}

// --------------------------------------------------
// CALCULATIONS (used by every screen)
// --------------------------------------------------

// Totals of one factory for a list of months.
const calcFactory = (cells, heads, factoryKey, months, otId) => {
  const sumRow = (rowId) =>
    months.reduce((sum, ym) => sum + num(cells[cellKey(factoryKey, ym, rowId)]), 0)

  const byHead = {}
  let total = 0

  heads.forEach((head) => {
    const amount = sumRow(head.id)

    byHead[head.id] = amount
    total += amount
  })

  let manSum = 0
  let manMonths = 0

  months.forEach((ym) => {
    const people = num(cells[cellKey(factoryKey, ym, ROW_MANPOWER)])

    if (people > 0) {
      manSum += people
      manMonths += 1
    }
  })

  const otHour = sumRow(ROW_OT_HOUR)
  const otAmount = otId ? byHead[otId] || 0 : 0

  return {
    byHead,
    total,
    manSum,
    manpower: manMonths ? manSum / manMonths : 0,
    otHour,
    otAmount,
    otPerPerson: manSum ? otHour / manSum : 0,
    otRate: otHour ? otAmount / otHour : 0,
    costPerPerson: manSum ? total / manSum : 0,
  }
}

// All factories together.
const combineCalcs = (calcs) => {
  const byHead = {}

  calcs.forEach((calc) => {
    Object.entries(calc.byHead).forEach(([id, amount]) => {
      byHead[id] = (byHead[id] || 0) + amount
    })
  })

  const sum = (pick) => calcs.reduce((total, calc) => total + pick(calc), 0)

  const total = sum((c) => c.total)
  const manSum = sum((c) => c.manSum)
  const otHour = sum((c) => c.otHour)
  const otAmount = sum((c) => c.otAmount)

  return {
    byHead,
    total,
    manSum,
    manpower: sum((c) => c.manpower),
    otHour,
    otAmount,
    otPerPerson: manSum ? otHour / manSum : 0,
    otRate: otHour ? otAmount / otHour : 0,
    costPerPerson: manSum ? total / manSum : 0,
  }
}

// --------------------------------------------------
// EXPORT (one Excel + one PDF writer for every table)
//   columns = [{ header, width, fmt: 'money' | 'pct', align, pdfWidth }]
//   rows    = [{ cells: [...], bold, shade, dec }]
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

  sheet.views = [{ state: 'frozen', ySplit: header.number, xSplit: 2 }]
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

      if (column.fmt === 'money') cell.numFmt = item.dec ? '#,##0.00' : '#,##0'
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

// --------------------------------------------------
// ADD EXPENSES MODAL
//   sections = [{ key, title, fields: [{ id, label, removable }] }]
//   Amounts are written to the store only when "Save" is clicked.
// --------------------------------------------------

const modalInput =
  'w-full text-sm border rounded-lg px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400'

const AddExpensesModal = ({
  title,
  sections,
  cells,
  remarks,
  initialFactory,
  initialMonth,
  headTypes,
  getSummary,
  onAddHead,
  onRemoveHead,
  onSave,
  onClose,
}) => {
  const [factoryKey, setFactoryKey] = useState(initialFactory)
  const [ym, setYm] = useState(initialMonth)
  const [draft, setDraft] = useState({}) // only the fields the user changed
  const [remarkDraft, setRemarkDraft] = useState({})
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState(headTypes ? headTypes[0].key : '')
  const [headError, setHeadError] = useState('')
  const formRef = useRef(null)

  const fields = sections.flatMap((section) => section.fields)

  const stored = (id) => cells[cellKey(factoryKey, ym, id)] ?? ''
  const textOf = (id) => draft[id] ?? String(stored(id))
  const isInvalid = (id) => parseAmount(textOf(id)) === undefined

  const changed = fields.filter(
    (field) =>
      draft[field.id] !== undefined &&
      draft[field.id] !== String(stored(field.id)),
  )
  const hasInvalid = fields.some((field) => isInvalid(field.id))

  // remarks belong to a factory + particular (not to one month)
  const savedRemark = (id) => remarks[`${factoryKey}|${id}`] || ''
  const changedRemarks = fields.filter(
    (field) =>
      remarkDraft[field.id] !== undefined &&
      remarkDraft[field.id] !== savedRemark(field.id),
  )
  const dirty = changed.length > 0 || changedRemarks.length > 0

  const canDiscard = () =>
    !dirty || window.confirm('Discard the changes you made?')

  const close = () => {
    if (canDiscard()) onClose()
  }

  // another factory / month shows its own saved amounts
  const switchTo = (apply) => {
    if (!canDiscard()) return

    setDraft({})
    setRemarkDraft({})
    apply()
  }

  const save = (event) => {
    event.preventDefault()

    if (!dirty || hasInvalid) return

    onSave(
      changed.map((field) => [
        cellKey(factoryKey, ym, field.id),
        draft[field.id],
      ]),
      factoryKey,
      ym,
      changedRemarks.map((field) => [
        `${factoryKey}|${field.id}`,
        remarkDraft[field.id],
      ]),
    )
  }

  const addHead = () => {
    const error = onAddHead(newName, newType)

    setHeadError(error)

    if (!error) setNewName('')
  }

  // Enter goes to the next amount field
  const nextField = (event) => {
    if (event.key !== 'Enter') return

    event.preventDefault()

    const inputs = Array.from(
      formRef.current.querySelectorAll('input[data-amount]'),
    )
    const next = inputs[inputs.indexOf(event.target) + 1]

    if (next) next.focus()
  }

  const summary = getSummary((id) => num(parseAmount(textOf(id))))

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3"
      onKeyDown={(event) => event.key === 'Escape' && close()}
    >
      <form
        ref={formRef}
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-4xl max-h-[92vh] flex-col rounded-xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>

          <button
            type="button"
            onClick={close}
            className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <label className="text-xs font-semibold text-slate-600">
            Factory
            <select
              autoFocus
              value={factoryKey}
              onChange={(event) => {
                const value = event.target.value
                switchTo(() => setFactoryKey(value))
              }}
              className={`${modalInput} mt-1 border-slate-300`}
            >
              {FACTORIES.map((factory) => (
                <option key={factory.key} value={factory.key}>
                  {factory.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600">
            Month
            <input
              type="month"
              value={ym}
              onChange={(event) => {
                const value = event.target.value
                if (value) switchTo(() => setYm(value))
              }}
              className={`${modalInput} mt-1 border-slate-300`}
            />
          </label>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          {sections.map((section) => (
            <div key={section.key} className="mb-4">
              <p className="mb-2 rounded bg-yellow-200 px-3 py-1 text-xs font-bold uppercase text-slate-900">
                {section.title}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2">
                {section.fields.map((field) => (
                  <div key={field.id} className="flex flex-col">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor={`add-${field.id}`}
                        title={field.label}
                        className="truncate text-xs font-semibold text-slate-600"
                      >
                        {field.label}
                      </label>

                      {field.removable && (
                        <button
                          type="button"
                          onClick={() => onRemoveHead(field)}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Delete ${field.label}`}
                          title="Delete this head"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    <input
                      id={`add-${field.id}`}
                      data-amount
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={textOf(field.id)}
                      onFocus={(event) => event.target.select()}
                      onKeyDown={nextField}
                      onChange={(event) => {
                        const text = event.target.value.replace(
                          /[^0-9.,()-]/g,
                          '',
                        )

                        setDraft((previous) => ({
                          ...previous,
                          [field.id]: text,
                        }))
                      }}
                      className={`${modalInput} mt-auto text-right font-mono ${
                        isInvalid(field.id)
                          ? 'border-red-500'
                          : 'border-slate-300'
                      }`}
                    />

                    {field.removable && (
                      <input
                        type="text"
                        placeholder="Remarks"
                        aria-label={`Remarks for ${field.label}`}
                        value={remarkDraft[field.id] ?? savedRemark(field.id)}
                        onChange={(event) => {
                          const text = event.target.value

                          setRemarkDraft((previous) => ({
                            ...previous,
                            [field.id]: text,
                          }))
                        }}
                        className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-600">
              Head not in the list? Add it here (it is added to all 4 factories
              at once).
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              {headTypes && (
                <select
                  value={newType}
                  onChange={(event) => setNewType(event.target.value)}
                  aria-label="Head type"
                  className={`${modalInput} sm:w-40 border-slate-300`}
                >
                  {headTypes.map((type) => (
                    <option key={type.key} value={type.key}>
                      {type.label}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return

                  event.preventDefault()
                  addHead()
                }}
                placeholder="New head name"
                className={`${modalInput} border-slate-300`}
              />

              <button
                type="button"
                onClick={addHead}
                className="flex shrink-0 items-center justify-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-50"
              >
                <Plus size={15} />
                Add Head
              </button>
            </div>

            {headError && (
              <p className="mt-1 text-xs text-red-600">{headError}</p>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
          <div className="flex flex-wrap gap-x-4 text-sm text-slate-600">
            {summary.map((item) => (
              <span key={item.label}>
                {item.label}:{' '}
                <b
                  className={`font-mono ${
                    item.value < 0 ? 'text-red-600' : 'text-slate-900'
                  }`}
                >
                  {fmtMoney(item.value)}
                </b>
              </span>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!dirty || hasInvalid}
              className="rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

// --------------------------------------------------
// 1. FACTORY SHEET (view only)
// --------------------------------------------------

const SL_WIDTH = 44
const NAME_WIDTH = 250

const EntryView = ({
  factory,
  factoryTabs,
  store,
  year,
  setYear,
}) => {
  const { heads, cells, remarks } = store
  const factoryKey = factory.key

  const [search, setSearch] = useState('')

  const { exporting, error: exportError, run } = useExporter()

  const months = useMemo(() => yearMonths(year), [year])
  const otId = useMemo(() => findHeadId(heads, OT_AMOUNT_NAME), [heads])

  const visibleHeads = useMemo(() => {
    const query = search.trim().toLowerCase()

    return query
      ? heads.filter((head) => head.name.toLowerCase().includes(query))
      : heads
  }, [heads, search])

  const monthCalcs = useMemo(
    () => months.map((ym) => calcFactory(cells, heads, factoryKey, [ym], otId)),
    [cells, heads, factoryKey, months, otId],
  )

  const yearCalc = useMemo(
    () => calcFactory(cells, heads, factoryKey, months, otId),
    [cells, heads, factoryKey, months, otId],
  )

  const filtered = year !== DEFAULT_YEAR || search !== ''

  const clearFilters = () => {
    setYear(DEFAULT_YEAR)
    setSearch('')
  }

  // ----- cards -----

  const monthsWithCost = monthCalcs.filter((calc) => calc.total > 0)

  const bestMonth = monthCalcs.reduce(
    (best, calc, index) =>
      calc.total > best.total ? { total: calc.total, ym: months[index] } : best,
    { total: 0, ym: '' },
  )

  const topHead = heads.reduce(
    (best, head) =>
      (yearCalc.byHead[head.id] || 0) > best.amount
        ? { name: head.name, amount: yearCalc.byHead[head.id] }
        : best,
    { name: '', amount: 0 },
  )

  const cards = [
    {
      key: 'total',
      label: `Total Cost ${year}`,
      icon: Landmark,
      color: 'blue',
      value: yearCalc.total,
    },
    {
      key: 'avg',
      label: 'Monthly Average',
      icon: Banknote,
      color: 'emerald',
      value: monthsWithCost.length ? yearCalc.total / monthsWithCost.length : 0,
      sub: `${monthsWithCost.length} month(s)`,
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
      key: 'head',
      label: 'Highest Head',
      icon: Tag,
      color: 'amber',
      text: topHead.name || '-',
      sub: topHead.name ? fmtMoney(topHead.amount) : null,
    },
    {
      key: 'people',
      label: 'Average Manpower',
      icon: Users,
      color: 'purple',
      text: fmtMoney(Math.round(yearCalc.manpower)),
    },
  ]

  // ----- export -----

  const exportTable = () => {
    const monthValues = (rowId) =>
      months.map((ym) => num(cells[cellKey(factoryKey, ym, rowId)]) || null)

    const columns = [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { header: 'PARTICULARS', width: 38, pdfWidth: 46 },
      ...months.map((ym) => ({
        header: monthLabel(ym).toUpperCase(),
        width: 13,
        fmt: 'money',
      })),
      { header: 'TOTAL', width: 16, fmt: 'money', pdfWidth: 20 },
      { header: 'REMARKS', width: 24, pdfWidth: 26 },
    ]

    const rows = [
      {
        cells: [
          '',
          'Month Wise Manpower (total = average)',
          ...monthValues(ROW_MANPOWER),
          Math.round(yearCalc.manpower) || null,
          '',
        ],
        shade: true,
      },
      {
        cells: ['', 'Ot Hour', ...monthValues(ROW_OT_HOUR), yearCalc.otHour || null, ''],
        shade: true,
      },
      {
        cells: [
          '',
          'Average OT Hour Per Person',
          ...monthCalcs.map((calc) => round2(calc.otPerPerson) || null),
          round2(yearCalc.otPerPerson) || null,
          '',
        ],
        shade: true,
        dec: true,
      },
      {
        cells: [
          '',
          'Average OT Amount Per Hour',
          ...monthCalcs.map((calc) => round2(calc.otRate) || null),
          round2(yearCalc.otRate) || null,
          '',
        ],
        shade: true,
        dec: true,
      },
      ...visibleHeads.map((head, index) => ({
        cells: [
          index + 1,
          head.name,
          ...monthValues(head.id),
          yearCalc.byHead[head.id] || null,
          remarks[`${factoryKey}|${head.id}`] || '',
        ],
      })),
      {
        cells: [
          '',
          'TOTAL SALARY & EXPENSES',
          ...monthCalcs.map((calc) => calc.total),
          yearCalc.total,
          '',
        ],
        bold: true,
        shade: true,
      },
    ]

    return {
      company: factory.company,
      address: factory.address,
      title: `MONTH WISE SALARY & EXPENSES DATA SHEET - ${year}`,
      subtitle: '',
      sheetName: 'Factory Sheet',
      columns,
      rows,
      landscape: true,
      format: 'a3',
      fontSize: 6.5,
      fileName: `${fileSafe(factory.name)}_Salary_${year}`,
    }
  }

  // ----- render -----

  const stickyHead = 'sticky z-30 bg-slate-100'

  const renderRow = ({ rowId, label, sl, head, bold }) => (
    <tr key={rowId} className="hover:bg-amber-50/40">
      <td
        style={{ left: 0 }}
        className="sticky z-10 bg-white border-b border-r border-slate-200 text-center text-slate-500 text-[11px]"
      >
        {sl}
      </td>

      <td
        style={{ left: SL_WIDTH }}
        className={`sticky z-10 bg-white border-b border-r border-slate-300 px-2 py-1.5 text-slate-800 ${
          bold ? 'font-semibold' : ''
        }`}
      >
        <span className="block truncate" title={label}>
          {label}
        </span>
      </td>

      {months.map((ym) => (
        <td
          key={ym}
          className="border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono text-slate-800"
        >
          {fmtBlank(cells[cellKey(factoryKey, ym, rowId)])}
        </td>
      ))}

      <td className="border-b border-r border-slate-300 bg-slate-50 px-2 text-right font-mono font-semibold text-slate-800">
        {head
          ? fmtBlank(yearCalc.byHead[head.id])
          : rowId === ROW_MANPOWER
            ? fmtBlank(Math.round(yearCalc.manpower))
            : fmtBlank(yearCalc.otHour)}
      </td>

      <td className="border-b border-slate-200 px-2 py-1.5 text-slate-600 truncate">
        {head ? remarks[`${factoryKey}|${head.id}`] : ''}
      </td>
    </tr>
  )

  const renderDerivedRow = (label, pick, yearValue) => (
    <tr key={label} className="bg-slate-50">
      <td
        style={{ left: 0 }}
        className="sticky z-10 bg-slate-50 border-b border-r border-slate-200"
      />

      <td
        style={{ left: SL_WIDTH }}
        className="sticky z-10 bg-slate-50 border-b border-r border-slate-300 px-2 py-1.5 italic text-slate-600"
      >
        {label}
      </td>

      {monthCalcs.map((calc, index) => (
        <td
          key={months[index]}
          className="border-b border-r border-slate-200 px-2 text-right font-mono italic text-slate-600"
        >
          {fmtBlank(round2(pick(calc)))}
        </td>
      ))}

      <td className="border-b border-r border-slate-300 px-2 text-right font-mono italic text-slate-600">
        {fmtBlank(round2(yearValue))}
      </td>

      <td className="border-b border-slate-200" />
    </tr>
  )

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      {/* FILTERS */}

      <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        <YearPicker value={year} onChange={setYear} />

        <div className="relative flex-1 min-w-[180px]">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search particulars..."
            className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-9 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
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

        <ClearFilterButton onClick={clearFilters} disabled={!filtered} />

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={visibleHeads.length === 0}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </div>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`${factory.company} - MONTH WISE SALARY & EXPENSES`}
        period={String(year)}
      />

      <FitTableBox>
        <table
          className="text-[12px]"
          style={{
            tableLayout: 'fixed',
            width: '100%',
            minWidth: SL_WIDTH + NAME_WIDTH + 12 * 108 + 120 + 180,
            borderCollapse: 'separate',
            borderSpacing: 0,
          }}
        >
          <colgroup>
            <col style={{ width: SL_WIDTH }} />
            <col style={{ width: NAME_WIDTH }} />
            {months.map((ym) => (
              <col key={ym} style={{ width: 108 }} />
            ))}
            <col style={{ width: 120 }} />
            <col style={{ width: 180 }} />
          </colgroup>

          <thead>
            <tr>
              <th style={{ left: 0 }} className={`${thClass} ${stickyHead}`}>
                SL
              </th>

              <th
                style={{ left: SL_WIDTH }}
                className={`${thClass} ${stickyHead}`}
              >
                Particulars
              </th>

              {months.map((ym) => (
                <th key={ym} className={thClass}>
                  {monthLabel(ym)}
                </th>
              ))}

              <th className={thClass}>Total</th>
              <th className={`${thClass} border-r-0`}>Remarks</th>
            </tr>
          </thead>

          <tbody>
            {renderRow({
              rowId: ROW_MANPOWER,
              label: 'Month Wise Manpower',
              sl: '',
              bold: true,
            })}

            {renderRow({
              rowId: ROW_OT_HOUR,
              label: 'Ot Hour',
              sl: '',
              bold: true,
            })}

            {renderDerivedRow(
              'Average OT Hour Per Person',
              (calc) => calc.otPerPerson,
              yearCalc.otPerPerson,
            )}

            {renderDerivedRow(
              'Average OT Amount Per Hour',
              (calc) => calc.otRate,
              yearCalc.otRate,
            )}

            {visibleHeads.length === 0 ? (
              <tr>
                <td colSpan={months.length + 4} className="text-center text-slate-400 py-8">
                  No particulars found.
                </td>
              </tr>
            ) : (
              visibleHeads.map((head, index) =>
                renderRow({
                  rowId: head.id,
                  label: head.name,
                  sl: index + 1,
                  head,
                }),
              )
            )}
          </tbody>

          <tfoot>
            <tr className="font-bold text-slate-900">
              <td
                style={{ left: 0 }}
                className="sticky bottom-0 z-30 h-10 bg-amber-50 border-t-2 border-t-slate-400 border-r border-r-slate-300"
              />

              <td
                style={{ left: SL_WIDTH }}
                className="sticky bottom-0 z-30 h-10 bg-amber-50 px-2 border-t-2 border-t-slate-400 border-r border-r-slate-300 whitespace-nowrap"
              >
                TOTAL SALARY & EXPENSES
              </td>

              {monthCalcs.map((calc, index) => (
                <td
                  key={months[index]}
                  className="sticky bottom-0 z-20 h-10 bg-amber-50 px-2 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono"
                >
                  {fmtBlank(calc.total)}
                </td>
              ))}

              <td className="sticky bottom-0 z-20 h-10 bg-amber-100 px-2 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono">
                {fmtMoney(yearCalc.total)}
              </td>

              <td className="sticky bottom-0 z-20 h-10 bg-amber-50 border-t-2 border-t-slate-400" />
            </tr>
          </tfoot>
        </table>
      </FitTableBox>

      <p className="mt-1 text-[11px] text-slate-400 text-right">
        This sheet is view only. Use "Add / Update" to enter or change amounts.
      </p>
    </>
  )
}

// --------------------------------------------------
// 2. EXPENSES COMPARISON (4 factories side by side)
// --------------------------------------------------

const CompareView = ({ store }) => {
  const { heads, cells } = store

  const [mode, setMode] = useState('month')
  const [month, setMonth] = useState(DEFAULT_MONTH)
  const [yearSel, setYearSel] = useState(DEFAULT_YEAR)
  const [from, setFrom] = useState(`${DEFAULT_YEAR}-01`)
  const [to, setTo] = useState(DEFAULT_MONTH)
  const [search, setSearch] = useState('')
  const [hideEmpty, setHideEmpty] = useState(false)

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
    month !== DEFAULT_MONTH ||
    search !== '' ||
    hideEmpty

  const clearFilters = () => {
    setMode('month')
    setMonth(DEFAULT_MONTH)
    setYearSel(DEFAULT_YEAR)
    setFrom(`${DEFAULT_YEAR}-01`)
    setTo(DEFAULT_MONTH)
    setSearch('')
    setHideEmpty(false)
  }

  const otId = useMemo(() => findHeadId(heads, OT_AMOUNT_NAME), [heads])

  // THE live link: calculated straight from the store of the factory sheets
  const calcs = useMemo(() => {
    const months = rangeInvalid ? [] : monthsBetween(range.from, range.to)

    return FACTORIES.map((factory) =>
      calcFactory(cells, heads, factory.key, months, otId),
    )
  }, [cells, heads, range, rangeInvalid, otId])

  const combined = useMemo(() => combineCalcs(calcs), [calcs])

  // one model, used by the screen and by Excel / PDF
  const rows = useMemo(() => {
    const list = []
    const query = search.trim().toLowerCase()

    const stat = (label, pick) =>
      list.push({
        kind: 'stat',
        label,
        values: calcs.map(pick),
        combined: pick(combined),
      })

    stat('Month Wise Manpower (average)', (c) => c.manpower)
    stat('Ot Hour', (c) => c.otHour)
    stat('Average OT Hour Per Person', (c) => c.otPerPerson)
    stat('Average OT Amount Per Hour', (c) => c.otRate)

    let sl = 0

    heads.forEach((head) => {
      if (query && !head.name.toLowerCase().includes(query)) return

      const values = calcs.map((calc) => calc.byHead[head.id] || 0)
      const all = combined.byHead[head.id] || 0

      if (hideEmpty && all === 0) return

      sl += 1

      list.push({
        kind: 'head',
        sl,
        label: head.name,
        values,
        combined: all,
        share: combined.total > 0 ? all / combined.total : 0,
      })
    })

    return list
  }, [calcs, combined, heads, search, hideEmpty])

  const headRows = rows.filter((row) => row.kind === 'head')

  // ----- cards -----

  const topFactory = calcs.reduce(
    (best, calc, index) =>
      calc.total > best.amount
        ? { name: FACTORIES[index].short, amount: calc.total }
        : best,
    { name: '', amount: 0 },
  )

  const topHead = heads.reduce(
    (best, head) =>
      (combined.byHead[head.id] || 0) > best.amount
        ? { name: head.name, amount: combined.byHead[head.id] }
        : best,
    { name: '', amount: 0 },
  )

  const cards = [
    {
      key: 'total',
      label: 'Combined Total Cost',
      icon: Landmark,
      color: 'blue',
      value: combined.total,
    },
    {
      key: 'factory',
      label: 'Highest Spending Factory',
      icon: Building2,
      color: 'red',
      text: topFactory.name || '-',
      sub: topFactory.name ? fmtMoney(topFactory.amount) : null,
    },
    {
      key: 'head',
      label: 'Highest Head',
      icon: Tag,
      color: 'amber',
      text: topHead.name || '-',
      sub: topHead.name ? fmtMoney(topHead.amount) : null,
    },
    {
      key: 'people',
      label: 'Total Manpower (avg)',
      icon: Users,
      color: 'purple',
      text: fmtMoney(Math.round(combined.manpower)),
    },
    {
      key: 'cost',
      label: 'Cost Per Manpower',
      icon: TrendingUp,
      color: 'teal',
      value: Math.round(combined.costPerPerson),
      sub: 'per month',
    },
  ]

  // ----- export -----

  const exportTable = () => {
    const columns = [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 9 },
      { header: 'PARTICULARS', width: 38 },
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
          row.kind === 'head' ? row.sl : '',
          row.label,
          ...row.values.map((value) => round2(value) || null),
          round2(row.combined) || null,
          row.kind === 'head' ? row.share : null,
        ],
        shade: row.kind === 'stat',
        dec: row.kind === 'stat',
      })),
      {
        cells: [
          '',
          'TOTAL SALARY & EXPENSES',
          ...calcs.map((calc) => calc.total),
          combined.total,
          combined.total > 0 ? 1 : null,
        ],
        bold: true,
        shade: true,
      },
      {
        cells: [
          '',
          'COST PER MANPOWER (PER MONTH)',
          ...calcs.map((calc) => Math.round(calc.costPerPerson)),
          Math.round(combined.costPerPerson),
          null,
        ],
        bold: true,
        shade: true,
      },
    ]

    return {
      ...GROUP,
      title: COMPARE_TITLE,
      subtitle: `Period: ${period}${search.trim() ? `  |  Search: ${search.trim()}` : ''}`,
      sheetName: 'Comparison',
      columns,
      rows: exportRows,
      fileName: `Salary_Comparison_${range.from}_to_${range.to}`,
    }
  }

  // ----- render -----

  const rowBase = 'px-3 py-2 border-b border-r border-slate-200'

  const footCell = (extra) =>
    `sticky z-20 h-10 px-3 border-r border-r-slate-300 ${extra}`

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

        <div className="relative flex-1 min-w-[180px]">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
          />

          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search particulars..."
            className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-9 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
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
          disabled={rangeInvalid || headRows.length === 0}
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

      <ReportHeader title={COMPARE_TITLE} period={period} />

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
              <th className={thClass}>Particulars</th>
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
              const isStat = row.kind === 'stat'

              // highlight the factory that spends most on this expense
              const max = Math.max(...row.values)
              const filled = row.values.filter((value) => value > 0).length

              return (
                <tr
                  key={`${row.kind}-${row.label}`}
                  className={isStat ? 'bg-slate-50' : 'hover:bg-amber-50/50'}
                >
                  <td className={`${rowBase} text-center text-slate-500`}>
                    {isStat ? '' : row.sl}
                  </td>

                  <td
                    className={`${rowBase} ${
                      isStat ? 'italic text-slate-600' : 'text-slate-700'
                    }`}
                  >
                    {row.label}
                  </td>

                  {row.values.map((value, index) => (
                    <td
                      key={FACTORIES[index].key}
                      className={`${rowBase} text-right font-mono ${
                        !isStat && filled > 1 && value === max
                          ? 'bg-amber-50 font-bold text-amber-800'
                          : isStat
                            ? 'italic text-slate-600'
                            : 'text-slate-800'
                      }`}
                    >
                      {fmtBlank(round2(value))}
                    </td>
                  ))}

                  <td
                    className={`${rowBase} text-right font-mono font-semibold ${
                      isStat ? 'italic text-slate-600' : 'text-slate-900'
                    }`}
                  >
                    {fmtBlank(round2(row.combined))}
                  </td>

                  <td className="px-3 py-2 border-b border-slate-200 text-right font-mono text-slate-500">
                    {isStat
                      ? ''
                      : combined.total > 0
                        ? `${(row.share * 100).toFixed(1)}%`
                        : '-'}
                  </td>
                </tr>
              )
            })}

            {headRows.length === 0 && (
              <tr>
                <td colSpan={8} className="text-center text-slate-400 py-10">
                  <p className="text-sm font-medium">
                    No salary data found for this period.
                  </p>
                </td>
              </tr>
            )}
          </tbody>

          {headRows.length > 0 && (
            <tfoot>
              <tr className="font-bold text-slate-900">
                <td
                  colSpan={2}
                  className={`${footCell('bottom-10 bg-slate-100 border-t-2 border-t-slate-400 text-center')}`}
                >
                  TOTAL SALARY & EXPENSES
                </td>

                {calcs.map((calc, index) => (
                  <td
                    key={FACTORIES[index].key}
                    className={`${footCell('bottom-10 bg-slate-100 border-t-2 border-t-slate-400 text-right font-mono')}`}
                  >
                    {fmtMoney(calc.total)}
                  </td>
                ))}

                <td
                  className={`${footCell('bottom-10 bg-slate-200 border-t-2 border-t-slate-400 text-right font-mono')}`}
                >
                  {fmtMoney(combined.total)}
                </td>

                <td className="sticky bottom-10 z-20 h-10 bg-slate-100 border-t-2 border-t-slate-400" />
              </tr>

              <tr className="font-bold text-slate-900">
                <td
                  colSpan={2}
                  className={`${footCell('bottom-0 bg-amber-50 border-t border-t-slate-300 text-center')}`}
                >
                  COST PER MANPOWER (PER MONTH)
                </td>

                {calcs.map((calc, index) => (
                  <td
                    key={FACTORIES[index].key}
                    className={`${footCell('bottom-0 bg-amber-50 border-t border-t-slate-300 text-right font-mono')}`}
                  >
                    {fmtMoney(Math.round(calc.costPerPerson))}
                  </td>
                ))}

                <td
                  className={`${footCell('bottom-0 bg-amber-100 border-t border-t-slate-300 text-right font-mono')}`}
                >
                  {fmtMoney(Math.round(combined.costPerPerson))}
                </td>

                <td className="sticky bottom-0 z-20 h-10 bg-amber-50 border-t border-t-slate-300" />
              </tr>
            </tfoot>
          )}
        </table>
      </FitTableBox>

      <p className="mt-1 text-[11px] text-slate-400 text-right">
        Showing {headRows.length} particular(s) for {period}. The highlighted
        amount is the highest factory of that head.
      </p>
    </>
  )
}

// --------------------------------------------------
// 3. MONTH WISE (one expense, month by month, 4 factories)
// --------------------------------------------------

const MonthWiseView = ({ store, year, setYear }) => {
  const { heads, cells } = store

  const [selected, setSelected] = useState('TOTAL')

  const { exporting, error: exportError, run } = useExporter()

  const months = useMemo(() => yearMonths(year), [year])
  const otId = useMemo(() => findHeadId(heads, OT_AMOUNT_NAME), [heads])

  // manpower is averaged, everything else is added
  const isAverage = selected === ROW_MANPOWER

  const selectedLabel =
    selected === 'TOTAL'
      ? 'TOTAL SALARY & EXPENSES'
      : selected === ROW_MANPOWER
        ? 'MONTH WISE MANPOWER'
        : selected === ROW_OT_HOUR
          ? 'OT HOUR'
          : (heads.find((head) => head.id === selected)?.name || '').toUpperCase()

  const matrix = useMemo(
    () =>
      months.map((ym) => {
        const values = FACTORIES.map((factory) =>
          selected === 'TOTAL'
            ? calcFactory(cells, heads, factory.key, [ym], otId).total
            : num(cells[cellKey(factory.key, ym, selected)]),
        )

        return { ym, values, sum: values.reduce((a, b) => a + b, 0) }
      }),
    [months, cells, heads, selected, otId],
  )

  // footer: total (or average for manpower)
  const footer = useMemo(() => {
    const columnValue = (pick) => {
      const list = matrix.map(pick)

      if (!isAverage) return list.reduce((a, b) => a + b, 0)

      const used = list.filter((value) => value > 0)

      return used.length ? used.reduce((a, b) => a + b, 0) / used.length : 0
    }

    return {
      values: FACTORIES.map((_, index) => columnValue((row) => row.values[index])),
      sum: columnValue((row) => row.sum),
    }
  }, [matrix, isAverage])

  const hasData = matrix.some((row) => row.sum > 0)

  const cards = [
    ...FACTORIES.map((factory, index) => ({
      key: factory.key,
      label: factory.short,
      icon: Building2,
      color: ['blue', 'emerald', 'amber', 'purple'][index],
      value: Math.round(footer.values[index]),
    })),
    {
      key: 'all',
      label: isAverage ? 'All Factories (avg)' : 'All Factories',
      icon: Layers,
      color: 'teal',
      value: Math.round(footer.sum),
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
      { header: isAverage ? 'ALL (AVG)' : 'TOTAL', width: 20, fmt: 'money', pdfWidth: 32 },
    ],
    rows: [
      ...matrix.map((row) => ({
        cells: [
          monthLabel(row.ym),
          ...row.values.map((value) => round2(value) || null),
          round2(row.sum) || null,
        ],
      })),
      {
        cells: [
          isAverage ? 'AVERAGE' : 'TOTAL',
          ...footer.values.map((value) => Math.round(value)),
          Math.round(footer.sum),
        ],
        bold: true,
        shade: true,
      },
    ],
    fileName: `Salary_Month_Wise_${fileSafe(selectedLabel)}_${year}`,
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
          aria-label="Expense"
          className={`${dateInputClass} min-w-[240px]`}
        >
          <option value="TOTAL">TOTAL SALARY & EXPENSES (all)</option>
          <option value={ROW_MANPOWER}>Month Wise Manpower</option>
          <option value={ROW_OT_HOUR}>Ot Hour</option>

          {heads.map((head) => (
            <option key={head.id} value={head.id}>
              {head.name}
            </option>
          ))}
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

      <ReportHeader title={`${MONTHWISE_TITLE} - ${selectedLabel}`} period={String(year)} />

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
              <th className={`${thClass} border-r-0`}>
                {isAverage ? 'All (avg)' : 'Total'}
              </th>
            </tr>
          </thead>

          <tbody>
            {matrix.map((row) => (
              <tr key={row.ym} className="hover:bg-amber-50/50">
                <td className={`${rowBase} text-center font-semibold text-slate-800`}>
                  {monthLabel(row.ym)}
                </td>

                {row.values.map((value, index) => (
                  <td
                    key={FACTORIES[index].key}
                    className={`${rowBase} text-right font-mono text-slate-800`}
                  >
                    {fmtBlank(round2(value))}
                  </td>
                ))}

                <td className="px-3 py-2 border-b border-slate-200 text-right font-mono font-semibold text-slate-900">
                  {fmtBlank(round2(row.sum))}
                </td>
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="font-bold text-slate-900">
              <td className="sticky bottom-0 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center">
                {isAverage ? 'AVERAGE' : 'TOTAL'}
              </td>

              {footer.values.map((value, index) => (
                <td
                  key={FACTORIES[index].key}
                  className="sticky bottom-0 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono"
                >
                  {fmtMoney(Math.round(value))}
                </td>
              ))}

              <td className="sticky bottom-0 z-20 h-10 bg-slate-200 px-3 border-t-2 border-t-slate-400 text-right font-mono">
                {fmtMoney(Math.round(footer.sum))}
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
  { key: 'entry', label: 'Factory Sheet', icon: FileText },
  { key: 'compare', label: 'Comparison', icon: Layers },
  { key: 'monthwise', label: 'Month Wise', icon: CalendarDays },
]

const SalaryExpenses = () => {
  const [store, setStore] = useState(loadStore)
  const [mainTab, setMainTab] = useState('entry')
  const [activeFactory, setActiveFactory] = useState(DEFAULT_FACTORY)
  const [year, setYear] = useState(DEFAULT_YEAR)
  const [showAdd, setShowAdd] = useState(false)

  // save every change (replace with an API call if needed)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    } catch (error) {
      console.error(error)
    }
  }, [store])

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
  }, [])

  const handleRemark = useCallback((key, text) => {
    setStore((previous) => ({
      ...previous,
      remarks: { ...previous.remarks, [key]: text },
    }))
  }, [])

  // returns an error text, or '' when the head was added
  const handleAddHead = (rawName) => {
    const name = normalizeName(rawName)

    if (!name) return 'Enter the expense name.'

    if (store.heads.some((head) => head.name.toLowerCase() === name.toLowerCase())) {
      return `"${name}" already exists.`
    }

    setStore((previous) => ({
      ...previous,
      heads: [...previous.heads, { id: `h${previous.nextId}`, name }],
      nextId: previous.nextId + 1,
    }))

    return ''
  }

  const handleRemoveHead = (id) => {
    setStore((previous) => {
      const cells = {}

      Object.entries(previous.cells).forEach(([key, value]) => {
        if (!key.endsWith(`|${id}`)) cells[key] = value
      })

      const remarks = {}

      Object.entries(previous.remarks).forEach(([key, value]) => {
        if (!key.endsWith(`|${id}`)) remarks[key] = value
      })

      return {
        ...previous,
        heads: previous.heads.filter((head) => head.id !== id),
        cells,
        remarks,
      }
    })
  }

  const handleModalSave = (updates, factoryKey, ym, remarkUpdates) => {
    handleCells(updates)
    remarkUpdates.forEach(([key, text]) => handleRemark(key, text))
    setActiveFactory(factoryKey)
    setYear(Number(ym.slice(0, 4)))
    setMainTab('entry')
    setShowAdd(false)
  }

  const confirmRemoveField = (field) => {
    const ok = window.confirm(
      `Delete "${field.label}" from all 4 factories?\nIts amounts in every month will be deleted too.`,
    )

    if (ok) handleRemoveHead(field.id)
  }

  const toField = (head) => ({
    id: head.id,
    label: head.name,
    removable: true,
  })

  const isSalaryHead = (head) =>
    SALARY_HEADS.some(
      (name) => name.toLowerCase() === head.name.toLowerCase(),
    )

  const modalSections = [
    {
      key: 'salary',
      title: 'Salary & Wages',
      fields: [
        { id: ROW_MANPOWER, label: 'Month Wise Manpower' },
        { id: ROW_OT_HOUR, label: 'Ot Hour' },
        ...store.heads.filter(isSalaryHead).map(toField),
      ],
    },
    {
      key: 'expenses',
      title: 'Expenses',
      fields: store.heads.filter((head) => !isSalaryHead(head)).map(toField),
    },
  ]

  const getModalSummary = (amountOf) => [
    {
      label: 'Total Salary & Expenses',
      value: store.heads.reduce((sum, head) => sum + amountOf(head.id), 0),
    },
  ]

  const handleReset = () => {
    const ok = window.confirm(
      'Reset all 4 factories to the sample data?\nEverything you typed will be lost.',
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
          <Banknote className="text-amber-600" size={24} />
          FACTORY SALARY & EXPENSES
        </h1>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowAdd(true)}
            className="flex items-center gap-1.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 px-4 py-2 rounded-lg"
          >
            <Plus size={15} />
            Add / Update
          </button>

          <button
            onClick={handleReset}
            className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-300 bg-white"
            title="Replace everything with the sample data"
          >
            <RotateCcw size={15} />
            Reset Sample Data
          </button>
        </div>
      </div>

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
          year={year}
          setYear={setYear}
        />
      )}

      {mainTab === 'compare' && <CompareView store={store} />}

      {mainTab === 'monthwise' && (
        <MonthWiseView store={store} year={year} setYear={setYear} />
      )}

      {showAdd && (
        <AddExpensesModal
          title="Add Salary & Expenses"
          sections={modalSections}
          getSummary={getModalSummary}
          onAddHead={handleAddHead}
          onRemoveHead={confirmRemoveField}
          cells={store.cells}
          remarks={store.remarks}
          initialFactory={activeFactory}
          initialMonth={`${year}-${DEFAULT_MONTH.slice(5)}`}
          onSave={handleModalSave}
          onClose={() => setShowAdd(false)}
        />
      )}
    </div>
  )
}

export default SalaryExpenses

// --------------------------------------------------
// SAMPLE DATA  (taken from Book1.xlsx, ALL FACT. DATA + APPAREL sheets)
// Only the salary related rows of the workbook are kept. You can delete BASE_HEADS / SEED and start empty: set BASE_HEADS = []
// and SEED = {}.
// --------------------------------------------------

const SEED_START = '2025-01'

// Salary heads (with Manpower and OT Hour these are the salary fields)
const SALARY_HEADS = [
  'Salary & Wages',
  'OT Amount',
  'Other wages (Earn leave, Final Settlement)',
  'Festival bonus',
  'Maternity Payment',
]

// Other expense particulars
const EXPENSE_PARTICULARS = [
  'Attendance Bonus',
  'Night Bill',
  'Eid Bonus',
  'Earn Leave',
  'Tiffin Bill + Ifter',
  'Transport Bill Worker',
  'Security Bill',
  'Diesel',
  'Gas Bill (CNG + LPG)',
  'Electric Bill',
  'Factory Rent',
  'License & Compliance Audit Cost',
  'Stationery, Repair & Maintenance',
  'Fooding Bill',
  'Entertainment',
  'Internet Bill',
  'Transport Bill Cover Van & Others',
  'Conveyance Bill',
  'Sewing M/C Bill',
  'Investment',
  'Vat & Tax',
  'Head Office Expenses',
]

const BASE_HEADS = [...SALARY_HEADS, ...EXPENSE_PARTICULARS]

// values per month, starting at SEED_START (Jan-25 ... Oct-26)
const SEED = {
  act: {
    "@MANPOWER": [1346,1415,1280,1310,1414,1373,1413,1353,1233,1362,1408,1399,1420,1385,1345,1364,1346,1395,1392,1439,1376,1356],
    "@OTHOUR": [167858,140828,54555,79637,166040,88259,49249,68993,81221,181794,183485,179211,189520,159330,132359,145554,142274,140605,201093,203574,155234,141540],
    "Salary & Wages": [18009627,19626012,21954849,22278047,19825926,19121831,22976648,22216866,18731498,20304983,20967041,21349295,21910302,22601510,20604060,21372061,22147546,21297597,20106605,20747249,21640106,20202171],
    "OT Amount": [11626199,9647066,4922970,6097069,11447894,6168953,3482410,1653592,5828077,13123619,13252353,13182959,13957153,11863877,9911560,10854310,10625069,10514188,15134420,15274744,11598603,10665452],
    "Other wages (Earn leave, Final Settlement)": [597944,16251,0,0,0,0,3291907,484442,894647,707149,524844,806162,561057,624658,49458,472385,110838,451256,3899453,952460,1089374,767227],
    "Festival bonus": [600000,600000,600000,600000,600000,600000,600000,900000,900000,900000,900000,900000,900000,900000,900000,900000,900000,900000,900000,1500000,1500000,1500000],
  },
  atl: {
    "@MANPOWER": [1586,1683,1578,1688,1682,1730,1756,1668,1695,1740,1782,1745,1752,1737,1716,1726,1727,1715,1710,1700,1704,1704],
    "@OTHOUR": [171288,189381,134064,126384,157163,113246,113351,40910,131135,213626,160507,142741,167132,118898,63957,94824,133823,185316,308195,190063,159915,141092],
    "Salary & Wages": [24630723,26943746,24959526,25376728,26133475,25939485,26491205,26311591,26622487,27081085,27622432,28344851,28473666,28967592,28726014,28522482,27576796,27079972,26858484,27543836,27935141,28140775],
    "OT Amount": [14388404,14132932,11075288,9796172,12291096,9205115,8874951,3120876,10410842,18527514,13128942,11674356,15752266,8652904,5365801,7593874,10701952,14836863,24935836,16410668,13314931,11829397],
    "Other wages (Earn leave, Final Settlement)": [643889,727605,319347,170363.11,554617,295124,2274974,1695466,2388547,2512583,1974487,1160364,1141561,1613173,691696,691696,1213906,1105420,133432,1317252,2096212,2365859],
    "Festival bonus": [900000,900000,1500000,1500000,2143851,1600000,1600000,1600000,1600000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000,1650000],
    "Maternity Payment": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,213025,36088],
  },
  mango: {
    "@MANPOWER": [801,792,784,776,770,869,858,827,807,811,822,818,816,834,767,793,744,804,775,789,754,740],
    "@OTHOUR": [44222,38563,31934,49582,54181,56337,45758,47061,59060,70391,61037,48530,66119,28496,24241,60621,71086,73502,102204,47902,26653,40768],
    "Salary & Wages": [11701028,11835427,12362389,12111023,12208961,12757472,12503204,12818379,12036066,11981880,12232077,12565211,12533679,14712514,12645629,12657642,12510710,12432603,12876507,12257021,12041097,12536133],
    "OT Amount": [3228347,2921702,2428848,3307981,4150324,4293437,3491744,3606216,4549406,5377105,4656990,3902344,5351241,2309328,1964960,4930233,5799999,6019180,8404589,3928858,2180857,3385476],
    "Other wages (Earn leave, Final Settlement)": [233052,233052,50789,52694,252189,26735,394468,173457,82651,625273,50759,4038,13356,75242,100226,78864,313478,567402,654172,483643,600701,614510],
    "Festival bonus": [600000,600000,1000000,1000000,1228860,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430,1114430],
  },
  sm: {
    "@MANPOWER": [768,787,778,783,761,752,774,761,766,764,772,758,759,748,746,783,769,781,782,750,775,777],
    "@OTHOUR": [103433,82273,57031,69224,73237,41284,67654,45548,63922,98985,104614,95636.13,98495,75929,50272,71647,75760,77854,131071,105785,64537,87754],
    "Salary & Wages": [14312421,14351107,12250408,13959470,12126413,11978815,11854397,11724343,11521335,11784186,11955748,12525481,12438030,13212114,12736922,13026283,12984494,12654800,13564253,13520233,12864874,12921095],
    "OT Amount": [6381582,5139378,4842158,4228823,6362863,3575162,5604839,3343648,5260472,8456623,9077670,8209741,8592690,6241635,4695555,5863663.55,6191368,6384972,10781278,8707348,5341491,7013128],
    "Other wages (Earn leave, Final Settlement)": [127246,138439,51002,13770,224704,0,390272,167657,104302,149390,181265,748072,149130,339600,158145,109125,177216,356214,593761,674163,519477,840690],
    "Festival bonus": [600000,600000,1000000,1000000,1790280.42,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000,1000000],
  },
}