"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LogIn, UserPlus, ShieldCheck, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { tlpGoogleSignIn, friendlyTlpAuthError } from "@/lib/tlp-auth";

function GoogleG() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.57 5.57 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a11.99 11.99 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.97 11.97 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

export function AuthPromptDialog({
  open,
  onOpenChange,
  message,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  message?: string;
}) {
  const router = useRouter();
  const [googleLoading, setGoogleLoading] = useState(false);

  const handleGoogle = async () => {
    setGoogleLoading(true);
    const result = await tlpGoogleSignIn();
    setGoogleLoading(false);
    if (!result.ok) {
      const msg =
        result.message || friendlyTlpAuthError(result.code ?? "unknown");
      // The "not configured" case is a deployment detail — keep it quiet
      // in the toast but still inform the user clearly.
      console.warn("[auth-prompt] TLP Google sign-in failed:", result.code);
      return { ok: false as const, msg };
    }
    return { ok: true as const, msg: "" };
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm text-center">
        <ShieldCheck className="mx-auto size-14 text-[#00394f]" />
        <DialogHeader>
          <DialogTitle>Login required</DialogTitle>
          <DialogDescription>
            {message ??
              "You need to be logged in to add items to your cart and make purchases."}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2 flex flex-col gap-2">
          <Button
            asChild
            className="h-11 rounded-full bg-[#00394f] font-bold hover:bg-[#00293a]"
          >
            <Link href="/signin">
              <LogIn className="size-4" /> Log in
            </Link>
          </Button>
          <Button
            variant="outline"
            className="h-11 rounded-full"
            disabled={googleLoading}
            onClick={async () => {
              const res = await handleGoogle();
              if (res.ok) {
                onOpenChange(false);
                toast.success("Signed in with Google!");
                router.refresh();
              } else {
                toast.error(res.msg);
              }
            }}
          >
            {googleLoading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <GoogleG />
            )}
            Continue with Google
          </Button>
          <Button asChild variant="outline" className="h-11 rounded-full">
            <Link href="/signup">
              <UserPlus className="size-4" /> Sign up
            </Link>
          </Button>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Google sign-in uses the platform&apos;s Firebase authentication.
        </p>
      </DialogContent>
    </Dialog>
  );
}