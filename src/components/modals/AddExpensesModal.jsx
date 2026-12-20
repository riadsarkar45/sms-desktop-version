import { useRef, useState } from "react"
import { Loader2, Plus, Trash2, X, AlertCircle } from "lucide-react"

const DEFAULT_FACTORIES = [
  { key: 'act', name: 'Advanced Composite Tex. Ltd.' },
  { key: 'atl', name: 'Apparel Today Ltd.' },
  { key: 'mango', name: 'Mango Tex.' },
  { key: 'sm', name: 'SM Sourcing' },
]

const defaultCellKey = (factoryKey, ym, id) => `${factoryKey}|${ym}|${id}`

const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

const fmtMoney = (value) =>
  num(value).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

// "1,234.5" -> 1234.5 | "" -> null (empty) | invalid -> undefined
const defaultParseAmount = (text) => {
  const clean = String(text ?? '').replace(/,/g, '').trim()

  if (clean === '' || clean === '-') return null

  const value = Number(clean)

  return Number.isFinite(value) ? value : undefined
}

const modalInput =
  'w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400'

const currentMonth = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const AddExpensesModal = ({
  title = 'Add Expenses',
  sections = [],
  cells = {},
  remarks = {},
  factories = DEFAULT_FACTORIES,
  initialFactory,
  initialMonth,
  headTypes,
  cellKey = defaultCellKey,
  parseAmount = defaultParseAmount,
  getSummary,
  onAddHead,
  onRemoveHead,
  onSave,
  onClose,
}) => {
  const [factoryKey, setFactoryKey] = useState(
    initialFactory || factories[0]?.key || '',
  )
  const [ym, setYm] = useState(initialMonth || currentMonth())
  const [draft, setDraft] = useState({}) // only the fields the user changed
  const [remarkDraft, setRemarkDraft] = useState({})
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState(headTypes?.[0]?.key || '')
  const [headError, setHeadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const formRef = useRef(null)

  const fields = sections.flatMap((section) => section.fields)

  const stored = (id) => cells[cellKey(factoryKey, ym, id)] ?? ''
  const textOf = (id) => draft[id] ?? String(stored(id))
  const isInvalid = (id) => parseAmount(textOf(id)) === undefined

  const changed = fields.filter(
    (field) =>
      draft[field.id] !== undefined &&
      draft[field.id] !== String(stored(field.id)),
  )

  const hasInvalid = fields.some((field) => isInvalid(field.id))

  // remarks belong to a factory + particular (not to one month)
  const savedRemark = (id) => remarks[`${factoryKey}|${id}`] || ''

  const changedRemarks = fields.filter(
    (field) =>
      remarkDraft[field.id] !== undefined &&
      remarkDraft[field.id].trim() !== savedRemark(field.id),
  )

  const dirty = changed.length > 0 || changedRemarks.length > 0

  const canDiscard = () =>
    !dirty || window.confirm('Discard the changes you made?')

  const close = () => {
    if (saving) return
    if (canDiscard()) onClose?.()
  }

  // another factory / month shows its own saved amounts
  const switchTo = (apply) => {
    if (saving || !canDiscard()) return

    setDraft({})
    setRemarkDraft({})
    setSaveError('')
    apply()
  }

  const buildPayload = () => ({
    factory: factoryKey,
    month: ym,
    amounts: changed.map((field) => ({
      id: field.id,
      label: field.label,
      amount: parseAmount(draft[field.id]), // null = clear the saved amount
    })),
    remarks: changedRemarks.map((field) => ({
      id: field.id,
      label: field.label,
      remark: remarkDraft[field.id].trim(), // "" = delete the remark
    })),
  })

  const save = async (event) => {
    event.preventDefault()

    if (!dirty || hasInvalid || saving) return

    const payload = buildPayload()

    console.log('Add Expenses Payload:', payload)

    setSaving(true)
    setSaveError('')

    try {
      // the parent sends it to the server and closes this modal on success
      await onSave(payload)
    } catch (error) {
      setSaveError(error?.message || 'Failed to save.')
      setSaving(false)
    }
  }

  const addHead = () => {
    const name = newName.trim()

    if (!name) {
      setHeadError('Enter a head name.')
      return
    }

    const error = onAddHead ? onAddHead(name, newType) : ''

    setHeadError(error || '')

    if (!error) setNewName('')
  }

  // Enter goes to the next amount field
  const nextField = (event) => {
    if (event.key !== 'Enter') return

    event.preventDefault()

    const inputs = Array.from(
      formRef.current.querySelectorAll('input[data-amount]'),
    )
    const next = inputs[inputs.indexOf(event.target) + 1]

    if (next) next.focus()
  }

  const amountOf = (id) => num(parseAmount(textOf(id)))

  const summary = getSummary
    ? getSummary(amountOf)
    : [
        {
          label: 'Total',
          value: fields.reduce((sum, field) => sum + amountOf(field.id), 0),
        },
      ]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3"
      onKeyDown={(event) => event.key === 'Escape' && close()}
    >
      <form
        ref={formRef}
        onSubmit={save}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex w-full max-w-4xl max-h-[92vh] flex-col rounded-xl bg-white shadow-2xl"
      >
        {/* HEADER */}

        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">{title}</h2>

          <button
            type="button"
            onClick={close}
            disabled={saving}
            className="rounded-full p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* FACTORY + MONTH */}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <label className="text-xs font-semibold text-slate-600">
            Factory
            <select
              autoFocus
              value={factoryKey}
              disabled={saving}
              onChange={(event) => {
                const value = event.target.value
                switchTo(() => setFactoryKey(value))
              }}
              className={`${modalInput} mt-1 border-slate-300`}
            >
              {factories.map((factory) => (
                <option key={factory.key} value={factory.key}>
                  {factory.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-semibold text-slate-600">
            Month
            <input
              type="month"
              value={ym}
              disabled={saving}
              onChange={(event) => {
                const value = event.target.value
                if (value) switchTo(() => setYm(value))
              }}
              className={`${modalInput} mt-1 border-slate-300`}
            />
          </label>
        </div>

        {/* BODY */}

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
          {saveError && (
            <div className="mb-3 flex items-center gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <AlertCircle size={16} />
              {saveError}
            </div>
          )}

          {sections.map((section) => (
            <div key={section.key} className="mb-4">
              <p className="mb-2 rounded bg-yellow-200 px-3 py-1 text-xs font-bold uppercase text-slate-900">
                {section.title}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2">
                {section.fields.map((field) => (
                  <div key={field.id} className="flex flex-col">
                    <div className="flex items-center justify-between gap-1">
                      <label
                        htmlFor={`add-${field.id}`}
                        title={field.label}
                        className="truncate text-xs font-semibold text-slate-600"
                      >
                        {field.label}
                      </label>

                      {field.removable && (
                        <button
                          type="button"
                          onClick={() => onRemoveHead?.(field)}
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Delete ${field.label}`}
                          title="Delete this head"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    <input
                      id={`add-${field.id}`}
                      data-amount
                      type="text"
                      inputMode="decimal"
                      placeholder="0"
                      value={textOf(field.id)}
                      onFocus={(event) => event.target.select()}
                      onKeyDown={nextField}
                      onChange={(event) => {
                        const text = event.target.value.replace(/[^0-9.,-]/g, '')

                        setDraft((previous) => ({
                          ...previous,
                          [field.id]: text,
                        }))
                      }}
                      className={`${modalInput} mt-auto text-right font-mono ${
                        isInvalid(field.id)
                          ? 'border-red-500'
                          : 'border-slate-300'
                      }`}
                    />

                    {field.remarkable && (
                      <input
                        type="text"
                        placeholder="Remarks"
                        aria-label={`Remarks for ${field.label}`}
                        value={remarkDraft[field.id] ?? savedRemark(field.id)}
                        onChange={(event) => {
                          const text = event.target.value

                          setRemarkDraft((previous) => ({
                            ...previous,
                            [field.id]: text,
                          }))
                        }}
                        className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* ADD HEAD */}

          <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-600">
              Head not in the list? Add it here (it is added to all{' '}
              {factories.length} factories at once). It is saved when you enter
              an amount for it.
            </p>

            <div className="flex flex-col sm:flex-row gap-2">
              {headTypes && (
                <select
                  value={newType}
                  onChange={(event) => setNewType(event.target.value)}
                  aria-label="Head type"
                  className={`${modalInput} sm:w-40 border-slate-300`}
                >
                  {headTypes.map((type) => (
                    <option key={type.key} value={type.key}>
                      {type.label}
                    </option>
                  ))}
                </select>
              )}

              <input
                type="text"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return

                  event.preventDefault()
                  addHead()
                }}
                placeholder="New head name"
                className={`${modalInput} border-slate-300`}
              />

              <button
                type="button"
                onClick={addHead}
                className="flex shrink-0 items-center justify-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-amber-700 hover:bg-amber-50"
              >
                <Plus size={15} />
                Add Head
              </button>
            </div>

            {headError && (
              <p className="mt-1 text-xs text-red-600">{headError}</p>
            )}
          </div>
        </div>

        {/* FOOTER */}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
          <div className="flex flex-wrap gap-x-4 text-sm text-slate-600">
            {summary.map((item) => (
              <span key={item.label}>
                {item.label}:{' '}
                <b
                  className={`font-mono ${
                    item.value < 0 ? 'text-red-600' : 'text-slate-900'
                  }`}
                >
                  {fmtMoney(item.value)}
                </b>
              </span>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={saving}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!dirty || hasInvalid || saving}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving && <Loader2 size={15} className="animate-spin" />}
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

export default AddExpensesModal