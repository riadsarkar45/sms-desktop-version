
import {
    AlertCircle,
    Banknote,
    Plus,
    Receipt,
    Save,
    Trash2,
    Wallet,
    X,
} from "lucide-react"

import { useEffect, useRef, useState } from "react"

const PettyCashModal = ({ heads, defaultDate, onClose, onSaved }) => {
    const idRef = useRef(1)

    const nextId = () => {
        idRef.current += 1
        return idRef.current
    }

    const num = (value) => {
        const n = Number(value)
        return Number.isFinite(n) ? n : 0
    }

    const normalizeHead = (value) => {
        return String(value ?? '').trim()
    }

    const fmtMoney = (value) =>
        num(value).toLocaleString('en-US', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
        })

    const ErrorBar = ({ message }) =>
        message ? (
            <div className="mb-3 flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertCircle size={16} />
                {message}
            </div>
        ) : null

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

    const cashTotal = cashRows.reduce(
        (sum, row) => sum + num(row.amount),
        0,
    )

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
        setCashRows((previous) =>
            previous.filter((row) => row.id !== id),
        )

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

        const payload = {}

        // Opening balance
        if (opening.trim() !== '') {
            const openingBalance = Number(opening)

            if (!Number.isFinite(openingBalance) || openingBalance < 0) {
                setError('Opening balance must be a valid number.')
                return
            }

            payload.openingBalance = openingBalance
        }

        // Cash received
        const cashReceived = []

        for (let i = 0; i < cashRows.length; i += 1) {
            const row = cashRows[i]

            if (row.amount === '' && !row.comments.trim()) {
                continue
            }

            const amount = Number(row.amount)

            if (!(amount > 0) || !Number.isFinite(amount)) {
                setError(`Cash received row ${i + 1}: enter a valid amount.`)
                return
            }

            cashReceived.push({
                amount,
                comments: row.comments.trim(),
            })
        }

        if (cashReceived.length > 0) {
            payload.cashReceived = cashReceived
        }

        // Expenses
        const expenses = []

        for (let i = 0; i < expenseRows.length; i += 1) {
            const row = expenseRows[i]

            if (
                !row.head.trim() &&
                row.amount === '' &&
                !row.comments.trim()
            ) {
                continue
            }

            const head = normalizeHead(row.head)
            const amount = Number(row.amount)

            if (!head) {
                setError(`Expense row ${i + 1}: enter the expense name.`)
                return
            }

            if (!(amount > 0) || !Number.isFinite(amount)) {
                setError(`Expense row ${i + 1}: enter a valid amount.`)
                return
            }

            expenses.push({
                head,
                amount,
                comments: row.comments.trim(),
            })
        }

        if (expenses.length > 0) {
            payload.expenses = expenses
        }

        if (Object.keys(payload).length === 0) {
            setError(
                'Add an opening balance, cash received or at least one expense.',
            )
            return
        }

        // Debug payload
        console.log('Petty Cash Payload:', {
            date,
            ...payload,
        })

        onSaved(date, payload)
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

                        <h3 className="text-base font-bold">
                            Add Petty Cash Report
                        </h3>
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
                        {(heads || []).map((head) => (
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

export default PettyCashModal
