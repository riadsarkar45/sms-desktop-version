import { Building2, Layers } from "lucide-react"
import { useMemo, useState } from "react"

const MonthWiseView = ({
    store,
    year,
    setYear,
    ROW_MANPOWER,
    ROW_OT_HOUR,
    YearPicker,
    num,
    cellKey,
    GROUP,
    MONTHWISE_TITLE,
    yearMonths,
    FitTableBox,
    thClass,
    fmtBlank,
    round2,
    ReportHeader,
    useExporter,
    ExportButtons,
    ErrorBar,
    ClearFilterButton,
    fmtMoney,
    SummaryCards,
    dateInputClass,
    FACTORIES,
    calcFactory,
    findHeadId,
    OT_AMOUNT_NAME,
    DEFAULT_YEAR,
    monthLabel,
    exportExcel,
    exportPdf,
    fileSafe,
}) => {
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

export default MonthWiseView