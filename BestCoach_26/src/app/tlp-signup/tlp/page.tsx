"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Check, Eye, EyeOff, Loader2, ShieldAlert } from "lucide-react";
import { tlpGoogleSignIn } from "@/lib/tlp-auth";

type Strength = { label: string; cls: string; ok: boolean; bar: string };

function passwordStrength(pw: string): Strength {
  if (!pw) return { label: "", cls: "", ok: false, bar: "w-0" };
  if (pw.length < 8)
    return {
      label: "Too short — use at least 8 characters",
      cls: "text-red-600",
      ok: false,
      bar: "w-1/4 bg-red-500",
    };
  let score = 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  if (score >= 4)
    return { label: "Success!", cls: "text-green-600", ok: true, bar: "w-full bg-green-500" };
  if (score === 3)
    return { label: "Good", cls: "text-teal-600", ok: true, bar: "w-3/4 bg-teal-500" };
  return {
    label: "Fair — add numbers or symbols to strengthen it",
    cls: "text-orange-500",
    ok: true,
    bar: "w-1/2 bg-orange-400",
  };
}

function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.97 11.97 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
    </svg>
  );
}

function SignupInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useSession();

  const [form, setForm] = useState(() => ({
    firstName: "",
    lastName: "",
    // Prefill the email when coming back from the verify page ("Back" link).
    email: params.get("email") ?? "",
    password: "",
  }));
  const [agree, setAgree] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");

  // Already signed in? The loyalty program is waiting.
  useEffect(() => {
    if (status === "authenticated") router.replace("/loyalty");
  }, [status, router]);

  const strength = useMemo(() => passwordStrength(form.password), [form.password]);

  const inputCls =
    "h-[54px] w-full rounded border-2 border-[#0263e0] px-4 text-base text-[#121c2d] placeholder-[#8891a2] outline-none transition focus:border-[#0263e0] focus:ring-2 focus:ring-[#0263e0]/20";

  const floatingLabel =
    "absolute -top-2.5 left-4 bg-white px-2 text-sm font-medium text-[#0263e0]";

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!form.firstName.trim() || !form.lastName.trim()) {
      setError("Please enter your first and last name.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (form.password.length < 8) {
      setError("Your password must be at least 8 characters long.");
      return;
    }
    if (!agree) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/tlp-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, agreeTerms: agree }),
      });
      const data = await res.json();

      if (!data.ok) {
        if (data.deliveryFailed && data.email) {
          setLoading(false);
          router.push(
            `/tlp-signup/tlp/verify?email=${encodeURIComponent(data.email)}&delivery=failed`
          );
          return;
        }
        setError(data.error || "Could not create your account. Please try again.");
        setLoading(false);
        return;
      }

      // Dev fallback (no email provider configured): stash the code so the
      // verify page can show it. Cleared as soon as verification succeeds.
      if (data.devCode) {
        sessionStorage.setItem("tlpDevCode", data.devCode);
        if (data.devNotice) sessionStorage.setItem("tlpDevNotice", data.devNotice);
      }

      toast.success("Account created! Check your inbox for the verification code.");
      router.push(
        `/tlp-signup/tlp/verify?email=${encodeURIComponent(data.email)}`
      );
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    const result = await tlpGoogleSignIn(form.email.trim() || undefined);
    setGoogleLoading(false);
    if (!result.ok) {
      toast.error(result.message || "Could not start Google sign-in.");
      return;
    }
    toast.success(
      result.isNewUser
        ? `Welcome to The Loyalty Project, ${result.name ?? ""}!`
        : `Welcome back, ${result.name ?? ""}!`
    );
    router.push("/loyalty");
    router.refresh();
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center gap-14 px-4 py-10 lg:gap-20"
      style={{
        background:
          "radial-gradient(ellipse at center, #1b3a6d 0%, #0e2148 45%, #081733 100%)",
      }}
    >
      {/* Left promo panel (matches the reference layout) */}
      <div className="hidden max-w-md text-white lg:block">
        <h1 className="text-4xl font-bold leading-tight">
          Join The Loyalty Project Platform for free
        </h1>
        <ul className="mt-8 space-y-4 text-lg">
          {[
            "No credit card required",
            "Free membership for every singer",
            "Shop merch and track your loyalty rewards",
          ].map((line) => (
            <li key={line} className="flex items-start gap-3">
              <span className="mt-1 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#f59e0b]">
                <Check className="size-3.5 text-[#081733]" strokeWidth={3} />
              </span>
              {line}
            </li>
          ))}
        </ul>

        <h2 className="mt-12 text-xl font-semibold text-[#c9d6ee]">
          Get up and running:
        </h2>
        <ol className="mt-4 space-y-3 text-[#c9d6ee]">
          {[
            "Create your free account",
            "Verify your email address with the code we send you",
            "Start shopping and earning loyalty rewards",
          ].map((step, i) => (
            <li key={step} className="flex items-start gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-[#c9d6ee]/60 text-sm font-semibold">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>

      {/* White sign-up card */}
      <div className="w-full max-w-[605px] rounded-xl bg-white px-8 py-12 shadow-[0_4px_24px_rgba(0,0,0,0.3)] sm:px-12">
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

        <h1 className="mt-6 text-center text-3xl font-semibold text-[#121c2d] sm:text-[34px]">
          Sign up for free
        </h1>
        <p className="mt-2 text-center text-sm text-[#42526e]">
          Create your account for The Loyalty Project Platform.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSignup} className="mt-8 space-y-6">
          <div className="relative">
            <label htmlFor="tlp-first" className={floatingLabel}>
              First name
            </label>
            <input
              id="tlp-first"
              type="text"
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              placeholder="Kofi"
              required
              autoComplete="given-name"
              className={inputCls}
            />
          </div>

          <div className="relative">
            <label htmlFor="tlp-last" className={floatingLabel}>
              Last name
            </label>
            <input
              id="tlp-last"
              type="text"
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              placeholder="Mensah"
              required
              autoComplete="family-name"
              className={inputCls}
            />
          </div>

          <div className="relative">
            <label htmlFor="tlp-email" className={floatingLabel}>
              Email address
            </label>
            <input
              id="tlp-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
              required
              autoComplete="email"
              className={inputCls}
            />
          </div>

          <div>
            <div className="relative">
              <label htmlFor="tlp-password" className={floatingLabel}>
                Password
              </label>
              <input
                id="tlp-password"
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="At least 8 characters"
                required
                autoComplete="new-password"
                className={`${inputCls} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-[#8891a2] transition hover:text-[#0263e0]"
              >
                {showPassword ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
              </button>
            </div>
            {/* Live strength meter — mirrors the reference "Success!" state */}
            <div className="mt-2 px-1">
              <div className="h-1 w-full overflow-hidden rounded bg-[#e7ebf3]">
                <div
                  className={`h-full rounded transition-all duration-300 ${strength.bar}`}
                />
              </div>
              {strength.label && (
                <p className={`mt-1 text-sm font-medium ${strength.cls}`}>
                  {strength.label}
                </p>
              )}
            </div>
          </div>

          {/* Terms checkbox */}
          <label
            htmlFor="tlp-terms"
            className="flex cursor-pointer items-start gap-3 text-sm text-[#42526e]"
          >
            <input
              id="tlp-terms"
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              required
              className="mt-0.5 size-4 rounded border-[#8891a2] accent-[#0263e0]"
            />
            <span>
              I agree to the{" "}
              <Link href="/#contact" className="font-semibold text-[#0263e0] hover:underline">
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link href="/#contact" className="font-semibold text-[#0263e0] hover:underline">
                Privacy Policy
              </Link>
              .
            </span>
          </label>

          {/* Continue button */}
          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0263e0] text-base font-medium text-white transition hover:bg-[#0250b8] disabled:opacity-60"
          >
            {loading && <Loader2 className="size-4 animate-spin" />}
            {loading ? "Creating account…" : "Continue"}
          </button>
        </form>

        {/* Login link */}
        <p className="mt-6 text-center text-sm text-[#42526e]">
          Already have an account?{" "}
          <Link
            href="/signin/tlp"
            className="font-semibold text-[#0263e0] transition hover:underline"
          >
            Login
          </Link>
        </p>

        {/* or divider */}
        <div className="mt-6 flex items-center gap-4">
          <span className="h-px flex-1 bg-[#d0d5dd]" />
          <span className="text-sm text-[#42526e]">or</span>
          <span className="h-px flex-1 bg-[#d0d5dd]" />
        </div>

        {/* Sign up with Google */}
        <div className="mt-6">
          <button
            type="button"
            onClick={handleGoogle}
            disabled={googleLoading}
            className="flex h-12 w-full items-center justify-center gap-3 rounded-lg border-2 border-[#d0d5dd] bg-white text-base font-medium text-[#121c2d] transition hover:bg-[#f4f7fb] disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <GoogleG />
            )}
            Sign up with Google
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TlpSignUpPage() {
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
      <SignupInner />
    </Suspense>
  );
}