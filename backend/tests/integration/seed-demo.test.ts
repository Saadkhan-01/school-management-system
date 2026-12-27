import { describe, it, expect, beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { seedDemo } from "../../src/scripts/seedDemo";
import { User } from "../../src/modules/users/user.model";
import { Student } from "../../src/modules/students/student.model";
import { Invoice } from "../../src/modules/fees/fee.model";

/**
 * Demo seed must fill every module and be safely re-runnable: second run
 * creates zero new records in ANY collection (idempotent find-or-create).
 */
describe("seed:demo idempotency", () => {
  beforeAll(async () => { await startTestDb(); }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  const counts = async () => {
    const out: Record<string, number> = {};
    for (const [name, col] of Object.entries(mongoose.connection.collections)) {
      out[name] = await col.countDocuments({});
    }
    return out;
  };

  it("seeds demo data across modules, second run creates nothing", async () => {
    const first = await seedDemo();
    expect(Object.values(first.created).reduce((s, n) => s + n, 0)).toBeGreaterThan(80);
    expect(first.accounts.length).toBe(9);
    expect(await User.countDocuments({ email: /@demo\.school$/ })).toBe(9);
    expect(await Student.countDocuments({ admissionNumber: /^DEMO-/ })).toBe(6);
    expect(await Invoice.countDocuments({ invoiceNumber: /^DEMO-INV-/ })).toBe(4);
    const afterFirst = await counts();
    // Every module collection the seed touches has data.
    for (const c of ["academicsessions", "schoolclasses", "sections", "subjects", "classrooms",
      "teacherprofiles", "staffprofiles", "students", "parentprofiles", "parentstudents",
      "enrollments", "attendances", "staffattendances", "timetableentries", "exams",
      "examschedules", "marks", "assignments", "submissions", "studymaterials",
      "feestructures", "invoices", "payments", "receipts", "books", "bookcopies", "bookissues",
      "buses", "transportroutes", "transportallocations", "inventoryitems",
      "inventorytransactions", "disciplinerecords", "complaints", "leaveapplications",
      "admissionapplications", "publiccontentitems", "enquiries", "calendarevents",
      "notifications", "visitors", "certificates", "expenses", "otherincomes",
      "salarystructures", "payrollruns"]) {
      expect(afterFirst[c] ?? 0, `collection ${c}`).toBeGreaterThan(0);
    }

    const second = await seedDemo();
    expect(Object.values(second.created).reduce((s, n) => s + n, 0)).toBe(0);
    expect(await counts()).toEqual(afterFirst);
  }, 300_000);
});
