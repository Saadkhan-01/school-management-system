import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { User } from "../../src/modules/users/user.model";

/**
 * Gap 4 (2026-12-26): parent/student READ-ONLY discipline view.
 * Matrix amended narrowly: Parent ◐ own verified child, Student ◐ own;
 * summary fields only (recordedBy never exposed); create/update remain
 * Admin/Principal only. Fixture: parent = VERIFIED link to studentA,
 * parent2 = UNVERIFIED link to studentA, studentB = no link/login.
 */
describe("Discipline parent/student read-only scope", () => {
  let fx: SchoolFixture;
  let tok: Record<string, string> = {};
  beforeAll(async () => {
    await startTestDb();
    fx = await buildSchool();
    tok.admin = (await loginAs(fx.admin.email, fx.admin.password)).token;
    tok.parent = (await loginAs(fx.parent.email, fx.parent.password)).token;
    tok.parent2 = (await loginAs(fx.parent2.email, fx.parent2.password)).token;
    tok.teacher = (await loginAs(fx.teacher.email, fx.teacher.password)).token;
    const studentUser = await User.findById(fx.studentAUserId).lean();
    tok.student = (await loginAs(studentUser!.email)).token;
    // One record for studentA, one for studentB.
    for (const [studentId, category] of [[fx.studentA._id, "Late arrival"], [fx.studentB._id, "Uniform"]] as const) {
      const res = await api().post("/api/v1/complaints/discipline").set(bearer(tok.admin))
        .send({ studentId, incidentDate: "2026-12-20", category, description: `${category} incident`, actionTaken: "Verbal warning" });
      expect(res.status).toBe(201);
    }
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("verified parent sees only own child's summary, without recordedBy", async () => {
    const res = await api().get("/api/v1/complaints/discipline").set(bearer(tok.parent));
    expect(res.status).toBe(200);
    expect(res.body.data.records).toHaveLength(1);
    const rec = res.body.data.records[0];
    expect(rec.category).toBe("Late arrival");
    expect(rec.actionTaken).toBe("Verbal warning");
    expect(rec.recordedBy).toBeUndefined();
    const scoped = await api().get(`/api/v1/complaints/discipline?studentId=${fx.studentA._id}`).set(bearer(tok.parent));
    expect(scoped.status).toBe(200);
    expect(scoped.body.data.records).toHaveLength(1);
  });

  it("parent asking for another child → 403; unverified-link parent sees nothing and 403 on explicit child", async () => {
    const other = await api().get(`/api/v1/complaints/discipline?studentId=${fx.studentB._id}`).set(bearer(tok.parent));
    expect(other.status).toBe(403);
    const unverified = await api().get("/api/v1/complaints/discipline").set(bearer(tok.parent2));
    expect(unverified.status).toBe(200);
    expect(unverified.body.data.records).toHaveLength(0);
    const unverifiedExplicit = await api().get(`/api/v1/complaints/discipline?studentId=${fx.studentA._id}`).set(bearer(tok.parent2));
    expect(unverifiedExplicit.status).toBe(403);
  });

  it("parent/student cannot create or update; teacher still 403 on read", async () => {
    const body = { studentId: fx.studentA._id, incidentDate: "2026-12-21", category: "X", description: "Y", actionTaken: "Z" };
    expect((await api().post("/api/v1/complaints/discipline").set(bearer(tok.parent)).send(body)).status).toBe(403);
    expect((await api().post("/api/v1/complaints/discipline").set(bearer(tok.student)).send(body)).status).toBe(403);
    const list = await api().get("/api/v1/complaints/discipline").set(bearer(tok.admin));
    const id = list.body.data.records[0]._id;
    expect((await api().patch(`/api/v1/complaints/discipline/${id}`).set(bearer(tok.parent)).send({ actionTaken: "Changed" })).status).toBe(403);
    expect((await api().get("/api/v1/complaints/discipline").set(bearer(tok.teacher))).status).toBe(403);
  });

  it("student sees own record only; asking for another student → 403", async () => {
    const res = await api().get("/api/v1/complaints/discipline").set(bearer(tok.student));
    expect(res.status).toBe(200);
    expect(res.body.data.records).toHaveLength(1);
    expect(res.body.data.records[0].category).toBe("Late arrival");
    expect(res.body.data.records[0].recordedBy).toBeUndefined();
    const other = await api().get(`/api/v1/complaints/discipline?studentId=${fx.studentB._id}`).set(bearer(tok.student));
    expect(other.status).toBe(403);
  });

  it("admin still sees all records including recordedBy", async () => {
    const res = await api().get("/api/v1/complaints/discipline").set(bearer(tok.admin));
    expect(res.status).toBe(200);
    expect(res.body.data.records).toHaveLength(2);
    expect(res.body.data.records[0].recordedBy).toBeTruthy();
  });
});
