import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const tplDir = join(root, "supabase", "templates");
const outDir = join(root, ".mail-preview");

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

mkdirSync(outDir, { recursive: true });

for (const [name, token] of [
  ["signup-otp", "482913"],
  ["reset-otp", "739204"],
]) {
  for (const ext of ["html", "txt"]) {
    const raw = readFileSync(join(tplDir, `${name}.${ext}`), "utf8");
    writeFileSync(join(outDir, `${name}.${ext}`), raw.replaceAll("{{ .Token }}", token), "utf8");
  }
}

const teamName = "CS 101 — Study Group";
const inviterName = "Alex Rivera";
const logoUrl = "https://YOUR_APP_ORIGIN/roost-logo-2x.png";
const appUrl = "https://YOUR_APP_ORIGIN";

const inviteHtml = readFileSync(join(tplDir, "team-invite.html"), "utf8")
  .replaceAll("{{TEAM_NAME}}", escapeHtml(teamName))
  .replaceAll("{{INVITER_NAME}}", escapeHtml(inviterName))
  .replaceAll("{{LOGO_URL}}", escapeHtml(logoUrl))
  .replaceAll("{{APP_URL}}", escapeHtml(appUrl));

const inviteTxt = readFileSync(join(tplDir, "team-invite.txt"), "utf8")
  .replaceAll("{{TEAM_NAME}}", teamName)
  .replaceAll("{{INVITER_NAME}}", inviterName)
  .replaceAll("{{APP_URL}}", appUrl);

writeFileSync(join(outDir, "team-invite.html"), inviteHtml, "utf8");
writeFileSync(join(outDir, "team-invite.txt"), inviteTxt, "utf8");

console.log(`Rendered 6 mail preview files to ${outDir} (0 emails sent).`);
