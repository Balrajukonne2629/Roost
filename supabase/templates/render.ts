export const DEFAULT_LOGO_URL = "https://YOUR_APP_ORIGIN/roost-logo-2x.png";
export const DEFAULT_APP_URL = "https://YOUR_APP_ORIGIN";

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

export interface TeamInviteVars {
  teamName: string;
  inviterName: string;
  logoUrl?: string;
  appUrl?: string;
}

export function renderTeamInviteTemplate(
  htmlTemplate: string,
  txtTemplate: string,
  vars: TeamInviteVars
): { subject: string; html: string; text: string } {
  const safeTeam = escapeHtml(vars.teamName.trim() || "a Roost team");
  const safeInviter = escapeHtml(vars.inviterName.trim() || "A teammate");
  const safeLogo = escapeHtml(vars.logoUrl?.trim() || DEFAULT_LOGO_URL);
  const safeApp = escapeHtml(vars.appUrl?.trim() || DEFAULT_APP_URL);

  const plainTeam = (vars.teamName.trim() || "a Roost team").replace(/[\r\n]+/g, " ");
  const plainInviter = (vars.inviterName.trim() || "A teammate").replace(/[\r\n]+/g, " ");
  const plainApp = (vars.appUrl?.trim() || DEFAULT_APP_URL).replace(/[\r\n]+/g, " ");

  const html = htmlTemplate
    .replaceAll("{{TEAM_NAME}}", safeTeam)
    .replaceAll("{{INVITER_NAME}}", safeInviter)
    .replaceAll("{{LOGO_URL}}", safeLogo)
    .replaceAll("{{APP_URL}}", safeApp);

  const text = txtTemplate
    .replaceAll("{{TEAM_NAME}}", plainTeam)
    .replaceAll("{{INVITER_NAME}}", plainInviter)
    .replaceAll("{{APP_URL}}", plainApp);

  return {
    subject: `You're invited to join ${plainTeam} on Roost`,
    html,
    text,
  };
}
