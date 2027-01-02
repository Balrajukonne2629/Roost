// Keep partial edits out of the running timer until blur or Enter.
export function editCheckpoint(minutes: number, draft: string, commit = false) {
  const value = Number(draft);
  const valid = Number.isInteger(value) && value >= 1 && value <= 360;
  return {
    minutes: commit && valid ? value : minutes,
    draft,
    invalid: !valid && (commit || draft !== ""),
  };
}
