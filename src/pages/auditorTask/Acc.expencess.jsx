import React, {
  useMemo,
  useState,
  useRef,
  useEffect,
  useCallback,
  useLayoutEffect,
} from 'react'

import {
  Wallet,
  Banknote,
  Receipt,
  Landmark,
  TrendingDown,
  Plus,
  Trash2,
  RefreshCw,
  X,
  Search,
  Save,
  Loader2,
  AlertCircle,
  CheckCircle2,
  FileText,
  FileSpreadsheet,
  FileDown,
  FilterX,
  BarChart3,
  Tag,
  Building2,
} from 'lucide-react'

// Export libraries are loaded only when the user clicks PDF / Excel.
// Install once:  npm install exceljs jspdf jspdf-autotable

// --------------------------------------------------
// CONSTANTS
// --------------------------------------------------

// --------------------------------------------------
// STATIC TEST DATA (taken from the PT CASH CHECK REPORT NOV-26 sheet)
// [date, type, expense name, amount]
//   type = 'OPENING' | 'CASH' | 'EXPENSE'
// --------------------------------------------------
const SEED_ROWS = [
  ['2026-11-01', 'OPENING', '', 1265317],
  ['2026-11-01', 'EXPENSE', 'FOODING BILL', 5900],
  ['2026-11-01', 'EXPENSE', 'INTERTAINMENT BILL', 1400],
  ['2026-11-01', 'EXPENSE', 'INTERTAINMENT BILL-02', 7740],
  ['2026-11-01', 'EXPENSE', 'CONVEYANCE BILL', 1300],
  ['2026-11-02', 'EXPENSE', 'FOODING BILL', 17270],
  ['2026-11-02', 'EXPENSE', 'INTERTAINMENT BILL', 8080],
  ['2026-11-02', 'EXPENSE', 'INTERTAINMENT BILL-02', 1600],
  ['2026-11-02', 'EXPENSE', 'CONVEYANCE BILL', 23000],
  ['2026-11-02', 'EXPENSE', 'CONVEYANCE BILL', 5000],
  ['2026-11-03', 'EXPENSE', 'FUEL & LUBRICANT (GENARETOR)', 108000],
  ['2026-11-03', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 7925],
  ['2026-11-03', 'EXPENSE', 'FOODING BILL', 18720],
  ['2026-11-03', 'EXPENSE', 'INTERTAINMENT BILL', 1970],
  ['2026-11-03', 'EXPENSE', 'INTERTAINMENT BILL-02', 690],
  ['2026-11-03', 'EXPENSE', 'STATIONARY', 115],
  ['2026-11-03', 'EXPENSE', 'FOODING BILL', 950],
  ['2026-11-03', 'EXPENSE', 'CONVEYANCE BILL', 1560],
  ['2026-11-03', 'EXPENSE', 'CONVEYANCE BILL', 580],
  ['2026-11-03', 'EXPENSE', 'CONVEYANCE BILL', 5380],
  ['2026-11-03', 'EXPENSE', 'CONVEYANCE BILL', 12000],
  ['2026-11-04', 'OPENING', '', 2587000],
  ['2026-11-04', 'EXPENSE', 'FOODING BILL', 6790],
  ['2026-11-04', 'EXPENSE', 'INTERTAINMENT BILL', 2250],
  ['2026-11-04', 'EXPENSE', 'INTERTAINMENT BILL-02', 7710],
  ['2026-11-04', 'EXPENSE', 'TRANSPORT BILL', 2500],
  ['2026-11-04', 'EXPENSE', 'LOCAL ACCESSORIES', 140],
  ['2026-11-04', 'EXPENSE', 'CONVEYANCE BILL', 910],
  ['2026-11-05', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 2270],
  ['2026-11-05', 'EXPENSE', 'FOODING BILL', 17750],
  ['2026-11-05', 'EXPENSE', 'INTERTAINMENT BILL', 2150],
  ['2026-11-05', 'EXPENSE', 'INTERTAINMENT BILL-02', 9620],
  ['2026-11-05', 'EXPENSE', 'FOODING BILL', 1800],
  ['2026-11-05', 'EXPENSE', 'LOCAL ACCESSORIES', 480],
  ['2026-11-05', 'EXPENSE', 'TRANSPORT BILL', 3000],
  ['2026-11-05', 'EXPENSE', 'CONVEYANCE BILL', 300],
  ['2026-11-05', 'EXPENSE', 'CONVEYANCE BILL', 5000],
  ['2026-11-05', 'EXPENSE', 'CONVEYANCE BILL', 41000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 6000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 7000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 23000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 67000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 9500],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 13000],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 49500],
  ['2026-11-05', 'EXPENSE', 'SEWING M/C RENT', 18000],
  ['2026-11-05', 'EXPENSE', 'POST TICKET', 2880],
  ['2026-11-08', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5400],
  ['2026-11-08', 'EXPENSE', 'FOODING BILL', 12910],
  ['2026-11-08', 'EXPENSE', 'INTERTAINMENT BILL', 1400],
  ['2026-11-08', 'EXPENSE', 'INTERTAINMENT BILL-02', 11970],
  ['2026-11-08', 'EXPENSE', 'REPAIR & MAINT', 3000],
  ['2026-11-08', 'EXPENSE', 'ELECTRIC ITEM', 10550],
  ['2026-11-08', 'EXPENSE', 'FOODING BILL', 960],
  ['2026-11-08', 'EXPENSE', 'FOODING BILL', 1700],
  ['2026-11-08', 'EXPENSE', 'FOODING BILL', 720],
  ['2026-11-08', 'EXPENSE', 'TRANSPORT BILL', 65000],
  ['2026-11-08', 'EXPENSE', 'TIFFIN BILL', 650000],
  ['2026-11-08', 'EXPENSE', 'CONVEYANCE BILL', 1210],
  ['2026-11-08', 'EXPENSE', 'CONVEYANCE BILL', 5500],
  ['2026-11-08', 'EXPENSE', 'REPAIR & MAINT', 1240],
  ['2026-11-08', 'EXPENSE', 'FACTORY MAINT', 510],
  ['2026-11-08', 'EXPENSE', 'FUEL & LUBRICANT GM', 67665],
  ['2026-11-08', 'EXPENSE', 'INTERNET BILL', 18000],
  ['2026-11-08', 'EXPENSE', 'ELECTRIC ITEM', 8100],
  ['2026-11-09', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 6750],
  ['2026-11-09', 'EXPENSE', 'FOODING BILL', 16830],
  ['2026-11-09', 'EXPENSE', 'INTERTAINMENT BILL', 2950],
  ['2026-11-09', 'EXPENSE', 'INTERTAINMENT BILL-02', 6065],
  ['2026-11-09', 'EXPENSE', 'CONVEYANCE BILL', 180],
  ['2026-11-09', 'EXPENSE', 'CONVEYANCE BILL', 43500],
  ['2026-11-09', 'EXPENSE', 'CONVEYANCE BILL', 8000],
  ['2026-11-10', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 4320],
  ['2026-11-10', 'EXPENSE', 'FOODING BILL', 13120],
  ['2026-11-10', 'EXPENSE', 'INTERTAINMENT BILL', 1050],
  ['2026-11-10', 'EXPENSE', 'INTERTAINMENT BILL-02', 6765],
  ['2026-11-10', 'EXPENSE', 'LOCAL ACCESSORIES', 2550],
  ['2026-11-10', 'EXPENSE', 'CONVEYANCE BILL', 680],
  ['2026-11-10', 'EXPENSE', 'CONVEYANCE BILL', 200],
  ['2026-11-10', 'EXPENSE', 'TRANSPORT BILL', 2600],
  ['2026-11-10', 'EXPENSE', 'TRANSPORT BILL', 2850],
  ['2026-11-11', 'EXPENSE', 'FOODING BILL', 8000],
  ['2026-11-11', 'EXPENSE', 'INTERTAINMENT BILL', 2400],
  ['2026-11-11', 'EXPENSE', 'INTERTAINMENT BILL-02', 6880],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 1540],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 1000],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 9000],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 15000],
  ['2026-11-11', 'EXPENSE', 'FACTORY MAINT', 6200],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 400],
  ['2026-11-11', 'EXPENSE', 'REPAIR & MAINT', 200],
  ['2026-11-11', 'EXPENSE', 'FACTORY MAINT', 10500],
  ['2026-11-11', 'EXPENSE', 'FACTORY MAINT', 3000],
  ['2026-11-11', 'EXPENSE', 'FACTORY MAINT', 6000],
  ['2026-11-11', 'EXPENSE', 'CONVEYANCE BILL', 825],
  ['2026-11-11', 'EXPENSE', 'CONVEYANCE BILL', 36500],
  ['2026-11-12', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5400],
  ['2026-11-12', 'EXPENSE', 'FOODING BILL', 19740],
  ['2026-11-12', 'EXPENSE', 'INTERTAINMENT BILL', 2000],
  ['2026-11-12', 'EXPENSE', 'INTERTAINMENT BILL-02', 3930],
  ['2026-11-12', 'EXPENSE', 'TRANSPORT BILL', 1000],
  ['2026-11-12', 'EXPENSE', 'TRANSPORT BILL', 9000],
  ['2026-11-12', 'EXPENSE', 'MEDICAL BILL', 4110],
  ['2026-11-14', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5670],
  ['2026-11-14', 'EXPENSE', 'FOODING BILL', 15780],
  ['2026-11-14', 'EXPENSE', 'INTERTAINMENT BILL', 2000],
  ['2026-11-14', 'EXPENSE', 'INTERTAINMENT BILL-02', 3210],
  ['2026-11-14', 'EXPENSE', 'LOCAL ACCESSORIES', 1600],
  ['2026-11-14', 'EXPENSE', 'FACTORY MAINT', 300],
  ['2026-11-14', 'EXPENSE', 'ELECTRIC ITEM', 5260],
  ['2026-11-14', 'EXPENSE', 'REPAIR & MAINT', 3500],
  ['2026-11-14', 'EXPENSE', 'CONVEYANCE BILL', 5200],
  ['2026-11-14', 'EXPENSE', 'CONVEYANCE BILL', 1500],
  ['2026-11-14', 'EXPENSE', 'CONVEYANCE BILL', 160],
  ['2026-11-14', 'EXPENSE', 'CONVEYANCE BILL', 3000],
  ['2026-11-15', 'EXPENSE', 'FUEL & LUBRICANT (GENARETOR)', 108000],
  ['2026-11-15', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5940],
  ['2026-11-15', 'EXPENSE', 'FOODING BILL', 13380],
  ['2026-11-15', 'EXPENSE', 'INTERTAINMENT BILL', 2960],
  ['2026-11-15', 'EXPENSE', 'INTERTAINMENT BILL-02', 8170],
  ['2026-11-15', 'EXPENSE', 'CONVEYANCE BILL', 330],
  ['2026-11-16', 'EXPENSE', 'FOODING BILL', 16510],
  ['2026-11-16', 'EXPENSE', 'INTERTAINMENT BILL', 1110],
  ['2026-11-16', 'EXPENSE', 'INTERTAINMENT BILL-02', 3995],
  ['2026-11-16', 'EXPENSE', 'CONVEYANCE BILL', 412],
  ['2026-11-17', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 6100],
  ['2026-11-17', 'EXPENSE', 'FOODING BILL', 12900],
  ['2026-11-17', 'EXPENSE', 'INTERTAINMENT BILL', 2000],
  ['2026-11-17', 'EXPENSE', 'INTERTAINMENT BILL-02', 8490],
  ['2026-11-17', 'EXPENSE', 'CONVEYANCE BILL', 320],
  ['2026-11-17', 'EXPENSE', 'REPAIR & MAINT', 600],
  ['2026-11-17', 'EXPENSE', 'CONVEYANCE BILL', 1358],
  ['2026-11-18', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 6000],
  ['2026-11-18', 'EXPENSE', 'FOODING BILL', 15830],
  ['2026-11-18', 'EXPENSE', 'INTERTAINMENT BILL', 2150],
  ['2026-11-18', 'EXPENSE', 'INTERTAINMENT BILL-02', 3445],
  ['2026-11-18', 'EXPENSE', 'CONVEYANCE BILL', 820],
  ['2026-11-18', 'EXPENSE', 'CONVEYANCE BILL', 120],
  ['2026-11-18', 'EXPENSE', 'CONVEYANCE BILL', 580],
  ['2026-11-21', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5545],
  ['2026-11-21', 'EXPENSE', 'FOODING BILL', 13780],
  ['2026-11-21', 'EXPENSE', 'INTERTAINMENT BILL', 3350],
  ['2026-11-21', 'EXPENSE', 'INTERTAINMENT BILL-02', 8175],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 210],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 600],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 3590],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 400],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 19300],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 110815],
  ['2026-11-21', 'EXPENSE', 'REPAIR & MAINT', 1430],
  ['2026-11-21', 'EXPENSE', 'CONVEYANCE BILL', 16500],
  ['2026-11-21', 'EXPENSE', 'CONVEYANCE BILL', 106500],
  ['2026-11-19', 'CASH', '', 3285668],
  ['2026-11-19', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5497],
  ['2026-11-19', 'EXPENSE', 'FOODING BILL', 18140],
  ['2026-11-19', 'EXPENSE', 'INTERTAINMENT BILL', 1380],
  ['2026-11-19', 'EXPENSE', 'INTERTAINMENT BILL-02', 8790],
  ['2026-11-19', 'EXPENSE', 'CONVEYANCE BILL', 774],
  ['2026-11-22', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5400],
  ['2026-11-22', 'EXPENSE', 'FOODING BILL', 9420],
  ['2026-11-22', 'EXPENSE', 'INTERTAINMENT BILL', 1050],
  ['2026-11-22', 'EXPENSE', 'INTERTAINMENT BILL-02', 7895],
  ['2026-11-22', 'EXPENSE', 'CONVEYANCE BILL', 1000],
  ['2026-11-22', 'EXPENSE', 'CONVEYANCE BILL', 450],
  ['2026-11-22', 'EXPENSE', 'FOODING BILL', 2000],
  ['2026-11-22', 'EXPENSE', 'POST TICKET', 4040],
  ['2026-11-23', 'EXPENSE', 'FUEL & LUBRICANT (GENARETOR)', 135000],
  ['2026-11-23', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 6000],
  ['2026-11-23', 'EXPENSE', 'FOODING BILL', 10490],
  ['2026-11-23', 'EXPENSE', 'INTERTAINMENT BILL', 2960],
  ['2026-11-23', 'EXPENSE', 'INTERTAINMENT BILL-02', 5940],
  ['2026-11-23', 'EXPENSE', 'REPAIR & MAINT', 320],
  ['2026-11-23', 'EXPENSE', 'MEDICAL BILL', 490],
  ['2026-11-23', 'EXPENSE', 'TRANSPORT BILL', 3000],
  ['2026-11-23', 'EXPENSE', 'CONVEYANCE BILL', 6000],
  ['2026-11-23', 'EXPENSE', 'ELECTRIC BILL', 1607153],
  ['2026-11-23', 'EXPENSE', 'GAS BILL', 978515],
  ['2026-11-24', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 3810],
  ['2026-11-24', 'EXPENSE', 'FOODING BILL', 22930],
  ['2026-11-24', 'EXPENSE', 'INTERTAINMENT BILL', 1850],
  ['2026-11-24', 'EXPENSE', 'INTERTAINMENT BILL-02', 9670],
  ['2026-11-24', 'EXPENSE', 'LOCAL ACCESSORIES', 840],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 489],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 600],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 1120],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 480],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 2400],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 3000],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 10000],
  ['2026-11-24', 'EXPENSE', 'CONVEYANCE BILL', 68500],
  ['2026-11-25', 'EXPENSE', 'FOODING BILL', 13170],
  ['2026-11-25', 'EXPENSE', 'INTERTAINMENT BILL', 2810],
  ['2026-11-25', 'EXPENSE', 'INTERTAINMENT BILL-02', 2675],
  ['2026-11-25', 'EXPENSE', 'CONVEYANCE BILL', 220],
  ['2026-11-25', 'EXPENSE', 'CONVEYANCE BILL', 380],
  ['2026-11-25', 'EXPENSE', 'REPAIR & MAINT', 620],
  ['2026-11-25', 'EXPENSE', 'LOCAL ACCESSORIES', 480],
  ['2026-11-25', 'EXPENSE', 'MEDICAL BILL', 5020],
  ['2026-11-25', 'EXPENSE', 'FOODING BILL', 9170],
  ['2026-11-26', 'EXPENSE', 'FOODING BILL', 20630],
  ['2026-11-26', 'EXPENSE', 'INTERTAINMENT BILL', 2400],
  ['2026-11-26', 'EXPENSE', 'INTERTAINMENT BILL-02', 14650],
  ['2026-11-26', 'EXPENSE', 'REPAIR & MAINT', 70],
  ['2026-11-26', 'EXPENSE', 'TRANSPORT BILL', 3500],
  ['2026-11-26', 'EXPENSE', 'CONVEYANCE BILL', 170],
  ['2026-11-26', 'EXPENSE', 'CONVEYANCE BILL', 3000],
  ['2026-11-26', 'EXPENSE', 'CONVEYANCE BILL', 77000],
  ['2026-11-28', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 7350],
  ['2026-11-28', 'EXPENSE', 'FOODING BILL', 12900],
  ['2026-11-28', 'EXPENSE', 'INTERTAINMENT BILL', 1700],
  ['2026-11-28', 'EXPENSE', 'INTERTAINMENT BILL-02', 3020],
  ['2026-11-28', 'EXPENSE', 'MISS C EXPENSES', 2558],
  ['2026-11-28', 'EXPENSE', 'REPAIR & MAINT', 100],
  ['2026-11-28', 'EXPENSE', 'FOODING BILL', 10300],
  ['2026-11-28', 'EXPENSE', 'CONVEYANCE BILL', 240],
  ['2026-11-28', 'EXPENSE', 'CONVEYANCE BILL', 120],
  ['2026-11-28', 'EXPENSE', 'CONVEYANCE BILL', 640],
  ['2026-11-28', 'EXPENSE', 'CONVEYANCE BILL', 7600],
  ['2026-11-28', 'EXPENSE', 'CONVEYANCE BILL', 7773],
  ['2026-11-29', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 6800],
  ['2026-11-29', 'EXPENSE', 'FOODING BILL', 6430],
  ['2026-11-29', 'EXPENSE', 'INTERTAINMENT BILL', 1280],
  ['2026-11-29', 'EXPENSE', 'INTERTAINMENT BILL-02', 5160],
  ['2026-11-29', 'EXPENSE', 'CONVEYANCE BILL', 730],
  ['2026-11-30', 'CASH', '', 24000],
  ['2026-11-30', 'EXPENSE', 'FUEL & LUBRICANT (COVER VAN-2)', 5920],
  ['2026-11-30', 'CASH', '', 10000],
  ['2026-11-30', 'EXPENSE', 'FOODING BILL', 18200],
  ['2026-11-30', 'EXPENSE', 'INTERTAINMENT BILL', 1650],
  ['2026-11-30', 'EXPENSE', 'INTERTAINMENT BILL-02', 8935],
  ['2026-11-30', 'EXPENSE', 'FOODING BILL', 28348],
  ['2026-11-30', 'EXPENSE', 'FACTORY MAINT', 6160],
  ['2026-11-30', 'EXPENSE', 'ELECTIRC ITEM', 25270],
  ['2026-11-30', 'EXPENSE', 'FACTORY MAINT', 3390],
  ['2026-11-30', 'EXPENSE', 'REPAIR & MAINT', 4500],
  ['2026-11-30', 'EXPENSE', 'REPAIR & MAINT', 2010],
  ['2026-11-30', 'EXPENSE', 'CONVEYANCE BILL', 1080],
  ['2026-11-30', 'EXPENSE', 'CONVEYANCE BILL', 5000],
  ['2026-11-30', 'EXPENSE', 'CONVEYANCE BILL', 7540],
  ['2026-11-30', 'EXPENSE', 'CONVEYANCE BILL', 35000],
  ['2026-11-30', 'EXPENSE', 'CONVEYANCE BILL', 300],
  ['2026-11-30', 'EXPENSE', 'TRANSPORT BILL', 6000],
]

