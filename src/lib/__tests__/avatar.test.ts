import { describe, expect, it } from "vitest";
import { getInitials, resolveMemberDisplay } from "../avatar";

describe("avatar & member display helpers", () => {
  it("getInitials handles single, multi-word, and empty names", () => {
    expect(getInitials("Alice Smith")).toBe("AS");
    expect(getInitials("alice")).toBe("AL");
    expect(getInitials("")).toBe("?");
  });

  it("resolveMemberDisplay returns Former member when profile is missing", () => {
    expect(resolveMemberDisplay(undefined)).toEqual({
      displayName: "Former member",
      initials: "FM",
      avatarSrc: null,
      isFormer: true,
    });
  });

  it("resolveMemberDisplay prefers signedUrl over avatar_url and falls back to email prefix", () => {
    expect(
      resolveMemberDisplay(
        { full_name: "", email: "bob@roost.app", avatar_url: "https://old/a.png" },
        "https://signed/a.webp"
      )
    ).toEqual({
      displayName: "bob",
      initials: "BO",
      avatarSrc: "https://signed/a.webp",
      isFormer: false,
    });
  });
});
