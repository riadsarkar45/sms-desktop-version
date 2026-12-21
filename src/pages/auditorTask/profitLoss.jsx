import React, {
  memo,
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
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  FileText,
  FilterX,
  Layers,
  Loader2,
  Pencil,
  Percent,
  Save,
  Scale,
  Tag,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'


import useAxiosPrivate from '../../hooks/UseAxiosPrivate'

// Export libraries are loaded only when the user clicks PDF / Excel.
// Install once:  npm install exceljs jspdf jspdf-autotable

// --------------------------------------------------
// HOW THIS SCREEN WORKS
//
//   1. DATA ENTRY      one sheet per factory (particulars x months).
//                      Income is typed in the table.
//                      Salary & Expenses are updated with the
//                      "Add Salary & Expenses" button (modal, particulars
//                      name wise, with remarks).
//   2. COMPARISON      particulars wise comparison of the 4 factories
//                      for a month, a year or a custom period.
//   3. MONTH WISE      month by month summary (income, expenditure,
//                      profit & loss) or one item for the 4 factories.
//
// Total Income, Total Expenditure and Profit & Loss are calculated
// automatically. Data is loaded from GET /api/profit-loss. Edited fields
// are kept separately until Submit is clicked, then only those fields are
// sent with PUT /api/profit-loss.
// --------------------------------------------------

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

const FACTORY_KEYS = FACTORIES.map((factory) => factory.key)

const DEFAULT_FACTORY = 'sm'
const DEFAULT_YEAR = 2026
const DEFAULT_MONTH = '2026-11'
const YEAR_OPTIONS = Array.from({ length: 9 }, (_, i) => 2022 + i)

const EMPTY_STORE = { cells: {}, remarks: {} }
const API_URL = '/api/profit-loss'

// Particulars, in the same order as the Profit And Loss Account.
// To add a new head, add one line here. Never change an existing key.
const INCOME_HEADS = [
  { key: 'inc_sewing', label: 'Income From Sewing' },
  { key: 'inc_printing', label: 'Income From Printing' },
  { key: 'inc_jhute', label: 'Income From Jhute Sale' },
  { key: 'inc_other', label: 'Other Income' },
]

const EXPENSE_HEADS = [
  { key: 'salary_garments', label: 'Salary & Wages Garments' },
  { key: 'salary_printing', label: 'Salary & Wages Printing' },
  { key: 'ot_amount', label: 'OT Amount' },
  { key: 'other_wages', label: 'Other wages (Earn leave, Final Settlement)' },
  { key: 'maternity', label: 'Maternity Payment' },
  { key: 'attendance_bonus', label: 'Attendance Bonus' },
  { key: 'night_bill', label: 'Night Bill' },
  { key: 'festival_bonus', label: 'Eid Bonus' },
  { key: 'earn_leave', label: 'Earn Leave' },
  { key: 'tiffin', label: 'Tiffin Bill + Ifter' },
  { key: 'worker_transport', label: 'Transport Bill Worker' },
  { key: 'security', label: 'Security Bill' },
  { key: 'diesel', label: 'Diesel' },
  { key: 'gas_bill', label: 'Gas Bill (CNG + LPG)' },
  { key: 'electricity', label: 'Electric Bill' },
  { key: 'floor_rent', label: 'Factory Rent' },
  { key: 'license_audit', label: 'License & Compliance Audit Cost' },
  { key: 'stationery_repair', label: 'Stationery, Repair & Maintenance' },
  { key: 'fooding', label: 'Fooding Bill' },
  { key: 'entertainment', label: 'Entertainment' },
  { key: 'internet', label: 'Internet Bill' },
  { key: 'cover_van', label: 'Transport Bill Cover Van & Others' },
  { key: 'conveyance', label: 'Conveyance Bill' },
  { key: 'machine_rent', label: 'Sewing M/C Bill' },
  { key: 'investment', label: 'Investment' },
  { key: 'vat_tax', label: 'Vat & Tax' },
  { key: 'head_office', label: 'Head Office Expenses' },
  { key: 'sewing_cont', label: 'Sewing Cont Bill' },
]

const HEADS = [...INCOME_HEADS, ...EXPENSE_HEADS]

// entry row number of each head (used by arrow keys and paste)
const HEAD_INDEX = Object.fromEntries(HEADS.map((head, i) => [head.key, i]))

// --------------------------------------------------
// "ADD SALARY & EXPENSES" MODAL FIELDS
//   INFO_FIELDS   = numbers only for information (not added to any total)
//   SALARY_FIELDS = amounts shown under SALARY & WAGES
//   EXPENSE_FIELDS = every other expense head, shown under EXPENSES
// --------------------------------------------------

const INFO_FIELDS = [
  { key: 'manpower', label: 'Month Wise Manpower' },
  { key: 'ot_hour', label: 'Ot Hour' },
]

const SALARY_FIELDS = [
  { key: 'salary_garments', label: 'Salary & Wages' },
  { key: 'salary_printing', label: 'Salary & Wages Printing' },
  { key: 'ot_amount', label: 'OT Amount' },
  { key: 'other_wages', label: 'Other wages (Earn leave, Final Settlement)' },
  { key: 'festival_bonus', label: 'Festival bonus' },
  { key: 'maternity', label: 'Maternity Payment' },
]

const SALARY_KEYS = SALARY_FIELDS.map((field) => field.key)

const EXPENSE_FIELDS = EXPENSE_HEADS.filter(
  (head) => !SALARY_KEYS.includes(head.key),
)

const AMOUNT_FIELDS = [...SALARY_FIELDS, ...EXPENSE_FIELDS]

// order used by Enter / Arrow keys inside the modal
const FIELD_ORDER = [...INFO_FIELDS, ...AMOUNT_FIELDS]

const FIELD_INDEX = Object.fromEntries(
  FIELD_ORDER.map((field, i) => [field.key, i]),
)

// Layout of the account, used by every table and export.
//   type = section | item | total | result
const LINES = [
  { type: 'section', key: 'S_INCOME', label: 'INCOME' },
  ...INCOME_HEADS.map((head) => ({ ...head, type: 'item' })),
  { type: 'total', key: 'INCOME', label: 'Total Income' },
  { type: 'section', key: 'S_EXPENSE', label: 'EXPENDITURE' },
  ...EXPENSE_HEADS.map((head) => ({ ...head, type: 'item' })),
  { type: 'total', key: 'EXPENSE', label: 'Total Expenditure' },
  { type: 'result', key: 'PL', label: 'Profit & Loss' },
]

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

const COMPARE_TITLE = 'PROFIT AND LOSS ACCOUNT - ALL FACTORIES'

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

// negative amounts are shown in brackets: (19,262,499)
const fmtMoney = (value) => {
  const n = num(value)
  const text = Math.abs(n).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })

  return n < 0 ? `(${text})` : text
}