const SEED_RECORDS = SEED_ROWS.map(([date, type, head, amount], index) => ({
  id: index + 1,
  date,
  type,
  head,
  amount,
  comments: '',
}))

// the month of the static data (opened first, and restored by "Clear Filter")
const TEST_MONTH = '2026-11'

// Expense heads already used in the petty cash sheet. They are the first
// suggestions; heads saved before (from the API) are added to this list.
const DEFAULT_HEADS = [
  'CONVEYANCE BILL',
  'ELECTRIC BILL',
  'ELECTRIC ITEM',
  'FACTORY MAINT',
  'FOODING BILL',
  'FUEL & LUBRICANT (COVER VAN-2)',
  'FUEL & LUBRICANT (GENARETOR)',
  'FUEL & LUBRICANT GM',
  'GAS BILL',
  'INTERNET BILL',
  'INTERTAINMENT BILL',
  'INTERTAINMENT BILL-02',
  'LOCAL ACCESSORIES',
  'MEDICAL BILL',
  'MISS C EXPENSES',
  'POST TICKET',
  'REPAIR & MAINT',
  'SEWING M/C RENT',
  'STATIONARY',
  'TIFFIN BILL',
  'TRANSPORT BILL',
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

// One tab per factory. Each factory keeps its own entries and filters.
//   name               = text on the tab
//   company / address  = printed on top of the Excel and PDF files
//   seed               = starting data (the November test sheet belongs to Apparel Today)
const FACTORIES = [
  {
    key: 'act',
    name: 'Advanced Composite Tex. Ltd.',
    company: 'ADVANCED COMPOSITE TEXTILE LIMITED',
    address: 'KASHOR, MASTER BARI, BHALUKA, MYMENSHING',
    seed: [],
  },
  {
    key: 'atl',
    name: 'Apparel Today Ltd.',
    company: 'APPAREL TODAY LTD.',
    address: 'GOHAILBARI, MACHINEPAR, JIRANI, SAVAR, ASHULIYA',
    seed: SEED_RECORDS,
  },
  {
    key: 'mango',
    name: 'Mango Tex.',
    company: 'MANGO TEX LIMITED',
    address: 'TONGA BARI, ASHULIA, SAVAR, DHAKA-1341',
    seed: [],
  },
  {
    key: 'sm',
    name: 'SM Sourcing',
    company: 'SM SOURCING',
    address: 'BAIMILE, KONABARI, GAZIPUR',
    seed: [],
  },
]

// factory tab that is open when the page loads
const DEFAULT_FACTORY = 'atl'

const fileSafe = (text) =>
  text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')

// Date buttons of the Daily Report
const REPORT_PRESETS = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'thisWeek', label: 'This Week' },
  { key: 'lastWeek', label: 'Last Week' },
  { key: 'thisMonth', label: 'This Month' },
  { key: 'custom', label: 'Custom Date' },
]

