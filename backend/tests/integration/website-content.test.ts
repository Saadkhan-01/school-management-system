import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { startTestDb, clearTestDb, stopTestDb } from "../helpers/testDb";
import { api, bearer } from "../helpers/api";
import { seedUser, loginAs } from "../helpers/seed";

/** Regression: saving Website Management with only the school name filled
 *  (every other field blank "") failed with "Request validation failed". */
describe("Website content save with blank optional fields", () => {
  beforeAll(async () => { await startTestDb(); });
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it("PUT with only schoolName + empty strings succeeds and stores the name", async () => {
    const admin = await seedUser("admin");
    const { token } = await loginAs(admin.email, admin.password);
    const res = await api().put("/api/v1/website/admin/content").set(bearer(token)).send({
      schoolName: "Al Ilm Public school",
      tagline: "",
      logoUrl: "",
      hero: { title: "", subtitle: "", imageUrl: "" },
      aboutText: "",
      principal: { name: "", title: "Principal", message: "", photoUrl: "" },
      contact: { email: "", phone: "", address: "", city: "", mapLink: "", officeHours: "" },
      footer: { aboutText: "", quickLinks: [], socialLinks: [] },
      stats: [], programs: [], facultyHighlights: [], facilities: [], testimonials: [],
      admissionOpen: true, isPublished: true,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.content.schoolName).toBe("Al Ilm Public school");
    expect(res.body.data.content.isPublished).toBe(true);

    // Renaming again with blanks must not wipe/fail either.
    const again = await api().put("/api/v1/website/admin/content").set(bearer(token)).send({
      schoolName: "Al Ilm Public School", tagline: "", contact: { email: "", phone: "", address: "" },
    });
    expect(again.status).toBe(200);
    expect(again.body.data.content.schoolName).toBe("Al Ilm Public School");
  });

  it("non-empty invalid contact email is still rejected", async () => {
    const admin = await seedUser("admin");
    const { token } = await loginAs(admin.email, admin.password);
    const res = await api().put("/api/v1/website/admin/content").set(bearer(token)).send({
      schoolName: "Al Ilm Public school", contact: { email: "not-an-email" },
    });
    expect(res.status).toBe(422);
  });
});