const fmtBlank = (value) => (num(value) ? fmtMoney(value) : '')

const fmtPct = (part, whole) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : ''

const pad = (n) => String(n).padStart(2, '0')

const fileSafe = (text) =>
  text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// a month is always the text "YYYY-MM"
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

const cellKey = (factoryKey, ym, headKey) => `${factoryKey}|${ym}|${headKey}`

// "1,234" -> 1234 | "(500)" -> -500 | "" or "-" -> null | invalid -> undefined
const parseAmount = (text) => {
  let clean = String(text ?? '').replace(/[,\s]/g, '')

  if (clean === '' || clean === '-') return null

  if (/^\(.*\)$/.test(clean)) clean = `-${clean.slice(1, -1)}`

  const value = Number(clean)

  return Number.isFinite(value) ? value : undefined
}

// --------------------------------------------------
// STORE (all factories, all months)
//   cells   = { 'factory|YYYY-MM|head': amount }
//   remarks = { 'factory|YYYY-MM|head': text }
//   edits have the same shape and hold changed fields only
// --------------------------------------------------

// apply pending edits on top of the saved data (null / '' removes the value)
const applyEdits = (saved, edits) => {
  const next = { cells: { ...saved.cells }, remarks: { ...saved.remarks } }

  ;['cells', 'remarks'].forEach((group) => {
    Object.entries(edits[group]).forEach(([key, value]) => {
      if (value === null || value === '') delete next[group][key]
      else next[group][key] = value
    })
  })

  return next
}

// only edited fields, one row per factory + month + particular
const buildPayload = (edits) => {
  const rows = {}

  const add = (key, field, value) => {
    const [factory, month, particular] = key.split('|')

    rows[key] = rows[key] || { factory, month, particular }
    rows[key][field] = value
  }

  Object.entries(edits.cells).forEach(([key, value]) =>
    add(key, 'amount', value),
  )
  Object.entries(edits.remarks).forEach(([key, value]) =>
    add(key, 'remarks', value),
  )

  return Object.values(rows)
}

// --------------------------------------------------
// CALCULATIONS (used by every screen)
// --------------------------------------------------

// Totals of one or more factories for a list of months.
const calculate = (cells, factoryKeys, months) => {
  const calc = { byHead: {}, income: 0, expense: 0, profit: 0 }

  const sumHead = (headKey) => {
    let sum = 0

    factoryKeys.forEach((factoryKey) => {
      months.forEach((ym) => {
        sum += num(cells[cellKey(factoryKey, ym, headKey)])
      })
    })

    calc.byHead[headKey] = sum

    return sum
  }

  INCOME_HEADS.forEach((head) => {
    calc.income += sumHead(head.key)
  })

  EXPENSE_HEADS.forEach((head) => {
    calc.expense += sumHead(head.key)
  })

  calc.profit = calc.income - calc.expense

  return calc
}

// key = 'INCOME' | 'EXPENSE' | 'PL' | head key
const valueOf = (calc, key) => {
  if (key === 'INCOME') return calc.income
  if (key === 'EXPENSE') return calc.expense
  if (key === 'PL') return calc.profit

  return calc.byHead[key] || 0
}

const hasAmount = (calc) => calc.income !== 0 || calc.expense !== 0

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

  sheet.views = [{ state: 'frozen', ySplit: header.number }]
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

      if (column.fmt === 'money') cell.numFmt = '#,##0;[Red](#,##0)'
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
    if (column.fmt === 'pct') return `${(value * 100).toFixed(1)}%`
    if (column.fmt === 'money') return fmtMoney(value)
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
  fontSize = 8,
}) => {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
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
      const raw = item.cells[data.column.index]

      if (item.bold) data.cell.styles.fontStyle = 'bold'
      if (item.shade) data.cell.styles.fillColor = [241, 245, 249]
      if (typeof raw === 'number' && raw < 0) {
        data.cell.styles.textColor = [220, 38, 38]
      }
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

            <p
              className={`text-lg font-bold leading-tight truncate ${
                num(card.value) < 0 ? 'text-red-600' : 'text-slate-800'
              }`}
            >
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

const ToggleGroup = ({ options, value, onChange }) => (
  <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0">
    {options.map((item) => (
      <button
        key={item.key}
        onClick={() => onChange(item.key)}
        className={`text-sm font-semibold px-4 py-2 ${
          value === item.key
            ? 'bg-amber-600 text-white'
            : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
        }`}
      >
        {item.label}
      </button>
    ))}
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

const inputClass =
  'text-sm border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400'

const thClass =
  'sticky top-0 z-20 bg-slate-100 text-slate-900 font-bold px-2 py-2.5 border-b-2 border-b-slate-400 border-r border-r-slate-300 text-center text-[11px] uppercase'

const tdClass = 'px-3 py-1.5 border-b border-r border-slate-200'

const footClass =
  'sticky bottom-0 z-20 h-10 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 font-mono text-right'

const tableStyle = (minWidth) => ({
  tableLayout: 'fixed',
  width: '100%',
  minWidth,
  borderCollapse: 'separate',
  borderSpacing: 0,
})

const amountColor = (value) => (value < 0 ? 'text-red-600' : 'text-slate-900')

// One editable amount cell of the factory sheet (used for Income).
//   shows the formatted number; while typing it shows the raw text.
//   Enter / Arrow keys move up and down. Edited cells are highlighted.
const NumCell = memo(({ id, value, row, col, label, edited, onCommit }) => {
  const [draft, setDraft] = useState(null)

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
      aria-label={label}
      data-r={row}
      data-c={col}
      value={draft !== null ? draft : fmtBlank(value)}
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
        if (event.key === 'Enter') {
          event.preventDefault()
          move(event.shiftKey ? -1 : 1)
        } else if (event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        }
      }}
      className={`w-full h-full text-right font-mono text-[12px] text-slate-800 px-2 py-1.5 outline-none focus:bg-amber-50 focus:ring-1 focus:ring-inset focus:ring-amber-400 ${
        edited ? 'bg-amber-100' : 'bg-transparent'
      }`}
    />
  )
})

