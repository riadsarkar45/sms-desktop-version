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
  RefreshCw,
  Search,
  Tag,
  Users,
  X,
  AlertCircle,
} from 'lucide-react'
import AddExpensesModal from '../../components/modals/AddExpensesModal'
import useAxiosPrivate from '../../hooks/UseAxiosPrivate'
import MonthWiseView from './MonthWiseView'
import CompareView from './CompareView'

// --------------------------------------------------
// API
// --------------------------------------------------

const GET_PATH = '/api/get-monthly-expenses'
const SAVE_PATH = '/api/save-monthly-expenses'
const DELETE_HEAD_PATH = '/api/delete-monthly-expense-head'

const getErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error?.message || fallback

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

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

const NOW = new Date()
const DEFAULT_YEAR = NOW.getFullYear()
const DEFAULT_MONTH = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}`
const YEAR_OPTIONS = Array.from({ length: 9 }, (_, i) => 2022 + i)

// two special rows of every factory sheet (not part of Total Cost)
const ROW_MANPOWER = '@MANPOWER'
const ROW_OT_HOUR = '@OTHOUR'

// used for "Average OT amount per hour"
const OT_AMOUNT_NAME = 'OT Amount'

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

// built-in heads: the ids never change (h1, h2, ...), so saved data keeps matching
const BASE_HEADS = [...SALARY_HEADS, ...EXPENSE_PARTICULARS].map(
  (name, index) => ({ id: `h${index + 1}`, name }),
)

const BASE_IDS = new Set(BASE_HEADS.map((head) => head.id))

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

// a month is always the text "YYYY-MM"
const ymAdd = (ym, count) => {
  const [year, month] = ym.split('-').map(Number)
  const date = new Date(year, month - 1 + count, 1)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

const yearMonths = (year) => MONTHS.map((_, i) => `${year}-${pad(i + 1)}`)

const monthLabel = (ym) =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1]}-${ym.slice(2, 4)}`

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

// built-in heads first, then heads that came from the server / were added
const mergeHeads = (current, extra) => {
  const heads = [...current]
  const ids = new Set(heads.map((head) => head.id))

  extra.forEach((head) => {
    if (!ids.has(head.id)) {
      heads.push({ id: head.id, name: head.name })
      ids.add(head.id)
    }
  })

  return heads
}

// --------------------------------------------------
// CALCULATIONS (used by every screen)
// --------------------------------------------------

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
// 1. FACTORY SHEET (view only)
// --------------------------------------------------

const SL_WIDTH = 44
const NAME_WIDTH = 250

