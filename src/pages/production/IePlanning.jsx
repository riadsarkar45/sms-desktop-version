import React, { useState, useEffect, useMemo } from 'react';
import { useFetchData } from '../../hooks/fetch';
import useAxiosPrivate from '../../hooks/UseAxiosPrivate';

const SECTIONS = [
    ['cutting', 'Cutting', 'bg-[#e2efda]'],
    ['printing', 'Printing', 'bg-[#fff2cc]'],
    ['emb', 'Embroidery', 'bg-[#ede2f6]'],
    ['sewing', 'Sewing', 'bg-[#fbe5d5]'],
    ['finishing', 'Finishing', 'bg-[#deebf7]'],
];
const TABS = [['plan', 'Plan'], ['actual', 'Enter production'], ['day', 'CM day wise'], ['month', 'CM monthly']];

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const num = (v) => Number(v) || 0;
const money = (v) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const pct = (a, p) => (p ? Math.round((a / p) * 100) : 0);
const pctColor = (a, p) => (!p ? 'text-gray-400' : a >= p ? 'text-green-700' : a >= p * 0.85 ? 'text-amber-600' : 'text-red-600');

// Costing CM = CM per dozen from costing. Actual CM = day's sewing cost / sewing output * 12
const cmOf = (rows) => rows.reduce((t, r) => {
    const qty = num(r.sewingActual);
    const cost = num(r.dayCost);
    if (!qty || !cost) return t; // compare only rows having both output and cost
    return { qty: t.qty + qty, costing: t.costing + (qty / 12) * num(r.cmCosting), actual: t.actual + cost };
}, { qty: 0, costing: 0, actual: 0 });

const th = 'border border-gray-400 px-2 py-1.5 font-semibold whitespace-nowrap';
const td = 'border border-gray-300 px-2 py-1.5 text-center whitespace-nowrap';
const input = 'w-full min-w-[70px] px-2 py-1.5 text-center outline-none bg-transparent focus:shadow-[inset_0_0_0_2px_#217346]';
const btn = 'px-4 py-2 rounded text-sm font-semibold border disabled:opacity-50';

const Cell = ({ value, onChange, text }) => (
    <td className="border border-gray-300 p-0">
        <input className={input} value={value ?? ''} inputMode={text ? 'text' : 'decimal'}
            onChange={(e) => onChange(text ? e.target.value : e.target.value.replace(/[^0-9.]/g, ''))} />
    </td>
);

const CmTable = ({ title, groups }) => {
    const total = cmOf(groups.flatMap(([, rows]) => rows));
    const line = (label, c, key, bold) => {
        const diff = c.costing - c.actual;
        const dz = c.qty / 12;
        return (
            <tr key={key} className={bold ? 'bg-gray-100 font-bold' : ''}>
                <td className={td}>{label}</td>
                <td className={td}>{money(c.qty)}</td>
                <td className={td}>{dz ? money(c.costing / dz) : '-'}</td>
                <td className={td}>{dz ? money(c.actual / dz) : '-'}</td>
                <td className={td}>{money(c.costing)}</td>
                <td className={td}>{money(c.actual)}</td>
                <td className={`${td} ${diff < 0 ? 'text-red-600' : 'text-green-700'}`}>{money(diff)} {c.qty ? (diff < 0 ? '(Loss)' : '(Gain)') : ''}</td>
            </tr>
        );
    };
    return (
        <table className="w-full border-collapse text-sm bg-white">
            <thead className="bg-[#d9d9d9]">
                <tr>{[title, 'Sewing qty', 'Costing CM/dz', 'Actual CM/dz', 'Costing CM value', 'Actual cost', 'Difference'].map(h => <th key={h} className={th}>{h}</th>)}</tr>
            </thead>
            <tbody>
                {groups.map(([label, rows]) => line(label, cmOf(rows), label))}
                {line('Total', total, 'total', true)}
            </tbody>
        </table>
    );
};

