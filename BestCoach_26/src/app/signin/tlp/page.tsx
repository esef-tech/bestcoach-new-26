"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { Loader2, ShieldAlert } from "lucide-react";
import { tlpGoogleSignIn } from "@/lib/tlp-auth";

export default function TlpSignInPage() {
  const router = useRouter();
  const { status } = useSession();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Already signed in (TLP Google or otherwise)? Go straight to the
  // Loyalty Program home instead of showing the sign-in form again.
  useEffect(() => {
    if (status === "authenticated") {
      router.replace("/loyalty");
    }
  }, [status, router]);

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }

    setLoading(true);
    try {
      const result = await tlpGoogleSignIn(trimmed);
      if (!result.ok) {
        const message = result.message || "Could not start Google sign-in.";
        setError(message);
        toast.error(message);
        return;
      }

      toast.success(
        result.isNewUser
          ? `Welcome to The Loyalty Project, ${result.name ?? ""}!`
          : `Welcome back, ${result.name ?? ""}!`
      );
      router.push("/loyalty");
      router.refresh();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not start Google sign-in.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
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
      {/* White card */}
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

        {/* Welcome heading */}
        <h1 className="mt-8 text-center text-3xl font-semibold text-[#121c2d] sm:text-[34px]">
          Welcome
        </h1>
        <p className="mt-2 text-center text-sm text-[#42526e]">
          Sign in to The Loyalty Project Platform with your Google account.
        </p>

        {/* Inline error / configuration notice */}
        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleContinue} className="mt-10">
          <div className="relative">
            <label
              htmlFor="tlp-email"
              className="absolute -top-2.5 left-4 bg-white px-2 text-sm font-medium text-[#0263e0]"
            >
              Email address
            </label>
            <input
              id="tlp-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
              aria-describedby="tlp-email-hint"
              className="h-[60px] w-full rounded border-2 border-[#0263e0] px-4 text-lg text-[#121c2d] placeholder-[#8891a2] outline-none transition focus:border-[#0263e0] focus:ring-2 focus:ring-[#0263e0]/20"
            />
          </div>
          <p id="tlp-email-hint" className="mt-2 px-1 text-xs text-[#8891a2]">
            Clicking Continue opens the Google sign-in window.
          </p>
          <div className="mt-7 flex justify-center">
            <button
              type="submit"
              disabled={loading}
              className="flex h-12 items-center justify-center gap-2 rounded-lg bg-[#0263e0] px-8 text-base font-medium text-white transition hover:bg-[#0250b8] disabled:opacity-60"
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              {loading ? "Connecting to Google…" : "Continue"}
            </button>
          </div>
        </form>

        <div className="mt-9 flex items-center gap-4">
          <span className="h-px flex-1 bg-[#d0d5dd]" />
          <span className="text-sm text-[#42526e]">or</span>
          <span className="h-px flex-1 bg-[#d0d5dd]" />
        </div>

        <div className="mt-7 text-center">
          <Link
            href="/tlp-signup/tlp"
            className="text-base font-semibold text-[#0263e0] transition hover:underline"
          >
            Create an account for free
          </Link>
        </div>
      </div>

      {/* Footer (normal flow — no overlap) */}
      <footer className="mt-10 w-full px-6 text-center text-sm text-[#c9d6ee]">
        <div className="flex items-center justify-center gap-3">
          <Link href="/#contact" className="underline transition hover:text-white">
            Terms of Service
          </Link>
          <span>|</span>
          <Link href="/#contact" className="underline transition hover:text-white">
            Privacy Policy
          </Link>
        </div>
        <p className="mt-2">
          © {new Date().getFullYear()}{" "}
          <Link href="/" className="underline transition hover:text-white">
            Bestcoach Music
          </Link>{" "}
          all rights reserved.
        </p>
      </footer>
    </div>
  );
}