import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { GiSewingMachine } from 'react-icons/gi'

import {
  AlertCircle,
  Banknote,
  BookOpen,
  Building2,
  CalendarCheck,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Eraser,
  FileDown,
  FileSpreadsheet,
  FilterX,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Save,
  Trash2,
  Undo2,
  Users,
  Wallet,
  X,
} from 'lucide-react'

// Install once:
//   npm install react-icons exceljs jspdf jspdf-autotable
// (exceljs / jspdf are loaded only when the user clicks Excel / PDF)

// --------------------------------------------------
// HOW THIS SCREEN WORKS  (RENTAL MACHINE CONTROL LEDGER)
//
//   1. MACHINE REGISTER   every rented machine: factory, supplier, machine
//                         number, type, rent rate, received / returned date.
//   2. DAILY USAGE        month wise, machine number wise sheet with a
//                         TICK for every active day (like an Excel
//                         attendance sheet). Active days x rate = rent.
//   3. SUPPLIER BILLING   supplier wise billing summary for a month or a
//                         year: rent, extra charge, deduction, payment and
//                         closing balance. "Detail" shows machine wise bill.
//   4. SUPPLIER LEDGER    running ledger of one supplier: monthly rental
//                         bills (auto from the ticks), payments, extra
//                         charges, deductions and the balance.
//
//   Billing rule
//     Per Month rate : rate / days of the month x active days (pro rata)
//     Per Day rate   : rate x active days
//   A day is billed only when it is ticked. Ticks can only be put between
//   the received date and the returned date of the machine.
//
// The data is kept in localStorage (this browser). To use an API, replace
// loadStore() and the save effect in the main component.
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

// printed on top of the files when "All Factories" is selected
const GROUP = {
  company: 'APPAREL TODAY LTD.',
  address: 'GOHAILBARI, MACHINEPAR, ASHULIA, SAVAR, DHAKA',
}

const FACTORY_KEYS = FACTORIES.map((factory) => factory.key)

const FACTORY_MAP = Object.fromEntries(
  FACTORIES.map((factory) => [factory.key, factory]),
)

const DEFAULT_FACTORY = 'sm'

const STORAGE_KEY = 'rental-machine-ledger-v1'

const MACHINE_TYPES = [
  'Single Needle Lockstitch',
  'Overlock 4 Thread',
  'Overlock 5 Thread',
  'Flat Lock',
  'Bartack',
  'Button Hole',
  'Button Attach',
  'Kansai Special',
  'Feed Of The Arm',
  'Cutting Machine',
  'Iron Table',
  'Other',
]

const RATE_TYPES = [
  { key: 'month', label: 'Per Month', short: 'mo' },
  { key: 'day', label: 'Per Day', short: 'day' },
]

// side: cr = more payable to the supplier, dr = less payable
const ENTRY_TYPES = [
  { key: 'opening', label: 'Opening Balance', side: 'cr' },
  { key: 'charge', label: 'Extra Charge (repair, transport)', side: 'cr' },
  { key: 'payment', label: 'Payment', side: 'dr' },
  { key: 'deduction', label: 'Deduction / Discount', side: 'dr' },
]

const ENTRY_MAP = Object.fromEntries(
  ENTRY_TYPES.map((type) => [type.key, type]),
)

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

const WEEKDAY = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const FRIDAY = 5

const CARD_COLORS = {
  blue: 'bg-blue-100 text-blue-600',
  emerald: 'bg-emerald-100 text-emerald-600',
  red: 'bg-red-100 text-red-600',
  teal: 'bg-teal-100 text-teal-600',
  amber: 'bg-amber-100 text-amber-600',
  purple: 'bg-purple-100 text-purple-600',
}

const MAIN_TABS = [
  { key: 'register', label: 'Machine Register', icon: Layers },
  { key: 'usage', label: 'Daily Usage (Tick Sheet)', icon: CalendarCheck },
  { key: 'billing', label: 'Supplier Billing Summary', icon: Receipt },
  { key: 'ledger', label: 'Supplier Ledger', icon: BookOpen },
]

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

// negative amounts are shown in brackets: (19,262)
const fmtMoney = (value) => {
  const n = num(value)
  const text = Math.abs(n).toLocaleString('en-US', {
    maximumFractionDigits: 2,
  })

  return n < 0 ? `(${text})` : text
}

const fmtBlank = (value) => (num(value) ? fmtMoney(value) : '')

const pad = (n) => String(n).padStart(2, '0')

const uid = (prefix) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const fileSafe = (text) =>
  text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

const todayISO = () => {
  const date = new Date()

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// "2026-11-05" -> "05/11/2026"
const fmtDate = (iso) => {
  if (!iso) return ''

  const [year, month, day] = iso.split('-')

  return `${day}/${month}/${year}`
}

// a month is always the text "YYYY-MM"
const ymAdd = (ym, count) => {
  const [year, month] = ym.split('-').map(Number)
  const date = new Date(year, month - 1 + count, 1)

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

const yearMonths = (year) => MONTHS.map((_, i) => `${year}-${pad(i + 1)}`)

const monthLabel = (ym) =>
  `${MONTHS[Number(ym.slice(5, 7)) - 1]}-${ym.slice(2, 4)}`

const daysInMonth = (ym) => {
  const [year, month] = ym.split('-').map(Number)

  return new Date(year, month, 0).getDate()
}

const dayISO = (ym, day) => `${ym}-${pad(day)}`

const lastDay = (ym) => dayISO(ym, daysInMonth(ym))

const weekdayOf = (ym, day) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, day).getDay()

const NOW_MONTH = todayISO().slice(0, 7)
const DEFAULT_YEAR = Number(NOW_MONTH.slice(0, 4))
const YEAR_OPTIONS = Array.from({ length: 9 }, (_, i) => DEFAULT_YEAR - 4 + i)

// "1,234" -> 1234 | "" -> 0
const parseAmount = (text) => {
  const value = Number(String(text ?? '').replace(/[,\s]/g, ''))

  return Number.isFinite(value) ? value : 0
}

// --------------------------------------------------
// MACHINE / BILLING RULES
// --------------------------------------------------

// is the machine at the factory on this date?
const inPeriod = (machine, iso) =>
  iso >= machine.receiveDate && (!machine.returnDate || iso <= machine.returnDate)

// does the rental period touch this month?
const overlaps = (machine, ym) =>
  machine.receiveDate <= lastDay(ym) &&
  (!machine.returnDate || machine.returnDate >= dayISO(ym, 1))

// every day between received and returned date (never after "limit")
const autoDays = (machine, ym, limit = todayISO()) => {
  const list = []

  for (let day = 1; day <= daysInMonth(ym); day += 1) {
    const iso = dayISO(ym, day)

    if (inPeriod(machine, iso) && iso <= limit) list.push(day)
  }

  return list
}

const markKey = (machineId, ym) => `${machineId}|${ym}`

// rent of one machine for one month
const machineBill = (machine, ym, count) => {
  const rate = num(machine.rate)

  const raw =
    machine.rateType === 'day'
      ? rate * count
      : (rate / daysInMonth(ym)) * count

  return Math.round(raw)
}

const rateText = (machine) =>
  `${fmtMoney(machine.rate)}/${machine.rateType === 'day' ? 'day' : 'mo'}`

// Every money movement of one supplier (bills + typed entries), by date.
//   cr = payable to the supplier goes up, dr = goes down
const buildMovements = (store, supplierId, factoryKeys) => {
  const byId = Object.fromEntries(
    store.machines
      .filter(
        (machine) =>
          machine.supplierId === supplierId &&
          factoryKeys.includes(machine.factory),
      )
      .map((machine) => [machine.id, machine]),
  )

  const bills = {}

  Object.entries(store.marks).forEach(([key, days]) => {
    const [machineId, ym] = key.split('|')
    const machine = byId[machineId]

    if (!machine || !days.length) return

    const bill = bills[ym] || (bills[ym] = { cr: 0, days: 0, ids: new Set() })

    bill.cr += machineBill(machine, ym, days.length)
    bill.days += days.length
    bill.ids.add(machineId)
  })

  const rows = Object.entries(bills).map(([ym, bill]) => ({
    id: `bill-${ym}`,
    kind: 'bill',
    date: lastDay(ym),
    ym,
    ref: '',
    factory: '',
    text: `Rental bill ${monthLabel(ym)} - ${bill.ids.size} machine(s), ${bill.days} active day(s)`,
    cr: bill.cr,
    dr: 0,
    days: bill.days,
  }))

  store.entries
    .filter(
      (entry) =>
        entry.supplierId === supplierId && factoryKeys.includes(entry.factory),
    )
    .forEach((entry) => {
      const type = ENTRY_MAP[entry.type] || ENTRY_MAP.payment

      rows.push({
        id: entry.id,
        kind: entry.type,
        entry,
        date: entry.date,
        ym: entry.date.slice(0, 7),
        ref: entry.ref || '',
        factory: entry.factory,
        text: `${type.label.split(' (')[0]}${entry.remarks ? ` - ${entry.remarks}` : ''}`,
        cr: type.side === 'cr' ? num(entry.amount) : 0,
        dr: type.side === 'dr' ? num(entry.amount) : 0,
        days: 0,
      })
    })

  const order = { opening: 0, bill: 1, charge: 2, deduction: 3, payment: 4 }

  return rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || (order[a.kind] ?? 9) - (order[b.kind] ?? 9),
  )
}

// totals of the movements between two months
const statementOf = (movements, fromYm, toYm) => {
  const out = {
    prev: 0,
    rent: 0,
    days: 0,
    charge: 0,
    deduction: 0,
    payment: 0,
    net: 0,
    closing: 0,
  }

  movements.forEach((row) => {
    if (row.ym < fromYm) {
      out.prev += row.cr - row.dr
    } else if (row.ym <= toYm) {
      if (row.kind === 'bill') {
        out.rent += row.cr
        out.days += row.days
      } else if (row.kind === 'charge' || row.kind === 'opening') {
        out.charge += row.cr
      } else if (row.kind === 'deduction') {
        out.deduction += row.dr
      } else {
        out.payment += row.dr
      }
    }
  })

  out.net = out.rent + out.charge - out.deduction
  out.closing = out.prev + out.net - out.payment

  return out
}