const EntryView = ({ factory, factoryTabs, store, year, setYear }) => {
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
                <td
                  colSpan={months.length + 4}
                  className="text-center text-slate-400 py-8"
                >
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
// MAIN COMPONENT
// --------------------------------------------------

const MAIN_TABS = [
  { key: 'entry', label: 'Factory Sheet', icon: FileText },
  { key: 'compare', label: 'Comparison', icon: Layers },
  { key: 'monthwise', label: 'Month Wise', icon: CalendarDays },
]

const SalaryExpenses = () => {
  const axiosPrivate = useAxiosPrivate()
  const axiosRef = useRef(axiosPrivate)

  useEffect(() => {
    axiosRef.current = axiosPrivate
  }, [axiosPrivate])

  const [store, setStore] = useState({ heads: BASE_HEADS, cells: {}, remarks: {} })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const [mainTab, setMainTab] = useState('entry')
  const [activeFactory, setActiveFactory] = useState(DEFAULT_FACTORY)
  const [year, setYear] = useState(DEFAULT_YEAR)
  const [showAdd, setShowAdd] = useState(false)

  // ----- load everything (all factories, all months) -----

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    try {
      const { data } = await axiosRef.current.get(GET_PATH)

      setStore((previous) => ({
        heads: mergeHeads(previous.heads, data?.heads || []),
        cells: data?.cells || {},
        remarks: data?.remarks || {},
      }))
    } catch (error) {
      console.error(error)
      setLoadError(getErrorMessage(error, 'Failed to load salary & expenses.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // ----- heads -----

  // returns an error text, or '' when the head was added
  const handleAddHead = (rawName) => {
    const name = normalizeName(rawName)

    if (!name) return 'Enter the expense name.'

    if (store.heads.some((head) => head.name.toLowerCase() === name.toLowerCase())) {
      return `"${name}" already exists.`
    }

    const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`

    setStore((previous) => ({
      ...previous,
      heads: [...previous.heads, { id, name }],
    }))

    return ''
  }

  const confirmRemoveField = async (field) => {
    const ok = window.confirm(
      `Delete "${field.label}" from all 4 factories?\nIts amounts in every month will be deleted too.`,
    )

    if (!ok) return

    try {
      await axiosRef.current.post(DELETE_HEAD_PATH, { headId: field.id })
    } catch (error) {
      window.alert(getErrorMessage(error, 'Failed to delete this head.'))
      return
    }

    setStore((previous) => {
      const cells = {}
      const remarks = {}

      Object.entries(previous.cells).forEach(([key, value]) => {
        if (!key.endsWith(`|${field.id}`)) cells[key] = value
      })

      Object.entries(previous.remarks).forEach(([key, value]) => {
        if (!key.endsWith(`|${field.id}`)) remarks[key] = value
      })

      return {
        heads: previous.heads.filter((head) => head.id !== field.id),
        cells,
        remarks,
      }
    })
  }

  // ----- save (called by the modal, throws on error) -----

  const handleModalSave = async (payload) => {
    try {
      await axiosRef.current.post(SAVE_PATH, payload)
    } catch (error) {
      throw new Error(getErrorMessage(error, 'Failed to save.'))
    }

    await loadData()

    setActiveFactory(payload.factory)
    setYear(Number(payload.month.slice(0, 4)))
    setMainTab('entry')
    setShowAdd(false)
  }

  // ----- modal -----

  const toField = (head) => ({
    id: head.id,
    label: head.name,
    removable: !BASE_IDS.has(head.id), // only heads you added yourself
    remarkable: true,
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
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-300 bg-white disabled:opacity-60"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>

          <button
            onClick={() => setShowAdd(true)}
            disabled={loading}
            className="flex items-center gap-1.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 px-4 py-2 rounded-lg disabled:opacity-60"
          >
            <Plus size={15} />
            Add / Update
          </button>
        </div>
      </div>

      <ErrorBar message={loadError} />

      {loading && (
        <div className="mb-2 flex items-center gap-2 text-sm text-slate-500">
          <Loader2 size={15} className="animate-spin" />
          Loading data...
        </div>
      )}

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

      {mainTab === 'compare' && (
        <CompareView
          store={store}
          thClass={thClass}
          fmtBlank={fmtBlank}
          round2={round2}
          FitTableBox={FitTableBox}
          COMPARE_TITLE={COMPARE_TITLE}
          GROUP={GROUP}
          ReportHeader={ReportHeader}
          ErrorBar={ErrorBar}
          SummaryCards={SummaryCards}
          ExportButtons={ExportButtons}
          ClearFilterButton={ClearFilterButton}
          YearPicker={YearPicker}
          dateInputClass={dateInputClass}
          Tag={Tag}
          Landmark={Landmark}
          fmtMoney={fmtMoney}
          calcFactory={calcFactory}
          combineCalcs={combineCalcs}
          FACTORIES={FACTORIES}
          findHeadId={findHeadId}
          ymAdd={ymAdd}
          monthLabel={monthLabel}
          OT_AMOUNT_NAME={OT_AMOUNT_NAME}
          useExporter={useExporter}
          exportExcel={exportExcel}
          exportPdf={exportPdf}
          DEFAULT_MONTH={DEFAULT_MONTH}
          DEFAULT_YEAR={DEFAULT_YEAR}
        />
      )}

      {mainTab === 'monthwise' && (
        <MonthWiseView
          store={store}
          year={year}
          setYear={setYear}
          thClass={thClass}
          fmtBlank={fmtBlank}
          round2={round2}
          FitTableBox={FitTableBox}
          GROUP={GROUP}
          MONTHWISE_TITLE={MONTHWISE_TITLE}
          ReportHeader={ReportHeader}
          ErrorBar={ErrorBar}
          SummaryCards={SummaryCards}
          ExportButtons={ExportButtons}
          ClearFilterButton={ClearFilterButton}
          YearPicker={YearPicker}
          dateInputClass={dateInputClass}
          fmtMoney={fmtMoney}
          calcFactory={calcFactory}
          FACTORIES={FACTORIES}
          findHeadId={findHeadId}
          monthLabel={monthLabel}
          OT_AMOUNT_NAME={OT_AMOUNT_NAME}
          useExporter={useExporter}
          exportExcel={exportExcel}
          exportPdf={exportPdf}
          fileSafe={fileSafe}
          DEFAULT_YEAR={DEFAULT_YEAR}
          yearMonths={yearMonths}
          ROW_MANPOWER={ROW_MANPOWER}
          ROW_OT_HOUR={ROW_OT_HOUR}
          num={num}
          cellKey={cellKey}
        />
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
          factories={FACTORIES}
          initialFactory={activeFactory}
          initialMonth={`${year}-${DEFAULT_MONTH.slice(5)}`}
          onSave={handleModalSave}
          onClose={() => setShowAdd(false)}
          parseAmount={parseAmount}
          cellKey={cellKey}
        />
      )}
    </div>
  )
}

export default SalaryExpenses