// Sections whose actual quantity comes from the daily production APIs
const SOURCES = [
    ['cutting', '/api/department-production-data/cutting', () => true],
    ['sewing', '/api/department-production-data/sewing-production-qty', (t) => t === 'sewingOutputQty' || t === 'dailyOutput'],
    ['finishing', '/api/department-production-data/finishing', (t) => t === 'finishDeptProdQty'],
];
const AUTO = SOURCES.map(([key]) => key);
const keyOf = (r) => `${r.date}|${r.jobNo}`;

const groupBy = (rows, fn) => Object.entries(rows.reduce((m, r) => { (m[fn(r)] ||= []).push(r); return m; }, {})).sort();

// ---------- PLAN TAB: DAILY TARGET SHEET ----------
const CM_SECTIONS = ['sewing', 'cutting', 'finishing'];
const PREVIOUS_FIELD = { cutting: 'cuttingQty', sewing: 'dailyOutput', finishing: 'finishDeptProdQty' };
const colorsOf = (job) => Object.values(job?.colors || {});

const sheetColumns = (section) => [
    ['lineNo', 'Line no'], ['job', 'Job / Style'], ['color', 'Color'], ['orderQty', 'Order qty'],
    ['previous', 'Previous production'], ['target', 'Today target'],
    ...(CM_SECTIONS.includes(section) ? [['cm', `${SECTIONS.find(s => s[0] === section)[1]} CM/dz`]] : []),
    ['remarks', 'Remarks'],
];