// first day of the week: 0 = Sunday, 1 = Monday, 6 = Saturday
const WEEK_START = 6

const DAILY_TITLE = 'DAILY PETTY CASH CHECK REPORT'
const SUMMARY_TITLE = 'EXPENSES SUMMARY REPORT'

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

const pad = (n) => String(n).padStart(2, '0')

const toISO = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

const todayISO = () => toISO(new Date())

const monthStartOf = (iso) => `${iso.slice(0, 7)}-01`

const monthEndOf = (ym) => {
  const [year, month] = ym.split('-').map(Number)

  return toISO(new Date(year, month, 0))
}

const fmtDate = (iso) => {
  if (!iso) return ''

  const [year, month, day] = iso.split('-')

  return `${day}-${MONTHS[Number(month) - 1]}-${year}`
}

const addDays = (iso, days) => {
  const [year, month, day] = iso.split('-').map(Number)

  return toISO(new Date(year, month - 1, day + days))
}

const weekStartOf = (iso) => {
  const [year, month, day] = iso.split('-').map(Number)
  const weekDay = new Date(year, month - 1, day).getDay()

  return addDays(iso, -((weekDay - WEEK_START + 7) % 7))
}

// from / to of a date button (null = use the dates kept in state)
const getPresetRange = (preset, today) => {
  switch (preset) {
    case 'today':
      return { from: today, to: today }

    case 'yesterday': {
      const yesterday = addDays(today, -1)

      return { from: yesterday, to: yesterday }
    }

    case 'thisWeek': {
      const from = weekStartOf(today)

      return { from, to: addDays(from, 6) }
    }

    case 'lastWeek': {
      const from = addDays(weekStartOf(today), -7)

      return { from, to: addDays(from, 6) }
    }

    case 'thisMonth':
      return {
        from: monthStartOf(today),
        to: monthEndOf(today.slice(0, 7)),
      }

    default:
      return null
  }
}

const normalizeHead = (value) =>
  String(value ?? '').replace(/\s+/g, ' ').trim().toUpperCase()

const periodLabel = (from, to) => {
  if (!from || !to) return ''

  if (from === to) return fmtDate(from).toUpperCase()

  if (
    from.slice(0, 7) === to.slice(0, 7) &&
    from.endsWith('-01') &&
    to === monthEndOf(from.slice(0, 7))
  ) {
    return `${MONTHS[Number(from.slice(5, 7)) - 1].toUpperCase()}-${from.slice(2, 4)}`
  }

  return `${fmtDate(from).toUpperCase()} TO ${fmtDate(to).toUpperCase()}`
}

// Day by day report.
//   opening of a day = closing of the previous day
//   (or the opening balance entered for that day, when there is one)
//   closing of a day = opening + cash received - expenses
const buildReport = (records, startBalance) => {
  const byDate = new Map()

  records.forEach((record) => {
    if (!record.date) return

    if (!byDate.has(record.date)) {
      byDate.set(record.date, {
        date: record.date,
        override: null,
        cash: [],
        expenses: [],
      })
    }

    const day = byDate.get(record.date)

    if (record.type === 'OPENING') {
      day.override = record.amount
    } else if (record.type === 'CASH') {
      day.cash.push(record)
    } else if (record.type === 'EXPENSE') {
      day.expenses.push(record)
    }
  })

  const days = Array.from(byDate.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  )

  let running = num(startBalance)

  days.forEach((day) => {
    day.opening = day.override !== null ? day.override : running
    day.cashTotal = day.cash.reduce((sum, r) => sum + r.amount, 0)
    day.expenseTotal = day.expenses.reduce((sum, r) => sum + r.amount, 0)
    day.closing = day.opening + day.cashTotal - day.expenseTotal

    running = day.closing
  })

  const totals = {
    opening: days.length > 0 ? days[0].opening : num(startBalance),
    cash: days.reduce((sum, d) => sum + d.cashTotal, 0),
    expense: days.reduce((sum, d) => sum + d.expenseTotal, 0),
    bills: days.reduce((sum, d) => sum + d.expenses.length, 0),
    closing: running,
  }

  return { days, totals }
}

