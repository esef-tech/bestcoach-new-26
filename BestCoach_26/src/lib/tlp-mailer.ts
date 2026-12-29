// Transactional email sender for TLP email verification.
//
// Uses HTTP email APIs (NOT SMTP) so it also works on serverless
// platforms like Vercel, where outbound SMTP ports are blocked.
//
// Configure ONE of the following in .env:
//   RESEND_API_KEY  — Resend (https://resend.com, free tier: 100 emails/day)
//   BREVO_API_KEY   — Brevo  (https://brevo.com, free tier: 300 emails/day)
// Optional:
//   MAIL_FROM_EMAIL — sender address (default: onboarding@resend.dev)
//   MAIL_FROM_NAME  — sender name    (default: Bestcoach Music)

type MailResult = {
  ok: boolean;
  /** true when no provider is configured at all (nothing was attempted) */
  skipped?: boolean;
  provider?: string;
  error?: string;
};

function buildCodeEmail(firstName: string, code: string): string {
  const name = firstName?.trim() || "there";
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
            <tr>
              <td style="background:#001a26;padding:28px 32px;text-align:center;">
                <div style="color:#f59e0b;font-size:13px;letter-spacing:3px;font-weight:bold;">THE LOYALTY PROJECT</div>
                <div style="color:#ffffff;font-size:22px;font-weight:bold;margin-top:6px;">Bestcoach Music</div>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px;">
                <h1 style="margin:0 0 12px;font-size:22px;color:#121c2d;">Verify your email address</h1>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#42526e;">
                  Hi ${name}, thanks for creating an account on The Loyalty Project Platform.
                  Use the code below to verify your email address:
                </p>
                <div style="text-align:center;margin:0 0 24px;">
                  <div style="display:inline-block;background:#f4f7fb;border:2px dashed #0263e0;border-radius:12px;padding:18px 28px;font-size:34px;font-weight:bold;letter-spacing:10px;color:#0263e0;font-family:'Courier New',monospace;">
                    ${code}
                  </div>
                </div>
                <p style="margin:0 0 8px;font-size:14px;color:#42526e;text-align:center;">
                  This code expires in <strong>10 minutes</strong>.
                </p>
                <p style="margin:0;font-size:13px;color:#8891a2;text-align:center;">
                  If you didn't request this code, you can safely ignore this email.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background:#f4f7fb;padding:18px 32px;text-align:center;">
                <p style="margin:0;font-size:12px;color:#8891a2;">
                  © ${new Date().getFullYear()} Bestcoach Music — The Loyalty Project Platform
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function splitFrom(): { name: string; email: string } {
  return {
    name: process.env.MAIL_FROM_NAME || "Bestcoach Music",
    email: process.env.MAIL_FROM_EMAIL || "onboarding@resend.dev",
  };
}

async function sendWithResend(
  to: string,
  subject: string,
  html: string
): Promise<MailResult> {
  const from = splitFrom();
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `${from.name} <${from.email}>`,
        to: [to],
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`[mailer] Resend failed (${res.status}):`, body);
      return { ok: false, provider: "resend", error: `HTTP ${res.status}` };
    }
    return { ok: true, provider: "resend" };
  } catch (err) {
    console.error("[mailer] Resend request error:", err);
    return { ok: false, provider: "resend", error: "network" };
  }
}

async function sendWithBrevo(
  to: string,
  subject: string,
  html: string
): Promise<MailResult> {
  const from = splitFrom();
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": process.env.BREVO_API_KEY as string,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: from.name, email: from.email },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      console.error(`[mailer] Brevo failed (${res.status}):`, body);
      return { ok: false, provider: "brevo", error: `HTTP ${res.status}` };
    }
    return { ok: true, provider: "brevo" };
  } catch (err) {
    console.error("[mailer] Brevo request error:", err);
    return { ok: false, provider: "brevo", error: "network" };
  }
}

/**
 * Sends the 6-digit TLP verification code email.
 * Prefers Resend, falls back to Brevo; `skipped` when neither is configured.
 */
export async function sendVerificationEmail(
  to: string,
  firstName: string,
  code: string
): Promise<MailResult> {
  const subject = "Your Bestcoach Music verification code";
  const html = buildCodeEmail(firstName, code);

  if (process.env.RESEND_API_KEY) return sendWithResend(to, subject, html);
  if (process.env.BREVO_API_KEY) return sendWithBrevo(to, subject, html);

  console.warn(
    "[mailer] No email provider configured — set RESEND_API_KEY or BREVO_API_KEY to send verification emails for real."
  );
  return { ok: false, skipped: true };
}