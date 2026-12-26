import DashboardLayout from '../../components/layout/DashboardLayout';
import { PARENT_NAV } from './nav';
import { ChildSwitcher, NoChildrenNote, useParentChildren } from './shared';
import { Banner, Section, fmtDate, fmtMinor, refName, useLoader, type Row } from '../opsShared';
import { listFinePayments, listIssues } from '../../services/operations';

/**
 * Parent library view (read-only): the selected verified child's borrowed
 * books and library fines — issue/due/return dates, fine total, paid/waived
 * amounts, outstanding balance, and fine payment receipts. Parents cannot
 * borrow, return, collect or waive anything here; the backend enforces the
 * verified-link scope on every request (an unlinked studentId is refused).
 */
export default function ParentLibrary() {
  const { portal, children, child, childId, setChildId, loading } = useParentChildren();
  const library = useLoader(async () => {
    if (!childId) return { issues: [] as Row[], payments: {} as Record<string, Row[]> };
    const issues = await listIssues({ studentId: childId });
    const payments: Record<string, Row[]> = {};
    await Promise.all(issues
      .filter((i) => Number(i.finePaidAmount ?? 0) > 0)
      .map(async (i) => { payments[i._id] = await listFinePayments(i._id); }));
    return { issues, payments };
  }, [childId]);
  if (loading) return (<DashboardLayout role="parent" title="Library" nav={PARENT_NAV}><p className="text-sm text-slate-500">Loading…</p></DashboardLayout>);
  const issues = library.data?.issues ?? [];
  const payments = library.data?.payments ?? {};
  const onLoan = issues.filter((i) => !i.returnDate);
  const outstanding = issues.reduce((sum, i) => sum + Number(i.fineOutstanding ?? 0), 0);
  return (<DashboardLayout role="parent" title="Library" nav={PARENT_NAV}><div className="space-y-4">
    <ChildSwitcher children={children} childId={childId} onChange={setChildId} />
    <Banner banner={library.banner} />
    {children.length === 0 ? <NoChildrenNote portal={portal} /> : (
      <Section title={`Library — ${child ? String(child.name) : 'selected child'} (read-only)`}>
        {issues.length === 0
          ? <p className="text-sm text-slate-500">No library borrowing history for this child yet. Books issued to this child, and any fines, will appear here.</p>
          : (<>
            <p className="text-sm text-slate-700">
              {onLoan.length} book{onLoan.length === 1 ? '' : 's'} currently on loan
              {outstanding > 0
                ? <> · <strong>{fmtMinor(outstanding)} in library fines still to pay</strong> at the library</>
                : ' · no library fines outstanding'}
            </p>
            <ul className="divide-y text-sm mt-2">{issues.map((i) => {
              const overdue = !i.returnDate && new Date(String(i.dueDate)).getTime() < Date.now();
              const fine = Number(i.fineAmount ?? 0);
              const paid = Number(i.finePaidAmount ?? 0);
              const waived = Number(i.fineWaivedAmount ?? 0);
              const due = Number(i.fineOutstanding ?? 0);
              return (<li key={i._id} className="py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{refName(i.book) || 'Book'}{(i.book as Row | undefined)?.author ? <span className="font-normal text-slate-500"> — {String((i.book as Row).author)}</span> : null}</strong>
                  <span className={overdue || due > 0 ? 'font-medium text-red-600' : 'text-slate-600'}>
                    {i.returnDate ? `Returned ${fmtDate(i.returnDate)}` : overdue ? `Overdue — due ${fmtDate(i.dueDate)}` : `On loan — due ${fmtDate(i.dueDate)}`}
                  </span>
                </div>
                <p className="mt-1 text-slate-500">Issued {fmtDate(i.issueDate)}{refName(i.copy) ? ` · copy ${refName(i.copy)}` : ''}</p>
                {overdue ? <p className="mt-1 text-slate-600">Please return this book to the library. A fine for the overdue days is calculated when the book is returned.</p> : null}
                {fine > 0 ? (
                  <div className="mt-1 text-slate-700">
                    <p>Fine {fmtMinor(fine)} · status: {String(i.fineStatus)}
                      {paid > 0 ? ` · paid ${fmtMinor(paid)}` : ''}
                      {waived > 0 ? ` · waived ${fmtMinor(waived)}` : ''}
                      {due > 0 ? <> · <strong>{fmtMinor(due)} still to pay at the library</strong></> : ' · nothing outstanding'}
                    </p>
                    {waived > 0 && i.fineWaiveReason ? <p className="text-slate-500">Waive reason: {String(i.fineWaiveReason)}</p> : null}
                    {(payments[i._id] ?? []).length > 0 ? (
                      <ul className="mt-1 text-slate-500">{(payments[i._id] ?? []).map((p) => (
                        <li key={p._id}>Payment received: {fmtMinor(p.amount)} via {String(p.method)} on {fmtDate(p.createdAt)}{p.reference ? ` · ref ${String(p.reference)}` : ''}</li>
                      ))}</ul>
                    ) : null}
                  </div>
                ) : i.returnDate ? <p className="mt-1 text-slate-600">No fine.</p> : null}
              </li>);
            })}</ul>
          </>)}
        <p className="mt-3 text-xs text-slate-500">This is a read-only view. Fines are paid at the library desk — if anything here looks wrong, please contact the librarian or the school office.</p>
      </Section>
    )}
  </div></DashboardLayout>);
}