// machine wise days and rent of one supplier for a list of months
const machineRows = (store, supplierId, factoryKeys, months) => {
  const wanted = new Set(months)
  const byId = Object.fromEntries(
    store.machines.map((machine) => [machine.id, machine]),
  )

  const out = {}

  Object.entries(store.marks).forEach(([key, days]) => {
    const [machineId, ym] = key.split('|')
    const machine = byId[machineId]

    if (
      !machine ||
      !days.length ||
      !wanted.has(ym) ||
      machine.supplierId !== supplierId ||
      !factoryKeys.includes(machine.factory)
    ) {
      return
    }

    const row = out[machineId] || (out[machineId] = { machine, days: 0, amount: 0 })

    row.days += days.length
    row.amount += machineBill(machine, ym, days.length)
  })

  return Object.values(out).sort((a, b) =>
    a.machine.machineNo.localeCompare(b.machine.machineNo, undefined, {
      numeric: true,
    }),
  )
}

// --------------------------------------------------
// STORE + SAMPLE DATA
//   suppliers = [{ id, name, phone, address }]
//   machines  = [{ id, factory, supplierId, machineNo, type, model, rate,
//                  rateType, receiveDate, returnDate, note }]
//   marks     = { 'machineId|YYYY-MM': [day numbers that are ticked] }
//   entries   = [{ id, factory, supplierId, date, type, amount, ref, remarks }]
// --------------------------------------------------

const buildSeed = () => {
  const suppliers = [
    { id: 's1', name: 'Rahim Machinery Rental', phone: '01711-000111', address: 'Ashulia, Savar' },
    { id: 's2', name: 'Alam Sewing Solutions', phone: '01819-000222', address: 'Zirabo, Savar' },
    { id: 's3', name: 'Delta Machine Services', phone: '01911-000333', address: 'Konabari, Gazipur' },
  ]

  const machine = (id, factory, supplierId, machineNo, type, model, rate, rateType, receiveDate, returnDate = '') => ({
    id, factory, supplierId, machineNo, type, model, rate, rateType, receiveDate, returnDate, note: '',
  })

  const machines = [
    machine('m1', 'sm', 's1', 'SN-101', 'Single Needle Lockstitch', 'Juki DDL-8700', 3500, 'month', '2026-10-05'),
    machine('m2', 'sm', 's1', 'SN-102', 'Single Needle Lockstitch', 'Juki DDL-8700', 3500, 'month', '2026-10-05'),
    machine('m3', 'sm', 's2', 'OL-201', 'Overlock 4 Thread', 'Siruba 747', 3800, 'month', '2026-11-03'),
    machine('m4', 'atl', 's1', 'SN-301', 'Single Needle Lockstitch', 'Brother S-7200', 3500, 'month', '2026-09-20'),
    machine('m5', 'atl', 's3', 'FL-401', 'Flat Lock', 'Kansai Special', 120, 'day', '2026-11-10', '2026-12-05'),
    machine('m6', 'atl', 's2', 'BH-402', 'Button Hole', 'Juki LBH-1790', 5000, 'month', '2026-10-12', '2026-11-28'),
    machine('m7', 'mango', 's2', 'OL-502', 'Overlock 5 Thread', 'Siruba 757', 3800, 'month', '2026-11-15'),
    machine('m8', 'mango', 's3', 'BT-503', 'Bartack', 'Juki LK-1900', 4500, 'month', '2026-10-01'),
    machine('m9', 'act', 's3', 'SN-601', 'Single Needle Lockstitch', 'Juki DDL-8100', 3300, 'month', '2026-11-01'),
    machine('m10', 'act', 's2', 'OL-602', 'Overlock 4 Thread', 'Siruba 747', 3800, 'month', '2026-12-02'),
  ]

  // sample ticks: every day at the factory, with a few idle days
  const marks = {}

  machines.forEach((item, index) => {
    ;['2026-10', '2026-11', '2026-12'].forEach((ym) => {
      const days = autoDays(item, ym).filter((day) => (day + index) % 13 !== 0)

      if (days.length) marks[markKey(item.id, ym)] = days
    })
  })

  const entries = [
    { id: 'e1', factory: 'sm', supplierId: 's1', date: '2026-11-20', type: 'payment', amount: 8000, ref: 'CHQ-1021', remarks: 'October rent' },
    { id: 'e2', factory: 'mango', supplierId: 's3', date: '2026-11-18', type: 'charge', amount: 1500, ref: 'VCH-77', remarks: 'Bartack needle bar repair' },
    { id: 'e3', factory: 'atl', supplierId: 's2', date: '2026-11-25', type: 'payment', amount: 5000, ref: 'CHQ-1034', remarks: 'Part payment' },
    { id: 'e4', factory: 'act', supplierId: 's3', date: '2026-12-01', type: 'deduction', amount: 400, ref: '', remarks: 'Machine down 2 days' },
  ]

  return { suppliers, machines, marks, entries }
}

const loadStore = () => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)

    if (raw) {
      const saved = JSON.parse(raw)

      if (saved && Array.isArray(saved.machines) && Array.isArray(saved.suppliers)) {
        return {
          suppliers: saved.suppliers,
          machines: saved.machines,
          marks: saved.marks || {},
          entries: saved.entries || [],
        }
      }
    }
  } catch (error) {
    console.error(error)
  }

  return buildSeed()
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
// SMALL UI PARTS (same design as the other screens)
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
                card.value !== undefined && num(card.value) < 0
                  ? 'text-red-600'
                  : 'text-slate-800'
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

