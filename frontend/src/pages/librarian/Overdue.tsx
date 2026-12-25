import { useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import { LIBRARIAN_NAV } from './nav';
import { Banner, Section, btnCls, fmtDate, fmtMinor, inputCls, refName, useLoader } from '../opsShared';
import { apiErrorMessage } from '../../services/api';
import { collectFine, listIssues, listOverdue, waiveFine } from '../../services/operations';
import type { Row } from '../../services/academic';

const CHIP: Record<string, string> = {
  unpaid: 'bg-red-100 text-red-800',
  partial: 'bg-amber-100 text-amber-800',
  paid: 'bg-emerald-100 text-emerald-800',
  waived: 'bg-slate-200 text-slate-700',
};

export default function LibrarianOverdue() {
  const overdue = useLoader(() => listOverdue());
  const returned = useLoader(() => listIssues());
  const fined = (returned.data ?? []).filter((i) => Number(i.fineAmount ?? 0) > 0);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [methods, setMethods] = useState<Record<string, string>>({});

  const outstanding = (i: Row) => Number(i.fineOutstanding ?? Math.max(0, Number(i.fineAmount ?? 0) - Number(i.finePaidAmount ?? 0) - Number(i.fineWaivedAmount ?? 0)));

  const doCollect = async (i: Row) => {
    const raw = amounts[i._id]?.trim();
    const amount = raw ? Math.round(Number(raw) * 100) : undefined;
    if (raw && (!Number.isFinite(amount) || (amount as number) <= 0)) { setMsg({ kind: 'err', text: 'Enter a valid amount, or leave it empty to collect the full outstanding fine.' }); return; }
    if (!window.confirm(`Collect ${fmtMinor(amount ?? outstanding(i))} fine from ${refName(i.borrowerStudent)} (${methods[i._id] ?? 'cash'})?`)) return;
    try {
      await collectFine(i._id, { ...(amount ? { amount } : {}), method: methods[i._id] ?? 'cash' });
      setMsg({ kind: 'ok', text: 'Fine collected and receipt record saved.' });
      returned.reload();
    } catch (e) { setMsg({ kind: 'err', text: apiErrorMessage(e) }); }
  };

  const doWaive = async (i: Row) => {
    const reason = window.prompt(`Waive the remaining fine of ${fmtMinor(outstanding(i))} for ${refName(i.borrowerStudent)}? Enter the reason (recorded in the audit log):`);
    if (!reason?.trim()) return;
    try {
      await waiveFine(i._id, reason.trim());
      setMsg({ kind: 'ok', text: 'Fine waived with reason recorded.' });
      returned.reload();
    } catch (e) { setMsg({ kind: 'err', text: apiErrorMessage(e) }); }
  };

  return (<DashboardLayout role="librarian" title="Overdue & Fines" nav={LIBRARIAN_NAV}><div className="space-y-4">
    <Banner banner={msg ?? overdue.banner} />
    <Section title="Overdue (still out)">
      {(overdue.data ?? []).length === 0 ? <p className="text-sm text-slate-500">No overdue books.</p> : <ul className="divide-y text-sm">{(overdue.data ?? []).map((i) => <li key={i._id} className="py-2">{refName(i.copy)} · {refName(i.book)} → {refName(i.borrowerStudent)} · was due {fmtDate(i.dueDate)}</li>)}</ul>}
    </Section>
    <Section title="Fines (5.00 per overdue day) — collect or waive">
      {fined.length === 0 ? <p className="text-sm text-slate-500">No fines recorded yet.</p> : <ul className="divide-y text-sm">{fined.map((i) => (
        <li key={i._id} className="py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{refName(i.book)} → {refName(i.borrowerStudent)}</span>
            <span className="flex items-center gap-2">
              <span>Fine {fmtMinor(i.fineAmount)}{Number(i.finePaidAmount ?? 0) > 0 ? ` · paid ${fmtMinor(i.finePaidAmount)}` : ''}{outstanding(i) > 0 ? ` · outstanding ${fmtMinor(outstanding(i))}` : ''}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CHIP[String(i.fineStatus)] ?? 'bg-slate-100 text-slate-700'}`}>{String(i.fineStatus)}</span>
            </span>
          </div>
          {i.fineWaiveReason ? <p className="text-xs text-slate-500">Waived: {String(i.fineWaiveReason)}</p> : null}
          {outstanding(i) > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <input className={`${inputCls} w-36`} inputMode="decimal" placeholder={`Amount (max ${fmtMinor(outstanding(i))})`} value={amounts[i._id] ?? ''} onChange={(e) => setAmounts({ ...amounts, [i._id]: e.target.value })} />
              <select className={`${inputCls} w-40`} value={methods[i._id] ?? 'cash'} onChange={(e) => setMethods({ ...methods, [i._id]: e.target.value })}>
                <option value="cash">Cash</option>
                <option value="bank-transfer">Bank transfer</option>
                <option value="manual">Manual</option>
              </select>
              <button className={btnCls} onClick={() => void doCollect(i)}>Collect fine</button>
              <button className={btnCls} onClick={() => void doWaive(i)}>Waive fine</button>
              <span className="text-xs text-slate-500">Leave amount empty to collect the full outstanding fine.</span>
            </div>
          )}
        </li>))}</ul>}
    </Section>
  </div></DashboardLayout>);
}
