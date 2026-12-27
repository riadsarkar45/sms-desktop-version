// machine wise bill of one supplier (opened by the Detail button)
export const DetailModal = ({ store, supplierId, from, to, period, keys, scopeHeader, scopeName, onClose }) => {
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