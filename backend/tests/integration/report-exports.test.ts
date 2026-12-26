import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";

/** PDF/XLSX/CSV export verification against the real in-memory DB:
 *  real bytes, content types, filenames, and the same RBAC gate as JSON. */
describe("report exports: csv/xlsx/pdf", () => {
  let fx: SchoolFixture; let adminTok = ""; let teacherTok = "";
  beforeAll(async () => {
    await startTestDb(); fx = await buildSchool();
    adminTok = (await loginAs(fx.admin.email, fx.admin.password)).token;
    teacherTok = (await loginAs(fx.teacher.email, fx.teacher.password)).token;
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  const raw = (path: string, tok: string) => api().get(path).set(bearer(tok))
    .buffer(true).parse((res, cb) => { const chunks: Buffer[] = []; res.on("data", (c: Buffer) => chunks.push(c)); res.on("end", () => cb(null, Buffer.concat(chunks))); });

  it("CSV: 200, csv content type, attachment name, header + real rows", async () => {
    const res = await raw("/api/v1/reports/enrollment/export?format=csv", adminTok);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    expect(res.headers["content-disposition"]).toContain('filename="enrollment-report.csv"');
    const text = (res.body as Buffer).toString("utf8");
    expect(text).toContain("Class");
    expect(text).toContain("Active enrollments");
    expect(text.split("\n").filter(Boolean).length).toBeGreaterThan(1);
  });

  it("XLSX: 200, spreadsheet content type, real ZIP (PK) bytes", async () => {
    const res = await raw("/api/v1/reports/enrollment/export?format=xlsx", adminTok);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/spreadsheetml/);
    expect(res.headers["content-disposition"]).toContain('filename="enrollment-report.xlsx"');
    const buf = res.body as Buffer;
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    expect(buf.length).toBeGreaterThan(1000);
  });

  it("PDF: 200, pdf content type, %PDF bytes, non-trivial size", async () => {
    const res = await raw("/api/v1/reports/enrollment/export?format=pdf", adminTok);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/pdf/);
    expect(res.headers["content-disposition"]).toContain('filename="enrollment-report.pdf"');
    const buf = res.body as Buffer;
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.length).toBeGreaterThan(500);
  });

  it("default format is csv; bad format 422; unknown key 404; wrong role 403", async () => {
    const def = await raw("/api/v1/reports/enrollment/export", adminTok);
    expect(def.status).toBe(200);
    expect(def.headers["content-type"]).toMatch(/text\/csv/);
    expect((await api().get("/api/v1/reports/enrollment/export?format=docx").set(bearer(adminTok))).status).toBe(422);
    expect((await api().get("/api/v1/reports/nope/export?format=csv").set(bearer(adminTok))).status).toBe(404);
    // enrollment report is admin/principal only — teacher export must 403 like JSON
    expect((await api().get("/api/v1/reports/enrollment/export?format=csv").set(bearer(teacherTok))).status).toBe(403);
    expect((await api().get("/api/v1/reports/enrollment").set(bearer(teacherTok))).status).toBe(403);
  });
});
