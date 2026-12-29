import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { issueTlpVerificationCode } from "@/lib/tlp-verification";

/**
 * POST /api/auth/tlp-resend
 * Re-sends the verification code to a pending (unverified) TLP member.
 */

const ResendSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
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

  const parsed = ResendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input." },
      { status: 400 }
    );
  }

  const { email } = parsed.data;

  try {
    const user = await db.tlpSignUpUser.findUnique({ where: { email } });

    if (!user || user.role !== "TLP_MEMBER" || user.emailVerified) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "There is no pending verification for this email. Please sign up again.",
        },
        { status: 404 }
      );
    }

    const issued = await issueTlpVerificationCode(
      user.id,
      email,
      user.username.split(" ")[0] || "there"
    );

    if (issued.ok) {
      return NextResponse.json({
        ok: true,
        email,
        devCode: issued.devCode,
        devNotice: issued.devNotice,
      });
    }
    return NextResponse.json(
      { ok: false, error: issued.error },
      { status: issued.retryAfterSec ? 429 : 502 }
    );
  } catch (err) {
    console.error("[tlp-resend] error:", err);
    return NextResponse.json(
      { ok: false, error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}