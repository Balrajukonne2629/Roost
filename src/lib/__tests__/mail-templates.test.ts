import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { escapeHtml, renderTeamInviteTemplate } from "../../../supabase/templates/render";

const TPL_DIR = resolve(process.cwd(), "supabase/templates");

describe("mail templates & escaping", () => {
  it("escapes XSS payloads in teamName and inviterName", () => {
    const htmlTpl = readFileSync(resolve(TPL_DIR, "team-invite.html"), "utf8");
    const txtTpl = readFileSync(resolve(TPL_DIR, "team-invite.txt"), "utf8");

    const rendered = renderTeamInviteTemplate(htmlTpl, txtTpl, {
      teamName: "<img src=x onerror=alert(1)>",
      inviterName: '<script>alert("xss")</script>',
    });

    expect(rendered.html).not.toContain("<img src=x onerror=alert(1)>");
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(rendered.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(escapeHtml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&#39;f");
  });

  it("matches rendered snapshots for signup-otp, reset-otp, and team-invite", () => {
    const signupHtml = readFileSync(resolve(TPL_DIR, "signup-otp.html"), "utf8").replaceAll(
      "{{ .Token }}",
      "482913"
    );
    const signupTxt = readFileSync(resolve(TPL_DIR, "signup-otp.txt"), "utf8").replaceAll(
      "{{ .Token }}",
      "482913"
    );
    const resetHtml = readFileSync(resolve(TPL_DIR, "reset-otp.html"), "utf8").replaceAll(
      "{{ .Token }}",
      "739204"
    );
    const resetTxt = readFileSync(resolve(TPL_DIR, "reset-otp.txt"), "utf8").replaceAll(
      "{{ .Token }}",
      "739204"
    );
    const invite = renderTeamInviteTemplate(
      readFileSync(resolve(TPL_DIR, "team-invite.html"), "utf8"),
      readFileSync(resolve(TPL_DIR, "team-invite.txt"), "utf8"),
      { teamName: "CS 101 — Study Group", inviterName: "Alex Rivera" }
    );

    expect({
      signupHtml,
      signupTxt,
      resetHtml,
      resetTxt,
      inviteSubject: invite.subject,
      inviteHtml: invite.html,
      inviteTxt: invite.text,
    }).toMatchSnapshot();
  });
});
