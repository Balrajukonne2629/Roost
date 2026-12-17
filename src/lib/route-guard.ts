// Route guard stub for M0; M1 wires real Supabase auth + team membership checks.
export function checkRouteAccess(): { allow: true } {
  return { allow: true };
}
