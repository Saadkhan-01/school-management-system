import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { buildSchool, loginAs, type SchoolFixture } from "../helpers/seed";
import { Invoice } from "../../src/modules/fees/fee.model";

/**
 * §21 Transport fee billing: route monthlyFee with per-stop override,
 * monthly generation for active allocations, idempotent per
 * student+period, no-fee allocations skipped (never charged an invented
 * amount), RBAC (Admin/Accountant generate; Parent cannot).
 * Money is integer minor units (250000 = 2,500.00).
 */
describe("§21 Transport fee billing", () => {
  let fx: SchoolFixture;
  let tok: Record<string, string> = {};
  let busId: string;
  let routeId: string;

  beforeAll(async () => {
    await startTestDb();
    fx = await buildSchool();
    for (const [key, u] of Object.entries({ admin: fx.admin, accountant: fx.accountant, parent: fx.parent })) {
      tok[key] = (await loginAs(u.email, u.password)).token;
    }
    const bus = await api().post("/api/v1/transport/buses").set(bearer(tok.admin)).send({
      name: "Billing Bus", registrationNumber: "BILL-001", capacity: 40, driverName: "Driver", driverPhone: "03001110000",
    });
    expect(bus.status).toBe(201);
    busId = bus.body.data.bus._id;
  }, 300_000);
  afterAll(async () => { await stopTestDb(); });

  it("route with monthly fee + stop override; stop fee for a non-route stop → 422; negative/decimal fee → 422", async () => {
    const bad = await api().post("/api/v1/transport/routes").set(bearer(tok.admin)).send({
      name: "Bad Route", stops: ["Gate", "Market"], monthlyFee: 250000, stopFees: [{ stop: "Nowhere", amount: 100000 }],
    });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe("STOP_FEE_STOP_NOT_ON_ROUTE");

    const negative = await api().post("/api/v1/transport/routes").set(bearer(tok.admin)).send({
      name: "Negative Route", stops: ["Gate"], monthlyFee: -5,
    });
    expect(negative.status).toBe(422);
    const decimal = await api().post("/api/v1/transport/routes").set(bearer(tok.admin)).send({
      name: "Decimal Route", stops: ["Gate"], monthlyFee: 2500.5,
    });
    expect(decimal.status).toBe(422);

    const route = await api().post("/api/v1/transport/routes").set(bearer(tok.admin)).send({
      name: "Billing Route", stops: ["Gate", "Market", "School"],
      monthlyFee: 250000, stopFees: [{ stop: "Gate", amount: 150000 }],
    });
    expect(route.status).toBe(201);
    expect(route.body.data.route.monthlyFee).toBe(250000);
    routeId = route.body.data.route._id;

    // Parent cannot set fees (route writes are Admin-only per matrix).
    const parentPatch = await api().patch(`/api/v1/transport/routes/${routeId}`).set(bearer(tok.parent)).send({ monthlyFee: 1 });
    expect(parentPatch.status).toBe(403);
  });

  it("generate → stop override for Gate student, route fee for Market student; line item + totals correct", async () => {
    const alloc = (studentId: string, stop: string) => api().post("/api/v1/transport/allocations").set(bearer(tok.admin)).send({
      studentId, routeId, busId, stop, sessionId: fx.sessionId,
    });
    expect((await alloc(fx.studentA._id, "Gate")).status).toBe(201);
    expect((await alloc(fx.studentB._id, "Market")).status).toBe(201);

    // Parent cannot generate billing.
    const parentGen = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.parent)).send({ period: "2026-12" });
    expect(parentGen.status).toBe(403);

    const gen = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.accountant)).send({ period: "2026-12" });
    expect(gen.status).toBe(200);
    expect(gen.body.data.created).toBe(2);
    expect(gen.body.data.skippedExisting).toBe(0);
    expect(gen.body.data.skippedNoFee).toBe(0);
    expect(gen.body.data.errors).toEqual([]);

    const invA = await Invoice.findOne({ student: fx.studentA._id, kind: "transport", periodLabel: "2026-12" }).lean();
    expect(invA?.totalDue).toBe(150000); // Gate stop override
    expect(invA?.lineItems[0].label).toContain("Transport — Billing Route / Gate");
    expect(invA?.adjustments).toEqual([]); // no tuition scholarship on transport
    const invB = await Invoice.findOne({ student: fx.studentB._id, kind: "transport", periodLabel: "2026-12" }).lean();
    expect(invB?.totalDue).toBe(250000); // route default
    expect(invB?.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
  });

  it("re-generate same period → all skippedExisting, no duplicates; next period bills again", async () => {
    const again = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.admin)).send({ period: "2026-12" });
    expect(again.status).toBe(200);
    expect(again.body.data.created).toBe(0);
    expect(again.body.data.skippedExisting).toBe(2);
    expect(await Invoice.countDocuments({ kind: "transport", periodLabel: "2026-12" })).toBe(2);

    const jan = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.admin)).send({ period: "2027-01" });
    expect(jan.body.data.created).toBe(2);
    expect(await Invoice.countDocuments({ kind: "transport" })).toBe(4);
  });

  it("allocation on a route with no fee set → skippedNoFee, no invoice invented", async () => {
    const free = await api().post("/api/v1/transport/routes").set(bearer(tok.admin)).send({ name: "No Fee Route", stops: ["Depot"] });
    expect(free.status).toBe(201);
    const third = await api().post("/api/v1/students").set(bearer(tok.admin)).send({
      firstName: "NoFee", lastName: "Rider", dateOfBirth: "2014-03-03", gender: "female",
      guardianName: "Guardian", guardianPhone: "03003332221",
    });
    const alloc = await api().post("/api/v1/transport/allocations").set(bearer(tok.admin)).send({
      studentId: third.body.data.student._id, routeId: free.body.data.route._id, busId, stop: "Depot", sessionId: fx.sessionId,
    });
    expect(alloc.status).toBe(201);

    const gen = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.accountant)).send({ period: "2027-02" });
    expect(gen.status).toBe(200);
    expect(gen.body.data.created).toBe(2); // the two fee-paying riders
    expect(gen.body.data.skippedNoFee).toBe(1);
    expect(await Invoice.countDocuments({ student: third.body.data.student._id, kind: "transport" })).toBe(0);

    // Bad period format → 422
    const badPeriod = await api().post("/api/v1/transport/billing/generate").set(bearer(tok.admin)).send({ period: "Dec 2026" });
    expect(badPeriod.status).toBe(422);
  });
});
