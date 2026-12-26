import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { Attendance, normalizeDay } from "../../src/modules/attendance/attendance.model";
import { StaffAttendance } from "../../src/modules/hr/staffAttendance.model";
import { Invoice } from "../../src/modules/fees/fee.model";

/**
 * Dashboard stats must show REAL attendance-today and fee figures (the old
 * Phase 5/7 "no records exist yet" notes were stale once those modules
 * shipped). Seeds today's attendance + invoices directly, then reads
 * GET /reports/dashboard/admin.
 */
describe("dashboard stats: real attendance + fees", () => {
  let fx: SchoolFixture;
  let adminTok = "";

  beforeAll(async () => {
    await startTestDb();
    fx = await buildSchool();
    adminTok = (await loginAs(fx.admin.email, fx.admin.password)).token;
    const today = normalizeDay(new Date());
    await Attendance.create([
      { student: fx.studentA._id, enrollment: fx.enrollmentAId, schoolClass: fx.classId, section: fx.sectionId, session: fx.sessionId, date: today, status: "present", markedBy: fx.teacher.id },
      { student: fx.studentB._id, enrollment: fx.enrollmentBId, schoolClass: fx.classId, section: fx.sectionId, session: fx.sessionId, date: today, status: "absent", markedBy: fx.teacher.id },
    ]);
    await StaffAttendance.create({ user: fx.teacher.id, date: today, status: "present", markedBy: fx.admin.id });
    const base = {
      student: fx.studentA._id, session: fx.sessionId, lineItems: [{ label: "Tuition", amount: 500000 }],
      subtotal: 500000, dueDate: new Date("2027-01-31"), partialPaymentsAllowed: true,
      lateFeePolicy: { type: "flat", value: 0, graceDays: 0 }, issuedBy: fx.accountant.id,
    };
    await Invoice.create([
      { ...base, invoiceNumber: "INV-TEST-1", totalDue: 500000, amountPaid: 200000, status: "partially-paid" },
      { ...base, invoiceNumber: "INV-TEST-2", totalDue: 999900, amountPaid: 0, status: "cancelled" },
    ]);
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("attendanceToday and fees are live figures, notes built from them", async () => {
    const res = await api().get("/api/v1/reports/dashboard/admin").set(bearer(adminTok));
    expect(res.status).toBe(200);
    const stats = res.body.data.stats;
    expect(stats.attendanceToday.students).toEqual({ marked: 2, present: 1 });
    expect(stats.attendanceToday.staff).toEqual({ marked: 1, present: 1 });
    expect(stats.attendanceNote).toContain("1 of 2 students present");
    expect(stats.attendanceNote).not.toContain("Phase");
    // Cancelled invoice excluded from every fee figure.
    expect(stats.fees).toEqual({ invoices: 1, totalInvoiced: 500000, collected: 200000, outstanding: 300000 });
    expect(stats.feesNote).toContain("5,000.00 invoiced");
    expect(stats.feesNote).toContain("3,000.00 outstanding");
    expect(stats.feesNote).not.toContain("Phase");
  });
});
