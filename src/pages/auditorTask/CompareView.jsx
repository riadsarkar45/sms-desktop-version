import { Building2, Search, TrendingUp, Users } from "lucide-react"
import { useMemo, useState } from "react"

const CompareView = ({ store, FitTableBox,thClass,fmtBlank,round2, ReportHeader, COMPARE_TITLE, Tag, useExporter,Landmark,ExportButtons,ErrorBar, ClearFilterButton, fmtMoney,SummaryCards,dateInputClass, ymAdd, FACTORIES,calcFactory,combineCalcs, findHeadId, OT_AMOUNT_NAME, DEFAULT_MONTH, DEFAULT_YEAR, monthLabel }) => {
    const { heads, cells } = store

    const [mode, setMode] = useState('month')
    const [month, setMonth] = useState(DEFAULT_MONTH)
    const [yearSel, setYearSel] = useState(DEFAULT_YEAR)
    const [from, setFrom] = useState(`${DEFAULT_YEAR}-01`)
    const [to, setTo] = useState(DEFAULT_MONTH)
    const [search, setSearch] = useState('')
    const [hideEmpty, setHideEmpty] = useState(false)

    const monthsBetween = (from, to) => {
        const list = []
        let current = from

        while (current <= to && list.length < 600) {
            list.push(current)
            current = ymAdd(current, 1)
        }

        return list
    }

    const { exporting, error: exportError, run } = useExporter()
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
                            className={`text-sm font-semibold px-4 py-2 ${mode === item.key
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
                                        className={`${rowBase} ${isStat ? 'italic text-slate-600' : 'text-slate-700'
                                            }`}
                                    >
                                        {row.label}
                                    </td>

                                    {row.values.map((value, index) => (
                                        <td
                                            key={FACTORIES[index].key}
                                            className={`${rowBase} text-right font-mono ${!isStat && filled > 1 && value === max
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
                                        className={`${rowBase} text-right font-mono font-semibold ${isStat ? 'italic text-slate-600' : 'text-slate-900'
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

export default CompareView