const ActionButton = ({ onClick, icon: Icon, children, tone = 'amber', disabled }) => {
  const tones = {
    amber: 'bg-amber-600 hover:bg-amber-700 text-white border-transparent',
    white: 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300',
    red: 'bg-white hover:bg-red-50 text-red-600 border-red-200',
  }

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-lg border shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${tones[tone]}`}
    >
      <Icon size={15} />
      {children}
    </button>
  )
}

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

const MonthPicker = ({ value, onChange }) => (
  <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0 bg-slate-50">
    <button
      onClick={() => onChange(ymAdd(value, -1))}
      className="px-2 py-2 text-slate-600 hover:bg-slate-200"
      aria-label="Previous month"
    >
      <ChevronLeft size={16} />
    </button>

    <input
      type="month"
      value={value}
      onChange={(event) => event.target.value && onChange(event.target.value)}
      aria-label="Month"
      className="text-sm font-semibold bg-transparent text-slate-800 px-2 py-2 focus:outline-none"
    />

    <button
      onClick={() => onChange(ymAdd(value, 1))}
      className="px-2 py-2 text-slate-600 hover:bg-slate-200"
      aria-label="Next month"
    >
      <ChevronRight size={16} />
    </button>
  </div>
)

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

const SearchBox = ({ value, onChange, placeholder }) => (
  <div className="relative flex-1 min-w-[180px]">
    <input
      type="text"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className={`${inputClass} w-full pr-9`}
    />

    {value && (
      <button
        onClick={() => onChange('')}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 p-1 rounded-full"
        aria-label="Clear search"
      >
        <X size={16} />
      </button>
    )}
  </div>
)

const inputClass =
  'text-sm border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400'

const thClass =
  'sticky top-0 z-20 bg-slate-100 text-slate-900 font-bold px-2 py-2.5 border-b-2 border-b-slate-400 border-r border-r-slate-300 text-center text-[11px] uppercase'

const tdClass = 'px-3 py-1.5 border-b border-r border-slate-200'

const footClass =
  'sticky bottom-0 z-20 h-10 px-3 bg-slate-100 border-t-2 border-t-slate-400 border-r border-r-slate-300 font-bold'

const tableStyle = (minWidth) => ({
  tableLayout: 'fixed',
  width: '100%',
  minWidth,
  borderCollapse: 'separate',
  borderSpacing: 0,
})

const amountColor = (value) => (value < 0 ? 'text-red-600' : 'text-slate-900')

const EmptyRow = ({ colSpan, text }) => (
  <tr>
    <td colSpan={colSpan} className="px-3 py-12 text-center text-sm text-slate-400">
      {text}
    </td>
  </tr>
)

// --------------------------------------------------
// MODALS
// --------------------------------------------------

const labelClass = 'text-[11px] font-bold text-slate-600'

const fieldClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-400'

const Field = ({ label, children, className = '' }) => (
  <label className={`flex min-w-0 flex-col gap-1 ${className}`}>
    <span className={labelClass}>{label}</span>
    {children}
  </label>
)

const Modal = ({ title, subtitle, onClose, footer, children, size = 'max-w-2xl' }) => {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKey)

    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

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
        aria-label={title}
        className={`flex max-h-[90vh] w-full ${size} flex-col rounded-xl bg-white shadow-2xl`}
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

        <div className="flex-1 overflow-y-auto px-4 py-3">{children}</div>

        {footer && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

const SaveFooter = ({ error, onClose, onSave, label = 'Save' }) => (
  <>
    <p className="text-sm font-semibold text-red-600">{error}</p>

    <div className="flex items-center gap-2">
      <button
        onClick={onClose}
        className="rounded-lg border border-slate-300 bg-white px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
      >
        Cancel
      </button>

      <button
        onClick={onSave}
        className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700"
      >
        <Save size={15} />
        {label}
      </button>
    </div>
  </>
)

// Add / edit one rented machine
const MachineModal = ({ machine, suppliers, machines, defaultFactory, onSave, onClose }) => {
  const [form, setForm] = useState(() =>
    machine
      ? { ...machine, rate: String(machine.rate ?? '') }
      : {
          factory: defaultFactory,
          supplierId: suppliers[0] ? suppliers[0].id : '',
          machineNo: '',
          type: '',
          model: '',
          rate: '',
          rateType: 'month',
          receiveDate: todayISO(),
          returnDate: '',
          note: '',
        },
  )

  const [error, setError] = useState('')

  const set = (key, value) => {
    setError('')
    setForm((previous) => ({ ...previous, [key]: value }))
  }

  const submit = () => {
    const machineNo = form.machineNo.trim()

    if (!form.supplierId) {
      setError('Select the supplier. Add one with the Suppliers button first.')
      return
    }

    if (!machineNo) {
      setError('Enter the machine number.')
      return
    }

    if (!form.receiveDate) {
      setError('Select the received date.')
      return
    }

    if (form.returnDate && form.returnDate < form.receiveDate) {
      setError('Returned date cannot be before the received date.')
      return
    }

    const duplicate = machines.some(
      (item) =>
        item.id !== form.id &&
        item.factory === form.factory &&
        item.supplierId === form.supplierId &&
        item.machineNo.toLowerCase() === machineNo.toLowerCase() &&
        !item.returnDate,
    )

    if (duplicate && !form.returnDate) {
      setError('This machine number is already at this factory for this supplier.')
      return
    }

    onSave({
      ...form,
      id: form.id || uid('m'),
      machineNo,
      rate: parseAmount(form.rate),
    })

    onClose()
  }

  return (
    <Modal
      title={machine ? 'Edit Rental Machine' : 'Add Rental Machine'}
      onClose={onClose}
      footer={<SaveFooter error={error} onClose={onClose} onSave={submit} />}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Factory">
          <select
            value={form.factory}
            onChange={(event) => set('factory', event.target.value)}
            className={fieldClass}
          >
            {FACTORIES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Supplier">
          <select
            value={form.supplierId}
            onChange={(event) => set('supplierId', event.target.value)}
            className={fieldClass}
          >
            {suppliers.length === 0 && <option value="">No supplier</option>}
            {suppliers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Machine Number">
          <input
            type="text"
            value={form.machineNo}
            onChange={(event) => set('machineNo', event.target.value)}
            placeholder="e.g. SN-101"
            className={fieldClass}
          />
        </Field>

        <Field label="Machine Type">
          <input
            type="text"
            list="rental-machine-types"
            value={form.type}
            onChange={(event) => set('type', event.target.value)}
            placeholder="Select or type"
            className={fieldClass}
          />

          <datalist id="rental-machine-types">
            {MACHINE_TYPES.map((type) => (
              <option key={type} value={type} />
            ))}
          </datalist>
        </Field>

        <Field label="Brand / Model">
          <input
            type="text"
            value={form.model}
            onChange={(event) => set('model', event.target.value)}
            placeholder="e.g. Juki DDL-8700"
            className={fieldClass}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Rent Rate">
            <input
              type="text"
              inputMode="decimal"
              value={form.rate}
              onChange={(event) =>
                set('rate', event.target.value.replace(/[^0-9.]/g, ''))
              }
              placeholder="0"
              className={`${fieldClass} text-right font-mono`}
            />
          </Field>

          <Field label="Rate Type">
            <select
              value={form.rateType}
              onChange={(event) => set('rateType', event.target.value)}
              className={fieldClass}
            >
              {RATE_TYPES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Received Date (rent starts)">
          <input
            type="date"
            value={form.receiveDate}
            onChange={(event) => set('receiveDate', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Returned Date (leave empty if still here)">
          <input
            type="date"
            value={form.returnDate}
            onChange={(event) => set('returnDate', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Note" className="sm:col-span-2">
          <input
            type="text"
            value={form.note}
            onChange={(event) => set('note', event.target.value)}
            placeholder="Optional"
            className={fieldClass}
          />
        </Field>
      </div>
    </Modal>
  )
}

// Add / edit / delete suppliers
const SupplierModal = ({ suppliers, isUsed, onSave, onDelete, onClose }) => {
  const blank = { id: '', name: '', phone: '', address: '' }

  const [form, setForm] = useState(blank)
  const [error, setError] = useState('')

  const set = (key, value) => {
    setError('')
    setForm((previous) => ({ ...previous, [key]: value }))
  }

  const submit = () => {
    const name = form.name.trim()

    if (!name) {
      setError('Enter the supplier name.')
      return
    }

    if (
      suppliers.some(
        (item) => item.id !== form.id && item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      setError('This supplier already exists.')
      return
    }

    onSave({ ...form, id: form.id || uid('s'), name })
    setForm(blank)
  }

  return (
    <Modal title="Suppliers" onClose={onClose} size="max-w-3xl">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Supplier Name">
          <input
            type="text"
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Phone">
          <input
            type="text"
            value={form.phone}
            onChange={(event) => set('phone', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Address">
          <input
            type="text"
            value={form.address}
            onChange={(event) => set('address', event.target.value)}
            className={fieldClass}
          />
        </Field>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-red-600">{error}</p>

        <div className="flex gap-2">
          {form.id && (
            <button
              onClick={() => setForm(blank)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Cancel Edit
            </button>
          )}

          <button
            onClick={submit}
            className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
          >
            {form.id ? <Save size={15} /> : <Plus size={15} />}
            {form.id ? 'Update Supplier' : 'Add Supplier'}
          </button>
        </div>
      </div>

      <table className="mt-4 w-full border border-slate-300 text-[12px]">
        <thead>
          <tr className="bg-slate-100 text-left">
            <th className="border-b border-slate-300 px-3 py-2">Supplier</th>
            <th className="border-b border-slate-300 px-3 py-2">Phone</th>
            <th className="border-b border-slate-300 px-3 py-2">Address</th>
            <th className="w-24 border-b border-slate-300 px-3 py-2 text-center">Action</th>
          </tr>
        </thead>

        <tbody>
          {suppliers.length === 0 && <EmptyRow colSpan={4} text="No supplier yet." />}

          {suppliers.map((item) => (
            <tr key={item.id} className="hover:bg-amber-50/50">
              <td className="border-b border-slate-200 px-3 py-1.5 font-semibold">{item.name}</td>
              <td className="border-b border-slate-200 px-3 py-1.5">{item.phone}</td>
              <td className="border-b border-slate-200 px-3 py-1.5">{item.address}</td>
              <td className="border-b border-slate-200 px-3 py-1.5">
                <div className="flex items-center justify-center gap-1">
                  <button
                    onClick={() => setForm({ ...item })}
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                    aria-label={`Edit ${item.name}`}
                    title="Edit"
                  >
                    <Pencil size={14} />
                  </button>

                  <button
                    onClick={() => onDelete(item.id)}
                    disabled={isUsed(item.id)}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent"
                    aria-label={`Delete ${item.name}`}
                    title={isUsed(item.id) ? 'Used by machines or entries' : 'Delete'}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  )
}

// Add / edit one ledger entry (payment, extra charge, deduction, opening)
const EntryModal = ({ entry, suppliers, defaultSupplier, defaultFactory, onSave, onClose }) => {
  const [form, setForm] = useState(() =>
    entry
      ? { ...entry, amount: String(entry.amount ?? '') }
      : {
          factory: defaultFactory,
          supplierId: defaultSupplier || (suppliers[0] ? suppliers[0].id : ''),
          date: todayISO(),
          type: 'payment',
          amount: '',
          ref: '',
          remarks: '',
        },
  )

  const [error, setError] = useState('')

  const set = (key, value) => {
    setError('')
    setForm((previous) => ({ ...previous, [key]: value }))
  }

  const submit = () => {
    if (!form.supplierId) {
      setError('Select the supplier.')
      return
    }

    if (!form.date) {
      setError('Select the date.')
      return
    }

    if (parseAmount(form.amount) <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }

    onSave({
      ...form,
      id: form.id || uid('e'),
      amount: parseAmount(form.amount),
    })

    onClose()
  }

  return (
    <Modal
      title={entry ? 'Edit Ledger Entry' : 'Add Ledger Entry'}
      onClose={onClose}
      footer={<SaveFooter error={error} onClose={onClose} onSave={submit} />}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Supplier">
          <select
            value={form.supplierId}
            onChange={(event) => set('supplierId', event.target.value)}
            className={fieldClass}
          >
            {suppliers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Factory">
          <select
            value={form.factory}
            onChange={(event) => set('factory', event.target.value)}
            className={fieldClass}
          >
            {FACTORIES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Entry Type">
          <select
            value={form.type}
            onChange={(event) => set('type', event.target.value)}
            className={fieldClass}
          >
            {ENTRY_TYPES.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Date">
          <input
            type="date"
            value={form.date}
            onChange={(event) => set('date', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Amount">
          <input
            type="text"
            inputMode="decimal"
            value={form.amount}
            onChange={(event) =>
              set('amount', event.target.value.replace(/[^0-9.]/g, ''))
            }
            placeholder="0"
            className={`${fieldClass} text-right font-mono`}
          />
        </Field>

        <Field label="Voucher / Cheque No">
          <input
            type="text"
            value={form.ref}
            onChange={(event) => set('ref', event.target.value)}
            className={fieldClass}
          />
        </Field>

        <Field label="Remarks" className="sm:col-span-2">
          <input
            type="text"
            value={form.remarks}
            onChange={(event) => set('remarks', event.target.value)}
            className={fieldClass}
          />
        </Field>
      </div>
    </Modal>
  )
}

// --------------------------------------------------
// 1. MACHINE REGISTER
// --------------------------------------------------

const RegisterView = ({
  store,
  keys,
  factoryTabs,
  onAdd,
  onEdit,
  onReturn,
  onDelete,
  onSuppliers,
}) => {
  const [search, setSearch] = useState('')
  const [supplier, setSupplier] = useState('all')
  const [status, setStatus] = useState('all')

  const supplierName = useMemo(
    () => Object.fromEntries(store.suppliers.map((item) => [item.id, item.name])),
    [store.suppliers],
  )

  const scoped = store.machines.filter((machine) => keys.includes(machine.factory))
  const query = search.trim().toLowerCase()

  const rows = scoped
    .filter(
      (machine) =>
        (supplier === 'all' || machine.supplierId === supplier) &&
        (status === 'all' ||
          (status === 'returned' ? Boolean(machine.returnDate) : !machine.returnDate)) &&
        (!query ||
          [machine.machineNo, machine.type, machine.model].some((text) =>
            String(text || '').toLowerCase().includes(query),
          )),
    )
    .sort((a, b) =>
      a.machineNo.localeCompare(b.machineNo, undefined, { numeric: true }),
    )

  const atFactory = scoped.filter((machine) => !machine.returnDate)

  const monthlyRent = atFactory
    .filter((machine) => machine.rateType === 'month')
    .reduce((sum, machine) => sum + num(machine.rate), 0)

  const cards = [
    { key: 'total', label: 'Total Machines', icon: GiSewingMachine, color: 'blue', text: String(scoped.length) },
    { key: 'here', label: 'At Factory Now', icon: Check, color: 'emerald', text: String(atFactory.length) },
    { key: 'ret', label: 'Returned', icon: Undo2, color: 'amber', text: String(scoped.length - atFactory.length) },
    {
      key: 'sup',
      label: 'Suppliers',
      icon: Users,
      color: 'purple',
      text: String(new Set(scoped.map((machine) => machine.supplierId)).size),
    },
    { key: 'rent', label: 'Monthly Rent (Per Month Rate)', icon: Wallet, color: 'teal', text: fmtMoney(monthlyRent) },
  ]

  const filtered = search !== '' || supplier !== 'all' || status !== 'all'

  const widths = [46, 110, 110, 190, 170, 170, 110, 105, 105, 100, 120]
  const minWidth = widths.reduce((sum, width) => sum + width, 0)

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      <FilterBar>
        <SearchBox value={search} onChange={setSearch} placeholder="Search machine no, type or model..." />

        <select
          value={supplier}
          onChange={(event) => setSupplier(event.target.value)}
          aria-label="Supplier"
          className={inputClass}
        >
          <option value="all">All Suppliers</option>
          {store.suppliers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        <ToggleGroup
          value={status}
          onChange={setStatus}
          options={[
            { key: 'all', label: 'All' },
            { key: 'here', label: 'At Factory' },
            { key: 'returned', label: 'Returned' },
          ]}
        />

        <ClearFilterButton
          onClick={() => {
            setSearch('')
            setSupplier('all')
            setStatus('all')
          }}
          disabled={!filtered}
        />

        <div className="flex items-center gap-2 lg:ml-auto">
          <ActionButton onClick={onSuppliers} icon={Users} tone="white">
            Suppliers
          </ActionButton>

          <ActionButton onClick={onAdd} icon={Plus}>
            Add Machine
          </ActionButton>
        </div>
      </FilterBar>

      <ReportHeader title="RENTAL MACHINE REGISTER" period={`${rows.length} machines`} />

      <FitTableBox>
        <table className="text-[12px]" style={tableStyle(minWidth + 110)}>
          <colgroup>
            {widths.map((width, index) => (
              <col key={index} style={{ width }} />
            ))}
            <col style={{ width: 110 }} />
          </colgroup>

          <thead>
            <tr>
              {['SL', 'Machine No', 'Factory', 'Supplier', 'Machine Type', 'Brand / Model', 'Rent Rate', 'Received', 'Returned', 'Status', 'Note'].map(
                (label) => (
                  <th key={label} className={thClass}>
                    {label}
                  </th>
                ),
              )}
              <th className={`${thClass} border-r-0`}>Action</th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && (
              <EmptyRow colSpan={12} text="No machine found. Use Add Machine to register a rented machine." />
            )}

            {rows.map((machine, index) => (
              <tr key={machine.id} className="hover:bg-amber-50/50">
                <td className={`${tdClass} text-center text-slate-500`}>{index + 1}</td>
                <td className={`${tdClass} font-bold text-blue-700`}>{machine.machineNo}</td>
                <td className={`${tdClass} font-semibold text-slate-700`}>
                  {FACTORY_MAP[machine.factory].short}
                </td>
                <td className={`${tdClass} truncate`} title={supplierName[machine.supplierId]}>
                  {supplierName[machine.supplierId] || '-'}
                </td>
                <td className={`${tdClass} truncate`}>{machine.type}</td>
                <td className={`${tdClass} truncate`}>{machine.model}</td>
                <td className={`${tdClass} text-right font-mono`}>{rateText(machine)}</td>
                <td className={`${tdClass} text-center`}>{fmtDate(machine.receiveDate)}</td>
                <td className={`${tdClass} text-center`}>{fmtDate(machine.returnDate)}</td>
                <td className={`${tdClass} text-center`}>
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      machine.returnDate
                        ? 'bg-slate-100 text-slate-500'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {machine.returnDate ? 'Returned' : 'At Factory'}
                  </span>
                </td>
                <td className={`${tdClass} truncate text-slate-500`} title={machine.note}>
                  {machine.note}
                </td>
                <td className="border-b border-slate-200 px-2 py-1.5">
                  <div className="flex items-center justify-center gap-1">
                    <button
                      onClick={() => onEdit(machine)}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                      aria-label={`Edit ${machine.machineNo}`}
                      title="Edit"
                    >
                      <Pencil size={14} />
                    </button>

                    {!machine.returnDate && (
                      <button
                        onClick={() => onReturn(machine)}
                        className="rounded p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                        aria-label={`Return ${machine.machineNo}`}
                        title="Mark as returned today"
                      >
                        <Undo2 size={14} />
                      </button>
                    )}

                    <button
                      onClick={() => onDelete(machine)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${machine.machineNo}`}
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </FitTableBox>
    </>
  )
}