// Records of a date range + the closing balance before the range.
const getRange = (all, from, to) => {
  const before = all.filter((record) => record.date < from)

  return {
    records: all.filter(
      (record) => record.date >= from && record.date <= to,
    ),
    openingBalance:
      before.length > 0 ? buildReport(before, 0).totals.closing : 0,
  }
}

// Table lines of one day (used by the screen, Excel and PDF)
const dayLines = (day) => {
  const lines = [
    ...day.cash.map((item) => ({ ...item, kind: 'cash' })),
    ...day.expenses.map((item) => ({ ...item, kind: 'expense' })),
  ]

  return lines.length > 0 ? lines : [{ kind: 'empty' }]
}

// --------------------------------------------------
// EXCEL EXPORT
// --------------------------------------------------

const XL_MONEY = '#,##0.##'

const XL_BORDER = {
  top: { style: 'thin' },
  left: { style: 'thin' },
  bottom: { style: 'thin' },
  right: { style: 'thin' },
}

const createSheet = async (sheetName, factory, title, subtitle, columns) => {
  const module = await import('exceljs')
  const ExcelJS = module.default || module

  const workbook = new ExcelJS.Workbook()

  const sheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9, // A4
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  })

  sheet.columns = columns.map((column) => ({ width: column.width }))

  // company name, address, report title, period
  ;[
    { text: factory.company, font: { bold: true, size: 16 } },
    { text: factory.address, font: { size: 10 } },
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
    cell.alignment = { horizontal: 'center', vertical: 'middle' }
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE2E8F0' },
    }
  })

  // keep the header visible while scrolling and on every printed page
  sheet.views = [{ state: 'frozen', ySplit: header.number }]
  sheet.pageSetup.printTitlesRow = `${header.number}:${header.number}`

  return { workbook, sheet, headerRow: header.number }
}

const styleRow = (row, columnCount, moneyColumns, bold = false) => {
  for (let i = 1; i <= columnCount; i += 1) {
    const cell = row.getCell(i)

    cell.border = XL_BORDER
    cell.alignment = { vertical: 'middle' }

    if (bold) cell.font = { bold: true }
    if (moneyColumns.includes(i)) cell.numFmt = XL_MONEY
  }
}

const downloadWorkbook = async (workbook, fileName) => {
  const buffer = await workbook.xlsx.writeBuffer()

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const exportDailyExcel = async ({ factory, report, period, fileName }) => {
  const { workbook, sheet, headerRow } = await createSheet(
    'Daily Report',
    factory,
    DAILY_TITLE,
    period,
    [
      { header: 'DATE', width: 14 },
      { header: 'OPENING BALANCE', width: 20 },
      { header: 'CASH RECEIVED', width: 18 },
      { header: 'EXPENSES', width: 38 },
      { header: 'AMOUNT', width: 16 },
      { header: 'COMMENTS', width: 30 },
    ],
  )

  const money = [2, 3, 5]

  report.days.forEach((day) => {
    const lines = dayLines(day)
    const start = sheet.rowCount + 1

    lines.forEach((line, index) => {
      const row = sheet.addRow([
        index === 0 ? fmtDate(day.date) : null,
        index === 0 ? day.opening : null,
        line.kind === 'cash' ? line.amount : null,
        line.kind === 'expense' ? line.head : null,
        line.kind === 'expense' ? line.amount : null,
        line.comments || null,
      ])

      styleRow(row, 6, money)
    })

    if (lines.length > 1) {
      const end = start + lines.length - 1

      sheet.mergeCells(start, 1, end, 1)
      sheet.mergeCells(start, 2, end, 2)
    }
  })

  const first = headerRow + 1
  const last = sheet.rowCount

  const totalRow = sheet.addRow([
    'TOTAL',
    report.totals.opening,
    { formula: `SUM(C${first}:C${last})`, result: report.totals.cash },
    null,
    { formula: `SUM(E${first}:E${last})`, result: report.totals.expense },
    null,
  ])

  styleRow(totalRow, 6, money, true)

  const closingRow = sheet.addRow([
    'OPENING BALANCE FOR NEXT DAY',
    null,
    null,
    null,
    report.totals.closing,
    null,
  ])

  styleRow(closingRow, 6, money, true)
  sheet.mergeCells(closingRow.number, 1, closingRow.number, 4)
  closingRow.getCell(1).alignment = { horizontal: 'right' }

  await downloadWorkbook(workbook, `${fileName}.xlsx`)
}

const exportSummaryExcel = async ({
  factory,
  rows,
  totals,
  shownTotals,
  period,
  fileName,
}) => {
  const { workbook, sheet, headerRow } = await createSheet(
    'Summary Report',
    factory,
    SUMMARY_TITLE,
    period,
    [
      { header: 'SL', width: 8 },
      { header: 'EXPENSES', width: 42 },
      { header: 'BILLS', width: 12 },
      { header: 'AMOUNT', width: 20 },
      { header: '% OF TOTAL', width: 15 },
    ],
  )

  rows.forEach((item, index) => {
    const row = sheet.addRow([
      index + 1,
      item.head,
      item.bills,
      item.amount,
      totals.expense > 0 ? item.amount / totals.expense : 0,
    ])

    styleRow(row, 5, [4])
    row.getCell(5).numFmt = '0.0%'
  })

  const first = headerRow + 1
  const last = sheet.rowCount

  const totalRow = sheet.addRow([
    'GRAND TOTAL',
    null,
    { formula: `SUM(C${first}:C${last})`, result: shownTotals.bills },
    { formula: `SUM(D${first}:D${last})`, result: shownTotals.amount },
    null,
  ])

  styleRow(totalRow, 5, [4], true)
  sheet.mergeCells(totalRow.number, 1, totalRow.number, 2)

  sheet.addRow([])

  ;[
    ['Opening Balance', totals.opening],
    ['Cash Received', totals.cash],
    ['Total Expenses', totals.expense],
    ['Closing Balance', totals.closing],
  ].forEach(([label, value]) => {
    const row = sheet.addRow([null, label, null, value])

    row.getCell(2).font = { bold: true }
    row.getCell(4).numFmt = XL_MONEY
  })

  await downloadWorkbook(workbook, `${fileName}.xlsx`)
}

// --------------------------------------------------
// PDF EXPORT
// --------------------------------------------------

const createPdf = async (factory, title, subtitle) => {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const center = doc.internal.pageSize.getWidth() / 2

  let y = 12

  const write = (text, size, style, gap) => {
    doc.setFont('helvetica', style)
    doc.setFontSize(size)
    doc.text(text, center, y, { align: 'center' })
    y += gap
  }

  write(factory.company, 15, 'bold', 5)
  if (factory.address) write(factory.address, 9, 'normal', 6)
  write(title, 11, 'bold', 5)
  write(subtitle, 9, 'normal', 4)

  return { doc, autoTable, startY: y }
}

const PDF_TABLE = {
  theme: 'grid',
  margin: { left: 8, right: 8, top: 10, bottom: 12 },
  styles: {
    fontSize: 8,
    cellPadding: 1.4,
    lineColor: [148, 163, 184],
    lineWidth: 0.1,
    textColor: [15, 23, 42],
  },
  headStyles: {
    fillColor: [226, 232, 240],
    fontStyle: 'bold',
    halign: 'center',
  },
  footStyles: { fillColor: [241, 245, 249], fontStyle: 'bold' },
  showFoot: 'lastPage',
}

const savePdf = (doc, fileName) => {
  const pages = doc.getNumberOfPages()
  const width = doc.internal.pageSize.getWidth()
  const height = doc.internal.pageSize.getHeight()

  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page)
    doc.setFontSize(8)
    doc.text(`Page ${page} of ${pages}`, width - 8, height - 6, {
      align: 'right',
    })
  }

  doc.save(`${fileName}.pdf`)
}

const right = (content) => ({ content, styles: { halign: 'right' } })

const exportDailyPdf = async ({ factory, report, period, fileName }) => {
  const { doc, autoTable, startY } = await createPdf(
    factory,
    DAILY_TITLE,
    period,
  )

  // the date is repeated on every line so it stays readable after a page break
  const body = report.days.flatMap((day) =>
    dayLines(day).map((line, index) => [
      fmtDate(day.date),
      index === 0 ? fmtMoney(day.opening) : '',
      line.kind === 'cash' ? fmtMoney(line.amount) : '',
      line.kind === 'expense' ? line.head : '',
      line.kind === 'expense' ? fmtMoney(line.amount) : '',
      line.comments || '',
    ]),
  )

  autoTable(doc, {
    ...PDF_TABLE,
    startY,
    head: [[
      'DATE', 'OPENING BALANCE', 'CASH RECEIVED',
      'EXPENSES', 'AMOUNT', 'COMMENTS',
    ]],
    body,
    foot: [
      [
        'TOTAL',
        right(fmtMoney(report.totals.opening)),
        right(fmtMoney(report.totals.cash)),
        '',
        right(fmtMoney(report.totals.expense)),
        '',
      ],
      [
        {
          content: 'OPENING BALANCE FOR NEXT DAY',
          colSpan: 4,
          styles: { halign: 'right' },
        },
        right(fmtMoney(report.totals.closing)),
        '',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 21 },
      1: { cellWidth: 25, halign: 'right' },
      2: { cellWidth: 23, halign: 'right' },
      3: { cellWidth: 62 },
      4: { cellWidth: 23, halign: 'right' },
      5: { cellWidth: 'auto' },
    },
  })

  savePdf(doc, fileName)
}

