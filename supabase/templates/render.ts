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

const DEFAULT_LOGO_HTML =
  '<div style="width:32px;height:32px;border-radius:8px;background-color:#18181b;color:#ffffff;font-size:18px;font-weight:700;line-height:32px;text-align:center;">R</div>';

export function renderTeamInviteTemplate(
  htmlTemplate: string,
  txtTemplate: string,
  vars: TeamInviteVars
): { subject: string; html: string; text: string } {
  const safeTeam = escapeHtml(vars.teamName.trim() || "a Roost team");
  const safeInviter = escapeHtml(vars.inviterName.trim() || "A teammate");
  const cleanLogoUrl = vars.logoUrl?.trim();
  const logoHtml = cleanLogoUrl
    ? `<img src="${escapeHtml(cleanLogoUrl)}" alt="Roost" width="32" height="32" style="display:block;border:0;border-radius:6px;font-size:14px;font-weight:700;color:#18181b;" />`
    : DEFAULT_LOGO_HTML;

  const cleanAppUrl = vars.appUrl?.trim().replace(/[\r\n]+/g, " ");
  const openStepHtml = cleanAppUrl
    ? `Open the Roost app (${escapeHtml(cleanAppUrl)}).`
    : "Open the Roost app on your desktop or phone.";
  const openStepTxt = cleanAppUrl
    ? `Open the Roost app (${cleanAppUrl}).`
    : "Open the Roost app on your desktop or phone.";

  const plainTeam = (vars.teamName.trim() || "a Roost team").replace(/[\r\n]+/g, " ");
  const plainInviter = (vars.inviterName.trim() || "A teammate").replace(/[\r\n]+/g, " ");

  const html = htmlTemplate
    .replaceAll("{{TEAM_NAME}}", safeTeam)
    .replaceAll("{{INVITER_NAME}}", safeInviter)
    .replaceAll("{{LOGO_HTML}}", logoHtml)
    .replaceAll("{{OPEN_APP_STEP}}", openStepHtml);

  const text = txtTemplate
    .replaceAll("{{TEAM_NAME}}", plainTeam)
    .replaceAll("{{INVITER_NAME}}", plainInviter)
    .replaceAll("{{OPEN_APP_STEP}}", openStepTxt);

  return {
    subject: `You're invited to join ${plainTeam} on Roost`,
    html,
    text,
  };
}
