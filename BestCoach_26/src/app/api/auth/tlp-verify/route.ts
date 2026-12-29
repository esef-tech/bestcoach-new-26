import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { createTlpLoginToken } from "@/lib/tlp-verification";

/**
 * POST /api/auth/tlp-verify
 * Verifies the 6-digit email code. On success marks the account as
 * verified and returns a ONE-TIME login token the client exchanges for a
 * NextAuth session (via signIn("credentials", { tlpLoginToken })).
 */

const VerifySchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code."),
});

const MAX_ATTEMPTS = 5;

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

  const parsed = VerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const { email, code } = parsed.data;

  try {
    const user = await db.tlpSignUpUser.findUnique({ where: { email } });
    if (
      !user ||
      user.role !== "TLP_MEMBER" ||
      user.emailVerified ||
      !user.verificationCode ||
      !user.verificationExpires ||
      user.verificationExpires <= new Date()
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "This code request has expired or no longer exists. Please request a new code.",
        },
        { status: 400 }
      );
    }

    if (user.verificationAttempts >= MAX_ATTEMPTS) {
      // Too many wrong tries — invalidate the code.
      await db.tlpSignUpUser.update({
        where: { id: user.id },
        data: { verificationCode: null, verificationExpires: null },
      });
      return NextResponse.json(
        {
          ok: false,
          error:
            "Too many incorrect attempts. Please request a new code and try again.",
        },
        { status: 429 }
      );
    }

    const matches = await bcrypt.compare(code, user.verificationCode);

    if (!matches) {
      const attempts = user.verificationAttempts + 1;
      await db.tlpSignUpUser.update({
        where: { id: user.id },
        data: {
          verificationAttempts: attempts,
          // Wipe the code once the attempt budget is exhausted.
          ...(attempts >= MAX_ATTEMPTS
            ? { verificationCode: null, verificationExpires: null }
            : {}),
        },
      });
      return NextResponse.json(
        {
          ok: false,
          error:
            attempts >= MAX_ATTEMPTS
              ? "Too many incorrect attempts. Please request a new code and try again"
              : `Incorrect code. ${
                  MAX_ATTEMPTS - attempts
                } attempt(s) remaining.`,
        },
        { status: 400 }
      );
    }

    // Success: mark verified, clean up, issue a one-time login token.
    const loginToken = await createTlpLoginToken(user.id);
    await db.tlpSignUpUser.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        verificationCode: null,
        verificationExpires: null,
        verificationAttempts: 0,
      },
    });

    return NextResponse.json({
      ok: true,
      email,
      name: user.username,
      loginToken,
    });
  } catch (err) {
    console.error("[tlp-verify] error:", err);
    return NextResponse.json(
      { ok: false, error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}