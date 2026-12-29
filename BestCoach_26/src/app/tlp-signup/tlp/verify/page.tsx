"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { signIn } from "next-auth/react";
import { toast } from "sonner";
import { Loader2, ShieldAlert } from "lucide-react";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";

function VerifyInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useSession();

  const email = params.get("email") ?? "";
  const deliveryFailed = params.get("delivery") === "failed";
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState(
    deliveryFailed
      ? "We couldn't send your code. Email delivery needs a verified sender domain and valid provider credentials. Try again after the email settings are fixed."
      : ""
  );
  const [devNotice, setDevNotice] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(deliveryFailed ? 0 : 60);

  // Dev-mode code (set by the signup page when no email provider exists).
  useEffect(() => {
    const storedNotice = sessionStorage.getItem("tlpDevNotice");
    const storedCode = sessionStorage.getItem("tlpDevCode");
    if (!storedNotice) return;

    const frame = requestAnimationFrame(() => {
      setDevNotice(storedNotice);
      setDevCode(storedCode);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Already signed in? Straight to the program.
  useEffect(() => {
    if (status === "authenticated") router.replace("/loyalty");
  }, [status, router]);

  // No email in the URL -> they shouldn't be here.
  useEffect(() => {
    if (!params.get("email")) router.replace("/tlp-signup/tlp");
  }, [params, router]);

  // Resend countdown.
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const canSubmit = useMemo(() => /^\d{6}$/.test(code), [code]);

  const verify = async (submitted: string) => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/tlp-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: submitted }),
      });
      const data = await res.json();

      if (!data.ok) {
        setError(data.error || "Verification failed. Please try again.");
        setCode("");
        setLoading(false);
        return;
      }

      // Verified! Exchange the one-time login token for a session.
      const signInRes = await signIn("tlp-email", {
        redirect: false,
        tlpLoginToken: data.loginToken,
      });
      if (signInRes?.error) {
        setError(
          "Your email is verified, but signing you in failed. Please login again — it will work with your email and Google."
        );
        setLoading(false);
        return;
      }

      sessionStorage.removeItem("tlpDevCode");
      sessionStorage.removeItem("tlpDevNotice");
      toast.success(
        `Email verified — welcome to The Loyalty Project, ${data.name ?? ""}!`
      );
      router.push("/loyalty");
      router.refresh();
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (canSubmit) void verify(code);
  };

  const handleResend = async () => {
    setResending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/tlp-resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Could not resend the code. Please try again.");
      } else {
        if (data.devCode) sessionStorage.setItem("tlpDevCode", data.devCode);
        if (data.devNotice) sessionStorage.setItem("tlpDevNotice", data.devNotice);
        toast.success("A new code has been sent to your email.");
        setResendIn(60);
        router.replace(
          `/tlp-signup/tlp/verify?email=${encodeURIComponent(email)}`
        );
      }
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center px-4 py-10"
      style={{
        background:
          "radial-gradient(ellipse at center, #1b3a6d 0%, #0e2148 45%, #081733 100%)",
      }}
    >
      <div className="w-full max-w-[605px] rounded-xl bg-white px-8 py-14 shadow-[0_4px_24px_rgba(0,0,0,0.3)] sm:px-12">
        {/* Brand logo */}
        <div className="flex flex-col items-center">
          <Image
            src="/bc-logo.jpeg"
            alt="Bestcoach Music"
            width={64}
            height={64}
            className="object-contain"
            priority
          />
          <span className="mt-2 text-lg font-extrabold tracking-tight text-[#00394f]">
            Bestcoach Music
          </span>
        </div>

        <h1 className="mt-8 text-center text-3xl font-semibold text-[#121c2d] sm:text-[34px]">
          Verify your email address
        </h1>
        <p className="mt-3 text-center text-sm text-[#42526e]">
          {deliveryFailed ? (
            <>
              We couldn't send a verification code to{" "}
              <span className="font-semibold text-[#121c2d]">{email}</span>.
              Email settings must be fixed before you resend the code.
            </>
          ) : (
            <>
              We sent a 6-digit verification code to{" "}
              <span className="font-semibold text-[#121c2d]">{email}</span>.
              Enter it below to activate your account.
            </>
          )}
        </p>

        {/* Dev-mode fallback notice (sandbox / pre-config environments) */}
        {devNotice && (
          <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <p className="font-semibold">{devNotice}</p>
            <p className="mt-1">
              Your code:{" "}
              <span
                id="tlp-dev-code"
                className="rounded bg-white px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-[#0263e0]"
              >
                {devCode || "—"}
              </span>
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleContinue} className="mt-8">
          <div className="flex justify-center">
            <InputOTP
              maxLength={6}
              value={code}
              onChange={(v: string) => setCode(v)}
              disabled={loading}
              aria-label="Verification code"
            >
              <InputOTPGroup className="gap-2">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <InputOTPSlot
                    key={i}
                    index={i}
                    className="h-14 w-11 rounded-lg border-2 border-[#0263e0]/40 text-xl font-semibold text-[#121c2d] shadow-none transition focus:border-[#0263e0] focus:ring-2 focus:ring-[#0263e0]/20 sm:h-16 sm:w-12"
                  />
                ))}
              </InputOTPGroup>
            </InputOTP>
          </div>

          <div className="mt-8">
            <button
              type="submit"
              disabled={loading || !canSubmit}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0263e0] text-base font-medium text-white transition hover:bg-[#0250b8] disabled:opacity-60"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {loading ? "Verifying…" : "Continue to The Loyalty Project"}
            </button>
          </div>
        </form>

        {/* Resend + Back row (mirrors the reference layout) */}
        <div className="mt-6 flex items-center justify-center gap-6 text-sm">
          {resendIn > 0 ? (
            <span className="text-[#8891a2]">Resend code in {resendIn}</span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="font-semibold text-[#0263e0] transition hover:underline disabled:opacity-60"
            >
              {resending && <Loader2 className="mr-1 inline size-3 animate-spin" />}
              Resend code
            </button>
          )}
          <span className="text-[#d0d5dd]">|</span>
          <Link
            href={`/tlp-signup/tlp?email=${encodeURIComponent(email)}`}
            className="font-semibold text-[#0263e0] transition hover:underline"
          >
            Back
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function TlpVerifyPage() {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-screen items-center justify-center"
          style={{
            background:
              "radial-gradient(ellipse at center, #1b3a6d 0%, #0e2148 45%, #081733 100%)",
          }}
        >
          <Loader2 className="size-8 animate-spin text-white" />
        </div>
      }
    >
      <VerifyInner />
    </Suspense>
  );
}