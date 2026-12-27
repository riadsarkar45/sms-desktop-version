import { Save } from "lucide-react"
import { useState } from "react"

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

export const MachineModal = ({fieldClass,FACTORIES,MACHINE_TYPES,RATE_TYPES, machine,Field,todayISO, Modal, suppliers, machines, defaultFactory, onSave, onClose }) => {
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