// --------------------------------------------------
// 2. DAILY USAGE (machine number wise tick sheet of one month)
// --------------------------------------------------

const W_SL = 40
const W_MC = 100
const W_SUP = 150
const W_FAC = 84
const W_DAY = 30
const W_DAYS = 58
const W_RATE = 92
const W_AMT = 98
const W_ACT = 72

const UsageView = ({
  store,
  keys,
  factoryTabs,
  month,
  setMonth,
  scopeHeader,
  scopeName,
  onToggle,
  onFill,
}) => {
  const [supplier, setSupplier] = useState('all')
  const [search, setSearch] = useState('')

  const { exporting, error: exportError, run } = useExporter()

  const dim = daysInMonth(month)
  const days = useMemo(() => Array.from({ length: dim }, (_, i) => i + 1), [dim])

  const supplierName = useMemo(
    () => Object.fromEntries(store.suppliers.map((item) => [item.id, item.name])),
    [store.suppliers],
  )

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()

    return store.machines
      .filter(
        (machine) =>
          keys.includes(machine.factory) &&
          overlaps(machine, month) &&
          (supplier === 'all' || machine.supplierId === supplier) &&
          (!query || machine.machineNo.toLowerCase().includes(query)),
      )
      .sort((a, b) =>
        a.machineNo.localeCompare(b.machineNo, undefined, { numeric: true }),
      )
      .map((machine) => {
        const set = new Set(store.marks[markKey(machine.id, month)] || [])

        return {
          machine,
          set,
          count: set.size,
          amount: machineBill(machine, month, set.size),
        }
      })
  }, [store.machines, store.marks, keys, month, supplier, search])

  const dayTotals = days.map((day) => rows.filter((row) => row.set.has(day)).length)
  const totalDays = rows.reduce((sum, row) => sum + row.count, 0)
  const totalAmount = rows.reduce((sum, row) => sum + row.amount, 0)

  const today = todayISO()
  const todayDay = today.startsWith(month) ? Number(today.slice(8, 10)) : 0

  const cards = [
    { key: 'machines', label: 'Machines This Month', icon: GiSewingMachine, color: 'blue', text: String(rows.length) },
    {
      key: 'today',
      label: todayDay ? 'Active Today' : 'Active On Last Day',
      icon: CheckCheck,
      color: 'emerald',
      text: String(todayDay ? dayTotals[todayDay - 1] : dayTotals[dim - 1] || 0),
    },
    { key: 'days', label: 'Total Active Days', icon: CalendarCheck, color: 'purple', text: fmtMoney(totalDays) },
    { key: 'amount', label: `Rent ${monthLabel(month)}`, icon: Wallet, color: 'amber', text: fmtMoney(totalAmount) },
  ]

  const filtered = supplier !== 'all' || search !== '' || month !== NOW_MONTH

  const minWidth =
    W_SL + W_MC + W_SUP + W_FAC + dim * W_DAY + W_DAYS + W_RATE + W_AMT + W_ACT

  const exportTable = (forPdf) => {
    const tick = forPdf ? 'P' : '✓'

    return {
      ...scopeHeader,
      title: `RENTAL MACHINE DAILY USAGE - ${monthLabel(month).toUpperCase()}`,
      subtitle: `${scopeName}${supplier !== 'all' ? `  |  Supplier: ${supplierName[supplier]}` : ''}  |  ${forPdf ? 'P' : '✓'} = Active`,
      sheetName: 'Daily Usage',
      landscape: true,
      fontSize: 5.5,
      fileName: `Rental_Machine_Usage_${month}`,
      columns: [
        { header: 'SL', width: 5, align: 'center', pdfWidth: 7 },
        { header: 'MACHINE NO', width: 14, pdfWidth: 19 },
        { header: 'SUPPLIER', width: 24, pdfWidth: 30 },
        ...days.map((day) => ({
          header: String(day),
          width: 4,
          align: 'center',
          pdfWidth: 5.2,
        })),
        { header: 'DAYS', width: 7, fmt: 'money', pdfWidth: 9 },
        { header: 'RATE', width: 12, pdfWidth: 15 },
        { header: 'AMOUNT', width: 13, fmt: 'money', pdfWidth: 17 },
      ],
      rows: [
        ...rows.map((row, index) => ({
          cells: [
            index + 1,
            row.machine.machineNo,
            supplierName[row.machine.supplierId] || '',
            ...days.map((day) => (row.set.has(day) ? tick : null)),
            row.count || null,
            rateText(row.machine),
            row.amount || null,
          ],
        })),
        {
          cells: [
            '',
            'TOTAL',
            '',
            ...dayTotals.map((count) => count || null),
            totalDays || null,
            '',
            totalAmount || null,
          ],
          bold: true,
          shade: true,
        },
      ],
    }
  }

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      <FilterBar>
        <MonthPicker value={month} onChange={setMonth} />

        <select
          value={supplier}
          onChange={(event) => setSupplier(event.target.value)}
          aria-label="Supplier"
          className={inputClass}
        >
          <option value="all">All Suppliers</option>
          {store.suppliers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        <SearchBox value={search} onChange={setSearch} placeholder="Search machine no..." />

        <ClearFilterButton
          onClick={() => {
            setSupplier('all')
            setSearch('')
            setMonth(NOW_MONTH)
          }}
          disabled={!filtered}
        />

        <ActionButton
          onClick={() => onFill(rows.map((row) => row.machine), month, false)}
          icon={CheckCheck}
          tone="white"
          disabled={rows.length === 0}
        >
          Auto Tick All
        </ActionButton>

        <ActionButton
          onClick={() => onFill(rows.map((row) => row.machine), month, true)}
          icon={Eraser}
          tone="red"
          disabled={rows.length === 0}
        >
          Clear Month
        </ActionButton>

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={rows.length === 0}
            onExcel={() => run('excel', () => exportExcel(exportTable(false)))}
            onPdf={() => run('pdf', () => exportPdf(exportTable(true)))}
          />
        </div>
      </FilterBar>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`RENTAL MACHINE DAILY USAGE - ${scopeName.toUpperCase()}`}
        period={monthLabel(month).toUpperCase()}
      />

      <FitTableBox>
        <table className="text-[12px]" style={tableStyle(minWidth)}>
          <colgroup>
            <col style={{ width: W_SL }} />
            <col style={{ width: W_MC }} />
            <col style={{ width: W_SUP }} />
            <col style={{ width: W_FAC }} />
            {days.map((day) => (
              <col key={day} style={{ width: W_DAY }} />
            ))}
            <col style={{ width: W_DAYS }} />
            <col style={{ width: W_RATE }} />
            <col style={{ width: W_AMT }} />
            <col style={{ width: W_ACT }} />
          </colgroup>

          <thead>
            <tr>
              <th style={{ left: 0 }} className={`${thClass} z-30`}>SL</th>
              <th style={{ left: W_SL }} className={`${thClass} z-30`}>Machine No</th>
              <th style={{ left: W_SL + W_MC }} className={`${thClass} z-30`}>Supplier</th>
              <th className={thClass}>Factory</th>

              {days.map((day) => {
                const friday = weekdayOf(month, day) === FRIDAY

                return (
                  <th
                    key={day}
                    title={dayISO(month, day)}
                    className={`${thClass} px-0 ${
                      day === todayDay
                        ? '!bg-amber-200'
                        : friday
                          ? '!bg-red-100 text-red-700'
                          : ''
                    }`}
                  >
                    <div>{day}</div>
                    <div className="text-[9px] font-semibold opacity-70">
                      {WEEKDAY[weekdayOf(month, day)]}
                    </div>
                  </th>
                )
              })}

              <th className={thClass}>Active Days</th>
              <th className={thClass}>Rate</th>
              <th className={thClass}>Rent Amount</th>
              <th className={`${thClass} border-r-0`}>Row</th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && (
              <EmptyRow colSpan={days.length + 8} text="No rented machine in this month. Add machines in the Machine Register." />
            )}

            {rows.map((row, index) => (
              <tr key={row.machine.id} className="group hover:bg-amber-50/40">
                <td
                  style={{ left: 0 }}
                  className="sticky z-10 border-b border-r border-slate-200 bg-white px-2 py-1 text-center text-slate-500 group-hover:bg-amber-50"
                >
                  {index + 1}
                </td>

                <td
                  style={{ left: W_SL }}
                  className="sticky z-10 truncate border-b border-r border-slate-200 bg-white px-2 py-1 font-bold text-blue-700 group-hover:bg-amber-50"
                >
                  {row.machine.machineNo}
                </td>

                <td
                  style={{ left: W_SL + W_MC }}
                  title={supplierName[row.machine.supplierId]}
                  className="sticky z-10 truncate border-b border-r border-slate-300 bg-white px-2 py-1 group-hover:bg-amber-50"
                >
                  {supplierName[row.machine.supplierId] || '-'}
                </td>

                <td className="border-b border-r border-slate-200 px-2 py-1 text-slate-600">
                  {FACTORY_MAP[row.machine.factory].short}
                </td>

                {days.map((day) => {
                  const inside = inPeriod(row.machine, dayISO(month, day))
                  const on = row.set.has(day)
                  const friday = weekdayOf(month, day) === FRIDAY

                  if (!inside) {
                    return (
                      <td
                        key={day}
                        title="Machine is not at the factory on this day"
                        className="border-b border-r border-slate-200 bg-slate-200/70"
                      />
                    )
                  }

                  return (
                    <td
                      key={day}
                      className={`border-b border-r border-slate-200 p-0 ${
                        on ? 'bg-emerald-50' : friday ? 'bg-red-50/60' : ''
                      }`}
                    >
                      <button
                        onClick={() => onToggle(row.machine.id, month, day)}
                        aria-pressed={on}
                        aria-label={`${row.machine.machineNo} day ${day}`}
                        className="flex h-7 w-full items-center justify-center hover:bg-amber-100"
                      >
                        {on && (
                          <Check size={15} strokeWidth={3} className="text-emerald-600" />
                        )}
                      </button>
                    </td>
                  )
                })}

                <td className="border-b border-r border-slate-200 bg-slate-50 px-2 text-center font-mono font-bold">
                  {row.count || ''}
                </td>

                <td className="border-b border-r border-slate-200 px-2 text-right font-mono text-slate-600">
                  {rateText(row.machine)}
                </td>

                <td className="border-b border-r border-slate-200 bg-slate-50 px-2 text-right font-mono font-bold">
                  {fmtBlank(row.amount)}
                </td>

                <td className="border-b border-slate-200 px-1">
                  <div className="flex items-center justify-center gap-0.5">
                    <button
                      onClick={() => onFill([row.machine], month, false)}
                      className="rounded p-1 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"
                      title="Tick every day this machine is at the factory"
                      aria-label={`Auto tick ${row.machine.machineNo}`}
                    >
                      <CheckCheck size={14} />
                    </button>

                    <button
                      onClick={() => onFill([row.machine], month, true)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Clear the ticks of this machine"
                      aria-label={`Clear ${row.machine.machineNo}`}
                    >
                      <Eraser size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>

          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td
                  colSpan={4}
                  style={{ left: 0 }}
                  className="sticky bottom-0 z-30 h-10 border-r border-t-2 border-r-slate-300 border-t-slate-400 bg-amber-100 px-3 font-bold text-slate-900"
                >
                  Active Machines Per Day
                </td>

                {dayTotals.map((count, index) => (
                  <td
                    key={days[index]}
                    className="sticky bottom-0 z-20 border-r border-t-2 border-r-slate-300 border-t-slate-400 bg-amber-50 px-0 text-center font-mono font-bold"
                  >
                    {count || ''}
                  </td>
                ))}

                <td className={`${footClass} bg-amber-100 text-center font-mono`}>
                  {fmtMoney(totalDays)}
                </td>
                <td className={`${footClass} bg-amber-100`} />
                <td className={`${footClass} bg-amber-100 text-right font-mono`}>
                  {fmtMoney(totalAmount)}
                </td>
                <td className={`${footClass} bg-amber-100 border-r-0`} />
              </tr>
            </tfoot>
          )}
        </table>
      </FitTableBox>

      <p className="mt-1 text-right text-[11px] text-slate-400">
        Tip: click a cell to tick / untick a day. Grey cells are outside the received /
        returned date of the machine. Red columns are Fridays. Changes are saved
        automatically.
      </p>
    </>
  )
}