const exportSummaryPdf = async ({
  factory,
  rows,
  totals,
  shownTotals,
  period,
  fileName,
}) => {
  const { doc, autoTable, startY } = await createPdf(
    factory,
    SUMMARY_TITLE,
    period,
  )

  autoTable(doc, {
    ...PDF_TABLE,
    startY,
    head: [['SL', 'EXPENSES', 'BILLS', 'AMOUNT', '% OF TOTAL']],
    body: rows.map((row, index) => [
      index + 1,
      row.head,
      row.bills,
      fmtMoney(row.amount),
      totals.expense > 0
        ? `${((row.amount / totals.expense) * 100).toFixed(1)}%`
        : '-',
    ]),
    foot: [[
      { content: 'GRAND TOTAL', colSpan: 2, styles: { halign: 'center' } },
      { content: shownTotals.bills, styles: { halign: 'center' } },
      right(fmtMoney(shownTotals.amount)),
      '',
    ]],
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 35, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
    },
  })

  autoTable(doc, {
    ...PDF_TABLE,
    startY: doc.lastAutoTable.finalY + 6,
    tableWidth: 90,
    pageBreak: 'avoid',
    body: [
      ['Opening Balance', right(fmtMoney(totals.opening))],
      ['Cash Received', right(fmtMoney(totals.cash))],
      ['Total Expenses', right(fmtMoney(totals.expense))],
      ['Closing Balance', right(fmtMoney(totals.closing))],
    ],
  })

  savePdf(doc, fileName)
}

// --------------------------------------------------
// SMALL UI PARTS
// --------------------------------------------------

// skinny, wide cards: icon on the left, label and value on the right
const SummaryCards = ({ cards, loading }) => (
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

            {loading ? (
              <div className="h-4 w-20 mt-0.5 bg-slate-200 rounded animate-pulse" />
            ) : (
              <p className="text-lg font-bold text-slate-800 leading-tight truncate">
                {value}
                {card.sub && (
                  <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                    {card.sub}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
      )
    })}
  </div>
)

// Table box that fits the screen (same method as the Balance Sheet page):
// window height - top of the table, corrected for the app zoom.
const MIN_TABLE_HEIGHT = 300
const BOTTOM_RESERVE = 60 // space for the "Showing ..." line under the table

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

    // not on screen (another factory / app tab is open)
    if (!el || !el.offsetWidth) return

    const viewHeight =
      (window.visualViewport && window.visualViewport.height) ||
      window.innerHeight

    const scale = getZoomScale(el)

    // add the scrolled distance, so scrolling does not change the height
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

    // catches zoom changes, tab switches and layout changes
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

// --------------------------------------------------
// ADD PETTY CASH REPORT MODAL
// --------------------------------------------------

