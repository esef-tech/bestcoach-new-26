import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { issueTlpVerificationCode } from "@/lib/tlp-verification";

/**
 * POST /api/auth/tlp-signup
 * Creates a TLP member account (role TLP_MEMBER, email not yet verified)
 * and emails a 6-digit verification code.
 *
 * - Email belongs to a verified account -> 409 (login instead)
 * - Email belongs to a Bestcoach user   -> 409 (Bestcoach account)
 * - Email exists as unverified TLP      -> refresh details + resend code
 * - New email                           -> create + send code
 */

const SignupSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(60),
  lastName: z.string().trim().min(1, "Last name is required.").max(60),
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters.").max(128),
  agreeTerms: z.literal(true, {
    message: "You must agree to the Terms of Service and Privacy Policy.",
  }),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const parsed = SignupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const { firstName, lastName, email, password } = parsed.data;
  const username = `${firstName} ${lastName}`.trim();
  const displayName = firstName;

  const passwordHash = await bcrypt.hash(password, 12);

  try {
    const [bestcoachUser, tlpUser, pendingTlpUser] = await Promise.all([
      db.user.findUnique({ where: { email } }),
      db.tlpUser.findUnique({ where: { email } }),
      db.tlpSignUpUser.findUnique({ where: { email } }),
    ]);

    if (bestcoachUser) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "This email is already registered on the Bestcoach Music platform. Please sign in with your password instead.",
        },
        { status: 409 }
      );
    }

    if (tlpUser) {
      return NextResponse.json(
        {
          ok: false,
          error: "A TLP account with this email already exists. Please log in instead.",
        },
        { status: 409 }
      );
    }

    if (pendingTlpUser) {
      if (pendingTlpUser.emailVerified) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "An account with this email already exists. Please login instead.",
          },
          { status: 409 }
        );
      }
      // Unverified TLP member signing up again: refresh details + resend.
      const updated = await db.tlpSignUpUser.update({
        where: { id: pendingTlpUser.id },
        data: { username, passwordHash },
      });
      const issued = await issueTlpVerificationCode(
        updated.id,
        email,
        displayName
      );
      return respond(issued, email);
    }

    const user = await db.tlpSignUpUser.create({
      data: {
        email,
        username,
        passwordHash,
        role: "TLP_MEMBER",
        emailVerified: false,
      },
    });
    const issued = await issueTlpVerificationCode(user.id, email, displayName);
    return respond(issued, email);
  } catch (err) {
    console.error("[tlp-signup] error:", err);
    return NextResponse.json(
      { ok: false, error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}

function respond(
  issued:
    | { ok: true; devCode?: string; devNotice?: string }
    | {
        ok: false;
        error: string;
        retryAfterSec?: number;
        deliveryFailed?: boolean;
      },
  email: string
) {
  if (issued.ok) {
    return NextResponse.json({
      ok: true,
      email,
      devCode: issued.devCode,
      devNotice: issued.devNotice,
    });
  }
  return NextResponse.json(
    {
      ok: false,
      error: issued.error,
      email,
      deliveryFailed: issued.deliveryFailed ?? false,
    },
    { status: issued.retryAfterSec ? 429 : 502 }
  );
}