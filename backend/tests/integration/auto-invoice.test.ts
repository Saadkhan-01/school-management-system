import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { Invoice } from "../../src/modules/fees/fee.model";

/**
 * §16 step 11 — auto-invoice on enrollment: direct enrollment and admission
 * conversion apply the active fee structure for the class/session and
 * generate the first invoice (scholarship auto-applied, unique
 * student+structure+period guard). No structure → enrollment still succeeds
 * with an honest note and NO invoice. Re-enroll → no duplicate invoice.
 * All money is integer minor units (575000 = 5,750.00).
 */
describe("§16 Auto-invoice on enrollment", () => {
  let fx: SchoolFixture;
  let tok: Record<string, string> = {};
  const TOTAL = 575000; // 500000 tuition + 75000 transport

  beforeAll(async () => {
    await startTestDb();
    fx = await buildSchool();
    for (const [key, u] of Object.entries({ admin: fx.admin, accountant: fx.accountant, principal: fx.principal, receptionist: fx.receptionist })) {
      tok[key] = (await loginAs(u.email, u.password)).token;
    }
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  async function makeStudent(firstName: string) {
    const res = await api().post("/api/v1/students").set(bearer(tok.admin)).send({
      firstName, lastName: "AutoInvoice", dateOfBirth: "2014-05-10", gender: "male",
      guardianName: "Guardian", guardianPhone: "03001234567",
    });
    expect(res.status).toBe(201);
    return res.body.data.student._id as string;
  }

  it("enroll WITHOUT a fee structure → enrollment succeeds, honest note, no invoice", async () => {
    const studentId = await makeStudent("NoStructure");
    const res = await api().post("/api/v1/enrollments").set(bearer(tok.admin)).send({
      studentId, sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.enrollment._id).toBeTruthy();
    expect(res.body.data.feeInvoice.status).toBe("no-structure");
    expect(res.body.data.feeInvoice.invoice).toBeNull();
    expect(res.body.data.feeInvoice.note).toMatch(/No active fee structure/);
    expect(await Invoice.countDocuments({ student: studentId })).toBe(0);
  });

  it("enroll WITH a fee structure → first invoice auto-created with correct total; scholarship auto-applied", async () => {
    const structure = await api().post("/api/v1/fees/structures").set(bearer(tok.accountant)).send({
      name: "Term 1 fees", sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId,
      lineItems: [{ label: "Tuition", amount: 500000 }, { label: "Transport", amount: 75000 }],
      partialPaymentsAllowed: true, periodLabel: "Term 1",
    });
    expect(structure.status).toBe(201);

    const studentId = await makeStudent("WithStructure");
    const scholarship = await api().post("/api/v1/fees/scholarships").set(bearer(tok.accountant)).send({
      studentId, sessionId: fx.sessionId, type: "percent", value: 10, reason: "Merit scholarship",
    });
    expect(scholarship.status).toBe(201);

    const res = await api().post("/api/v1/enrollments").set(bearer(tok.admin)).send({
      studentId, sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId,
    });
    expect(res.status).toBe(201);
    const feeInvoice = res.body.data.feeInvoice;
    expect(feeInvoice.status).toBe("created");
    expect(feeInvoice.invoice.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(feeInvoice.invoice.periodLabel).toBe("Term 1");
    // 10% scholarship on 575000 → 517500 due
    expect(feeInvoice.invoice.totalDue).toBe(TOTAL - Math.floor(TOTAL * 0.1));

    const dbInvoice = await Invoice.findById(feeInvoice.invoice.id).lean();
    expect(dbInvoice).toBeTruthy();
    expect(String(dbInvoice!.student)).toBe(studentId);
    expect(dbInvoice!.totalDue).toBe(517500);
    expect(dbInvoice!.status).toBe("unpaid");

    // Re-enroll after withdraw → same period invoice already exists, no duplicate
    const enrollmentId = res.body.data.enrollment._id as string;
    const withdraw = await api().post(`/api/v1/enrollments/${enrollmentId}/withdraw`).set(bearer(tok.admin)).send({});
    expect(withdraw.status).toBe(200);
    const again = await api().post("/api/v1/enrollments").set(bearer(tok.admin)).send({
      studentId, sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId,
    });
    expect(again.status).toBe(201);
    expect(again.body.data.feeInvoice.status).toBe("existing");
    expect(again.body.data.feeInvoice.invoice.invoiceNumber).toBe(feeInvoice.invoice.invoiceNumber);
    expect(await Invoice.countDocuments({ student: studentId, status: { $ne: "cancelled" } })).toBe(1);
  });

  it("admission conversion WITH a fee structure → response carries the generated invoice", async () => {
    const pub = await api().post("/api/v1/admissions/public").send({
      studentName: "Auto Invoice Kid", dateOfBirth: "2015-02-14", gender: "female",
      guardianName: "Kid Guardian", guardianPhone: "03009998887", guardianEmail: "auto.invoice.guardian@test.local",
      desiredClass: "Class 6", address: "12 Canal Road, Test City",
    });
    expect(pub.status).toBe(201);
    const appId = pub.body.data.id as string;
    const review = await api().patch(`/api/v1/admissions/${appId}/status`).set(bearer(tok.receptionist)).send({ status: "Under Review" });
    expect(review.status).toBe(200);
    const approve = await api().patch(`/api/v1/admissions/${appId}/status`).set(bearer(tok.principal)).send({ status: "Approved" });
    expect(approve.status).toBe(200);

    const enroll = await api().post(`/api/v1/admissions/${appId}/enroll`).set(bearer(tok.admin)).send({
      sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId, parentPassword: "Guardian#123",
    });
    expect(enroll.status).toBe(201);
    expect(enroll.body.data.feeInvoiceStatus).toBe("created");
    expect(enroll.body.data.invoice.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(enroll.body.data.invoice.totalDue).toBe(TOTAL);
    expect(enroll.body.data.feeStructure.name).toBe("Term 1 fees");
    expect(enroll.body.data.feeStructureNote).toMatch(/generated automatically/);
    expect(await Invoice.countDocuments({ student: enroll.body.data.student.id })).toBe(1);

    // Duplicate conversion is refused and creates no second invoice
    const again = await api().post(`/api/v1/admissions/${appId}/enroll`).set(bearer(tok.admin)).send({
      sessionId: fx.sessionId, classId: fx.classId, sectionId: fx.sectionId, parentPassword: "Guardian#123",
    });
    expect(again.status).toBe(409);
    expect(await Invoice.countDocuments({ student: enroll.body.data.student.id })).toBe(1);
  });
});
