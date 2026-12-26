import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { Attendance, normalizeDay } from "../../src/modules/attendance/attendance.model";
import { Notification } from "../../src/modules/notifications/notification.model";

/** Correction to absent must notify student + verified parent in-app,
 *  never the unverified parent; correction away from absent must not. */
describe("attendance correction absence notification", () => {
  let fx: SchoolFixture; let adminTok = ""; let recordId = "";
  beforeAll(async () => {
    await startTestDb(); fx = await buildSchool();
    adminTok = (await loginAs(fx.admin.email, fx.admin.password)).token;
    const doc = await Attendance.create({ student: fx.studentA._id, enrollment: fx.enrollmentAId, schoolClass: fx.classId, section: fx.sectionId, session: fx.sessionId, date: normalizeDay(new Date()), status: "present", markedBy: fx.teacher.id });
    recordId = String(doc._id);
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("present→absent notifies student + verified parent only", async () => {
    const res = await api().put(`/api/v1/attendance/${recordId}`).set(bearer(adminTok)).send({ status: "absent" });
    expect(res.status).toBe(200);
    const notes = await Notification.find({ type: "student-absence" }).lean();
    const recipients = notes.map((n) => String(n.recipient)).sort();
    expect(recipients).toEqual([fx.parentUserId, fx.studentAUserId].sort());
    expect(recipients).not.toContain(fx.parent2UserId);
  });

  it("absent→present sends no absence notification", async () => {
    const before = await Notification.countDocuments({ type: "student-absence" });
    const res = await api().put(`/api/v1/attendance/${recordId}`).set(bearer(adminTok)).send({ status: "present" });
    expect(res.status).toBe(200);
    expect(await Notification.countDocuments({ type: "student-absence" })).toBe(before);
  });
});
