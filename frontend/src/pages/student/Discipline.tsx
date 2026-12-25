import DashboardLayout from '../../components/layout/DashboardLayout';
import { STUDENT_NAV } from './nav';
import { Banner, Section, useLoader } from '../opsShared';
import { listDiscipline } from '../../services/operations';

/** Student discipline view (read-only own records, matrix amended 2026-12-26). */
export default function StudentDiscipline() {
  const records = useLoader(() => listDiscipline({}), []);
  return (<DashboardLayout role="student" title="Discipline" nav={STUDENT_NAV}><div className="space-y-4">
    <Banner banner={records.banner} />
    <Section title="My discipline record (read-only)">
      {(records.data ?? []).length === 0
        ? <p className="text-sm text-slate-500">No discipline records. A clean record — keep it that way.</p>
        : <ul className="divide-y text-sm">{(records.data ?? []).map((r) => (
          <li key={r._id} className="py-3">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{String(r.category)}</strong>
              <span className="text-slate-500">{new Date(String(r.incidentDate)).toLocaleDateString()}</span>
            </div>
            <p className="mt-1 text-slate-700">{String(r.description)}</p>
            <p className="mt-1 text-slate-600"><span className="font-medium">Action taken:</span> {String(r.actionTaken)}</p>
          </li>))}</ul>}
    </Section>
  </div></DashboardLayout>);
}
