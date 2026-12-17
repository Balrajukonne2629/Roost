export interface HiveContext {
  personalTodayMin: number;
  personalWeekMin: number;
  teamTodayMin: number;
  teamWeekMin: number;
  teamStreak: number;
  topMemberName: string | null;
  topMemberMin: number;
  upcomingEventsCount: number;
  openTasksCount: number;
}

const fmtMin = (m: number) => (m >= 60 ? `${(m / 60).toFixed(1)}h` : `${m}m`);

/**
 * Deterministic keyword/rule-based Hive Intelligence (R-HIVE-01..06).
 * Zero LLM, zero external calls.
 */
export function answerHiveQuery(rawQuery: string, ctx: HiveContext): string {
  const q = rawQuery.toLowerCase().trim();
  if (!q) {
    return "Ask me about your study time today or this week, team totals, team streak, top member, tasks, or calendar.";
  }

  const asksTeam = /\b(team|group|everyone|who)\b/.test(q);
  const asksToday = /\btoday\b/.test(q);
  const asksWeek = /\b(week|weekly)\b/.test(q);

  if (asksTeam && /\b(most|top|leader|highest)\b/.test(q)) {
    return ctx.topMemberName
      ? `${ctx.topMemberName} studied the most this week (${fmtMin(ctx.topMemberMin)}).`
      : "No team study sessions logged this week yet.";
  }

  if (asksTeam && /\bstreak\b/.test(q)) {
    return `Current team streak: ${ctx.teamStreak} day(s).`;
  }

  if (asksTeam && asksToday) {
    return `Team total today: ${fmtMin(ctx.teamTodayMin)}.`;
  }

  if (asksTeam && asksWeek) {
    return `Team total this week: ${fmtMin(ctx.teamWeekMin)}.`;
  }

  // Fix B-027: check "today" before "week" so "today" is never treated as "this week"
  if (asksToday) {
    return `You studied ${fmtMin(ctx.personalTodayMin)} today.`;
  }

  if (asksWeek) {
    return `You studied ${fmtMin(ctx.personalWeekMin)} this week.`;
  }

  if (/\b(calendar|event|exam|schedule)\b/.test(q)) {
    return `You have ${ctx.upcomingEventsCount} upcoming event(s) on your calendar.`;
  }

  if (/\b(task|todo|due)\b/.test(q)) {
    return `You have ${ctx.openTasksCount} open task(s).`;
  }

  return "I didn't recognize that question. Try asking: 'How much did I study today?', 'Team total this week?', 'Who studied most this week?', or 'Team streak?'.";
}
