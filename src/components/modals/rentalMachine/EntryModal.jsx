// Add / edit one ledger entry (payment, extra charge, deduction, opening)
export const EntryModal = ({ entry, suppliers, defaultSupplier, defaultFactory, onSave, onClose }) => {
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