import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { totpCode } from "../../src/utils/totp";

const nowCode = (secret: string, offset = 0) => totpCode(secret, Math.floor(Date.now() / 30_000) + offset);

describe("optional TOTP 2FA for privileged accounts", () => {
  let fx: SchoolFixture; let adminTok = ""; let secret = ""; let recovery: string[] = [];
  beforeAll(async () => {
    await startTestDb(); fx = await buildSchool();
    adminTok = (await loginAs(fx.admin.email, fx.admin.password)).token;
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("setup requires correct password; enable requires valid code, returns recovery codes once", async () => {
    expect((await api().post("/api/v1/auth/2fa/setup").set(bearer(adminTok)).send({ currentPassword: "wrong" })).status).toBe(400);
    const setup = await api().post("/api/v1/auth/2fa/setup").set(bearer(adminTok)).send({ currentPassword: fx.admin.password });
    expect(setup.status).toBe(200);
    secret = setup.body.data.secret;
    expect(setup.body.data.otpauthUrl).toContain("otpauth://totp/");
    expect((await api().post("/api/v1/auth/2fa/enable").set(bearer(adminTok)).send({ code: "000000" })).status).toBe(400);
    const enable = await api().post("/api/v1/auth/2fa/enable").set(bearer(adminTok)).send({ code: nowCode(secret) });
    expect(enable.status).toBe(200);
    recovery = enable.body.data.recoveryCodes;
    expect(recovery).toHaveLength(8);
  });

  it("login without code asks for 2FA and issues no token; wrong code 401; next-step code logs in", async () => {
    const challenge = await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password });
    expect(challenge.status).toBe(200);
    expect(challenge.body.data.requires2fa).toBe(true);
    expect(challenge.body.data.accessToken).toBeUndefined();
    expect((await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: "000000" })).status).toBe(401);
    // enable consumed the current counter (replay guard) — next step's code is accepted via ±1 drift
    const ok = await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: nowCode(secret, 1) });
    expect(ok.status).toBe(200);
    expect(ok.body.data.accessToken).toBeTruthy();
    expect(ok.body.data.user.totpEnabled).toBe(true);
    // replay of the same code is rejected
    expect((await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: nowCode(secret, 1) })).status).toBe(401);
  });

  it("recovery code logs in once and is consumed", async () => {
    const ok = await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: recovery[0] });
    expect(ok.status).toBe(200);
    expect((await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: recovery[0] })).status).toBe(401);
  });

  it("teacher cannot set up 2FA (privileged only)", async () => {
    const t = (await loginAs(fx.teacher.email, fx.teacher.password)).token;
    expect((await api().post("/api/v1/auth/2fa/setup").set(bearer(t)).send({ currentPassword: fx.teacher.password })).status).toBe(403);
  });

  it("disable with password + recovery code restores plain login", async () => {
    const tok = (await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password, totpCode: recovery[1] })).body.data.accessToken;
    const dis = await api().post("/api/v1/auth/2fa/disable").set(bearer(tok)).send({ currentPassword: fx.admin.password, code: recovery[2] });
    expect(dis.status).toBe(200);
    const plain = await api().post("/api/v1/auth/login").send({ email: fx.admin.email, password: fx.admin.password });
    expect(plain.status).toBe(200);
    expect(plain.body.data.accessToken).toBeTruthy();
  });
});
