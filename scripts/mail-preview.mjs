import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const tplDir = join(root, "supabase", "templates");
const outDir = join(root, ".mail-preview");
const sampleEmail = "alex.rivera@university.edu";
const defaultLogoHtml =
  '<div style="width:32px;height:32px;border-radius:8px;background-color:#18181b;color:#ffffff;font-size:18px;font-weight:700;line-height:32px;text-align:center;">R</div>';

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
    const rendered = readFileSync(join(tplDir, `${name}.${ext}`), "utf8")
      .replaceAll("{{ .Token }}", token)
      .replaceAll("{{ .Email }}", sampleEmail);
    writeFileSync(join(outDir, `${name}.${ext}`), rendered, "utf8");
  }
}

const teamName = "CS 101 — Study Group";
const inviterName = "Alex Rivera";
const openAppStep = "Open the Roost app on your desktop or phone.";

const inviteHtml = readFileSync(join(tplDir, "team-invite.html"), "utf8")
  .replaceAll("{{TEAM_NAME}}", escapeHtml(teamName))
  .replaceAll("{{INVITER_NAME}}", escapeHtml(inviterName))
  .replaceAll("{{LOGO_HTML}}", defaultLogoHtml)
  .replaceAll("{{OPEN_APP_STEP}}", escapeHtml(openAppStep));

const inviteTxt = readFileSync(join(tplDir, "team-invite.txt"), "utf8")
  .replaceAll("{{TEAM_NAME}}", teamName)
  .replaceAll("{{INVITER_NAME}}", inviterName)
  .replaceAll("{{OPEN_APP_STEP}}", openAppStep);

writeFileSync(join(outDir, "team-invite.html"), inviteHtml, "utf8");
writeFileSync(join(outDir, "team-invite.txt"), inviteTxt, "utf8");

console.log(`Rendered 6 mail preview files to ${outDir} (0 emails sent).`);