const escapeHtml = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const PlanSheet = ({ section, setSection, date, rows, search, onChange, onStyle, onError }) => {
    const label = SECTIONS.find(s => s[0] === section)[1];
    const columns = sheetColumns(section);
    const title = `Daily ${label.toLowerCase()} target sheet`;
    const items = rows
        .flatMap(row => (row.lines || []).filter(l => l.section === section).map(line => ({ row, line })))
        .filter(({ row, line }) => `${row.jobNo} ${row.style} ${row.buyer} ${line.color}`.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => String(a.line.lineNo).localeCompare(String(b.line.lineNo), undefined, { numeric: true }));
    const sum = (key) => items.reduce((t, { line }) => t + num(line[key]), 0);
    const ready = items.length > 0 && items.every(({ line }) => num(line.target) > 0);
    const valueOf = ({ row, line }, key) => (key === 'job' ? `${row.jobNo} / ${row.style || '-'}` : line[key] ?? '');
    const totalOf = (key, i) => (i === 0 ? 'Total' : ['orderQty', 'previous', 'target'].includes(key) ? sum(key) : '');

    const exportExcel = async () => {
        try {
            const ExcelJS = (await import('exceljs')).default;
            const book = new ExcelJS.Workbook();
            const sheet = book.addWorksheet(label, {
                pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
            });
            sheet.addRow([title]).font = { bold: true, size: 14 };
            sheet.addRow([`Date: ${date}`]);
            const head = sheet.addRow(columns.map(c => c[1]));
            const body = items.map(item => sheet.addRow(columns.map(([key]) => (['orderQty', 'previous', 'target', 'cm'].includes(key) ? num(item.line[key]) : valueOf(item, key)))));
            const foot = sheet.addRow(columns.map(([key], i) => totalOf(key, i)));
            [head, ...body, foot].forEach(r => columns.forEach((_, i) => {
                const cell = r.getCell(i + 1);
                cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
                cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
            }));
            head.font = foot.font = { bold: true };
            columns.forEach(([key], i) => { sheet.getColumn(i + 1).width = key === 'job' || key === 'remarks' ? 26 : key === 'color' ? 20 : 14; });
            sheet.pageSetup.printTitlesRow = '3:3';
            const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
            const link = document.createElement('a');
            link.href = url;
            link.download = `${section}_target_${date}.xlsx`;
            link.click();
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error(e);
            onError('Excel export failed.');
        }
    };

    const printPdf = () => {
        const page = window.open('', '_blank');
        if (!page) return onError('Allow pop-ups for this site to print.');
        const cells = (tag, values) => `<tr>${values.map(v => `<${tag}>${escapeHtml(v)}</${tag}>`).join('')}</tr>`;
        page.document.write(`<title>${section}_target_${date}</title>
<style>@page{size:A4 landscape;margin:10mm}body{font:12px Arial}h2{margin:0}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #000;padding:5px;text-align:center}thead{display:table-header-group}tr{page-break-inside:avoid}</style>
<h2>${title}</h2><div>Date: ${date}</div>
<table><thead>${cells('th', columns.map(c => c[1]))}</thead><tbody>${items.map(item => cells('td', columns.map(([key]) => valueOf(item, key)))).join('')}${cells('th', columns.map(([key], i) => totalOf(key, i)))}</tbody></table>`);
        page.document.close();
        page.focus();
        page.print();
    };

    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
                {SECTIONS.map(([key, name, color]) => (
                    <button key={key} onClick={() => setSection(key)} className={`${btn} ${color} ${section === key ? 'border-gray-800' : 'border-gray-300'}`}>{name}</button>
                ))}
                <div className="ml-auto flex gap-2">
                    <button onClick={exportExcel} disabled={!ready} className={`${btn} bg-white border-green-700 text-green-800`}>Download Excel</button>
                    <button onClick={printPdf} disabled={!ready} className={`${btn} bg-white border-red-600 text-red-700`}>Print / Save PDF</button>
                </div>
            </div>
            <div className="bg-white border border-gray-400 p-3">
                <div className="text-center mb-2">
                    <div className="text-base font-bold">{title}</div>
                    <div className="text-sm">Date: {date}</div>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead className="bg-[#d9d9d9]">
                            <tr>{columns.map(([key, name]) => <th key={key} className={th}>{name}</th>)}<th className={th}>Action</th></tr>
                        </thead>
                        <tbody>
                            {items.map(({ row, line }) => {
                                const set = (field) => (v) => onChange(row, row.lines.map(l => (l.id === line.id ? { ...l, [field]: v } : l)));
                                return (
                                    <tr key={`${row.jobNo}-${line.id}`}>
                                        <Cell text value={line.lineNo} onChange={set('lineNo')} />
                                        <td className={td}>
                                            <div className="font-semibold">{row.jobNo}</div>
                                            <input aria-label="Style" placeholder="Style" value={row.style || ''} onChange={(e) => onStyle(row, e.target.value)} className="text-center text-xs outline-none" />
                                        </td>
                                        <td className={td}>{line.color}</td>
                                        <td className={td}>{money(num(line.orderQty))}</td>
                                        <Cell value={line.previous} onChange={set('previous')} />
                                        <Cell value={line.target} onChange={set('target')} />
                                        {CM_SECTIONS.includes(section) && <Cell value={line.cm} onChange={set('cm')} />}
                                        <Cell text value={line.remarks} onChange={set('remarks')} />
                                        <td className={td}><button onClick={() => onChange(row, row.lines.filter(l => l.id !== line.id))} className="text-red-600">Remove</button></td>
                                    </tr>
                                );
                            })}
                            {!items.length && <tr><td colSpan={columns.length + 1} className="p-6 text-center text-gray-500">No {label.toLowerCase()} target for this date. Use "Add job to plan".</td></tr>}
                        </tbody>
                        {items.length > 0 && (
                            <tfoot className="bg-gray-100 font-bold">
                                <tr>{columns.map(([key], i) => <td key={key} className={td}>{totalOf(key, i)}</td>)}<td className={td} /></tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            </div>
            {items.length > 0 && !ready && <div className="text-sm text-amber-700">Enter today target on every row to enable Excel and PDF.</div>}
        </div>
    );
};

const IePlanning = () => {
    const [tab, setTab] = useState('plan');
    const [date, setDate] = useState(addDays(1));
    const [jobs, setJobs] = useState([]);
    const [rows, setRows] = useState([]);
    const [search, setSearch] = useState('');
    const [section, setSection] = useState('sewing');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const { fetchData } = useFetchData();
    const axiosPrivate = useAxiosPrivate();
    const month = date.slice(0, 7);
    const dirty = rows.some(r => r.changed);
    const [actuals, setActuals] = useState({}); // { 'date|jobNo': { cutting, sewing, finishing, style } }

    const loadActuals = async () => {
        const results = await Promise.allSettled(SOURCES.map(([, url]) => fetchData(url)));
        const map = {};
        const failed = [];
        results.forEach((result, i) => {
            const [section, , counts] = SOURCES[i];
            if (result.status === 'rejected') return failed.push(section);
            const list = result.value?.data || result.value || [];
            (Array.isArray(list) ? list : []).forEach(item => {
                const parsed = new Date(item.productionDate);
                if (!item.productionDate || isNaN(parsed) || !counts(item.productionType)) return;
                const key = `${parsed.toISOString().split('T')[0]}|${item.jobNumber}`;
                map[key] ||= { style: item.styleRowId?.styleRequirement?.styleNo || '' };
                map[key][section] = (map[key][section] || 0) + num(item.productionQty);
            });
        });
        setActuals(map);
        if (failed.length) setMessage(`Could not load actual ${failed.join(', ')}. Select Refresh to try again.`);
    };
    useEffect(() => { loadActuals(); }, []);

    // planned rows plus jobs that have production but no plan, with actuals filled in by date and job
    const merged = useMemo(() => {
        const planned = new Set(rows.map(keyOf));
        const unplanned = Object.entries(actuals)
            .filter(([key]) => !planned.has(key))
            .map(([key, a]) => {
                const [day, jobNo] = key.split('|');
                const job = jobs.find(j => String(j.jobNo || j.jobNumber) === jobNo);
                return { date: day, jobNo, style: a.style, buyer: job?.buyerName || job?.buyer || '', unplanned: true };
            });
        return [...rows, ...unplanned].map(r => ({
            ...r,
            ...Object.fromEntries(AUTO.map(key => [`${key}Actual`, actuals[keyOf(r)]?.[key] || 0])),
        }));
    }, [rows, actuals, jobs]);
    const monthRows = merged.filter(r => r.date.startsWith(month));

    const loadJobs = () => fetchData('/api/production-data')
        .then(res => setJobs((res.data?.data || res.data)?.jobs || []))
        .catch(() => setMessage('Could not load job list. Select Refresh to try again.'));
    useEffect(() => { loadJobs(); }, []);

    const loadPlans = async () => {
        setBusy(true);
        try {
            const res = await fetchData(`/api/production-plan?month=${month}`);
            const list = res.data?.data || res.data;
            // keep unsaved entries when data is reloaded
            setRows(prev => {
                const edits = prev.filter(r => r.changed);
                const saved = (Array.isArray(list) ? list : []).filter(x => !edits.some(e => e.date === x.date && e.jobNo === x.jobNo));
                return [...saved, ...edits];
            });
            setMessage('');
        } catch {
            setMessage('Could not load plans. Check the /api/production-plan API.');
        } finally {
            setBusy(false);
        }
    };
    useEffect(() => { if (month) loadPlans(); }, [month]);

    const changeTab = (key) => {
        setTab(key);
        if (!dirty && key === 'plan') setDate(addDays(1));
        if (!dirty && key === 'actual') setDate(addDays(0));
    };

    const dayRows = merged.filter(r => r.date === date && !(tab === 'plan' && r.unplanned));
    const visible = dayRows.filter(r => `${r.jobNo} ${r.style} ${r.buyer}`.toLowerCase().includes(search.toLowerCase()));

    const update = (row, field, value) => {
        setRows(prev => {
            if (prev.some(r => keyOf(r) === keyOf(row))) {
                return prev.map(r => (keyOf(r) === keyOf(row) ? { ...r, [field]: value, changed: true } : r));
            }
            const { unplanned, cuttingActual, sewingActual, finishingActual, ...base } = row;
            return [...prev, { ...base, [field]: value, changed: true }];
        });
    };

    const addJob = (jobNo) => {
        const job = jobs.find(j => String(j.jobNo || j.jobNumber) === jobNo);
        if (!job) return;
        setRows(prev => {
            const key = `${date}|${jobNo}`;
            const row = prev.find(r => keyOf(r) === key) || {
                date, jobNo, buyer: job.buyerName || job.buyer || '',
                style: job.style || job.styleNo || '', isNew: true,
            };
            const lines = row.lines || [];
            const added = colorsOf(job)
                .map(c => ({
                    id: `${section}-${c.colorId || c.id || c.color}`, section, colorId: c.colorId || c.id,
                    color: c.color || 'N/A', orderQty: c.orderQty || 0,
                    previous: c.total?.[PREVIOUS_FIELD[section]] || 0, lineNo: '', target: '', cm: '', remarks: '',
                }))
                .filter(line => !lines.some(l => l.id === line.id));
            if (!added.length) return prev;
            const next = { ...row, lines: [...lines, ...added], changed: true };
            return prev.some(r => keyOf(r) === key) ? prev.map(r => (keyOf(r) === key ? next : r)) : [...prev, next];
        });
    };

    // keep the section totals used by the other tabs in step with the sheet lines
    const changeLines = (row, lines) => {
        const mine = lines.filter(l => l.section === section);
        const target = mine.reduce((t, l) => t + num(l.target), 0);
        const totals = { [`${section}Plan`]: target };
        if (section === 'sewing' && target) totals.cmCosting = +(mine.reduce((t, l) => t + num(l.target) * num(l.cm), 0) / target).toFixed(4);
        setRows(prev => prev.map(r => (keyOf(r) === keyOf(row) ? { ...r, ...totals, lines, changed: true } : r)));
    };

    const save = async () => {
        setBusy(true);
        try {
            await axiosPrivate.post('/api/production-plan', { date, rows: rows.filter(r => r.changed).map(({ isNew, changed, ...r }) => r) });
            setRows(prev => prev.map(({ isNew, changed, ...r }) => r));
            await loadPlans();
            setMessage('Saved.');
        } catch (e) {
            setMessage(e.response?.data?.message || 'Not saved. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const totals = SECTIONS.map(([key, label, color]) => ({
        key, label, color,
        plan: dayRows.reduce((sum, r) => sum + num(r[`${key}Plan`]), 0),
        actual: dayRows.reduce((sum, r) => sum + num(r[`${key}Actual`]), 0),
    }));

    const isPlan = tab === 'plan';
    const isEntry = isPlan || tab === 'actual';
    const future = date > addDays(0);

    return (
        <div className="h-screen flex flex-col gap-3 p-5 bg-[#f3f4f6] overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-gray-800">IE planning</h2>
                <div className="flex flex-wrap gap-2">
                    {TABS.map(([key, label]) => (
                        <button key={key} onClick={() => changeTab(key)} className={`${btn} ${tab === key ? 'bg-[#217346] text-white border-[#217346]' : 'bg-white border-gray-300'}`}>{label}</button>
                    ))}
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm">
                {tab === 'month'
                    ? <input type="month" value={month} onChange={(e) => e.target.value && setDate(`${e.target.value}-01`)} className="border border-gray-400 rounded px-2 py-1.5" />
                    : <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="border border-gray-400 rounded px-2 py-1.5" />}
                {isEntry && <input placeholder="Search job, style or buyer" value={search} onChange={(e) => setSearch(e.target.value)} className="border border-gray-400 rounded px-2 py-1.5 w-60" />}
                {isPlan && (
                    <select value="" onChange={(e) => addJob(e.target.value)} className="border border-gray-400 rounded px-2 py-1.5">
                        <option value="">+ Add job to plan</option>
                        {jobs.map(j => { const no = String(j.jobNo || j.jobNumber); return <option key={no} value={no}>{no} - {j.buyerName || j.buyer} {j.style || j.styleNo || ''}</option>; })}
                    </select>
                )}
                {isEntry && <button onClick={save} disabled={!dirty || busy} className={`${btn} bg-[#217346] text-white border-[#217346]`}>{busy ? 'Please wait...' : 'Save'}</button>}
                {dirty && <button onClick={() => { setRows([]); loadPlans(); }} className={`${btn} bg-white border-gray-400`}>Discard</button>}
                <button onClick={() => { loadJobs(); loadPlans(); loadActuals(); }} disabled={busy} className={`${btn} bg-white border-gray-400`}>{busy ? 'Refreshing...' : 'Refresh'}</button>
                <span className="text-gray-600">{message}</span>
            </div>

            {tab === 'actual' && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                    {totals.map(t => (
                        <div key={t.key} className={`${t.color} border border-gray-300 rounded p-2`}>
                            <div className="text-sm font-semibold">{t.label}</div>
                            <div className="text-lg font-bold">{money(t.actual)} / {money(t.plan)}</div>
                            <div className={`text-xs font-semibold ${pctColor(t.actual, t.plan)}`}>{pct(t.actual, t.plan)}% achieved</div>
                        </div>
                    ))}
                </div>
            )}

            <div className="flex-1 min-h-0 overflow-auto">
                {isPlan && (
                    <PlanSheet section={section} setSection={setSection} date={date} rows={dayRows} search={search}
                        onChange={changeLines} onStyle={(row, v) => update(row, 'style', v)} onError={setMessage} />
                )}
                {tab === 'actual' && (
                    <table className="w-full border-collapse text-sm bg-white">
                        <thead className="sticky top-0 bg-[#d9d9d9]">
                            <tr>
                                {['Buyer', 'Job no', 'Style'].map(h => <th key={h} className={th} rowSpan={2}>{h}</th>)}
                                {SECTIONS.map(([key, label, color]) => <th key={key} colSpan={isPlan ? 1 : 2} className={`${th} ${color}`}>{label}</th>)}
                                <th className={th} rowSpan={2}>{isPlan ? 'Costing CM/dz' : 'Sewing cost of day'}</th>
                                <th className={th} rowSpan={2}>Remarks</th>
                            </tr>
                            <tr>
                                {SECTIONS.map(([key]) => isPlan
                                    ? <th key={key} className={th}>Plan qty</th>
                                    : <React.Fragment key={key}><th className={th}>Plan</th><th className={th}>Actual</th></React.Fragment>)}
                            </tr>
                        </thead>
                        <tbody>
                            {visible.map(r => (
                                <tr key={r.jobNo}>
                                    <td className={td}>{r.buyer}</td>
                                    <td className={td}>
                                        {r.jobNo}
                                        {r.isNew && <button title="Remove" onClick={() => setRows(prev => prev.filter(x => keyOf(x) !== keyOf(r)))} className="ml-2 text-red-600">×</button>}
                                    </td>
                                    <Cell text value={r.style} onChange={(v) => update(r, 'style', v)} />
                                    {SECTIONS.map(([key]) => isPlan
                                        ? <Cell key={key} value={r[`${key}Plan`]} onChange={(v) => update(r, `${key}Plan`, v)} />
                                        : (
                                            <React.Fragment key={key}>
                                                <td className={`${td} bg-gray-50`}>{r[`${key}Plan`] || 0}</td>
                                                {future || AUTO.includes(key)
                                                    ? <td className={td}>{future ? '-' : money(r[`${key}Actual`])}</td>
                                                    : <Cell value={r[`${key}Actual`]} onChange={(v) => update(r, `${key}Actual`, v)} />}
                                            </React.Fragment>
                                        ))}
                                    {isPlan
                                        ? <Cell value={r.cmCosting} onChange={(v) => update(r, 'cmCosting', v)} />
                                        : <Cell value={r.dayCost} onChange={(v) => update(r, 'dayCost', v)} />}
                                    <Cell text value={r.remarks} onChange={(v) => update(r, 'remarks', v)} />
                                </tr>
                            ))}
                            {!visible.length && <tr><td colSpan={20} className="p-6 text-center text-gray-500">{isPlan ? 'No jobs planned for this date. Use "Add job to plan".' : 'No plan found for this date.'}</td></tr>}
                        </tbody>
                    </table>
                )}
                {tab === 'day' && (
                    <div className="flex flex-col gap-4">
                        <CmTable title="Job (selected date)" groups={groupBy(dayRows, r => `${r.jobNo} ${r.style || ''}`)} />
                        <CmTable title="Date (whole month)" groups={groupBy(monthRows, r => r.date)} />
                    </div>
                )}
                {tab === 'month' && <CmTable title="Job (month total)" groups={groupBy(monthRows, r => `${r.jobNo} ${r.style || ''}`)} />}
            </div>
        </div>
    );
};

export default IePlanning;