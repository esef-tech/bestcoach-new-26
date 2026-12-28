// TLP Google sign-in helper (client side).
//
// Uses the project's EXISTING Firebase configuration (src/lib/firebase.ts —
// exports `auth`, `db`, `firebaseConfigured`) to run the Google
// authentication popup, then exchanges the Firebase ID token for a
// NextAuth session via the credentials provider. The server verifies the
// token against Google's Identity Toolkit API and upserts the user with
// the "TLP_MEMBER" role.

import { signIn } from "next-auth/react";
import {
  GoogleAuthProvider,
  getAdditionalUserInfo,
  signInWithPopup,
} from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";

export type TlpSignInResult = {
  ok: boolean;
  isNewUser?: boolean;
  name?: string;
  code?: string;
  message?: string;
};

/** Human-friendly messages for the common Firebase auth error codes. */
export function friendlyTlpAuthError(code: string): string {
  switch (code) {
    case "not-configured":
      return "Firebase is not configured in this environment. Add the NEXT_PUBLIC_FIREBASE_* variables from your existing Firebase config to enable Google sign-in.";
    case "auth/unauthorized-domain":
      return `This domain (${typeof window !== "undefined" ? window.location.hostname : "preview"}) is not authorized in your Firebase project. In the Firebase Console go to Authentication → Settings → Authorized domains and add it.`;
    case "auth/operation-not-allowed":
      return "Google sign-in is not enabled for your Firebase project. Enable it under Authentication → Sign-in method → Google.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Allow popups for this site and try again.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "The Google sign-in window was closed before finishing.";
    case "auth/network-request-failed":
      return "Network error while contacting Google. Check your connection and try again.";
    case "session":
      return "Google sign-in succeeded but we could not establish your session. Please try again.";
    default:
      return "Could not start Google sign-in. Please try again.";
  }
}

/**
 * Runs the full TLP Google sign-in flow:
 * 1. Firebase popup with the Google provider (login hint pre-selects the
 *    typed email on the account chooser).
 * 2. Exchange the Firebase ID token for a NextAuth session
 *    (the server verifies it and upserts a TLP_MEMBER user).
 */
export async function tlpGoogleSignIn(
  loginHint?: string
): Promise<TlpSignInResult> {
  try {
    const auth = await getFirebaseAuth();
    if (!auth) {
      return {
        ok: false,
        code: "not-configured",
        message: friendlyTlpAuthError("not-configured"),
      };
    }

    const provider = new GoogleAuthProvider();
    if (loginHint) {
      provider.setCustomParameters({ login_hint: loginHint });
    } else {
      provider.setCustomParameters({ prompt: "select_account" });
    }

    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken(true);

    const res = await signIn("tlp", {
      redirect: false,
      firebaseIdToken: idToken,
    });
    if (res?.error) {
      return {
        ok: false,
        code: "session",
        message: friendlyTlpAuthError("session"),
      };
    }

    const info = getAdditionalUserInfo(result);
    return {
      ok: true,
      isNewUser: info?.isNewUser ?? false,
      name: result.user.displayName || result.user.email || undefined,
    };
  } catch (err) {
    const code =
      typeof err === "object" && err && "code" in err
        ? String((err as { code: string }).code)
        : "unknown";
    return { ok: false, code, message: friendlyTlpAuthError(code) };
  }
}