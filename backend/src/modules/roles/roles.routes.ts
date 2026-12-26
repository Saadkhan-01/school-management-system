import { Router, type NextFunction, type Request, type Response } from "express";
import { authenticate, authorize } from "../../middleware/auth";
import { requireDb } from "../../middleware/requireDb";
import { USER_ROLES, User } from "../users/user.model";

const wrap = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

/**
 * Read-only roles/permissions (replaces the old 501 stubs).
 * The matrix below mirrors docs/permissions.md exactly — it is the same
 * RBAC the backend enforces per endpoint (authorize + service-layer scope).
 * It is NOT editable here: changing permissions is a code + docs change,
 * never a runtime toggle that could silently widen access.
 * Legend: full = ● · scoped = ◐ (own/assigned/linked only) · none = ○.
 */
export const PERMISSION_MATRIX: Array<{ capability: string; access: Record<string, string> }> = [
  ["Manage users/roles", "●", "○", "○", "○", "○", "○", "○", "○"],
  ["Students CRUD", "●", "◐ read", "◐ assigned read", "◐ own", "◐ linked", "○", "◐ borrow read", "◐ limited search"],
  ["Admissions decide", "●", "● approve", "○", "○", "○", "○", "○", "◐ review/intake"],
  ["Academics (sessions/classes/subjects)", "●", "◐ read/approve", "◐ read assigned", "◐ read own", "◐ read child", "○", "○", "○"],
  ["Attendance mark", "●", "◐ overview", "● assigned only", "◐ own view", "◐ child view", "○", "○", "○"],
  ["Timetable manage", "●", "◐ approve", "◐ own view", "◐ own view", "◐ child view", "○", "○", "○"],
  ["Marks entry", "●", "◐ approve/publish", "● assigned only", "○", "○", "○", "○", "○"],
  ["Results publish", "●", "●", "○", "◐ own published", "◐ child published", "○", "○", "○"],
  ["Assignments", "●", "◐ overview", "● own classes", "◐ own submit", "◐ child view", "○", "○", "○"],
  ["Fees/invoices", "●", "◐ overview", "○", "◐ own view", "◐ child view/pay", "●", "○", "○"],
  ["Payments verify (manual)", "●", "○", "○", "○", "◐ submit own", "●", "○", "○"],
  ["Expenses/payroll", "●", "◐ summaries", "◐ own payslip", "○", "○", "●", "○", "○"],
  ["Library", "●", "◐ reports", "◐ borrow view", "◐ borrow view", "◐ child view", "○", "●", "○"],
  ["Transport/inventory", "●", "◐ overview", "○", "◐ own allocation", "◐ child allocation", "◐ fees view", "○", "○"],
  ["HR/leave approve", "●", "● teacher leave", "◐ apply own", "○", "◐ child leave apply", "○", "◐ apply own", "◐ apply own"],
  ["Complaints", "●", "●", "◐ relevant", "◐ own", "◐ own", "◐ relevant", "◐ relevant", "◐ route"],
  ["Discipline", "●", "●", "○", "◐ own read", "◐ child read", "○", "○", "○"],
  ["Certificates issue", "●", "●", "○", "◐ own download", "◐ child download", "◐ fee-clearance", "○", "○"],
  ["Website CMS", "●", "◐ announcements", "○", "○", "○", "○", "○", "○"],
  ["Reports/analytics", "●", "●", "◐ own classes", "○", "○", "● finance", "● library", "◐ admissions"],
  ["Settings/audit logs", "●", "○", "○", "○", "○", "○", "○", "○"],
].map(([capability, ...cells]) => ({
  capability,
  access: Object.fromEntries(USER_ROLES.map((role, i) => [role, cells[i]])),
}));

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin", principal: "Principal", teacher: "Teacher", student: "Student",
  parent: "Parent", accountant: "Accountant", librarian: "Librarian", receptionist: "Receptionist",
};

export const rolesRouter = Router();
rolesRouter.get("/", authenticate, authorize("admin", "principal"), requireDb, wrap(async (_req, res) => {
  const counts = await User.aggregate<{ _id: string; count: number; active: number }>([
    { $group: { _id: "$role", count: { $sum: 1 }, active: { $sum: { $cond: ["$isActive", 1, 0] } } } },
  ]);
  const byRole = new Map(counts.map((c) => [c._id, c]));
  res.json({ success: true, data: { roles: USER_ROLES.map((role) => ({
    role, label: ROLE_LABELS[role],
    users: byRole.get(role)?.count ?? 0,
    activeUsers: byRole.get(role)?.active ?? 0,
  })) } });
}));

export const permissionsRouter = Router();
permissionsRouter.get("/", authenticate, authorize("admin", "principal"), wrap(async (_req, res) => {
  res.json({ success: true, data: {
    roles: USER_ROLES.map((role) => ({ role, label: ROLE_LABELS[role] })),
    legend: { "●": "full", "◐": "scoped (own/assigned/linked only)", "○": "none" },
    ownershipRules: "Students → self; parents → verified parent-student links only; teachers → teacher-assignment scope only. Changing an ID in a URL never grants access (checked in the service layer).",
    source: "docs/permissions.md — enforced by backend RBAC on every endpoint; this view is read-only.",
    matrix: PERMISSION_MATRIX,
  } });
}));
