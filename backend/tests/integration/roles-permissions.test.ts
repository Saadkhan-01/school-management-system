import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";

describe("roles/permissions read-only endpoints", () => {
  let fx: SchoolFixture; let adminTok = ""; let teacherTok = "";
  beforeAll(async () => {
    await startTestDb(); fx = await buildSchool();
    adminTok = (await loginAs(fx.admin.email, fx.admin.password)).token;
    teacherTok = (await loginAs(fx.teacher.email, fx.teacher.password)).token;
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("GET /roles lists 8 roles with real user counts", async () => {
    const res = await api().get("/api/v1/roles").set(bearer(adminTok));
    expect(res.status).toBe(200);
    expect(res.body.data.roles).toHaveLength(8);
    expect(res.body.data.roles.find((r: { role: string }) => r.role === "admin").users).toBeGreaterThanOrEqual(1);
  });
  it("GET /permissions serves the 21-row matrix, discipline scoped for parent/student", async () => {
    const res = await api().get("/api/v1/permissions").set(bearer(adminTok));
    expect(res.status).toBe(200);
    expect(res.body.data.matrix).toHaveLength(21);
    const disc = res.body.data.matrix.find((m: { capability: string }) => m.capability === "Discipline");
    expect(disc.access.parent).toContain("child read");
    expect(disc.access.teacher).toBe("○");
  });
  it("teacher is forbidden, anonymous unauthorized", async () => {
    expect((await api().get("/api/v1/roles").set(bearer(teacherTok))).status).toBe(403);
    expect((await api().get("/api/v1/permissions")).status).toBe(401);
  });
});
