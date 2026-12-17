import nodemailer from "npm:nodemailer@6.9.16";

export interface MailSendResult {
  ok: boolean;
  error?: string;
}

export interface MailProvider {
  send(
    to: string,
    subject: string,
    body: string,
    html?: string
  ): Promise<MailSendResult>;
}

export function createSmtpProvider(emailUser: string, emailPass: string): MailProvider {
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: emailUser, pass: emailPass },
  });

  return {
    async send(
      to: string,
      subject: string,
      body: string,
      html?: string
    ): Promise<MailSendResult> {
      try {
        await transporter.sendMail({
          from: `Roost <${emailUser}>`,
          to,
          subject,
          text: body,
          ...(html ? { html } : {}),
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  };
}
