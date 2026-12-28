import { describe, it, expect } from "vitest";
import { resolveSchoolName, DEFAULT_SCHOOL_NAME } from "../../src/utils/schoolIdentity";

/**
 * Generated documents (report card, fee challan, receipt, payslip,
 * certificate, report PDF) print the school name saved in
 * Admin -> Website Management, not the generic product name. The generic
 * name is only the fallback when nothing is saved yet.
 */
describe("school name for generated documents", () => {
  it("uses the saved school name", () => {
    expect(resolveSchoolName("Greenfield School")).toBe("Greenfield School");
    expect(resolveSchoolName("  Al-Noor Academy  ")).toBe("Al-Noor Academy");
  });
  it("falls back only when no name is saved", () => {
    expect(resolveSchoolName()).toBe(DEFAULT_SCHOOL_NAME);
    expect(resolveSchoolName(null)).toBe(DEFAULT_SCHOOL_NAME);
    expect(resolveSchoolName("   ")).toBe(DEFAULT_SCHOOL_NAME);
  });
});