// --------------------------------------------------
// ADD SALARY & EXPENSES MODAL (particulars name wise)
//   choose factory + month, type the amount (and remarks) of every
//   particular, then Save. Empty = cleared. Trash icon clears one field.
// --------------------------------------------------

const modalLabelClass = 'text-[11px] font-bold text-slate-600'

const modalInputClass =
  'w-full rounded-lg border border-blue-200 bg-white px-3 py-2 text-right font-mono text-[13px] text-slate-800 placeholder:text-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100'

const modalRemarkClass =
  'mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-blue-300 focus:outline-none'

const ExpenseModal = ({
  initialFactory,
  initialMonth,
  cells,
  remarks,
  onSave,
  onSaveRemarks,
  onClose,
}) => {
  const readDrafts = (factoryKey, ym) => {
    const values = {}
    const notes = {}

    FIELD_ORDER.forEach((field) => {
      const value = cells[cellKey(factoryKey, ym, field.key)]

      values[field.key] = value ? String(value) : ''
    })

    AMOUNT_FIELDS.forEach((field) => {
      notes[field.key] = remarks[cellKey(factoryKey, ym, field.key)] || ''
    })

    return { values, notes }
  }

  const [factoryKey, setFactoryKey] = useState(initialFactory)
  const [ym, setYm] = useState(initialMonth)
  const [drafts, setDrafts] = useState(() =>
    readDrafts(initialFactory, initialMonth),
  )

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const total = AMOUNT_FIELDS.reduce((sum, field) => {
    const value = parseAmount(drafts.values[field.key])

    return sum + (value ? value : 0)
  }, 0)

  const dirty =
    JSON.stringify(drafts) !== JSON.stringify(readDrafts(factoryKey, ym))

  const changeFactory = (nextKey) => {
    setFactoryKey(nextKey)
    setDrafts(readDrafts(nextKey, ym))
  }

  const changeMonth = (nextYm) => {
    if (!nextYm) return

    setYm(nextYm)
    setDrafts(readDrafts(factoryKey, nextYm))
  }

  const setValue = (key, text) =>
    setDrafts((previous) => ({
      ...previous,
      values: { ...previous.values, [key]: text },
    }))

  const setNote = (key, text) =>
    setDrafts((previous) => ({
      ...previous,
      notes: { ...previous.notes, [key]: text },
    }))

  const clearField = (key) => {
    setValue(key, '')
    setNote(key, '')
  }

  const focusNext = (key, step) => {
    const next = document.querySelector(
      `input[data-exp="${FIELD_INDEX[key] + step}"]`,
    )

    if (next) next.focus()
  }

  const handleSave = () => {
    onSave(
      FIELD_ORDER.map((field) => [
        cellKey(factoryKey, ym, field.key),
        drafts.values[field.key],
      ]),
    )

    onSaveRemarks(
      AMOUNT_FIELDS.map((field) => [
        cellKey(factoryKey, ym, field.key),
        drafts.notes[field.key],
      ]),
    )

    onClose()
  }

  const renderField = (field, isAmount) => (
    <div key={field.key} className="flex min-w-0 flex-col">
      <div className="flex h-5 items-center justify-between gap-1">
        <span className={`${modalLabelClass} truncate`} title={field.label}>
          {field.label}
        </span>

        {isAmount && (
          <button
            onClick={() => clearField(field.key)}
            className="shrink-0 text-slate-300 hover:text-red-500"
            aria-label={`Clear ${field.label}`}
            title="Clear"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>

      <input
        type="text"
        inputMode="decimal"
        placeholder="0"
        data-exp={FIELD_INDEX[field.key]}
        value={drafts.values[field.key]}
        onFocus={(event) => event.target.select()}
        onChange={(event) =>
          setValue(field.key, event.target.value.replace(/[^0-9.,-]/g, ''))
        }
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === 'ArrowDown') {
            event.preventDefault()
            focusNext(field.key, 1)
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            focusNext(field.key, -1)
          }
        }}
        className={modalInputClass}
      />

      {isAmount && (
        <input
          type="text"
          placeholder="Remarks"
          value={drafts.notes[field.key]}
          onChange={(event) => setNote(field.key, event.target.value)}
          className={modalRemarkClass}
        />
      )}
    </div>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Salary & Expenses"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">
            Add Salary &amp; Expenses
          </h2>

          <button
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-500"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 px-4 py-3 sm:grid-cols-2 sm:gap-4">
          <label className="flex flex-col gap-1">
            <span className={modalLabelClass}>Factory</span>

            <select
              value={factoryKey}
              onChange={(event) => changeFactory(event.target.value)}
              aria-label="Factory"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-100"
            >
              {FACTORIES.map((factory) => (
                <option key={factory.key} value={factory.key}>
                  {factory.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className={modalLabelClass}>Month</span>

            <input
              type="month"
              value={ym}
              onChange={(event) => changeMonth(event.target.value)}
              aria-label="Month"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-4 pt-3">
          <div className="mb-2 bg-yellow-200 px-2 py-1 text-[11px] font-bold uppercase text-slate-900">
            Salary &amp; Wages
          </div>

          <div className="mb-4 grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
            {INFO_FIELDS.map((field) => renderField(field, false))}
            {SALARY_FIELDS.map((field) => renderField(field, true))}
          </div>

          <div className="mb-2 bg-yellow-200 px-2 py-1 text-[11px] font-bold uppercase text-slate-900">
            Expenses
          </div>

          <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-3">
            {EXPENSE_FIELDS.map((field) => renderField(field, true))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
          <p className="text-sm text-slate-700">
            Total Salary &amp; Expenses:{' '}
            <span className="font-mono font-bold text-slate-900">
              {fmtMoney(total)}
            </span>
          </p>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>

            <button
              onClick={handleSave}
              disabled={!dirty}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-amber-600"
            >
              <Save size={15} />
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// --------------------------------------------------
// 1. FACTORY DATA ENTRY SHEET (particulars x months)
// --------------------------------------------------

const LABEL_WIDTH = 220
const MONTH_WIDTH = 100
const TOTAL_WIDTH = 120

const EntryView = ({
  factory,
  factoryTabs,
  store,
  edits,
  year,
  setYear,
  onCells,
  onRemarks,
}) => {
  const { cells } = store
  const remarks = store.remarks || {}
  const factoryKey = factory.key

  const { exporting, error: exportError, run } = useExporter()

  const [expenseOpen, setExpenseOpen] = useState(false)

  const months = useMemo(() => yearMonths(year), [year])

  const monthCalcs = useMemo(
    () => months.map((ym) => calculate(cells, [factoryKey], [ym])),
    [cells, factoryKey, months],
  )

  const yearCalc = useMemo(
    () => calculate(cells, [factoryKey], months),
    [cells, factoryKey, months],
  )

  const topExpense = EXPENSE_HEADS.reduce(
    (best, head) =>
      yearCalc.byHead[head.key] > best.amount
        ? { name: head.label, amount: yearCalc.byHead[head.key] }
        : best,
    { name: '', amount: 0 },
  )

  const cards = [
    {
      key: 'income',
      label: `Total Income ${year}`,
      icon: TrendingUp,
      color: 'emerald',
      value: yearCalc.income,
    },
    {
      key: 'expense',
      label: `Total Expenditure ${year}`,
      icon: TrendingDown,
      color: 'red',
      value: yearCalc.expense,
    },
    {
      key: 'profit',
      label: yearCalc.profit < 0 ? 'Net Loss' : 'Net Profit',
      icon: Scale,
      color: 'blue',
      value: yearCalc.profit,
    },
    {
      key: 'margin',
      label: 'Profit Margin',
      icon: Percent,
      color: 'purple',
      text: fmtPct(yearCalc.profit, yearCalc.income) || '-',
    },
    {
      key: 'top',
      label: 'Highest Expense',
      icon: Tag,
      color: 'amber',
      text: topExpense.name || '-',
      sub: topExpense.name ? fmtMoney(topExpense.amount) : null,
    },
  ]

  // paste a block copied from Excel (income rows only; expenses use the modal)
  const handlePaste = (event) => {
    const el = event.target

    if (el.dataset.r === undefined) return

    const text = event.clipboardData.getData('text')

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
          const head = INCOME_HEADS[row0 + i]
          const ym = months[col0 + j]

          if (head && ym) {
            updates.push([cellKey(factoryKey, ym, head.key), part])
          }
        }),
      )

    el.blur()
    onCells(updates)
  }

  const exportTable = () => ({
    company: factory.company,
    address: factory.address,
    title: `PROFIT AND LOSS ACCOUNT - ${year}`,
    subtitle: '',
    sheetName: 'Profit And Loss',
    landscape: true,
    fontSize: 6.5,
    fileName: `${fileSafe(factory.name)}_Profit_Loss_${year}`,
    columns: [
      { header: 'PARTICULARS', width: 30, pdfWidth: 42 },
      ...months.map((ym) => ({
        header: monthLabel(ym),
        width: 13,
        fmt: 'money',
      })),
      { header: 'TOTAL', width: 16, fmt: 'money', pdfWidth: 20 },
    ],
    rows: LINES.map((line) => {
      if (line.type === 'section') {
        return {
          cells: [line.label, ...Array(13).fill(null)],
          bold: true,
        }
      }

      return {
        cells: [
          line.label,
          ...monthCalcs.map((calc) => valueOf(calc, line.key) || null),
          valueOf(yearCalc, line.key) || null,
        ],
        bold: line.type !== 'item',
        shade: line.type !== 'item',
      }
    }),
  })

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      <FilterBar>
        <YearPicker value={year} onChange={setYear} />

        <ClearFilterButton
          onClick={() => setYear(DEFAULT_YEAR)}
          disabled={year === DEFAULT_YEAR}
        />

        <button
          onClick={() => setExpenseOpen(true)}
          className="flex items-center gap-1.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 px-3 py-2 rounded-lg shrink-0"
        >
          <Pencil size={15} />
          Add Salary &amp; Expenses
        </button>

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={!hasAmount(yearCalc)}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </FilterBar>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`${factory.company} - PROFIT AND LOSS ACCOUNT`}
        period={String(year)}
      />

      <FitTableBox>
        <table
          onPaste={handlePaste}
          className="text-[12px]"
          style={tableStyle(LABEL_WIDTH + 12 * MONTH_WIDTH + TOTAL_WIDTH)}
        >
          <colgroup>
            <col style={{ width: LABEL_WIDTH }} />
            {months.map((ym) => (
              <col key={ym} style={{ width: MONTH_WIDTH }} />
            ))}
            <col style={{ width: TOTAL_WIDTH }} />
          </colgroup>

          <thead>
            <tr>
              <th style={{ left: 0 }} className={`${thClass} z-30`}>
                Particulars
              </th>
              {months.map((ym) => (
                <th key={ym} className={thClass}>
                  {monthLabel(ym)}
                </th>
              ))}
              <th className={`${thClass} border-r-0`}>Total</th>
            </tr>
          </thead>

          <tbody>
            {LINES.filter((line) => line.type !== 'result').map((line) => {
              if (line.type === 'section') {
                return (
                  <tr key={line.key}>
                    <td
                      style={{ left: 0 }}
                      className="sticky z-10 bg-yellow-200 border-b border-r border-slate-300 px-3 py-1.5 font-bold text-slate-900"
                    >
                      {line.label}
                    </td>
                    <td
                      colSpan={13}
                      className="bg-yellow-200 border-b border-slate-300"
                    />
                  </tr>
                )
              }

              const isTotal = line.type === 'total'
              const isIncomeItem =
                !isTotal && HEAD_INDEX[line.key] < INCOME_HEADS.length

              return (
                <tr key={line.key} className="hover:bg-amber-50/40">
                  <td
                    style={{ left: 0 }}
                    className={`sticky z-10 border-b border-r border-slate-300 px-3 py-1.5 ${
                      isTotal
                        ? 'bg-slate-100 font-bold text-slate-900'
                        : 'bg-white font-semibold text-slate-700'
                    }`}
                  >
                    {line.label}
                  </td>

                  {months.map((ym, colIndex) => {
                    const id = cellKey(factoryKey, ym, line.key)
                    const edited = id in edits.cells || id in edits.remarks

                    if (isTotal) {
                      return (
                        <td
                          key={ym}
                          className="bg-slate-100 border-b border-r border-slate-300 px-2 py-1.5 text-right font-mono font-bold text-slate-900"
                        >
                          {fmtBlank(valueOf(monthCalcs[colIndex], line.key))}
                        </td>
                      )
                    }

                    if (isIncomeItem) {
                      return (
                        <td
                          key={ym}
                          className="p-0 border-b border-r border-slate-200"
                        >
                          <NumCell
                            id={id}
                            value={cells[id]}
                            row={HEAD_INDEX[line.key]}
                            col={colIndex}
                            label={`${line.label} ${monthLabel(ym)}`}
                            edited={edited}
                            onCommit={onCells}
                          />
                        </td>
                      )
                    }

                    return (
                      <td
                        key={ym}
                        title={remarks[id] || undefined}
                        className={`border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono text-[12px] text-slate-800 ${
                          edited ? 'bg-amber-100' : ''
                        }`}
                      >
                        {fmtBlank(cells[id])}
                      </td>
                    )
                  })}

                  <td
                    className={`border-b border-slate-300 px-2 text-right font-mono font-bold text-slate-800 ${
                      isTotal ? 'bg-slate-200' : 'bg-slate-50'
                    }`}
                  >
                    {fmtBlank(valueOf(yearCalc, line.key))}
                  </td>
                </tr>
              )
            })}
          </tbody>

          <tfoot>
            <tr className="font-bold">
              <td
                style={{ left: 0 }}
                className="sticky bottom-0 z-30 h-10 bg-amber-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-slate-900"
              >
                Profit &amp; Loss
              </td>

              {monthCalcs.map((calc, index) => (
                <td
                  key={months[index]}
                  className={`${footClass} bg-amber-50 ${amountColor(calc.profit)}`}
                >
                  {fmtBlank(calc.profit)}
                </td>
              ))}

              <td
                className={`${footClass} bg-amber-100 border-r-0 ${amountColor(yearCalc.profit)}`}
              >
                {fmtMoney(yearCalc.profit)}
              </td>
            </tr>
          </tfoot>
        </table>
      </FitTableBox>

      <p className="mt-1 text-[11px] text-slate-400 text-right">
        Tip: Income is typed in the table (Enter / Arrow keys move up and down,
        you can paste a block copied from Excel). Salary &amp; Expenses are
        updated with the Add Salary &amp; Expenses button. Click Submit to save
        your changes.
      </p>

      {expenseOpen && (
        <ExpenseModal
          initialFactory={factoryKey}
          initialMonth={months.includes(DEFAULT_MONTH) ? DEFAULT_MONTH : months[0]}
          cells={cells}
          remarks={remarks}
          onSave={onCells}
          onSaveRemarks={onRemarks}
          onClose={() => setExpenseOpen(false)}
        />
      )}
    </>
  )
}

// --------------------------------------------------
// 2. PARTICULARS WISE COMPARISON (4 factories side by side)
// --------------------------------------------------

const CompareView = ({ store }) => {
  const { cells } = store

  const [mode, setMode] = useState('year') // month | year | custom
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
    mode !== 'year' ||
    yearSel !== DEFAULT_YEAR ||
    search !== '' || hideEmpty

  const clearFilters = () => {
    setMode('year')
    setMonth(DEFAULT_MONTH)
    setYearSel(DEFAULT_YEAR)
    setFrom(`${DEFAULT_YEAR}-01`)
    setTo(DEFAULT_MONTH)
    setSearch('')
    setHideEmpty(false)
  }

  const { calcs, combined } = useMemo(() => {
    const months = rangeInvalid ? [] : monthsBetween(range.from, range.to)

    return {
      calcs: FACTORY_KEYS.map((key) => calculate(cells, [key], months)),
      combined: calculate(cells, FACTORY_KEYS, months),
    }
  }, [cells, range, rangeInvalid])

  // search / hide empty only remove item rows; totals always stay complete
  const lines = useMemo(() => {
    const query = search.trim().toLowerCase()
    let sl = 0

    return LINES.filter((line) => {
      if (line.type !== 'item') return true
      if (query && !line.label.toLowerCase().includes(query)) return false

      return !hideEmpty || calcs.some((calc) => calc.byHead[line.key] !== 0)
    }).map((line) => {
      if (line.type !== 'item') return line

      sl += 1

      return { ...line, sl }
    })
  }, [calcs, search, hideEmpty])

  const best = FACTORIES.reduce(
    (top, factory, index) =>
      hasAmount(calcs[index]) && (!top || calcs[index].profit > top.profit)
        ? { name: factory.short, profit: calcs[index].profit }
        : top,
    null,
  )

  const cards = [
    {
      key: 'income',
      label: 'Combined Income',
      icon: TrendingUp,
      color: 'emerald',
      value: combined.income,
    },
    {
      key: 'expense',
      label: 'Combined Expenditure',
      icon: TrendingDown,
      color: 'red',
      value: combined.expense,
    },
    {
      key: 'profit',
      label: combined.profit < 0 ? 'Combined Loss' : 'Combined Profit',
      icon: Scale,
      color: 'blue',
      value: combined.profit,
    },
    {
      key: 'best',
      label: 'Best Result Factory',
      icon: Building2,
      color: 'purple',
      text: best ? best.name : '-',
      sub: best ? fmtMoney(best.profit) : null,
    },
  ]

  const exportTable = () => ({
    ...GROUP,
    title: COMPARE_TITLE,
    subtitle: `Period: ${period}${search.trim() ? `  |  Search: ${search.trim()}` : ''}`,
    sheetName: 'Comparison',
    fileName: `Profit_Loss_Comparison_${range.from}_to_${range.to}`,
    columns: [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { header: 'PARTICULARS', width: 30, pdfWidth: 48 },
      ...FACTORIES.map((factory) => ({
        header: factory.short,
        width: 16,
        fmt: 'money',
        pdfWidth: 25,
      })),
      { header: 'TOTAL', width: 17, fmt: 'money', pdfWidth: 25 },
      { header: '% OF INCOME', width: 13, fmt: 'pct' },
    ],
    rows: lines.map((line) => {
      if (line.type === 'section') {
        return {
          cells: ['', line.label, ...Array(6).fill(null)],
          bold: true,
        }
      }

      const total = valueOf(combined, line.key)

      return {
        cells: [
          line.sl || '',
          line.label,
          ...calcs.map((calc) => valueOf(calc, line.key) || null),
          total || null,
          combined.income > 0 && total ? total / combined.income : null,
        ],
        bold: line.type !== 'item',
        shade: line.type !== 'item',
      }
    }),
  })

  return (
    <>
      <SummaryCards cards={cards} />

      <FilterBar>
        <ToggleGroup
          value={mode}
          onChange={setMode}
          options={[
            { key: 'month', label: 'Month' },
            { key: 'year', label: 'Year' },
            { key: 'custom', label: 'Custom' },
          ]}
        />

        {mode === 'month' && (
          <input
            type="month"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            className={inputClass}
          />
        )}

        {mode === 'year' && <YearPicker value={yearSel} onChange={setYearSel} />}

        {mode === 'custom' && (
          <>
            <input
              type="month"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className={inputClass}
            />
            <span className="text-sm text-slate-400">to</span>
            <input
              type="month"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className={inputClass}
            />
          </>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search particulars..."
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
          disabled={rangeInvalid || !hasAmount(combined)}
          onExcel={() => run('excel', () => exportExcel(exportTable()))}
          onPdf={() => run('pdf', () => exportPdf(exportTable()))}
        />
      </FilterBar>

      <ErrorBar
        message={
          rangeInvalid
            ? 'Select a valid period. "From" must be before or equal to "To".'
            : exportError
        }
      />

      {!rangeInvalid && !hasAmount(combined) && (
        <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          No data for {period}. Choose another month or year.
        </p>
      )}

      <ReportHeader title={COMPARE_TITLE} period={period} />

      <FitTableBox>
        <table className="text-[12px]" style={tableStyle(980)}>
          <colgroup>
            <col style={{ width: '5%' }} />
            <col style={{ width: '23%' }} />
            {FACTORIES.map((factory) => (
              <col key={factory.key} style={{ width: '12%' }} />
            ))}
            <col style={{ width: '14%' }} />
            <col style={{ width: '10%' }} />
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
              <th className={`${thClass} border-r-0`}>% Of Income</th>
            </tr>
          </thead>

          <tbody>
            {lines
              .filter((line) => line.type !== 'result')
              .map((line) => {
                if (line.type === 'section') {
                  return (
                    <tr key={line.key}>
                      <td
                        colSpan={8}
                        className="bg-yellow-200 border-b border-slate-300 px-3 py-1.5 font-bold text-slate-900"
                      >
                        {line.label}
                      </td>
                    </tr>
                  )
                }

                const isTotal = line.type === 'total'
                const total = valueOf(combined, line.key)

                return (
                  <tr
                    key={line.key}
                    className={
                      isTotal
                        ? 'bg-slate-100 font-bold'
                        : 'hover:bg-amber-50/50'
                    }
                  >
                    <td className={`${tdClass} text-center text-slate-500`}>
                      {line.sl}
                    </td>
                    <td className={`${tdClass} font-semibold text-slate-700`}>
                      {line.label}
                    </td>

                    {calcs.map((calc, index) => (
                      <td
                        key={FACTORIES[index].key}
                        className={`${tdClass} text-right font-mono text-slate-800`}
                      >
                        {fmtBlank(valueOf(calc, line.key))}
                      </td>
                    ))}

                    <td
                      className={`${tdClass} text-right font-mono font-semibold text-slate-900`}
                    >
                      {fmtBlank(total)}
                    </td>

                    <td className="px-3 py-1.5 border-b border-slate-200 text-right font-mono text-slate-500">
                      {total ? fmtPct(total, combined.income) : ''}
                    </td>
                  </tr>
                )
              })}
          </tbody>

          <tfoot>
            <tr className="font-bold">
              <td
                colSpan={2}
                className="sticky bottom-0 z-20 h-10 bg-amber-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-slate-900"
              >
                Profit &amp; Loss
              </td>

              {calcs.map((calc, index) => (
                <td
                  key={FACTORIES[index].key}
                  className={`${footClass} bg-amber-50 ${amountColor(calc.profit)}`}
                >
                  {fmtMoney(calc.profit)}
                </td>
              ))}

              <td
                className={`${footClass} bg-amber-100 ${amountColor(combined.profit)}`}
              >
                {fmtMoney(combined.profit)}
              </td>

              <td
                className={`${footClass} bg-amber-50 border-r-0 ${amountColor(combined.profit)}`}
              >
                {combined.income > 0
                  ? fmtPct(combined.profit, combined.income)
                  : ''}
              </td>
            </tr>
          </tfoot>
        </table>
      </FitTableBox>
    </>
  )
}

// --------------------------------------------------
// 3. MONTH WISE
//   item = 'SUMMARY' | 'PL' | 'INCOME' | 'EXPENSE' | head key
// --------------------------------------------------

const MonthWiseView = ({ store, year, setYear }) => {
  const { cells } = store

  const [item, setItem] = useState('SUMMARY')
  const [scope, setScope] = useState('all') // used by the summary only

  const { exporting, error: exportError, run } = useExporter()

  const isSummary = item === 'SUMMARY'
  const months = useMemo(() => yearMonths(year), [year])

  const scopeFactory = FACTORIES.find((factory) => factory.key === scope)

  const itemLabel = isSummary
    ? `SUMMARY - ${scopeFactory ? scopeFactory.short : 'ALL FACTORIES'}`
    : LINES.find((line) => line.key === item).label.toUpperCase()

  const title = `MONTH WISE PROFIT AND LOSS - ${itemLabel}`

  // columns and rows depend on the selected report
  const report = useMemo(() => {
    const keys = scope === 'all' ? FACTORY_KEYS : [scope]

    const valuesFor = (period) => {
      if (isSummary) {
        const calc = calculate(cells, keys, period)

        return [calc.income, calc.expense, calc.profit]
      }

      const values = FACTORY_KEYS.map((key) =>
        valueOf(calculate(cells, [key], period), item),
      )

      return [...values, values.reduce((a, b) => a + b, 0)]
    }

    return {
      headers: isSummary
        ? ['Total Income', 'Total Expenditure', 'Profit & Loss']
        : [...FACTORIES.map((factory) => factory.short), 'Total'],
      rows: months.map((ym) => ({ ym, values: valuesFor([ym]) })),
      footer: valuesFor(months),
    }
  }, [cells, months, item, scope, isSummary])

  const yearByFactory = useMemo(
    () => FACTORY_KEYS.map((key) => calculate(cells, [key], months)),
    [cells, months],
  )

  const hasData = report.rows.some((row) =>
    row.values.some((value) => value !== 0),
  )

  const cards = FACTORIES.map((factory, index) => ({
    key: factory.key,
    label: `${factory.short} Profit & Loss`,
    icon: Building2,
    color: ['blue', 'emerald', 'amber', 'purple'][index],
    value: yearByFactory[index].profit,
  }))

  const exportTable = () => ({
    ...GROUP,
    title,
    subtitle: `Year: ${year}`,
    sheetName: 'Month Wise',
    landscape: true,
    fileName: `${fileSafe(title)}_${year}`,
    columns: [
      { header: 'MONTH', width: 14 },
      ...report.headers.map((header) => ({
        header: header.toUpperCase(),
        width: 20,
        fmt: 'money',
      })),
    ],
    rows: [
      ...report.rows.map((row) => ({
        cells: [monthLabel(row.ym), ...row.values.map((value) => value || null)],
      })),
      { cells: ['TOTAL', ...report.footer], bold: true, shade: true },
    ],
  })

  return (
    <>
      <SummaryCards cards={cards} />

      <FilterBar>
        <YearPicker value={year} onChange={setYear} />

        <select
          value={item}
          onChange={(event) => setItem(event.target.value)}
          aria-label="Report"
          className={`${inputClass} min-w-[240px]`}
        >
          <option value="SUMMARY">SUMMARY (Income / Expenditure / P&amp;L)</option>

          <optgroup label="Factory comparison">
            <option value="PL">Profit &amp; Loss</option>
            <option value="INCOME">Total Income</option>
            <option value="EXPENSE">Total Expenditure</option>
          </optgroup>

          <optgroup label="Income wise">
            {INCOME_HEADS.map((head) => (
              <option key={head.key} value={head.key}>
                {head.label}
              </option>
            ))}
          </optgroup>

          <optgroup label="Expenditure wise">
            {EXPENSE_HEADS.map((head) => (
              <option key={head.key} value={head.key}>
                {head.label}
              </option>
            ))}
          </optgroup>
        </select>

        {isSummary && (
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            aria-label="Factory"
            className={inputClass}
          >
            <option value="all">All Factories</option>
            {FACTORIES.map((factory) => (
              <option key={factory.key} value={factory.key}>
                {factory.name}
              </option>
            ))}
          </select>
        )}

        <ClearFilterButton
          onClick={() => {
            setYear(DEFAULT_YEAR)
            setItem('SUMMARY')
            setScope('all')
          }}
          disabled={
            year === DEFAULT_YEAR && item === 'SUMMARY' && scope === 'all'
          }
        />

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={!hasData}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </FilterBar>

      <ErrorBar message={exportError} />

      <ReportHeader title={title} period={String(year)} />

      <FitTableBox>
        <table className="text-[12px]" style={tableStyle(700)}>
          <thead>
            <tr>
              <th className={thClass}>Month</th>
              {report.headers.map((header) => (
                <th key={header} className={thClass}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {report.rows.map((row) => (
              <tr key={row.ym} className="hover:bg-amber-50/50">
                <td
                  className={`${tdClass} text-center font-semibold text-blue-700`}
                >
                  {monthLabel(row.ym)}
                </td>

                {row.values.map((value, index) => (
                  <td
                    key={report.headers[index]}
                    className={`${tdClass} text-right font-mono ${amountColor(value)}`}
                  >
                    {fmtBlank(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="font-bold">
              <td className="sticky bottom-0 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center text-slate-900">
                TOTAL
              </td>

              {report.footer.map((value, index) => (
                <td
                  key={report.headers[index]}
                  className={`${footClass} bg-slate-100 ${amountColor(value)}`}
                >
                  {fmtMoney(value)}
                </td>
              ))}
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
  { key: 'compare', label: 'Particulars Comparison', icon: Layers },
  { key: 'monthwise', label: 'Month Wise', icon: CalendarDays },
]

const ProfitLoss = () => {
  const axiosPrivate = useAxiosPrivate()

  const [saved, setSaved] = useState(EMPTY_STORE) // data from the database
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [message, setMessage] = useState('')
  const [edits, setEdits] = useState(EMPTY_STORE) // changed fields only
  const [mainTab, setMainTab] = useState('entry')
  const [activeFactory, setActiveFactory] = useState(DEFAULT_FACTORY)
  const [year, setYear] = useState(DEFAULT_YEAR)

  // what the screens show = saved data + pending edits
  const store = useMemo(() => applyEdits(saved, edits), [saved, edits])
  const payload = useMemo(() => buildPayload(edits), [edits])
  const dirty = payload.length > 0

  // load saved data (again when "Try again" is clicked)
  useEffect(() => {
    const controller = new AbortController()

    const load = async () => {
      setLoading(true)
      setLoadError('')

      try {
        const { data } = await axiosPrivate.get(API_URL, {
          signal: controller.signal,
        })

        setSaved({ cells: data.cells || {}, remarks: data.remarks || {} })
        setLoading(false)
      } catch (error) {
        if (controller.signal.aborted) return

        console.error(error)
        setLoadError(
          error.response?.data?.message || 'Could not load the data.',
        )
        setLoading(false)
      }
    }

    load()

    return () => controller.abort()
  }, [axiosPrivate, reloadCount])

  // hide the success message after a few seconds
  useEffect(() => {
    if (!message) return undefined

    const timer = setTimeout(() => setMessage(''), 3000)

    return () => clearTimeout(timer)
  }, [message])

  // warn before leaving with unsubmitted changes
  useEffect(() => {
    if (!dirty) return undefined

    const warn = (event) => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', warn)

    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // updates = [[cellKey, text], ...]  (empty text clears the cell)
  const handleCells = useCallback(
    (updates) => {
      setEdits((previous) => {
        const cells = { ...previous.cells }

        updates.forEach(([key, text]) => {
          const value = parseAmount(text)

          if (value === undefined) return

          // same as the saved value = not an edit
          if (num(value) === num(saved.cells[key])) delete cells[key]
          else cells[key] = value
        })

        return { ...previous, cells }
      })
    },
    [saved],
  )

  // updates = [[cellKey, text], ...]  (empty text clears the remark)
  const handleRemarks = useCallback(
    (updates) => {
      setEdits((previous) => {
        const remarks = { ...previous.remarks }

        updates.forEach(([key, text]) => {
          const clean = String(text ?? '').trim()

          if (clean === (saved.remarks[key] || '')) delete remarks[key]
          else remarks[key] = clean
        })

        return { ...previous, remarks }
      })
    },
    [saved],
  )

  const handleSubmit = async () => {
    setSaving(true)
    setSaveError('')
    setMessage('')
    console.log('Profit & Loss payload:', payload)

    try {
      await axiosPrivate.put(API_URL, { changes: payload })

      setSaved(store)
      setEdits(EMPTY_STORE)
      setMessage('Changes saved.')
    } catch (error) {
      // edits are kept, so the user can submit again
      console.error(error)
      setSaveError(
        error.response?.data?.message || 'Save failed. Please try again.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleDiscard = () => {
    setEdits(EMPTY_STORE)
    setSaveError('')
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
      <h1 className="mb-2 text-lg md:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
        <Scale className="text-amber-600" size={24} />
        FACTORY PROFIT AND LOSS
      </h1>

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

      <ErrorBar message={saveError} />

      {loading && (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 size={18} className="animate-spin" />
          Loading...
        </div>
      )}

      {!loading && loadError && (
        <div className="py-10 text-center">
          <p className="mb-3 text-sm text-red-700">{loadError}</p>
          <button
            onClick={() => setReloadCount((count) => count + 1)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !loadError && mainTab === 'entry' && (
        <EntryView
          key={factory.key}
          factory={factory}
          factoryTabs={factoryTabs}
          store={store}
          edits={edits}
          year={year}
          setYear={setYear}
          onCells={handleCells}
          onRemarks={handleRemarks}
        />
      )}

      {!loading && !loadError && mainTab === 'compare' && (
        <CompareView store={store} />
      )}

      {!loading && !loadError && mainTab === 'monthwise' && (
        <MonthWiseView store={store} year={year} setYear={setYear} />
      )}

      {/* blocks editing while the request is running */}
      {saving && <div className="fixed inset-0 z-30 cursor-wait" />}

      {message && !dirty && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-40 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-2xl"
        >
          {message}
        </div>
      )}

      {/* visible only when something is edited */}
      {dirty && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xl">
          <span className="text-sm text-slate-700">
            {payload.length} edited field{payload.length > 1 ? 's' : ''}
          </span>

          <button
            onClick={handleDiscard}
            disabled={saving}
            className="disabled:opacity-50 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Discard
          </button>

          <button
            onClick={handleSubmit}
            disabled={saving}
            className="disabled:opacity-50 flex items-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Save size={15} />
            )}
            {saving ? 'Saving...' : 'Submit'}
          </button>
        </div>
      )}
    </div>
  )
}

export default ProfitLoss