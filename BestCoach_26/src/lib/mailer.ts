import "server-only";

type VerificationEmailResult =
  | { ok: true; skipped?: false }
  | { ok: false; skipped: boolean };

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function parseSender(from: string) {
  const match = /^(.*?)\s*<([^<>]+)>$/.exec(from.trim());
  if (!match) {
    return {
      name: process.env.MAIL_FROM_NAME || "Bestcoach Music",
      email: from.trim(),
    };
  }

  return {
    name: match[1].trim() || "Bestcoach Music",
    email: match[2].trim(),
  };
}

async function providerError(response: Response) {
  try {
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") return { status: response.status };

    const details = body as Record<string, unknown>;
    const safeText = (value: unknown) =>
      typeof value === "string"
        ? value
            .replace(/\s+/g, " ")
            .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[redacted-email]")
            .slice(0, 240)
        : undefined;

    return {
      status: response.status,
      code: safeText(details.code ?? details.name),
      message: safeText(details.message),
    };
  } catch {
    return { status: response.status };
  }
}

export async function sendVerificationEmail(
  email: string,
  firstName: string,
  code: string
): Promise<VerificationEmailResult> {
  const resendApiKey = process.env.RESEND_API_KEY;
  const brevoApiKey = process.env.BREVO_API_KEY;
  const resendFrom =
    process.env.RESEND_FROM_EMAIL ||
    process.env.MAIL_FROM_EMAIL ||
    "Bestcoach Music <onboarding@resend.dev>";
  const brevoFrom = process.env.MAIL_FROM_EMAIL || process.env.RESEND_FROM_EMAIL;

  if (!resendApiKey && !brevoApiKey) {
    return { ok: false, skipped: true };
  }

  const name = firstName.trim() || "there";
  const safeName = escapeHtml(name);
  const subject = "Verify your Bestcoach account";
  const text = `Hi ${name},\n\nYour verification code is ${code}. It expires in 10 minutes.`;
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#123947"><h2>Verify your Bestcoach account</h2><p>Hi ${safeName},</p><p>Your verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p><p>This code expires in 10 minutes.</p></div>`;

  if (resendApiKey) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: resendFrom,
          to: [email],
          subject,
          text,
          html,
        }),
      })
      if (response.ok) return { ok: true };
      console.error("[mailer] Resend rejected the verification email.", {
        ...await providerError(response),
      });
    } catch (error) {
      console.error("[mailer] Resend request failed.", error);
    }
  }

  if (brevoApiKey && brevoFrom) {
    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoApiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: parseSender(brevoFrom),
          to: [{ email }],
          subject,
          textContent: text,
          htmlContent: html,
        }),
      });
      if (response.ok) return { ok: true };
      console.error("[mailer] Brevo rejected the verification email.", {
        ...await providerError(response),
      });
    } catch (error) {
      console.error("[mailer] Brevo request failed.", error);
    }
  }

  if (brevoApiKey && !brevoFrom && !resendApiKey) {
    console.error("[mailer] Brevo sender address is not configured.");
  }
  return { ok: false, skipped: false };
}
