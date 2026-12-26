import { useEffect, useState } from 'react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import { ADMIN_NAV } from './WebsiteManagement';
import { api, apiErrorMessage } from '../../services/api';
import { Banner } from '../teacher/shared';

interface RoleRow { role: string; label: string; users: number; activeUsers: number }
interface MatrixRow { capability: string; access: Record<string, string> }

/** Read-only roles & permissions — mirrors the RBAC the backend enforces
 *  (docs/permissions.md). Not editable here by design. */
export default function AdminRoles() {
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        const [r, p] = await Promise.all([api.get('/roles'), api.get('/permissions')]);
        setRoles(r.data.data.roles as RoleRow[]);
        setMatrix(p.data.data.matrix as MatrixRow[]);
        setNote(`${p.data.data.ownershipRules} ${p.data.data.source}`);
      } catch (e) { setError(apiErrorMessage(e)); }
    })();
  }, []);

  return (<DashboardLayout role="admin" title="Roles & Permissions" nav={ADMIN_NAV}>
    <div className="space-y-4">
      <Banner banner={error ? { kind: 'err', text: `Could not load roles: ${error}` } : null} />
      <div className="bg-white rounded-xl shadow-sm p-5">
        <h2 className="text-lg font-semibold">Roles</h2>
        <p className="text-sm text-slate-600 mt-1">The 8 system roles and how many user accounts hold each. Assign roles from User Management.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mt-4">
          {roles.map((r) => (<div key={r.role} className="border rounded-xl p-4">
            <p className="font-semibold">{r.label}</p>
            <p className="text-2xl font-bold mt-1">{r.users}</p>
            <p className="text-xs text-slate-500">{r.activeUsers} active account{r.activeUsers === 1 ? '' : 's'}</p>
          </div>))}
        </div>
      </div>
      <div className="bg-white rounded-xl shadow-sm p-5">
        <h2 className="text-lg font-semibold">Permissions Matrix (read-only)</h2>
        <p className="text-sm text-slate-600 mt-1">● full · ◐ scoped (own / assigned / linked only) · ○ none. This is enforced by the backend on every request — hiding a button is never the security.</p>
        <div className="overflow-x-auto mt-4"><table className="w-full text-sm">
          <thead><tr className="text-left border-b"><th className="py-2 pr-3">Capability</th>{roles.map((r) => <th key={r.role} className="py-2 pr-3">{r.label}</th>)}</tr></thead>
          <tbody>{matrix.map((row) => (<tr key={row.capability} className="border-b last:border-0 align-top">
            <td className="py-2 pr-3 font-medium">{row.capability}</td>
            {roles.map((r) => <td key={r.role} className="py-2 pr-3">{row.access[r.role]}</td>)}
          </tr>))}</tbody>
        </table></div>
        {note && <p className="text-xs text-slate-500 mt-4">{note}</p>}
      </div>
    </div>
  </DashboardLayout>);
}
