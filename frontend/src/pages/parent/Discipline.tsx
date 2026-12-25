import DashboardLayout from '../../components/layout/DashboardLayout';
import { PARENT_NAV } from './nav';
import { ChildSwitcher, NoChildrenNote, useParentChildren } from './shared';
import { Banner, Section, useLoader } from '../opsShared';
import { listDiscipline } from '../../services/operations';

/**
 * Parent discipline view (read-only, matrix amended 2026-12-26): the school
 * shares the selected verified child's discipline summary — date, category,
 * what happened, and the action taken. Parents cannot create or edit records;
 * the backend enforces the verified-link scope on every request.
 */
export default function ParentDiscipline() {
  const { portal, children, child, childId, setChildId, loading } = useParentChildren();
  const records = useLoader(
    () => (childId ? listDiscipline({ studentId: childId }) : Promise.resolve([])),
    [childId],
  );
  if (loading) return (<DashboardLayout role="parent" title="Discipline" nav={PARENT_NAV}><p className="text-sm text-slate-500">Loading…</p></DashboardLayout>);
  return (<DashboardLayout role="parent" title="Discipline" nav={PARENT_NAV}><div className="space-y-4">
    <ChildSwitcher children={children} childId={childId} onChange={setChildId} />
    <Banner banner={records.banner} />
    {children.length === 0 ? <NoChildrenNote portal={portal} /> : (
      <Section title={`Discipline record${child ? ` — ${String(child.name)}` : ''} (read-only)`}>
        {(records.data ?? []).length === 0
          ? <p className="text-sm text-slate-500">No discipline records for this child. A clean record — nothing to show here.</p>
          : <ul className="divide-y text-sm">{(records.data ?? []).map((r) => (
            <li key={r._id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{String(r.category)}</strong>
                <span className="text-slate-500">{new Date(String(r.incidentDate)).toLocaleDateString()}</span>
              </div>
              <p className="mt-1 text-slate-700">{String(r.description)}</p>
              <p className="mt-1 text-slate-600"><span className="font-medium">Action taken:</span> {String(r.actionTaken)}</p>
            </li>))}</ul>}
        <p className="mt-3 text-xs text-slate-500">This is a read-only summary shared by the school. If anything here looks wrong, please contact the school office or raise it under Complaints.</p>
      </Section>
    )}
  </div></DashboardLayout>);
}