// --------------------------------------------------
// 3. SUPPLIER BILLING SUMMARY
// --------------------------------------------------

const BILL_WIDTHS = [46, 220, 90, 90, 115, 105, 105, 120, 125, 115, 130, 90]

const BillingView = ({
  store,
  keys,
  factoryTabs,
  month,
  setMonth,
  scopeHeader,
  scopeName,
  onDetail,
}) => {
  const [mode, setMode] = useState('month') // month | year
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  const [search, setSearch] = useState('')

  const { exporting, error: exportError, run } = useExporter()

  const months = useMemo(
    () => (mode === 'month' ? [month] : yearMonths(year)),
    [mode, month, year],
  )

  const from = months[0]
  const to = months[months.length - 1]
  const period = mode === 'month' ? monthLabel(month).toUpperCase() : `YEAR ${year}`

  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()

    return store.suppliers
      .filter((item) => !query || item.name.toLowerCase().includes(query))
      .map((item) => {
        const statement = statementOf(buildMovements(store, item.id, keys), from, to)
        const machines = machineRows(store, item.id, keys, months).length

        return { supplier: item, machines, ...statement }
      })
      .filter(
        (row) => row.machines || row.prev || row.net || row.payment || row.closing,
      )
  }, [store, keys, from, to, months, search])

  const total = rows.reduce(
    (sum, row) => ({
      machines: sum.machines + row.machines,
      days: sum.days + row.days,
      rent: sum.rent + row.rent,
      charge: sum.charge + row.charge,
      deduction: sum.deduction + row.deduction,
      net: sum.net + row.net,
      prev: sum.prev + row.prev,
      payment: sum.payment + row.payment,
      closing: sum.closing + row.closing,
    }),
    { machines: 0, days: 0, rent: 0, charge: 0, deduction: 0, net: 0, prev: 0, payment: 0, closing: 0 },
  )

  const cards = [
    { key: 'sup', label: 'Suppliers Billed', icon: Users, color: 'blue', text: String(rows.length) },
    { key: 'mc', label: 'Machines Billed', icon: GiSewingMachine, color: 'purple', text: String(total.machines) },
    { key: 'net', label: 'Net Bill', icon: Receipt, color: 'amber', value: total.net },
    { key: 'paid', label: 'Paid', icon: Banknote, color: 'emerald', value: total.payment },
    { key: 'due', label: 'Closing Payable', icon: Wallet, color: 'red', value: total.closing },
  ]

  const filtered = search !== '' || mode !== 'month' || month !== NOW_MONTH

  const exportTable = () => ({
    ...scopeHeader,
    title: `SUPPLIER WISE RENTAL BILLING SUMMARY - ${period}`,
    subtitle: scopeName,
    sheetName: 'Supplier Billing',
    landscape: true,
    fontSize: 7,
    fileName: `Supplier_Billing_${mode === 'month' ? month : year}`,
    columns: [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 8 },
      { header: 'SUPPLIER', width: 30, pdfWidth: 50 },
      { header: 'MACHINES', width: 10, fmt: 'money', pdfWidth: 18 },
      { header: 'ACTIVE DAYS', width: 11, fmt: 'money', pdfWidth: 20 },
      { header: 'RENT AMOUNT', width: 15, fmt: 'money', pdfWidth: 26 },
      { header: 'EXTRA CHARGE', width: 14, fmt: 'money', pdfWidth: 24 },
      { header: 'DEDUCTION', width: 14, fmt: 'money', pdfWidth: 24 },
      { header: 'NET BILL', width: 15, fmt: 'money', pdfWidth: 26 },
      { header: 'PREVIOUS BALANCE', width: 16, fmt: 'money', pdfWidth: 28 },
      { header: 'PAYMENT', width: 14, fmt: 'money', pdfWidth: 24 },
      { header: 'CLOSING BALANCE', width: 16, fmt: 'money' },
    ],
    rows: [
      ...rows.map((row, index) => ({
        cells: [
          index + 1,
          row.supplier.name,
          row.machines || null,
          row.days || null,
          row.rent || null,
          row.charge || null,
          row.deduction || null,
          row.net || null,
          row.prev || null,
          row.payment || null,
          row.closing || null,
        ],
      })),
      {
        cells: [
          '',
          'TOTAL',
          total.machines || null,
          total.days || null,
          total.rent || null,
          total.charge || null,
          total.deduction || null,
          total.net || null,
          total.prev || null,
          total.payment || null,
          total.closing || null,
        ],
        bold: true,
        shade: true,
      },
    ],
  })

  const money = (value, extra = '') => (
    <td className={`${tdClass} text-right font-mono ${amountColor(value)} ${extra}`}>
      {fmtBlank(value)}
    </td>
  )

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      <FilterBar>
        <ToggleGroup
          value={mode}
          onChange={setMode}
          options={[
            { key: 'month', label: 'Month' },
            { key: 'year', label: 'Year' },
          ]}
        />

        {mode === 'month' ? (
          <MonthPicker value={month} onChange={setMonth} />
        ) : (
          <YearPicker value={year} onChange={setYear} />
        )}

        <SearchBox value={search} onChange={setSearch} placeholder="Search supplier..." />

        <ClearFilterButton
          onClick={() => {
            setSearch('')
            setMode('month')
            setMonth(NOW_MONTH)
          }}
          disabled={!filtered}
        />

        <div className="lg:ml-auto">
          <ExportButtons
            busy={exporting}
            disabled={rows.length === 0}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </FilterBar>

      <ErrorBar message={exportError} />

      <ReportHeader
        title={`SUPPLIER WISE BILLING SUMMARY - ${scopeName.toUpperCase()}`}
        period={period}
      />

      <FitTableBox>
        <table
          className="text-[12px]"
          style={tableStyle(BILL_WIDTHS.reduce((sum, width) => sum + width, 0))}
        >
          <colgroup>
            {BILL_WIDTHS.map((width, index) => (
              <col key={index} style={{ width }} />
            ))}
          </colgroup>

          <thead>
            <tr>
              {['SL', 'Supplier', 'Machines', 'Active Days', 'Rent Amount', 'Extra Charge', 'Deduction', 'Net Bill', 'Previous Balance', 'Payment', 'Closing Balance'].map(
                (label) => (
                  <th key={label} className={thClass}>
                    {label}
                  </th>
                ),
              )}
              <th className={`${thClass} border-r-0`}>Detail</th>
            </tr>
          </thead>

          <tbody>
            {rows.length === 0 && (
              <EmptyRow colSpan={12} text="No billing for this period. Tick machine days in the Daily Usage sheet." />
            )}

            {rows.map((row, index) => (
              <tr key={row.supplier.id} className="hover:bg-amber-50/50">
                <td className={`${tdClass} text-center text-slate-500`}>{index + 1}</td>
                <td className={`${tdClass} font-semibold text-blue-700`}>{row.supplier.name}</td>
                <td className={`${tdClass} text-center font-mono`}>{row.machines || ''}</td>
                <td className={`${tdClass} text-center font-mono`}>{row.days || ''}</td>
                {money(row.rent)}
                {money(row.charge)}
                {money(row.deduction)}
                {money(row.net, 'bg-slate-50 font-bold')}
                {money(row.prev)}
                {money(row.payment)}
                {money(row.closing, 'bg-amber-50 font-bold')}
                <td className="border-b border-slate-200 px-2 py-1 text-center">
                  <button
                    onClick={() => onDetail(row.supplier.id, from, to, period)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    Detail
                  </button>
                </td>
              </tr>
            ))}
          </tbody>

          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td className={footClass} />
                <td className={footClass}>TOTAL</td>
                <td className={`${footClass} text-center font-mono`}>{total.machines}</td>
                <td className={`${footClass} text-center font-mono`}>{total.days}</td>
                {[total.rent, total.charge, total.deduction, total.net, total.prev, total.payment, total.closing].map(
                  (value, index) => (
                    <td key={index} className={`${footClass} text-right font-mono ${amountColor(value)}`}>
                      {fmtMoney(value)}
                    </td>
                  ),
                )}
                <td className={`${footClass} border-r-0`} />
              </tr>
            </tfoot>
          )}
        </table>
      </FitTableBox>

      <p className="mt-1 text-right text-[11px] text-slate-400">
        Net Bill = Rent + Extra Charge - Deduction. Closing Balance = Previous Balance +
        Net Bill - Payment (positive = we have to pay the supplier).
      </p>
    </>
  )
}