const PettyCashModal = ({ heads, defaultDate, onClose, onSaved }) => {
  const idRef = useRef(1)

  const nextId = () => {
    idRef.current += 1
    return idRef.current
  }

  const [date, setDate] = useState(defaultDate)
  const [opening, setOpening] = useState('')

  const [cashRows, setCashRows] = useState([])

  const [expenseRows, setExpenseRows] = useState([
    { id: 1, head: '', amount: '', comments: '' },
  ])

  const [error, setError] = useState('')

  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose()
    }

    document.addEventListener('keydown', handleKey)

    return () => document.removeEventListener('keydown', handleKey)
  }, [onClose])

  const cashTotal = cashRows.reduce((sum, row) => sum + num(row.amount), 0)

  const expenseTotal = expenseRows.reduce(
    (sum, row) => sum + num(row.amount),
    0,
  )

  const addCashRow = () =>
    setCashRows((previous) => [
      ...previous,
      { id: nextId(), amount: '', comments: '' },
    ])

  const addExpenseRow = () =>
    setExpenseRows((previous) => [
      ...previous,
      { id: nextId(), head: '', amount: '', comments: '' },
    ])

  const updateCash = (id, field, value) =>
    setCashRows((previous) =>
      previous.map((row) =>
        row.id === id ? { ...row, [field]: value } : row,
      ),
    )

  const updateExpense = (id, field, value) =>
    setExpenseRows((previous) =>
      previous.map((row) =>
        row.id === id ? { ...row, [field]: value } : row,
      ),
    )

  const removeCash = (id) =>
    setCashRows((previous) => previous.filter((row) => row.id !== id))

  const removeExpense = (id) =>
    setExpenseRows((previous) =>
      previous.length === 1
        ? [{ id: nextId(), head: '', amount: '', comments: '' }]
        : previous.filter((row) => row.id !== id),
    )

  const handleSave = () => {
    setError('')

    if (!date) {
      setError('Please select a date.')
      return
    }

    let openingBalance = null

    if (opening.trim() !== '') {
      openingBalance = Number(opening)

      if (!Number.isFinite(openingBalance) || openingBalance < 0) {
        setError('Opening balance must be a valid number.')
        return
      }
    }

    const cashReceived = []

    for (let i = 0; i < cashRows.length; i += 1) {
      const row = cashRows[i]

      if (row.amount === '' && !row.comments.trim()) continue

      const amount = Number(row.amount)

      if (!(amount > 0)) {
        setError(`Cash received row ${i + 1}: enter a valid amount.`)
        return
      }

      cashReceived.push({
        amount,
        comments: row.comments.trim(),
      })
    }

    const expenses = []

    for (let i = 0; i < expenseRows.length; i += 1) {
      const row = expenseRows[i]

      if (!row.head.trim() && row.amount === '' && !row.comments.trim()) {
        continue
      }

      const head = normalizeHead(row.head)
      const amount = Number(row.amount)

      if (!head) {
        setError(`Expense row ${i + 1}: enter the expense name.`)
        return
      }

      if (!(amount > 0)) {
        setError(`Expense row ${i + 1}: enter a valid amount.`)
        return
      }

      expenses.push({
        head,
        amount,
        comments: row.comments.trim(),
      })
    }

    if (
      openingBalance === null &&
      cashReceived.length === 0 &&
      expenses.length === 0
    ) {
      setError('Add an opening balance, cash received or at least one expense.')
      return
    }

    onSaved(date, { openingBalance, cashReceived, expenses })
  }

  const inputClass =
    'w-full text-sm border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400'

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 p-3">
      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-xl shadow-2xl border border-slate-300 flex flex-col">
        {/* MODAL HEADER */}

        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50 rounded-t-xl">
          <div className="flex items-center gap-2 text-slate-900">
            <Wallet size={20} className="text-amber-600" />

            <h3 className="text-base font-bold">Add Petty Cash Report</h3>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-slate-500 hover:bg-slate-200"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* MODAL BODY */}

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          <ErrorBar message={error} />

          <datalist id="petty-cash-heads">
            {heads.map((head) => (
              <option key={head} value={head} />
            ))}
          </datalist>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Date
              </label>

              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Opening Balance (optional)
              </label>

              <input
                type="number"
                min="0"
                step="any"
                value={opening}
                onChange={(event) => setOpening(event.target.value)}
                placeholder="Empty = previous day's closing balance"
                className={inputClass}
              />
            </div>
          </div>

          {/* CASH RECEIVED */}

          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Banknote size={16} className="text-emerald-600" />
                Cash Received
              </h4>

              <button
                onClick={addCashRow}
                className="flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 px-2.5 py-1.5 rounded-lg border border-emerald-200"
              >
                <Plus size={14} />
                Add Cash
              </button>
            </div>

            {cashRows.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                No cash received for this date.
              </p>
            ) : (
              <div className="space-y-2">
                {cashRows.map((row, index) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-[28px_1fr_1.5fr_32px] gap-2 items-center"
                  >
                    <span className="text-xs text-slate-400 text-center">
                      {index + 1}
                    </span>

                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={row.amount}
                      onChange={(event) =>
                        updateCash(row.id, 'amount', event.target.value)
                      }
                      placeholder="Amount"
                      className={inputClass}
                    />

                    <input
                      type="text"
                      value={row.comments}
                      onChange={(event) =>
                        updateCash(row.id, 'comments', event.target.value)
                      }
                      placeholder="Comments"
                      className={inputClass}
                    />

                    <button
                      onClick={() => removeCash(row.id)}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                      aria-label="Remove cash row"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* EXPENSES */}

          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <Receipt size={16} className="text-red-600" />
                Expenses
              </h4>

              <button
                onClick={addExpenseRow}
                className="flex items-center gap-1 text-xs font-semibold text-amber-700 hover:bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200"
              >
                <Plus size={14} />
                Add Expense
              </button>
            </div>

            <div className="space-y-2">
              {expenseRows.map((row, index) => (
                <div
                  key={row.id}
                  className="grid grid-cols-[28px_2fr_1fr_1.5fr_32px] gap-2 items-center"
                >
                  <span className="text-xs text-slate-400 text-center">
                    {index + 1}
                  </span>

                  <input
                    type="text"
                    list="petty-cash-heads"
                    value={row.head}
                    onChange={(event) =>
                      updateExpense(row.id, 'head', event.target.value)
                    }
                    placeholder="Expense name"
                    className={inputClass}
                  />

                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={row.amount}
                    onChange={(event) =>
                      updateExpense(row.id, 'amount', event.target.value)
                    }
                    placeholder="Amount"
                    className={inputClass}
                  />

                  <input
                    type="text"
                    value={row.comments}
                    onChange={(event) =>
                      updateExpense(row.id, 'comments', event.target.value)
                    }
                    placeholder="Comments"
                    className={inputClass}
                  />

                  <button
                    onClick={() => removeExpense(row.id)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                    aria-label="Remove expense row"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* MODAL FOOTER */}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3 border-t border-slate-200 bg-slate-50 rounded-b-xl">
          <div className="flex items-center gap-4 text-xs font-semibold">
            <span className="text-emerald-700">
              Cash: {fmtMoney(cashTotal)}
            </span>

            <span className="text-red-700">
              Expenses: {fmtMoney(expenseTotal)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              onClick={onClose}
              className="text-sm font-medium text-slate-700 hover:bg-slate-200 px-4 py-2 rounded-lg border border-slate-300 bg-white"
            >
              Cancel
            </button>

            <button
              onClick={handleSave}
              className="flex items-center gap-1.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-lg shadow-sm"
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
// ONE FACTORY (same design for every factory)
// --------------------------------------------------

const FactoryPettyCash = ({ factory, factoryTabs }) => {
  const today = todayISO()

  const defaultFrom = `${TEST_MONTH}-01`
  const defaultTo = monthEndOf(TEST_MONTH)

  const [activeTab, setActiveTab] = useState('daily')
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [exporting, setExporting] = useState('')
  const [exportError, setExportError] = useState('')

  // ----- static data store of this factory (no API) -----
  const [records, setRecords] = useState(factory.seed)
  const idRef = useRef(factory.seed.length)

  // ----- Daily report filters -----
  // preset '' = default view (month of the test data), no button selected
  const [reportPreset, setReportPreset] = useState('')
  const [reportDates, setReportDates] = useState({
    from: defaultFrom,
    to: defaultTo,
  })

  const { from: reportFrom, to: reportTo } =
    getPresetRange(reportPreset, today) || reportDates

  // ----- Summary report filters -----
  const [summaryMode, setSummaryMode] = useState('monthly')
  const [summaryDate, setSummaryDate] = useState(defaultFrom)
  const [summaryMonth, setSummaryMonth] = useState(TEST_MONTH)
  const [customFrom, setCustomFrom] = useState(defaultFrom)
  const [customTo, setCustomTo] = useState(defaultTo)
  const [summarySearch, setSummarySearch] = useState('')

  // --------------------------------------------------
  // CLEAR FILTERS
  // --------------------------------------------------

  const reportFiltered = reportPreset !== ''

  const summaryFiltered =
    summaryMode !== 'monthly' ||
    summaryDate !== defaultFrom ||
    summaryMonth !== TEST_MONTH ||
    customFrom !== defaultFrom ||
    customTo !== defaultTo ||
    summarySearch !== ''

  const clearReportFilters = () => {
    setReportPreset('')
    setReportDates({ from: defaultFrom, to: defaultTo })
  }

  const selectReportPreset = (preset) => {
    // "Custom Date" starts with the dates that are on the screen now
    if (preset === 'custom') {
      setReportDates({ from: reportFrom, to: reportTo })
    }

    setReportPreset(preset)
  }

  const clearSummaryFilters = () => {
    setSummaryMode('monthly')
    setSummaryDate(defaultFrom)
    setSummaryMonth(TEST_MONTH)
    setCustomFrom(defaultFrom)
    setCustomTo(defaultTo)
    setSummarySearch('')
  }

  // --------------------------------------------------
  // STATIC DATA
  // --------------------------------------------------

  // summary period (daily / monthly / custom)
  const summaryRange = useMemo(() => {
    if (summaryMode === 'daily') {
      return { from: summaryDate, to: summaryDate }
    }

    if (summaryMode === 'monthly') {
      if (!summaryMonth) return { from: '', to: '' }

      return {
        from: `${summaryMonth}-01`,
        to: monthEndOf(summaryMonth),
      }
    }

    return { from: customFrom, to: customTo }
  }, [summaryMode, summaryDate, summaryMonth, customFrom, customTo])

  const summaryRangeInvalid =
    !summaryRange.from ||
    !summaryRange.to ||
    summaryRange.from > summaryRange.to

  const reportRangeInvalid =
    !reportFrom || !reportTo || reportFrom > reportTo

  const reportData = useMemo(
    () =>
      reportRangeInvalid
        ? { records: [], openingBalance: 0 }
        : getRange(records, reportFrom, reportTo),
    [records, reportFrom, reportTo, reportRangeInvalid],
  )

  const summaryData = useMemo(
    () =>
      summaryRangeInvalid
        ? { records: [], openingBalance: 0 }
        : getRange(records, summaryRange.from, summaryRange.to),
    [records, summaryRange.from, summaryRange.to, summaryRangeInvalid],
  )

  // the refresh button only shows a short loading state (data is static)
  const reportLoading = refreshing
  const summaryLoading = refreshing

  const reportError = reportRangeInvalid
    ? 'Select both dates. "From" must be before or equal to "To".'
    : ''

  const summaryError = summaryRangeInvalid
    ? 'Select a valid period. "From" must be before or equal to "To".'
    : ''

  // notice auto hide
  useEffect(() => {
    if (!notice) return undefined

    const timer = setTimeout(() => setNotice(''), 3500)

    return () => clearTimeout(timer)
  }, [notice])

  // --------------------------------------------------
  // DERIVED DATA
  // --------------------------------------------------

  // expense name suggestions: default heads + heads already saved
  const allHeads = useMemo(() => {
    const set = new Set(DEFAULT_HEADS)

    records.forEach((record) => {
      if (record.type === 'EXPENSE' && record.head) set.add(record.head)
    })

    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [records])

  const report = useMemo(
    () => buildReport(reportData.records, reportData.openingBalance),
    [reportData],
  )

  const summaryReport = useMemo(
    () => buildReport(summaryData.records, summaryData.openingBalance),
    [summaryData],
  )

  // expense-wise totals of the selected period (highest first)
  const headTotals = useMemo(() => {
    const map = new Map()

    summaryData.records.forEach((record) => {
      if (record.type !== 'EXPENSE' || !record.head) return

      const current = map.get(record.head) || {
        head: record.head,
        bills: 0,
        amount: 0,
      }

      current.bills += 1
      current.amount += record.amount

      map.set(record.head, current)
    })

    return Array.from(map.values()).sort((a, b) => b.amount - a.amount)
  }, [summaryData])

  const summaryRows = useMemo(() => {
    const query = summarySearch.trim().toLowerCase()

    return headTotals.filter(
      (row) => !query || row.head.toLowerCase().includes(query),
    )
  }, [headTotals, summarySearch])

  const summaryShownTotals = useMemo(
    () => ({
      bills: summaryRows.reduce((sum, row) => sum + row.bills, 0),
      amount: summaryRows.reduce((sum, row) => sum + row.amount, 0),
    }),
    [summaryRows],
  )

  const topExpense = headTotals[0] || null

  // --------------------------------------------------
  // ACTIONS
  // --------------------------------------------------

  const handleRefresh = () => {
    setRefreshing(true)

    setTimeout(() => setRefreshing(false), 400)
  }

  const runExport = async (format, task) => {
    setExporting(format)
    setExportError('')

    try {
      await task()
    } catch (error) {
      console.error(error)
      setExportError('Export failed. Please try again.')
    } finally {
      setExporting('')
    }
  }

  // exports always use exactly what is filtered on the screen
  const dailyExportData = () => ({
    factory,
    report,
    period: `Period: ${periodLabel(reportFrom, reportTo)}`,
    fileName: `${fileSafe(factory.name)}_Petty_Cash_Report_${reportFrom}_to_${reportTo}`,
  })

  const summaryExportData = () => {
    const search = summarySearch.trim()

    return {
      factory,
      rows: summaryRows,
      totals: summaryReport.totals,
      shownTotals: summaryShownTotals,
      period: `Period: ${periodLabel(
        summaryRange.from,
        summaryRange.to,
      )}${search ? `  |  Search: ${search}` : ''}`,
      fileName: `${fileSafe(factory.name)}_Expense_Summary_${summaryRange.from}_to_${summaryRange.to}`,
    }
  }

  const handleSaved = (savedDate, entry) => {
    const makeId = () => {
      idRef.current += 1
      return idRef.current
    }

    const added = []

    if (entry.openingBalance !== null) {
      added.push({
        id: makeId(),
        date: savedDate,
        type: 'OPENING',
        head: '',
        amount: entry.openingBalance,
        comments: '',
      })
    }

    entry.cashReceived.forEach((item) => {
      added.push({
        id: makeId(),
        date: savedDate,
        type: 'CASH',
        head: '',
        amount: item.amount,
        comments: item.comments,
      })
    })

    entry.expenses.forEach((item) => {
      added.push({
        id: makeId(),
        date: savedDate,
        type: 'EXPENSE',
        head: item.head,
        amount: item.amount,
        comments: item.comments,
      })
    })

    setRecords((previous) => [...previous, ...added])

    setShowModal(false)
    setNotice('Petty cash report saved (test data only, lost on page reload).')

    // make sure the saved date is visible in the daily report
    if (savedDate < reportFrom || savedDate > reportTo) {
      setReportPreset('custom')
      setReportDates({
        from: monthStartOf(savedDate),
        to: monthEndOf(savedDate.slice(0, 7)),
      })
    }
  }

  // --------------------------------------------------
  // CARDS
  // --------------------------------------------------

  const dailyCards = [
    {
      key: 'opening',
      label: 'Opening Balance',
      icon: Landmark,
      color: 'blue',
      value: report.totals.opening,
    },
    {
      key: 'cash',
      label: 'Cash Received',
      icon: Banknote,
      color: 'emerald',
      value: report.totals.cash,
    },
    {
      key: 'expense',
      label: 'Total Expenses',
      icon: TrendingDown,
      color: 'red',
      value: report.totals.expense,
      sub: `${report.totals.bills} bill(s)`,
    },
    {
      key: 'closing',
      label: 'Next Day Opening',
      icon: Wallet,
      color: 'teal',
      value: report.totals.closing,
    },
    {
      key: 'days',
      label: 'Days With Entries',
      icon: FileText,
      color: 'purple',
      text: String(report.days.length),
    },
  ]

  const summaryCards = [
    {
      key: 'opening',
      label: 'Opening Balance',
      icon: Landmark,
      color: 'blue',
      value: summaryReport.totals.opening,
    },
    {
      key: 'cash',
      label: 'Cash Received',
      icon: Banknote,
      color: 'emerald',
      value: summaryReport.totals.cash,
    },
    {
      key: 'expense',
      label: 'Total Expenses',
      icon: TrendingDown,
      color: 'red',
      value: summaryReport.totals.expense,
      sub: `${summaryReport.totals.bills} bill(s)`,
    },
    {
      key: 'closing',
      label: 'Closing Balance',
      icon: Wallet,
      color: 'teal',
      value: summaryReport.totals.closing,
    },
    {
      key: 'top',
      label: 'Highest Expense',
      icon: Tag,
      color: 'amber',
      text: topExpense ? topExpense.head : '-',
      sub: topExpense ? fmtMoney(topExpense.amount) : null,
    },
  ]

  const dateInputClass =
    'text-sm border border-slate-300 rounded-lg px-3 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400'

  const thClass =
    'sticky top-0 z-20 bg-slate-100 text-slate-900 font-bold px-2 py-2.5 border-b-2 border-b-slate-400 border-r border-r-slate-300 text-center text-[11px] uppercase'

  // --------------------------------------------------
  // RENDER
  // --------------------------------------------------

  return (
    <div>
      {/* HEADER */}

      <div className="mb-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg md:text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Wallet className="text-amber-600" size={24} />
            PETTY CASH EXPENSES
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 px-4 py-2 rounded-lg border border-slate-300 bg-white disabled:opacity-60"
          >
            <RefreshCw
              size={15}
              className={refreshing ? 'animate-spin' : ''}
            />
            Refresh
          </button>

          {activeTab === 'daily' && (
            <button
              onClick={() => setShowModal(true)}
              className="flex items-center gap-1.5 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 px-4 py-2 rounded-lg shadow-sm"
            >
              <Plus size={16} />
              Petty Cash Report
            </button>
          )}
        </div>
      </div>

      {/* SAVED NOTICE */}

      {notice && (
        <div className="mb-3 flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          <CheckCircle2 size={16} />
          {notice}
        </div>
      )}

      <ErrorBar message={exportError} />

      {/* TABS */}

      <div className="mb-2 flex items-center gap-1 border-b border-slate-200">
        {[
          { key: 'daily', label: 'Daily Report', icon: FileText },
          { key: 'summary', label: 'Summary Report', icon: BarChart3 },
        ].map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.key

          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 text-sm font-semibold px-4 py-1.5 -mb-px border-b-2 transition ${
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

      {/* ================= DAILY REPORT TAB ================= */}

      {activeTab === 'daily' && (
        <>
          <SummaryCards cards={dailyCards} loading={reportLoading} />

          {factoryTabs}

          {/* FILTERS */}

          <div className="mb-2 flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1 shrink-0">
              {REPORT_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  onClick={() => selectReportPreset(preset.key)}
                  aria-pressed={reportPreset === preset.key}
                  className={`text-sm font-semibold px-3 py-2 rounded-lg border ${
                    reportPreset === preset.key
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'bg-slate-50 border-slate-300 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {reportPreset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="From date"
                  value={reportFrom}
                  onChange={(event) =>
                    setReportDates({ from: event.target.value, to: reportTo })
                  }
                  className={dateInputClass}
                />

                <span className="text-sm text-slate-400">to</span>

                <input
                  type="date"
                  aria-label="To date"
                  value={reportTo}
                  onChange={(event) =>
                    setReportDates({ from: reportFrom, to: event.target.value })
                  }
                  className={dateInputClass}
                />
              </div>
            )}

            <ClearFilterButton
              onClick={clearReportFilters}
              disabled={!reportFiltered}
            />

            <div className="sm:ml-auto">
              <ExportButtons
                busy={exporting}
                disabled={reportLoading || report.days.length === 0}
                onExcel={() =>
                  runExport('excel', () => exportDailyExcel(dailyExportData()))
                }
                onPdf={() =>
                  runExport('pdf', () => exportDailyPdf(dailyExportData()))
                }
              />
            </div>
          </div>

          <ErrorBar message={reportError} />

          <ReportHeader
            title={DAILY_TITLE}
            period={periodLabel(reportFrom, reportTo)}
          />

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
                <col style={{ width: '11%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '27%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '23%' }} />
              </colgroup>

              <thead>
                <tr>
                  <th className={thClass}>Date</th>
                  <th className={thClass}>Opening Balance</th>
                  <th className={thClass}>Cash Received</th>
                  <th className={thClass}>Expenses</th>
                  <th className={thClass}>Amount</th>
                  <th className={`${thClass} border-r-0`}>Comments</th>
                </tr>
              </thead>

              <tbody>
                {reportLoading ? (
                  <tr>
                    <td colSpan={6} className="text-center text-slate-400 py-10">
                      <div className="flex flex-col items-center gap-2">
                        <Loader2
                          size={28}
                          className="animate-spin text-slate-300"
                        />

                        <p className="text-sm font-medium">
                          Loading petty cash report...
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : report.days.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-slate-400 py-10">
                      <p className="text-sm font-medium">
                        No petty cash records found for this date range.
                      </p>
                    </td>
                  </tr>
                ) : (
                  report.days.map((day) => {
                    const lines = dayLines(day)

                    return (
                      <React.Fragment key={day.date}>
                        {lines.map((line, index) => {
                          const first = index === 0

                          const cellBase = `px-3 py-2 border-b border-r border-slate-200 align-middle ${
                            first ? 'border-t-2 border-t-slate-300' : ''
                          }`

                          return (
                            <tr
                              key={`${day.date}-${index}`}
                              className="hover:bg-amber-50/50 transition-colors"
                            >
                              {first && (
                                <td
                                  rowSpan={lines.length}
                                  className={`${cellBase} text-center font-semibold text-slate-800 bg-white`}
                                >
                                  {fmtDate(day.date)}
                                </td>
                              )}

                              {first && (
                                <td
                                  rowSpan={lines.length}
                                  className={`${cellBase} text-center font-mono text-slate-700 bg-white`}
                                >
                                  {fmtMoney(day.opening)}
                                </td>
                              )}

                              <td
                                className={`${cellBase} text-center font-mono text-emerald-700`}
                              >
                                {line.kind === 'cash' ? fmtMoney(line.amount) : ''}
                              </td>

                              <td className={`${cellBase} text-slate-700`}>
                                {line.kind === 'expense' ? line.head : ''}
                              </td>

                              <td
                                className={`${cellBase} text-right font-mono text-slate-800`}
                              >
                                {line.kind === 'expense'
                                  ? fmtMoney(line.amount)
                                  : ''}
                              </td>

                              <td
                                className={`${cellBase} border-r-0 text-slate-500 break-words`}
                              >
                                {line.comments || ''}
                              </td>
                            </tr>
                          )
                        })}
                      </React.Fragment>
                    )
                  })
                )}
              </tbody>

              {!reportLoading && report.days.length > 0 && (
                <tfoot>
                  <tr className="font-bold text-slate-900">
                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center whitespace-nowrap">
                      TOTAL
                    </td>

                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center font-mono">
                      {fmtMoney(report.totals.opening)}
                    </td>

                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center font-mono">
                      {fmtMoney(report.totals.cash)}
                    </td>

                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300" />

                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono">
                      {fmtMoney(report.totals.expense)}
                    </td>

                    <td className="sticky bottom-10 z-20 h-10 bg-slate-100 px-3 border-t-2 border-t-slate-400" />
                  </tr>

                  <tr className="font-bold text-slate-900">
                    <td
                      colSpan={4}
                      className="sticky bottom-0 z-20 h-10 bg-amber-50 px-3 border-t border-t-slate-300 border-r border-r-slate-300 text-right whitespace-nowrap"
                    >
                      OPENING BALANCE FOR NEXT DAY --- &gt;&gt;&gt;
                    </td>

                    <td className="sticky bottom-0 z-20 h-10 bg-amber-50 px-3 border-t border-t-slate-300 border-r border-r-slate-300 text-right font-mono">
                      {fmtMoney(report.totals.closing)}
                    </td>

                    <td className="sticky bottom-0 z-20 h-10 bg-amber-50 px-3 border-t border-t-slate-300" />
                  </tr>
                </tfoot>
              )}
            </table>
          </FitTableBox>
        </>
      )}

      {/* ================= SUMMARY REPORT TAB ================= */}

      {activeTab === 'summary' && (
        <>
          <SummaryCards cards={summaryCards} loading={summaryLoading} />

          {factoryTabs}

          {/* FILTERS */}

          <div className="mb-2 flex flex-col lg:flex-row lg:flex-wrap gap-2 lg:items-center rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
            <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden shrink-0">
              {[
                { key: 'daily', label: 'Daily' },
                { key: 'monthly', label: 'Monthly' },
                { key: 'custom', label: 'Custom' },
              ].map((mode) => (
                <button
                  key={mode.key}
                  onClick={() => setSummaryMode(mode.key)}
                  className={`text-sm font-semibold px-4 py-2 ${
                    summaryMode === mode.key
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {summaryMode === 'daily' && (
              <input
                type="date"
                value={summaryDate}
                onChange={(event) => setSummaryDate(event.target.value)}
                className={dateInputClass}
              />
            )}

            {summaryMode === 'monthly' && (
              <input
                type="month"
                value={summaryMonth}
                onChange={(event) => setSummaryMonth(event.target.value)}
                className={dateInputClass}
              />
            )}

            {summaryMode === 'custom' && (
              <>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(event) => setCustomFrom(event.target.value)}
                  className={dateInputClass}
                />

                <span className="text-sm text-slate-400">to</span>

                <input
                  type="date"
                  value={customTo}
                  onChange={(event) => setCustomTo(event.target.value)}
                  className={dateInputClass}
                />
              </>
            )}

            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />

              <input
                type="text"
                value={summarySearch}
                onChange={(event) => setSummarySearch(event.target.value)}
                placeholder="Search expense name..."
                className="w-full text-sm border border-slate-300 rounded-lg pl-9 pr-9 py-2 bg-slate-50 text-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />

              {summarySearch && (
                <button
                  onClick={() => setSummarySearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 p-1 rounded-full"
                  aria-label="Clear search"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <ClearFilterButton
              onClick={clearSummaryFilters}
              disabled={!summaryFiltered}
            />

            <ExportButtons
              busy={exporting}
              disabled={summaryLoading || summaryRows.length === 0}
              onExcel={() =>
                runExport('excel', () =>
                  exportSummaryExcel(summaryExportData()),
                )
              }
              onPdf={() =>
                runExport('pdf', () => exportSummaryPdf(summaryExportData()))
              }
            />
          </div>

          <ErrorBar message={summaryError} />

          <ReportHeader
            title={SUMMARY_TITLE}
            period={periodLabel(summaryRange.from, summaryRange.to)}
          />

          <FitTableBox>
            <table
              className="text-[12px]"
              style={{
                tableLayout: 'fixed',
                width: '100%',
                minWidth: 640,
                borderCollapse: 'separate',
                borderSpacing: 0,
              }}
            >
              <colgroup>
                <col style={{ width: '8%' }} />
                <col style={{ width: '42%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '20%' }} />
                <col style={{ width: '16%' }} />
              </colgroup>

              <thead>
                <tr>
                  <th className={thClass}>SL</th>
                  <th className={thClass}>Expenses</th>
                  <th className={thClass}>Bills</th>
                  <th className={thClass}>Amount</th>
                  <th className={`${thClass} border-r-0`}>% Of Total</th>
                </tr>
              </thead>

              <tbody>
                {summaryLoading ? (
                  <tr>
                    <td colSpan={5} className="text-center text-slate-400 py-10">
                      <div className="flex flex-col items-center gap-2">
                        <Loader2
                          size={28}
                          className="animate-spin text-slate-300"
                        />

                        <p className="text-sm font-medium">
                          Loading summary report...
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : summaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-slate-400 py-10">
                      <p className="text-sm font-medium">
                        No expenses found for this period.
                      </p>
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((row, index) => (
                    <tr
                      key={row.head}
                      className="hover:bg-amber-50/50 transition-colors"
                    >
                      <td className="px-3 py-2 border-b border-r border-slate-200 text-center text-slate-500">
                        {index + 1}
                      </td>

                      <td className="px-3 py-2 border-b border-r border-slate-200 text-slate-700">
                        {row.head}
                      </td>

                      <td className="px-3 py-2 border-b border-r border-slate-200 text-center font-mono text-slate-600">
                        {row.bills}
                      </td>

                      <td className="px-3 py-2 border-b border-r border-slate-200 text-right font-mono text-slate-800">
                        {fmtMoney(row.amount)}
                      </td>

                      <td className="px-3 py-2 border-b border-slate-200 text-right font-mono text-slate-500">
                        {summaryReport.totals.expense > 0
                          ? `${((row.amount / summaryReport.totals.expense) * 100).toFixed(1)}%`
                          : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {!summaryLoading && summaryRows.length > 0 && (
                <tfoot>
                  <tr className="font-bold text-slate-900">
                    <td
                      colSpan={2}
                      className="sticky bottom-0 z-20 bg-slate-100 px-3 py-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center"
                    >
                      GRAND TOTAL
                    </td>

                    <td className="sticky bottom-0 z-20 bg-slate-100 px-3 py-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-center font-mono">
                      {summaryShownTotals.bills}
                    </td>

                    <td className="sticky bottom-0 z-20 bg-slate-100 px-3 py-3 border-t-2 border-t-slate-400 border-r border-r-slate-300 text-right font-mono">
                      {fmtMoney(summaryShownTotals.amount)}
                    </td>

                    <td className="sticky bottom-0 z-20 bg-slate-100 px-3 py-3 border-t-2 border-t-slate-400" />
                  </tr>
                </tfoot>
              )}
            </table>
          </FitTableBox>
        </>
      )}

      {/* FOOTER */}

      {activeTab === 'daily' && !reportLoading && (
        <p className="mt-1 text-[11px] text-slate-400 text-right">
          Showing {report.days.length} day(s) with {report.totals.bills} expense
          bill(s)
        </p>
      )}

      {activeTab === 'summary' && !summaryLoading && (
        <p className="mt-1 text-[11px] text-slate-400 text-right">
          Showing {summaryRows.length} expense head(s) for{' '}
          {periodLabel(summaryRange.from, summaryRange.to)}
        </p>
      )}

      {/* ADD PETTY CASH REPORT MODAL */}

      {showModal && (
        <PettyCashModal
          heads={allHeads}
          defaultDate={today}
          onClose={() => setShowModal(false)}
          onSaved={handleSaved}
        />
      )}
    </div>
  )
}

// --------------------------------------------------
// MAIN COMPONENT (factory tabs)
// --------------------------------------------------

const AccExpensess = () => {
  const [activeFactory, setActiveFactory] = useState(DEFAULT_FACTORY)

  // factory tabs: shown below the quick summary cards of every factory
  const factoryTabs = (
      <div className="mb-2 grid grid-cols-2 lg:grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
        {FACTORIES.map((factory) => (
          <button
            key={factory.key}
            onClick={() => setActiveFactory(factory.key)}
            aria-pressed={activeFactory === factory.key}
            className={`flex items-center justify-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-lg transition ${
              activeFactory === factory.key
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            }`}
          >
            <Building2 size={15} className="shrink-0" />
            {factory.name}
          </button>
        ))}
      </div>
  )

  return (
    <div
      style={{
        fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif",
      }}
      className="w-full min-w-0 p-3"
    >
      {/* all factories stay mounted, so entries are kept when switching tabs */}

      {FACTORIES.map((factory) => (
        <div
          key={factory.key}
          className={activeFactory === factory.key ? '' : 'hidden'}
        >
          <FactoryPettyCash factory={factory} factoryTabs={factoryTabs} />
        </div>
      ))}
    </div>
  )
}

export default AccExpensess