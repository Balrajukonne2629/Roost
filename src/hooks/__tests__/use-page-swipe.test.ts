import { expect, it } from "vitest";
import { completesSwipe } from "../use-page-swipe";

it("accepts deliberate drags in both directions at different widths", () => {
  for (const width of [320, 360, 412, 768]) {
    expect(completesSwipe(width * 0.3, width, 600)).toBe(true);
    expect(completesSwipe(-width * 0.3, width, 600)).toBe(true);
    expect(completesSwipe(width * 0.2, width, 600)).toBe(false);
  }
});

it("requires enough travel for a flick and rejects jitter", () => {
  expect(completesSwipe(-60, 360, 90)).toBe(true);
  expect(completesSwipe(25, 360, 15)).toBe(false);
  expect(completesSwipe(50, 360, 300)).toBe(false);
});
