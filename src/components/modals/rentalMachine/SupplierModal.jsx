import { CheckCircle2, CircleAlert, Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react"
import { useEffect, useState } from "react"
import useAxiosPrivate from "../../../hooks/UseAxiosPrivate"

const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

const blankRow = () => ({ key: uid('row'), id: '', name: '', phone: '', address: '' })

const EmptyRow = ({ colSpan, text }) => (
    <tr>
        <td colSpan={colSpan} className="px-3 py-6 text-center text-slate-500">{text}</td>
    </tr>
)

// Add (one or many) / edit / delete suppliers
export const SupplierModal = ({ suppliers, Field, fieldClass, Modal, isUsed, onSave, onDelete, onClose }) => {
    const [rows, setRows] = useState(() => [blankRow()])
    const [error, setError] = useState('')
    const [saving, setSaving] = useState(false)
    const [success, setSuccess] = useState('')
    const axiosPrivate = useAxiosPrivate()

    const isEditing = Boolean(rows[0].id)

    // Hide the success message after 3 seconds
    useEffect(() => {
        if (!success) return
        const timer = setTimeout(() => setSuccess(''), 3000)
        return () => clearTimeout(timer)
    }, [success])

    const resetForm = () => {
        setRows([blankRow()])
        setError('')
    }

    const setValue = (rowKey, field, value) => {
        setError('')
        setRows((previous) =>
            previous.map((row) => (row.key === rowKey ? { ...row, [field]: value } : row)),
        )
    }

    const addRow = () => {
        setError('')
        setRows((previous) => [...previous, blankRow()])
    }

    const removeRow = (rowKey) => {
        setError('')
        setRows((previous) => previous.filter((row) => row.key !== rowKey))
    }

    const startEdit = (item) => {
        setError('')
        setRows([{ ...blankRow(), ...item }])
    }

    const handleDelete = (id) => {
        onDelete(id)
        if (rows[0].id === id) resetForm()
    }

    const submit = async () => {
        if (saving) return

        setSuccess('')
        const usedNames = new Set()

        for (const [index, row] of rows.entries()) {
            const name = row.name.trim()
            const lowerName = name.toLowerCase()
            const rowLabel = rows.length > 1 ? `Row ${index + 1}: ` : ''

            if (!name) {
                setError(`${rowLabel}Enter the supplier name.`)
                return
            }

            const exists = suppliers.some(
                (item) => item.id !== row.id && item.name.trim().toLowerCase() === lowerName,
            )

            if (exists || usedNames.has(lowerName)) {
                setError(`${rowLabel}This supplier already exists.`)
                return
            }

            usedNames.add(lowerName)
        }

        const payload = {
            suppliers: rows.map((row) => ({
                id: row.id || uid('s'),
                name: row.name.trim(),
                phone: (row.phone || '').trim(),
                address: (row.address || '').trim(),
            })),
        }

        console.log('Supplier payload:', payload)

        setError('')
        setSaving(true)

        try {
            const { data } = await axiosPrivate.post('/api/save-rental-machine-supplier', payload)
            console.log(data, 'created data')

            if (data?.type !== 'success') {
                setError(data?.message || 'Could not save. Please try again.')
                return
            }

            payload.suppliers.forEach((supplier) => onSave(supplier))
            resetForm()
            setSuccess(data.message || 'Supplier saved.')
        } catch (requestError) {
            console.error('Supplier save failed:', requestError)
            setError(requestError.response?.data?.message || 'Could not save. Please try again.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <Modal title="Suppliers" onClose={saving ? () => {} : onClose} size="max-w-3xl">
            {success && (
                <div
                    role="status"
                    className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700"
                >
                    <CheckCircle2 size={16} />
                    <span className="flex-1">{success}</span>
                    <button type="button" onClick={() => setSuccess('')} aria-label="Dismiss message">
                        <X size={14} />
                    </button>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="mb-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"
                >
                    <CircleAlert size={16} />
                    <span>{error}</span>
                </div>
            )}

            <fieldset disabled={saving} className="min-w-0">
                <div className="space-y-3">
                    {rows.map((row) => (
                        <div key={row.key} className="flex items-end gap-2">
                            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
                                <Field label="Supplier Name">
                                    <input
                                        type="text"
                                        value={row.name}
                                        onChange={(event) => setValue(row.key, 'name', event.target.value)}
                                        className={fieldClass}
                                    />
                                </Field>

                                <Field label="Phone">
                                    <input
                                        type="text"
                                        value={row.phone}
                                        onChange={(event) => setValue(row.key, 'phone', event.target.value)}
                                        className={fieldClass}
                                    />
                                </Field>

                                <Field label="Address">
                                    <input
                                        type="text"
                                        value={row.address}
                                        onChange={(event) => setValue(row.key, 'address', event.target.value)}
                                        className={fieldClass}
                                    />
                                </Field>
                            </div>

                            {rows.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => removeRow(row.key)}
                                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    aria-label="Remove row"
                                    title="Remove row"
                                >
                                    <X size={16} />
                                </button>
                            )}
                        </div>
                    ))}
                </div>

                {!isEditing && (
                    <button
                        type="button"
                        onClick={addRow}
                        className="mt-3 flex items-center gap-1.5 rounded-lg border border-dashed border-amber-600 px-3 py-1.5 text-sm font-semibold text-amber-700 hover:bg-amber-50"
                    >
                        <Plus size={15} />
                        Add Another
                    </button>
                )}

                <div className="mt-3 flex items-center justify-end gap-2">
                    <div className="flex gap-2">
                        {isEditing && (
                            <button
                                type="button"
                                onClick={resetForm}
                                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                            >
                                Cancel Edit
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={submit}
                            className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-wait disabled:opacity-70"
                        >
                            {saving ? (
                                <Loader2 size={15} className="animate-spin" />
                            ) : isEditing ? (
                                <Save size={15} />
                            ) : (
                                <Plus size={15} />
                            )}
                            {saving
                                ? 'Saving...'
                                : isEditing
                                ? 'Update Supplier'
                                : rows.length > 1
                                    ? `Add ${rows.length} Suppliers`
                                    : 'Add Supplier'}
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
                                            type="button"
                                            onClick={() => startEdit(item)}
                                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                                            aria-label={`Edit ${item.name}`}
                                            title="Edit"
                                        >
                                            <Pencil size={14} />
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => handleDelete(item.id)}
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
            </fieldset>
        </Modal>
    )
}