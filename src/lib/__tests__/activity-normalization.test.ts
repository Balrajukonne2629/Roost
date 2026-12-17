import { describe, expect, it } from "vitest";
import {
  cleanActivityDisplayName,
  isEquivalentActivity,
  normalizeActivityKey,
} from "../activity-normalization";

describe("activity-normalization", () => {
  it("normalizes whitespace and case for dbms variants", () => {
    expect(cleanActivityDisplayName("  Machine   Learning  ")).toBe("Machine Learning");
    expect(normalizeActivityKey("DBMS ")).toBe("dbms");
    expect(isEquivalentActivity("dbms", "  DBMS  ")).toBe(true);
    expect(isEquivalentActivity("dbms", "os")).toBe(false);
    expect(isEquivalentActivity("", "dbms")).toBe(false);
  });
});
