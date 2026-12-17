const Chevron = ({ open }) => (
    <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        className={`shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
        aria-hidden="true"
    >
        <path d="M3.5 6l4.5 4.5L12.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const inputClass =
    "h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";



const Section = ({ section, calculateRow, money, sectionTotal, open, onToggle, onUpdate, onAdd, onDelete, currency }) => {
    const total = sectionTotal(section);

    return (
        <section id={`sec-${section.id}`} className="scroll-mt-28 rounded-lg border border-slate-200 bg-white">
            <button
                type="button"
                onClick={onToggle}
                aria-expanded={open}
                className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-slate-50"
            >
                <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{section.title}</span>
                    <span className="block truncate text-xs text-slate-500">{section.subtitle}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3">
                    <span className={`text-sm font-semibold tabular-nums ${total > 0 ? "text-slate-900" : "text-slate-400"}`}>
                        {money(total, currency)}
                    </span>
                    <Chevron open={open} />
                </span>
            </button>

            {open && (
                <div className="border-t border-slate-200">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[720px] text-sm">
                            <thead>
                                <tr className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                                    <th className="px-4 py-2">Item</th>
                                    <th className="w-28 px-2 py-2 text-right">Consumption</th>
                                    <th className="w-24 px-2 py-2">Unit</th>
                                    <th className="w-24 px-2 py-2 text-right">Wastage %</th>
                                    <th className="w-28 px-2 py-2 text-right">Rate</th>
                                    <th className="w-28 px-4 py-2 text-right">Cost / piece</th>
                                    <th className="w-10 py-2"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {section.rows.map((row) => {
                                    const amount = calculateRow(row).amount;
                                    const update = (field, value) => onUpdate(row.id, field, value);

                                    return (
                                        <tr key={row.id} className="border-t border-slate-100">
                                            <td className="px-4 py-1.5">
                                                <input
                                                    value={row.name}
                                                    onChange={(e) => update("name", e.target.value)}
                                                    aria-label="Item name"
                                                    className="h-9 w-full min-w-40 rounded-md border border-transparent bg-transparent px-2 text-slate-900 hover:border-slate-300 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                                                />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.001"
                                                    value={row.consumption}
                                                    onChange={(e) => update("consumption", e.target.value)}
                                                    aria-label="Consumption"
                                                    className={`${inputClass} text-right tabular-nums`}
                                                />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input
                                                    value={row.unit}
                                                    onChange={(e) => update("unit", e.target.value)}
                                                    aria-label="Unit"
                                                    className={`${inputClass} uppercase`}
                                                />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.1"
                                                    value={row.wastage}
                                                    onChange={(e) => update("wastage", e.target.value)}
                                                    aria-label="Wastage percent"
                                                    className={`${inputClass} text-right tabular-nums`}
                                                />
                                            </td>
                                            <td className="px-2 py-1.5">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.001"
                                                    value={row.rate}
                                                    onChange={(e) => update("rate", e.target.value)}
                                                    aria-label="Rate"
                                                    className={`${inputClass} text-right tabular-nums`}
                                                />
                                            </td>
                                            <td className={`px-4 py-1.5 text-right tabular-nums ${amount > 0 ? "font-medium text-slate-900" : "text-slate-400"}`}>
                                                {money(amount, currency)}
                                            </td>
                                            <td className="pr-2 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => onDelete(row.id)}
                                                    title="Remove item"
                                                    aria-label={`Remove ${row.name}`}
                                                    className="h-8 w-8 rounded-md text-lg leading-none text-slate-400 hover:bg-red-50 hover:text-red-600"
                                                >
                                                    ×
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                    <div className="border-t border-slate-100 px-4 py-2.5">
                        <button
                            type="button"
                            onClick={onAdd}
                            className="text-sm font-medium text-blue-700 hover:text-blue-900"
                        >
                            + Add item
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
};

export default Section;