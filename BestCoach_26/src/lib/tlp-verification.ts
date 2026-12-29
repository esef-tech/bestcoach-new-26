// Server-side helper that issues and sends TLP email verification codes.
//
// - 6-digit numeric code, 10-minute expiry
// - Code stored as a bcrypt hash (never in plain text)
// - In-memory rate limiting: max 1 code / 45s per email, max 8 codes / hour
// - Real-time delivery via Resend/Brevo HTTP APIs (see src/lib/mailer.ts)
// - Development fallback: when no email provider is configured AND the
//   server runs outside production, the code is returned to the client so
//   the flow stays testable (a clear DEV banner is shown on the verify page).

import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { db } from "@/lib/db";
import { sendVerificationEmail } from "@/lib/mailer";

const CODE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_GAP_MS = 45 * 1000; // min gap between emails
const HOUR_MS = 60 * 60 * 1000;
const MAX_PER_HOUR = 8;

type IssuedCode =
  | { ok: true; devCode?: string; devNotice?: string }
  | {
      ok: false;
      error: string;
      retryAfterSec?: number;
      deliveryFailed?: boolean;
    };

// Simple in-memory rate limiter (per server instance — fine at this scale).
const sentLog = new Map<string, number[]>();

function checkRateLimit(email: string): IssuedCode | null {
  const now = Date.now();
  const recent = (sentLog.get(email) ?? []).filter((t) => now - t < HOUR_MS);
  sentLog.set(email, recent);

  if (recent.length >= MAX_PER_HOUR) {
    const waitSec = Math.ceil((recent[0] + HOUR_MS - now) / 1000);
    return {
      ok: false,
      error: `Too many verification emails were requested. Try again in ${Math.ceil(waitSec / 60)} minute(s).`,
      retryAfterSec: waitSec,
    };
  }
  const last = recent[recent.length - 1];
  if (last && now - last < RESEND_GAP_MS) {
    const waitSec = Math.ceil((last + RESEND_GAP_MS - now) / 1000);
    return {
      ok: false,
      error: `A code was just sent. Please wait ${waitSec}s before requesting another one.`,
      retryAfterSec: waitSec,
    };
  }
  return null;
}

function recordSuccessfulSend(email: string) {
  const recent = (sentLog.get(email) ?? []).filter(
    (timestamp) => Date.now() - timestamp < HOUR_MS
  );
  recent.push(Date.now());
  sentLog.set(email, recent);
}

async function clearVerificationCode(userId: string) {
  await db.tlpSignUpUser.update({
    where: { id: userId },
    data: {
      verificationCode: null,
      verificationExpires: null,
      verificationAttempts: 0,
    },
  });
}

/**
 * Generates a fresh verification code for the user, stores its hash and
 * emails it. Returns the plain code ONLY in the dev fallback described above.
 */
export async function issueTlpVerificationCode(
  userId: string,
  email: string,
  firstName: string
): Promise<IssuedCode> {
  const limited = checkRateLimit(email);
  if (limited) return limited;

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const hashed = await bcrypt.hash(code, 10);

  await db.tlpSignUpUser.update({
    where: { id: userId },
    data: {
      verificationCode: hashed,
      verificationExpires: new Date(Date.now() + CODE_TTL_MS),
      verificationAttempts: 0,
    },
  });

  let result: Awaited<ReturnType<typeof sendVerificationEmail>>;
  try {
    result = await sendVerificationEmail(email, firstName, code);
  } catch (error) {
    await clearVerificationCode(userId);
    throw error;
  }

  if (result.ok) {
    recordSuccessfulSend(email);
    return { ok: true };
  }

  if (result.skipped) {
    const isProduction = process.env.NODE_ENV === "production";
    if (isProduction) {
      await clearVerificationCode(userId);
      return {
        ok: false,
        error:
          "The verification email service is not configured on this server. Set a Resend or Brevo API key and a verified sender address.",
        deliveryFailed: true,
      };
    }
    recordSuccessfulSend(email);
    // Development fallback: surface the code so the flow can be tested.
    return {
      ok: true,
      devCode: code,
      devNotice:
        "DEV MODE — no email provider (RESEND_API_KEY / BREVO_API_KEY) is configured, so the code is shown here instead of being emailed.",
    };
  }

  await clearVerificationCode(userId);
  return {
    ok: false,
    error:
      "The email provider rejected delivery. No code was sent. A verified sender domain and valid provider credentials are required; try again after the email settings are fixed.",
    deliveryFailed: true,
  };
}

/** Creates a one-time login token the client exchanges for a NextAuth session. */
export async function createTlpLoginToken(userId: string): Promise<string> {
  const { randomBytes } = await import("crypto");
  const secret = randomBytes(24).toString("hex");
  const hashed = await bcrypt.hash(secret, 10);

  await db.tlpSignUpUser.update({
    where: { id: userId },
    data: {
      loginToken: hashed,
      loginTokenExpires: new Date(Date.now() + CODE_TTL_MS),
    },
  });

  // The userId travels with the secret; the server verifies the secret
  // against the stored hash and consumes the token on first use.
  return `${userId}.${secret}`;
}