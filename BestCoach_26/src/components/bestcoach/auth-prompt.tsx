"use client";

import Link from "next/link";
import { LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

export function AuthPromptDialog({
  open,
  onOpenChange,
  message,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  message?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md text-center">
        <ShieldCheck className="mx-auto size-14 text-[#00394f]" />
        <DialogHeader>
          <DialogTitle>Login required</DialogTitle>
          <DialogDescription>
            {message ??
              "You need to be logged in to add items to your cart and make purchases."}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-2 space-y-4 text-left">
          <section aria-labelledby="bestcoach-auth-heading">
            <h3 id="bestcoach-auth-heading" className="mb-2 text-sm font-semibold text-[#00394f]">
              Bestcoach Music Platform
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild className="h-11 rounded-full bg-[#00394f] font-bold hover:bg-[#00293a]">
                <Link href="/signin" onClick={() => onOpenChange(false)}>
                  <LogIn className="size-4" /> Log in
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-11 rounded-full">
                <Link href="/signup" onClick={() => onOpenChange(false)}>
                  <UserPlus className="size-4" /> Sign up
                </Link>
              </Button>
            </div>
          </section>
          <section aria-labelledby="tlp-auth-heading">
            <h3 id="tlp-auth-heading" className="mb-2 text-sm font-semibold text-[#00394f]">
              The Loyalty Project Platform
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button asChild className="h-11 rounded-full bg-[#00394f] font-bold hover:bg-[#00293a]">
                <Link href="/signin/tlp" onClick={() => onOpenChange(false)}>
                  <LogIn className="size-4" /> Log in
                </Link>
              </Button>
              <Button asChild variant="outline" className="h-11 rounded-full">
                <Link href="/tlp-signup/tlp" onClick={() => onOpenChange(false)}>
                  <UserPlus className="size-4" /> Sign up
                </Link>
              </Button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}