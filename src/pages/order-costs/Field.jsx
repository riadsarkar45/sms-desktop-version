
const inputClass =
    "h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20";

export const Field = ({ label, hint, value, onChange, type = "text", placeholder, options, ...props }) => (
    <label className="block min-w-0">
        <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
        {options ? (
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className={inputClass}
                {...props}
            >
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        ) : (
            <input
                type={type}
                value={value}
                placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)}
                className={inputClass}
                {...props}
            />
        )}
        {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
);