
import { useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import { ADMIN_NAV } from './WebsiteManagement';
import { Banner, Section, btnCls, fmtDate, fmtMinor, ghostBtnCls, inputCls, labelCls, refName, useLoader } from '../opsShared';
import { apiErrorMessage } from '../../services/api';
import { cancelAllocation, createAllocation, createBus, createMaintenance, createRoute, generateTransportInvoices, listAllocations, listBuses, listExpiring, listMaintenance, listRoutes, updateRoute } from '../../services/operations';
import { getFinanceReferenceData, lookupStudents } from '../../services/finance';
import type { Row } from '../../services/academic';
export default function AdminTransport() {
  const buses = useLoader(() => listBuses()); const routes = useLoader(() => listRoutes());
  const allocs = useLoader(() => listAllocations()); const maint = useLoader(() => listMaintenance());
  const expiring = useLoader(() => listExpiring(30)); const refs = useLoader(() => getFinanceReferenceData());
  const [tab, setTab] = useState<'buses' | 'routes' | 'allocations' | 'billing' | 'maintenance'>('buses');
  const [bus, setBus] = useState({ name: '', registrationNumber: '', capacity: '40', driverName: '', driverPhone: '', insuranceExpiry: '' });
  const [route, setRoute] = useState({ name: '', stops: '', monthlyFee: '' });
  const [feeEdits, setFeeEdits] = useState<Record<string, string>>({});
  const [stopFee, setStopFee] = useState<Record<string, { stop: string; amount: string }>>({});
  const [billing, setBilling] = useState({ period: new Date().toISOString().slice(0, 7) });
  const [billingResult, setBillingResult] = useState<string | null>(null);
  const [alloc, setAlloc] = useState({ studentId: '', routeId: '', busId: '', stop: '', sessionId: '' });
  const [mrec, setMrec] = useState({ busId: '', date: '', type: '', cost: '' });
  const [search, setSearch] = useState(''); const [found, setFound] = useState<Row[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); setMsg({ kind: 'ok', text: ok }); buses.reload(); routes.reload(); allocs.reload(); maint.reload(); expiring.reload(); } catch (e) { setMsg({ kind: 'err', text: apiErrorMessage(e) }); } };
  const routeStops = ((routes.data ?? []).find((r) => r._id === alloc.routeId)?.stops as string[] | undefined) ?? [];
  return (<DashboardLayout role="admin" title="Transport" nav={ADMIN_NAV}><div className="space-y-4">
    <Banner banner={msg ?? buses.banner} />
    <div className="flex gap-2">{(['buses', 'routes', 'allocations', 'billing', 'maintenance'] as const).map((t) => <button key={t} className={tab === t ? btnCls : ghostBtnCls} onClick={() => setTab(t)}>{t}</button>)}</div>
    {(expiring.data ?? []).length > 0 && <Section title="Documents expiring within 30 days"><ul className="text-sm">{(expiring.data ?? []).map((e, i) => <li key={i}>{String(e.busName)} ({String(e.registrationNumber)}) — {String(e.document)} expires {fmtDate(e.expiryDate)}{e.expired ? ' — EXPIRED' : ''}</li>)}</ul></Section>}
    {tab === 'buses' && <Section title="Vehicles">
      <div className="grid md:grid-cols-3 gap-3">
        <div><label className={labelCls}>Name</label><input className={inputCls} value={bus.name} onChange={(e) => setBus({ ...bus, name: e.target.value })} /></div>
        <div><label className={labelCls}>Registration (unique)</label><input className={inputCls} value={bus.registrationNumber} onChange={(e) => setBus({ ...bus, registrationNumber: e.target.value })} /></div>
        <div><label className={labelCls}>Capacity</label><input className={inputCls} type="number" value={bus.capacity} onChange={(e) => setBus({ ...bus, capacity: e.target.value })} /></div>
        <div><label className={labelCls}>Driver</label><input className={inputCls} value={bus.driverName} onChange={(e) => setBus({ ...bus, driverName: e.target.value })} /></div>
        <div><label className={labelCls}>Driver phone</label><input className={inputCls} value={bus.driverPhone} onChange={(e) => setBus({ ...bus, driverPhone: e.target.value })} /></div>
        <div><label className={labelCls}>Insurance expiry</label><input className={inputCls} type="date" value={bus.insuranceExpiry} onChange={(e) => setBus({ ...bus, insuranceExpiry: e.target.value })} /></div>
      </div>
      <button className={`${btnCls} mt-3`} onClick={() => void act(() => createBus({ ...bus, capacity: Number(bus.capacity), insuranceExpiry: bus.insuranceExpiry || undefined }), 'Vehicle added.')}>Add vehicle</button>
      <ul className="divide-y text-sm mt-3">{(buses.data ?? []).map((b) => <li key={b._id} className="py-2">{String(b.name)} · {String(b.registrationNumber)} · cap {String(b.capacity)} · {String(b.driverName)}</li>)}</ul>
    </Section>}
    {tab === 'routes' && <Section title="Routes (stops in order, comma-separated) and monthly fee">
      <div className="flex flex-wrap gap-2"><input className={inputCls} placeholder="Route name" value={route.name} onChange={(e) => setRoute({ ...route, name: e.target.value })} /><input className={inputCls} placeholder="Stop A, Stop B, School" value={route.stops} onChange={(e) => setRoute({ ...route, stops: e.target.value })} /><input className={inputCls} type="number" step="0.01" min="0" placeholder="Monthly fee (e.g. 2500)" value={route.monthlyFee} onChange={(e) => setRoute({ ...route, monthlyFee: e.target.value })} /><button className={btnCls} onClick={() => void act(() => createRoute({ name: route.name, stops: route.stops.split(',').map((s) => s.trim()).filter(Boolean), monthlyFee: Math.round(Number(route.monthlyFee || 0) * 100) }), 'Route created.')}>Add</button></div>
      <p className="text-xs text-slate-500 mt-2">Monthly fee 0 means no fee set — billing skips those students instead of charging an invented amount. A stop fee overrides the route fee for that stop.</p>
      <ul className="divide-y text-sm mt-3">{(routes.data ?? []).map((r) => { const stops = (r.stops as string[]) ?? []; const sfs = (r.stopFees as Array<{ stop: string; amount: number }> | undefined) ?? []; const sf = stopFee[r._id] ?? { stop: stops[0] ?? '', amount: '' }; return (
        <li key={r._id} className="py-3 space-y-2">
          <div><strong>{String(r.name)}</strong> — {stops.join(' → ')} · monthly fee: <strong>{Number(r.monthlyFee ?? 0) > 0 ? fmtMinor(r.monthlyFee) : 'not set'}</strong>{sfs.length > 0 && <> · stop fees: {sfs.map((x) => `${x.stop} ${fmtMinor(x.amount)}`).join(', ')}</>}</div>
          <div className="flex flex-wrap gap-2 items-center">
            <input className={inputCls} type="number" step="0.01" min="0" placeholder="New monthly fee" value={feeEdits[r._id] ?? ''} onChange={(e) => setFeeEdits({ ...feeEdits, [r._id]: e.target.value })} />
            <button className={ghostBtnCls} onClick={() => void act(() => updateRoute(r._id, { monthlyFee: Math.round(Number(feeEdits[r._id] || 0) * 100) }), 'Route fee updated.')}>Save route fee</button>
            <select className={inputCls} value={sf.stop} onChange={(e) => setStopFee({ ...stopFee, [r._id]: { ...sf, stop: e.target.value } })}>{stops.map((st) => <option key={st} value={st}>{st}</option>)}</select>
            <input className={inputCls} type="number" step="0.01" min="0" placeholder="Stop fee" value={sf.amount} onChange={(e) => setStopFee({ ...stopFee, [r._id]: { ...sf, amount: e.target.value } })} />
            <button className={ghostBtnCls} onClick={() => void act(() => updateRoute(r._id, { stopFees: [...sfs.filter((x) => x.stop !== sf.stop), { stop: sf.stop, amount: Math.round(Number(sf.amount || 0) * 100) }] }), 'Stop fee saved.')}>Save stop fee</button>
          </div>
        </li>); })}</ul>
    </Section>}
    {tab === 'billing' && <Section title="Monthly transport billing">
      <p className="text-sm text-slate-600">Creates one transport invoice for every active allocation for the chosen month, using the stop fee if set, otherwise the route monthly fee. Students already billed for that month are skipped — never duplicated. Allocations with no fee set are skipped and counted. A mid-month allocation is billed the full month (no pro-rating).</p>
      <div className="flex flex-wrap gap-2 mt-3 items-end">
        <div><label className={labelCls}>Month</label><input className={inputCls} type="month" value={billing.period} onChange={(e) => setBilling({ period: e.target.value })} /></div>
        <button className={btnCls} disabled={!billing.period} onClick={() => void (async () => { try { const out = await generateTransportInvoices({ period: billing.period }); setBillingResult(`Transport billing for ${String(out.period)}: ${String(out.created)} created, ${String(out.skippedExisting)} already billed, ${String(out.skippedNoFee)} skipped (no fee set), ${((out.errors as Row[]) ?? []).length} errors, out of ${String(out.totalAllocations)} active allocations.`); setMsg({ kind: 'ok', text: 'Transport billing finished.' }); } catch (e) { setMsg({ kind: 'err', text: apiErrorMessage(e) }); } })()}>Generate transport invoices</button>
      </div>
      {billingResult && <p className="text-sm mt-3">{billingResult}</p>}
    </Section>}
    {tab === 'allocations' && <Section title="Student allocations (capacity enforced)">
      <div className="grid md:grid-cols-3 gap-3">
        <div><label className={labelCls}>Student search</label><input className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} onBlur={() => { if (search) void lookupStudents(search).then(setFound).catch(() => setFound([])); }} /></div>
        <div><label className={labelCls}>Student</label><select className={inputCls} value={alloc.studentId} onChange={(e) => setAlloc({ ...alloc, studentId: e.target.value })}><option value="">Select…</option>{found.map((s) => <option key={s._id} value={s._id}>{String(s.firstName ?? '')} {String(s.lastName ?? '')}</option>)}</select></div>
        <div><label className={labelCls}>Session</label><select className={inputCls} value={alloc.sessionId} onChange={(e) => setAlloc({ ...alloc, sessionId: e.target.value })}><option value="">Select…</option>{((refs.data?.sessions as Row[] | undefined) ?? []).map((s) => <option key={s._id} value={s._id}>{String(s.name)}</option>)}</select></div>
        <div><label className={labelCls}>Route</label><select className={inputCls} value={alloc.routeId} onChange={(e) => setAlloc({ ...alloc, routeId: e.target.value })}><option value="">Select…</option>{(routes.data ?? []).map((r) => <option key={r._id} value={r._id}>{String(r.name)}</option>)}</select></div>
        <div><label className={labelCls}>Vehicle</label><select className={inputCls} value={alloc.busId} onChange={(e) => setAlloc({ ...alloc, busId: e.target.value })}><option value="">Select…</option>{(buses.data ?? []).map((b) => <option key={b._id} value={b._id}>{String(b.name)}</option>)}</select></div>
        <div><label className={labelCls}>Stop</label><select className={inputCls} value={alloc.stop} onChange={(e) => setAlloc({ ...alloc, stop: e.target.value })}><option value="">Select…</option>{routeStops.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
      </div>
      <button className={`${btnCls} mt-3`} onClick={() => void act(() => createAllocation(alloc), 'Allocation created.')}>Allocate</button>
      <ul className="divide-y text-sm mt-3">{(allocs.data ?? []).map((a) => <li key={a._id} className="py-2 flex justify-between"><span>{refName(a.student)} · {refName(a.route)} · {refName(a.bus)} · {String(a.stop)} · {String(a.status)}</span>{a.status === 'active' && <button className={ghostBtnCls} onClick={() => void act(() => cancelAllocation(a._id), 'Allocation cancelled.')}>Cancel</button>}</li>)}</ul>
    </Section>}
    {tab === 'maintenance' && <Section title="Maintenance records (cost in major units → stored as minor)">
      <div className="grid md:grid-cols-4 gap-3">
        <div><label className={labelCls}>Vehicle</label><select className={inputCls} value={mrec.busId} onChange={(e) => setMrec({ ...mrec, busId: e.target.value })}><option value="">Select…</option>{(buses.data ?? []).map((b) => <option key={b._id} value={b._id}>{String(b.name)}</option>)}</select></div>
        <div><label className={labelCls}>Date</label><input className={inputCls} type="date" value={mrec.date} onChange={(e) => setMrec({ ...mrec, date: e.target.value })} /></div>
        <div><label className={labelCls}>Type</label><input className={inputCls} value={mrec.type} onChange={(e) => setMrec({ ...mrec, type: e.target.value })} /></div>
        <div><label className={labelCls}>Cost</label><input className={inputCls} type="number" step="0.01" value={mrec.cost} onChange={(e) => setMrec({ ...mrec, cost: e.target.value })} /></div>
      </div>
      <button className={`${btnCls} mt-3`} onClick={() => void act(() => createMaintenance({ busId: mrec.busId, date: mrec.date, type: mrec.type, cost: Math.round(Number(mrec.cost) * 100) }), 'Maintenance recorded.')}>Record</button>
      <ul className="divide-y text-sm mt-3">{(maint.data ?? []).map((m) => <li key={m._id} className="py-2">{refName(m.bus)} · {String(m.type)} · {fmtDate(m.date)} · {fmtMinor(m.cost)}</li>)}</ul>
    </Section>}
    <p className="text-xs text-slate-500">Live GPS tracking is intentionally not implemented — it requires a real configured tracking service (future extension).</p>
  </div></DashboardLayout>);
}
