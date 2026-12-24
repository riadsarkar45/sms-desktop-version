import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const POPOVER_W = 224;
const POPOVER_H = 330;



const DtFilterIcon = ({ active }) => (
    <svg width="12" height="12" viewBox="0 0 24 24" fill={active ? '#1a73e8' : 'none'} stroke={active ? '#1a73e8' : '#444'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </svg>
);

export function DtFilterPopover({positionUnder, values, dateMatches, DateTree, activeSet, anchorEl, onApply, onClose, isDate }) {
    const ref = useRef(null);
    const [search, setSearch] = useState('');
    const [draft, setDraft] = useState(() => (activeSet ? new Set(activeSet) : new Set(values)));

    useEffect(() => {
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', onClose);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', onClose);
        };
    }, [onClose]);

    const visible = values.filter((v) => (isDate ? dateMatches(v, search) : v.toLowerCase().includes(search.toLowerCase())));
    const allChecked = visible.length > 0 && visible.every((v) => draft.has(v));

    const toggleAll = () => {
        setDraft((prev) => {
            const next = new Set(prev);
            if (allChecked) visible.forEach((v) => next.delete(v));
            else visible.forEach((v) => next.add(v));
            return next;
        });
    };

    useLayoutEffect(() => {
        positionUnder(anchorEl, ref.current);
    });

    const toggleOne = (v) => {
        setDraft((prev) => {
            const next = new Set(prev);
            if (next.has(v)) next.delete(v); else next.add(v);
            return next;
        });
    };

    return createPortal(
        <div
            ref={ref}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ position: 'fixed', left: 0, top: 0, visibility: 'hidden', width: POPOVER_W, maxHeight: POPOVER_H, zIndex: 99999, background: '#fff', border: '1px solid #999', borderRadius: 4, boxShadow: '0 4px 16px rgba(0,0,0,0.2)', padding: 10, display: 'flex', flexDirection: 'column', fontSize: 12, color: '#222', fontWeight: 400, textTransform: 'none' }}
        >
            <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items..."
                style={{ width: '100%', padding: '6px 8px', borderRadius: 3, border: '1px solid #d0d0d0', fontSize: 12, marginBottom: 8, boxSizing: 'border-box', outline: 'none' }}
            />
            <div style={{ overflowY: 'auto', flex: 1, minHeight: 60, border: '1px solid #d0d0d0', padding: 4, marginBottom: 8 }}>
                {visible.length === 0 ? (
                    <div style={{ padding: 8, color: '#999', fontStyle: 'italic' }}>No matches</div>
                ) : (
                    <>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 4, cursor: 'pointer', fontWeight: 700 }}>
                            <input type="checkbox" checked={allChecked} onChange={toggleAll} />
                            (Select All)
                        </label>
                        {isDate ? <DateTree values={visible} selected={draft} onChange={setDraft} /> : visible.map((v) => (
                            <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: 4, cursor: 'pointer' }}>
                                <input type="checkbox" checked={draft.has(v)} onChange={() => toggleOne(v)} />
                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v === '' ? '(Blank)' : v}</span>
                            </label>
                        ))}
                    </>
                )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, borderTop: '1px solid #d0d0d0', paddingTop: 8 }}>
                <button onClick={onClose} style={{ padding: '5px 14px', borderRadius: 3, border: '1px solid #d0d0d0', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: '#fff', color: '#555' }}>Cancel</button>
                <button onClick={() => onApply(draft)} style={{ padding: '5px 14px', borderRadius: 3, border: '1px solid #1a73e8', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: '#1a73e8', color: '#fff' }}>APPLY</button>
            </div>
        </div>,
        document.body
    );
}