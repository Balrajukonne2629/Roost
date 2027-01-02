import { expect, it } from "vitest";
import { editCheckpoint } from "../checkpoint";

it("lets the user clear 30 and type 25 without inserting a leading 1", () => {
  const cleared = editCheckpoint(30, "");
  expect(cleared).toEqual({ minutes: 30, draft: "", invalid: false });
  const first = editCheckpoint(cleared.minutes, cleared.draft + "2");
  expect(first.minutes).toBe(30);
  const next = editCheckpoint(first.minutes, first.draft + "5");
  expect(editCheckpoint(next.minutes, next.draft, true)).toEqual({
    minutes: 25, draft: "25", invalid: false,
  });
});

it.each(["", "0", "-1", "2.5", "361", "999"])("rejects '%s' without changing the timer", draft => {
  expect(editCheckpoint(25, draft, true)).toEqual({ minutes: 25, draft, invalid: true });
});

it.each([1, 360])("accepts the boundary of %i minutes", value => {
  expect(editCheckpoint(30, String(value), true).minutes).toBe(value);
});
