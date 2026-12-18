import { useEffect } from "react";

const HoldDialog = ({ reason, onReasonChange, onCancel, onConfirm, busy }) => {
    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") onCancel();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancel]);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget) onCancel();
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="hold-title"
                className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl"
            >
                <h2 id="hold-title" className="text-base font-semibold">
                    Put this costing on hold
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                    Use hold when you are waiting for a quotation, buyer reply or approval. Your work is kept as it is.
                </p>
                <label className="mt-4 block">
                    <span className="mb-1 block text-sm font-medium text-slate-700">
                        Reason (optional)
                    </span>
                    <textarea
                        autoFocus
                        rows={3}
                        value={reason}
                        onChange={(e) => onReasonChange(e.target.value)}
                        placeholder="e.g. Waiting for fabric supplier quotation"
                        className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                    />
                </label>
                <div className="mt-5 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        disabled={busy}
                        className="rounded-md bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                    >
                        {busy ? "Saving..." : "Put on hold"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default HoldDialog;