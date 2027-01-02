import { describe, expect, it, vi } from "vitest";
import { handoff } from "../android-auth";

function storage(data: Record<string, string>) {
  return {
    getItem: (key: string) => data[key] ?? null,
    removeItem: (key: string) => { delete data[key]; },
  } as Storage;
}

describe("Android legacy credential handoff", () => {
  it.each([true, false])("purges both stores only after native acceptance, remember=%s", async remember => {
    const local = storage({
      "roost-auth-storage": remember ? "local" : "session",
      token: JSON.stringify({ refresh_token: "local" }),
    });
    const temporary = storage({ token: JSON.stringify({ refresh_token: "temporary" }) });
    const transfer = vi.fn(async () => {
      expect(local.getItem("token")).toBeTruthy();
      expect(temporary.getItem("token")).toBeTruthy();
    });
    await handoff("token", local, temporary, transfer);
    expect(transfer).toHaveBeenCalledWith({ refresh_token: remember ? "local" : "temporary" }, remember);
    expect(local.getItem("token")).toBeNull();
    expect(temporary.getItem("token")).toBeNull();
    await handoff("token", local, temporary, transfer);
    expect(transfer).toHaveBeenCalledTimes(1);
  });

  it("retains the original on failed native persistence", async () => {
    const local = storage({ token: "{}" });
    await expect(handoff("token", local, storage({}), async () => {
      throw new Error("write failed");
    })).rejects.toThrow("write failed");
    expect(local.getItem("token")).toBe("{}");
  });
});