// machine wise bill of one supplier (opened by the Detail button)
const DetailModal = ({ store, supplierId, from, to, period, keys, scopeHeader, scopeName, onClose }) => {
  const { exporting, error: exportError, run } = useExporter()

  const supplier = store.suppliers.find((item) => item.id === supplierId)

  const months = useMemo(() => {
    const list = []
    let current = from

    while (current <= to && list.length < 600) {
      list.push(current)
      current = ymAdd(current, 1)
    }

    return list
  }, [from, to])

  const rows = useMemo(
    () => machineRows(store, supplierId, keys, months),
    [store, supplierId, keys, months],
  )

  const statement = useMemo(
    () => statementOf(buildMovements(store, supplierId, keys), from, to),
    [store, supplierId, keys, from, to],
  )

  const totalDays = rows.reduce((sum, row) => sum + row.days, 0)
  const totalAmount = rows.reduce((sum, row) => sum + row.amount, 0)

  const exportTable = () => ({
    ...scopeHeader,
    title: `RENTAL BILL - ${supplier.name.toUpperCase()}`,
    subtitle: `${scopeName}  |  ${period}`,
    sheetName: 'Machine Wise Bill',
    landscape: false,
    fileName: `Rental_Bill_${fileSafe(supplier.name)}_${from}_to_${to}`,
    columns: [
      { header: 'SL', width: 6, align: 'center', pdfWidth: 9 },
      { header: 'MACHINE NO', width: 14, pdfWidth: 24 },
      { header: 'FACTORY', width: 12, pdfWidth: 22 },
      { header: 'TYPE', width: 26, pdfWidth: 44 },
      { header: 'RATE', width: 12, align: 'right', pdfWidth: 22 },
      { header: 'ACTIVE DAYS', width: 12, fmt: 'money', pdfWidth: 22 },
      { header: 'AMOUNT', width: 14, fmt: 'money' },
    ],
    rows: [
      ...rows.map((row, index) => ({
        cells: [
          index + 1,
          row.machine.machineNo,
          FACTORY_MAP[row.machine.factory].short,
          row.machine.type,
          rateText(row.machine),
          row.days,
          row.amount,
        ],
      })),
      { cells: ['', 'TOTAL RENT', '', '', '', totalDays, totalAmount], bold: true, shade: true },
      { cells: ['', 'Extra Charge', '', '', '', '', statement.charge || null] },
      { cells: ['', 'Deduction', '', '', '', '', statement.deduction ? -statement.deduction : null] },
      { cells: ['', 'NET BILL', '', '', '', '', statement.net], bold: true, shade: true },
      { cells: ['', 'Previous Balance', '', '', '', '', statement.prev || null] },
      { cells: ['', 'Payment', '', '', '', '', statement.payment ? -statement.payment : null] },
      { cells: ['', 'CLOSING BALANCE', '', '', '', '', statement.closing], bold: true, shade: true },
    ],
  })

  const line = (label, value, bold) => (
    <div className={`flex justify-between gap-6 py-0.5 ${bold ? 'border-t border-slate-300 font-bold' : ''}`}>
      <span>{label}</span>
      <span className={`font-mono ${amountColor(value)}`}>{fmtMoney(value)}</span>
    </div>
  )

  return (
    <Modal
      title={`Machine Wise Bill - ${supplier ? supplier.name : ''}`}
      subtitle={`${scopeName} | ${period}`}
      onClose={onClose}
      size="max-w-4xl"
      footer={
        <>
          <p className="text-sm font-semibold text-red-600">{exportError}</p>

          <div className="flex items-center gap-2">
            <ExportButtons
              busy={exporting}
              disabled={rows.length === 0}
              onExcel={() => run('excel', () => exportExcel(exportTable()))}
              onPdf={() => run('pdf', () => exportPdf(exportTable()))}
            />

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
      <table className="w-full border border-slate-300 text-[12px]">
        <thead>
          <tr className="bg-slate-100">
            {['SL', 'Machine No', 'Factory', 'Type', 'Rate', 'Active Days', 'Amount'].map((label) => (
              <th key={label} className="border-b border-r border-slate-300 px-2 py-2 text-center text-[11px] font-bold uppercase last:border-r-0">
                {label}
              </th>
            ))}
          </tr>
        </thead>

        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={7} text="No active day in this period." />}

          {rows.map((row, index) => (
            <tr key={row.machine.id} className="hover:bg-amber-50/50">
              <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center text-slate-500">{index + 1}</td>
              <td className="border-b border-r border-slate-200 px-2 py-1.5 font-bold text-blue-700">{row.machine.machineNo}</td>
              <td className="border-b border-r border-slate-200 px-2 py-1.5">{FACTORY_MAP[row.machine.factory].short}</td>
              <td className="border-b border-r border-slate-200 px-2 py-1.5">{row.machine.type}</td>
              <td className="border-b border-r border-slate-200 px-2 py-1.5 text-right font-mono">{rateText(row.machine)}</td>
              <td className="border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono">{row.days}</td>
              <td className="border-b border-slate-200 px-2 py-1.5 text-right font-mono font-semibold">{fmtMoney(row.amount)}</td>
            </tr>
          ))}
        </tbody>

        <tfoot>
          <tr className="bg-slate-100 font-bold">
            <td colSpan={5} className="border-t-2 border-slate-400 px-2 py-2">Total Rent</td>
            <td className="border-t-2 border-slate-400 px-2 py-2 text-center font-mono">{totalDays}</td>
            <td className="border-t-2 border-slate-400 px-2 py-2 text-right font-mono">{fmtMoney(totalAmount)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="ml-auto mt-4 w-full max-w-xs text-sm text-slate-700">
        {line('Total Rent', statement.rent)}
        {line('Extra Charge', statement.charge)}
        {line('Deduction', -statement.deduction)}
        {line('Net Bill', statement.net, true)}
        {line('Previous Balance', statement.prev)}
        {line('Payment', -statement.payment)}
        {line('Closing Balance', statement.closing, true)}
      </div>
    </Modal>
  )
}

// --------------------------------------------------
// 4. SUPPLIER LEDGER (running balance)
// --------------------------------------------------

const LEDGER_WIDTHS = [110, 110, 420, 100, 130, 140, 140, 90]

const LedgerView = ({
  store,
  keys,
  factoryTabs,
  scopeHeader,
  scopeName,
  onAdd,
  onEdit,
  onDelete,
  onSuppliers,
}) => {
  const [supplierId, setSupplierId] = useState('')
  const [from, setFrom] = useState(`${DEFAULT_YEAR}-01`)
  const [to, setTo] = useState(NOW_MONTH)

  const { exporting, error: exportError, run } = useExporter()

  const supplier =
    store.suppliers.find((item) => item.id === supplierId) || store.suppliers[0]

  const invalid = !from || !to || from > to

  const ledger = useMemo(() => {
    if (!supplier || invalid) return { rows: [], forward: 0, cr: 0, dr: 0, closing: 0 }

    const movements = buildMovements(store, supplier.id, keys)

    let forward = 0
    let balance = 0
    let cr = 0
    let dr = 0

    const inRange = []

    movements.forEach((row) => {
      if (row.ym < from) forward += row.cr - row.dr
      else if (row.ym <= to) inRange.push(row)
    })

    balance = forward

    const rows = inRange.map((row) => {
      balance += row.cr - row.dr
      cr += row.cr
      dr += row.dr

      return { ...row, balance }
    })

    return { rows, forward, cr, dr, closing: balance }
  }, [store, supplier, keys, from, to, invalid])

  const cards = [
    { key: 'fwd', label: 'Brought Forward', icon: BookOpen, color: 'blue', value: ledger.forward },
    { key: 'bill', label: 'Bill / Charge', icon: Receipt, color: 'amber', value: ledger.cr },
    { key: 'paid', label: 'Payment / Deduction', icon: Banknote, color: 'emerald', value: ledger.dr },
    { key: 'close', label: 'Closing Payable', icon: Wallet, color: 'red', value: ledger.closing },
  ]

  const exportTable = () => ({
    ...scopeHeader,
    title: `SUPPLIER LEDGER - ${supplier.name.toUpperCase()}`,
    subtitle: `${scopeName}  |  ${monthLabel(from).toUpperCase()} TO ${monthLabel(to).toUpperCase()}`,
    sheetName: 'Supplier Ledger',
    landscape: true,
    fileName: `Supplier_Ledger_${fileSafe(supplier.name)}_${from}_to_${to}`,
    columns: [
      { header: 'DATE', width: 12, pdfWidth: 22 },
      { header: 'REF', width: 14, pdfWidth: 24 },
      { header: 'PARTICULARS', width: 50, pdfWidth: 100 },
      { header: 'FACTORY', width: 12, pdfWidth: 22 },
      { header: 'BILL / CHARGE', width: 16, fmt: 'money', pdfWidth: 30 },
      { header: 'PAYMENT / DEDUCTION', width: 18, fmt: 'money', pdfWidth: 34 },
      { header: 'BALANCE', width: 16, fmt: 'money' },
    ],
    rows: [
      { cells: ['', '', 'Balance brought forward', '', null, null, ledger.forward], bold: true, shade: true },
      ...ledger.rows.map((row) => ({
        cells: [
          fmtDate(row.date),
          row.ref,
          row.text,
          row.factory ? FACTORY_MAP[row.factory].short : '',
          row.cr || null,
          row.dr || null,
          row.balance,
        ],
      })),
      { cells: ['', '', 'TOTAL / CLOSING BALANCE', '', ledger.cr || null, ledger.dr || null, ledger.closing], bold: true, shade: true },
    ],
  })

  return (
    <>
      <SummaryCards cards={cards} />

      {factoryTabs}

      <FilterBar>
        <select
          value={supplier ? supplier.id : ''}
          onChange={(event) => setSupplierId(event.target.value)}
          aria-label="Supplier"
          className={`${inputClass} min-w-[220px]`}
        >
          {store.suppliers.length === 0 && <option value="">No supplier</option>}
          {store.suppliers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>

        <input type="month" value={from} onChange={(event) => setFrom(event.target.value)} aria-label="From month" className={inputClass} />
        <span className="text-sm text-slate-400">to</span>
        <input type="month" value={to} onChange={(event) => setTo(event.target.value)} aria-label="To month" className={inputClass} />

        <ClearFilterButton
          onClick={() => {
            setFrom(`${DEFAULT_YEAR}-01`)
            setTo(NOW_MONTH)
          }}
          disabled={from === `${DEFAULT_YEAR}-01` && to === NOW_MONTH}
        />

        <div className="flex items-center gap-2 lg:ml-auto">
          <ActionButton onClick={onSuppliers} icon={Users} tone="white">
            Suppliers
          </ActionButton>

          <ActionButton onClick={() => onAdd(supplier ? supplier.id : '')} icon={Plus} disabled={!supplier}>
            Add Entry
          </ActionButton>

          <ExportButtons
            busy={exporting}
            disabled={!supplier || invalid}
            onExcel={() => run('excel', () => exportExcel(exportTable()))}
            onPdf={() => run('pdf', () => exportPdf(exportTable()))}
          />
        </div>
      </FilterBar>

      <ErrorBar
        message={
          invalid
            ? 'Select a valid period. "From" must be before or equal to "To".'
            : exportError
        }
      />

      <ReportHeader
        title={`SUPPLIER LEDGER - ${supplier ? supplier.name.toUpperCase() : ''} - ${scopeName.toUpperCase()}`}
        period={`${monthLabel(from).toUpperCase()} TO ${monthLabel(to).toUpperCase()}`}
      />

      <FitTableBox>
        <table
          className="text-[12px]"
          style={tableStyle(LEDGER_WIDTHS.reduce((sum, width) => sum + width, 0))}
        >
          <colgroup>
            {LEDGER_WIDTHS.map((width, index) => (
              <col key={index} style={{ width }} />
            ))}
          </colgroup>

          <thead>
            <tr>
              {['Date', 'Ref', 'Particulars', 'Factory', 'Bill / Charge', 'Payment / Deduction', 'Balance (Payable)'].map(
                (label) => (
                  <th key={label} className={thClass}>
                    {label}
                  </th>
                ),
              )}
              <th className={`${thClass} border-r-0`}>Action</th>
            </tr>
          </thead>

          <tbody>
            {!supplier && <EmptyRow colSpan={8} text="Add a supplier first." />}

            {supplier && (
              <tr className="bg-slate-50 font-bold">
                <td className={tdClass} />
                <td className={tdClass} />
                <td className={tdClass}>Balance brought forward</td>
                <td className={tdClass} />
                <td className={tdClass} />
                <td className={tdClass} />
                <td className={`${tdClass} text-right font-mono ${amountColor(ledger.forward)}`}>
                  {fmtMoney(ledger.forward)}
                </td>
                <td className="border-b border-slate-200" />
              </tr>
            )}

            {supplier && ledger.rows.length === 0 && (
              <EmptyRow colSpan={8} text="No transaction in this period." />
            )}

            {ledger.rows.map((row) => (
              <tr
                key={row.id}
                className={`hover:bg-amber-50/50 ${row.kind === 'bill' ? 'bg-blue-50/40' : ''}`}
              >
                <td className={`${tdClass} text-center`}>{fmtDate(row.date)}</td>
                <td className={tdClass}>{row.ref}</td>
                <td className={`${tdClass} ${row.kind === 'bill' ? 'font-semibold text-blue-700' : ''}`}>
                  {row.text}
                </td>
                <td className={`${tdClass} text-center`}>
                  {row.factory ? FACTORY_MAP[row.factory].short : ''}
                </td>
                <td className={`${tdClass} text-right font-mono`}>{fmtBlank(row.cr)}</td>
                <td className={`${tdClass} text-right font-mono`}>{fmtBlank(row.dr)}</td>
                <td className={`${tdClass} bg-slate-50 text-right font-mono font-bold ${amountColor(row.balance)}`}>
                  {fmtMoney(row.balance)}
                </td>
                <td className="border-b border-slate-200 px-2 py-1">
                  {row.entry ? (
                    <div className="flex items-center justify-center gap-1">
                      <button
                        onClick={() => onEdit(row.entry)}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        aria-label="Edit entry"
                        title="Edit"
                      >
                        <Pencil size={14} />
                      </button>

                      <button
                        onClick={() => onDelete(row.entry)}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Delete entry"
                        title="Delete"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <p className="text-center text-[10px] text-slate-400">auto</p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>

          {supplier && (
            <tfoot>
              <tr>
                <td colSpan={4} className={footClass}>
                  TOTAL / CLOSING BALANCE
                </td>
                <td className={`${footClass} text-right font-mono`}>{fmtMoney(ledger.cr)}</td>
                <td className={`${footClass} text-right font-mono`}>{fmtMoney(ledger.dr)}</td>
                <td className={`${footClass} bg-amber-100 text-right font-mono ${amountColor(ledger.closing)}`}>
                  {fmtMoney(ledger.closing)}
                </td>
                <td className={`${footClass} border-r-0`} />
              </tr>
            </tfoot>
          )}
        </table>
      </FitTableBox>

      <p className="mt-1 text-right text-[11px] text-slate-400">
        Monthly rental bills are created automatically from the tick sheet. Payments,
        extra charges and deductions are typed with Add Entry.
      </p>
    </>
  )
}

// --------------------------------------------------
// MAIN COMPONENT
// --------------------------------------------------

const RentalMc = () => {
  const [store, setStore] = useState(loadStore)
  const [tab, setTab] = useState('usage')
  const [factory, setFactory] = useState('all')
  const [month, setMonth] = useState(NOW_MONTH)

  // null | { type: 'machine' | 'suppliers' | 'entry' | 'detail', ... }
  const [modal, setModal] = useState(null)

  // save every change (replace with an API call if needed)
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
    } catch (error) {
      console.error(error)
    }
  }, [store])

  const keys = useMemo(
    () => (factory === 'all' ? FACTORY_KEYS : [factory]),
    [factory],
  )

  const factoryInfo = FACTORY_MAP[factory]
  const scopeName = factoryInfo ? factoryInfo.name : 'All Factories'

  const scopeHeader = factoryInfo
    ? { company: factoryInfo.company, address: factoryInfo.address }
    : GROUP

  const closeModal = useCallback(() => setModal(null), [])

  // ---- tick sheet ----
  const handleToggle = useCallback((machineId, ym, day) => {
    setStore((previous) => {
      const key = markKey(machineId, ym)
      const current = previous.marks[key] || []

      const next = current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day].sort((a, b) => a - b)

      const marks = { ...previous.marks }

      if (next.length) marks[key] = next
      else delete marks[key]

      return { ...previous, marks }
    })
  }, [])

  const handleFill = useCallback((machines, ym, clear) => {
    if (
      clear &&
      machines.length > 1 &&
      !window.confirm(`Clear all ticks of ${machines.length} machines for ${monthLabel(ym)}?`)
    ) {
      return
    }

    setStore((previous) => {
      const marks = { ...previous.marks }

      machines.forEach((machine) => {
        const key = markKey(machine.id, ym)
        const days = clear ? [] : autoDays(machine, ym)

        if (days.length) marks[key] = days
        else delete marks[key]
      })

      return { ...previous, marks }
    })
  }, [])

  // ---- machines ----
  const handleSaveMachine = useCallback((machine) => {
    setStore((previous) => {
      const exists = previous.machines.some((item) => item.id === machine.id)

      const machines = exists
        ? previous.machines.map((item) => (item.id === machine.id ? machine : item))
        : [...previous.machines, machine]

      // ticks outside the new received / returned dates are removed
      const marks = { ...previous.marks }

      Object.keys(marks).forEach((key) => {
        const [machineId, ym] = key.split('|')

        if (machineId !== machine.id) return

        const days = marks[key].filter((day) => inPeriod(machine, dayISO(ym, day)))

        if (days.length) marks[key] = days
        else delete marks[key]
      })

      return { ...previous, machines, marks }
    })
  }, [])

  const handleReturn = useCallback((machine) => {
    if (!window.confirm(`Mark ${machine.machineNo} as returned today (${fmtDate(todayISO())})?`)) {
      return
    }

    handleSaveMachine({ ...machine, returnDate: todayISO() })
  }, [handleSaveMachine])

  const handleDeleteMachine = useCallback((machine) => {
    if (
      !window.confirm(
        `Delete machine ${machine.machineNo}?\nIts daily ticks will be deleted too and the bills will change.`,
      )
    ) {
      return
    }

    setStore((previous) => {
      const marks = { ...previous.marks }

      Object.keys(marks).forEach((key) => {
        if (key.startsWith(`${machine.id}|`)) delete marks[key]
      })

      return {
        ...previous,
        machines: previous.machines.filter((item) => item.id !== machine.id),
        marks,
      }
    })
  }, [])

  // ---- suppliers ----
  const handleSaveSupplier = useCallback((supplier) => {
    setStore((previous) => {
      const exists = previous.suppliers.some((item) => item.id === supplier.id)

      return {
        ...previous,
        suppliers: exists
          ? previous.suppliers.map((item) => (item.id === supplier.id ? supplier : item))
          : [...previous.suppliers, supplier],
      }
    })
  }, [])

  const supplierUsed = useCallback(
    (id) =>
      store.machines.some((item) => item.supplierId === id) ||
      store.entries.some((item) => item.supplierId === id),
    [store.machines, store.entries],
  )

  const handleDeleteSupplier = useCallback(
    (id) => {
      if (supplierUsed(id)) return

      setStore((previous) => ({
        ...previous,
        suppliers: previous.suppliers.filter((item) => item.id !== id),
      }))
    },
    [supplierUsed],
  )

  // ---- ledger entries ----
  const handleSaveEntry = useCallback((entry) => {
    setStore((previous) => {
      const exists = previous.entries.some((item) => item.id === entry.id)

      return {
        ...previous,
        entries: exists
          ? previous.entries.map((item) => (item.id === entry.id ? entry : item))
          : [...previous.entries, entry],
      }
    })
  }, [])

  const handleDeleteEntry = useCallback((entry) => {
    if (!window.confirm('Delete this ledger entry?')) return

    setStore((previous) => ({
      ...previous,
      entries: previous.entries.filter((item) => item.id !== entry.id),
    }))
  }, [])

  const handleReset = () => {
    const ok = window.confirm(
      'Reset everything to the sample data?\nAll machines, ticks, suppliers and entries you typed will be lost.',
    )

    if (ok) setStore(buildSeed())
  }

  const factoryTabs = (
    <div className="mb-2 grid grid-cols-2 lg:grid-cols-5 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
      {[{ key: 'all', name: 'All Factories' }, ...FACTORIES].map((item) => (
        <button
          key={item.key}
          onClick={() => setFactory(item.key)}
          aria-pressed={factory === item.key}
          className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-lg transition ${
            factory === item.key
              ? 'bg-amber-600 text-white shadow-sm'
              : 'text-slate-600 hover:bg-white hover:text-slate-900'
          }`}
        >
          <Building2 size={15} className="shrink-0" />
          <span className="truncate">{item.name}</span>
        </button>
      ))}
    </div>
  )

  const common = { store, keys, factoryTabs, scopeHeader, scopeName }

  return (
    <div
      style={{ fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif" }}
      className="w-full min-w-0 p-3"
    >
      <div className="mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-lg md:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <GiSewingMachine className="text-amber-600" size={26} />
          RENTAL MACHINE CONTROL LEDGER
        </h1>

        <button
          onClick={handleReset}
          className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-300 bg-white"
          title="Replace everything with the sample data"
        >
          <RotateCcw size={15} />
          Reset Sample Data
        </button>
      </div>

      <div className="mb-2 flex items-center gap-1 border-b border-slate-200 overflow-x-auto">
        {MAIN_TABS.map((item) => {
          const Icon = item.icon
          const active = tab === item.key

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
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'register' && (
        <RegisterView
          {...common}
          onAdd={() => setModal({ type: 'machine', machine: null })}
          onEdit={(machine) => setModal({ type: 'machine', machine })}
          onReturn={handleReturn}
          onDelete={handleDeleteMachine}
          onSuppliers={() => setModal({ type: 'suppliers' })}
        />
      )}

      {tab === 'usage' && (
        <UsageView
          {...common}
          month={month}
          setMonth={setMonth}
          onToggle={handleToggle}
          onFill={handleFill}
        />
      )}

      {tab === 'billing' && (
        <BillingView
          {...common}
          month={month}
          setMonth={setMonth}
          onDetail={(supplierId, from, to, period) =>
            setModal({ type: 'detail', supplierId, from, to, period })
          }
        />
      )}

      {tab === 'ledger' && (
        <LedgerView
          {...common}
          onAdd={(supplierId) => setModal({ type: 'entry', entry: null, supplierId })}
          onEdit={(entry) => setModal({ type: 'entry', entry, supplierId: entry.supplierId })}
          onDelete={handleDeleteEntry}
          onSuppliers={() => setModal({ type: 'suppliers' })}
        />
      )}

      {modal && modal.type === 'machine' && (
        <MachineModal
          machine={modal.machine}
          suppliers={store.suppliers}
          machines={store.machines}
          defaultFactory={factory === 'all' ? DEFAULT_FACTORY : factory}
          onSave={handleSaveMachine}
          onClose={closeModal}
        />
      )}

      {modal && modal.type === 'suppliers' && (
        <SupplierModal
          suppliers={store.suppliers}
          isUsed={supplierUsed}
          onSave={handleSaveSupplier}
          onDelete={handleDeleteSupplier}
          onClose={closeModal}
        />
      )}

      {modal && modal.type === 'entry' && (
        <EntryModal
          entry={modal.entry}
          suppliers={store.suppliers}
          defaultSupplier={modal.supplierId}
          defaultFactory={factory === 'all' ? DEFAULT_FACTORY : factory}
          onSave={handleSaveEntry}
          onClose={closeModal}
        />
      )}

      {modal && modal.type === 'detail' && (
        <DetailModal
          store={store}
          keys={keys}
          supplierId={modal.supplierId}
          from={modal.from}
          to={modal.to}
          period={modal.period}
          scopeHeader={scopeHeader}
          scopeName={scopeName}
          onClose={closeModal}
        />
      )}
    </div>
  )
}

export default RentalMc