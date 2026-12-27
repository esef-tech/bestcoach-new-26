import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";

/**
 * Shape of a user record returned by Google's Identity Toolkit
 * `accounts:lookup` endpoint when verifying a Firebase ID token.
 */
type FirebaseLookupUser = {
  localId?: string;
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  photoUrl?: string;
  disabled?: boolean;
};

/**
 * Verify a Firebase Auth ID token server-side via Google's Identity
 * Toolkit REST API. This validates the token's signature, expiry and
 * audience (it is bound to the Firebase project that owns the API key)
 * and returns the signed-in user's profile.
 *
 * Requires `NEXT_PUBLIC_FIREBASE_API_KEY` (the same Web API key that the
 * project's Firebase config already uses) to be present in the environment.
 * Fails closed: any error or missing config returns `undefined`.
 */
async function verifyFirebaseIdToken(
  idToken: string
): Promise<FirebaseLookupUser | undefined> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    console.error(
      "[auth] NEXT_PUBLIC_FIREBASE_API_KEY is not set — cannot verify Firebase ID token."
    );
    return undefined;
  }
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
      }
    );
    if (!res.ok) {
      console.error(
        `[auth] Firebase token verification failed with status ${res.status}.`
      );
      return undefined;
    }
    const data = (await res.json()) as { users?: FirebaseLookupUser[] };
    return data?.users?.[0];
  } catch (err) {
    console.error("[auth] Firebase token verification error:", err);
    return undefined;
  }
}

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  pages: { signIn: "/signin" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        firebaseIdToken: { label: "Firebase ID Token", type: "text" },
      },
      async authorize(credentials) {
        // ────────────────────────────────────────────────────────────
        // TLP Google sign-in: the client authenticates with Firebase
        // (signInWithPopup + GoogleAuthProvider, using the project's
        // existing Firebase config) and hands us its ID token. We verify
        // it server-side, upsert the user as a TLP member and issue a
        // regular NextAuth session so the whole app works seamlessly.
        // ────────────────────────────────────────────────────────────
        if (credentials?.firebaseIdToken) {
          const fbUser = await verifyFirebaseIdToken(credentials.firebaseIdToken);
          if (!fbUser?.email) return null;
          if (fbUser.disabled) return null;

          const email = fbUser.email.trim().toLowerCase();
          const username =
            (fbUser.displayName || email.split("@")[0]).trim() || "TLP Member";
          const image = fbUser.photoUrl || null;

          const user = await db.tlpUser.upsert({
            where: { email },
            update: { username, image, role: "TLP_MEMBER" },
            create: {
              email,
              username,
              image,
              // Google users have no local password; the empty hash can
              // never satisfy bcrypt.compare() in the password flow.
              passwordHash: "",
              role: "TLP_MEMBER",
            },
          });

          return {
            id: user.id,
            email: user.email,
            name: user.username,
            image: user.image ?? undefined,
            role: user.role,
          };
        }

        // ────────────────────────────────────────────────────────────
        // Regular email + password sign-in (Bestcoach Music platform).
        // ────────────────────────────────────────────────────────────
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;

        const user = await db.tlpUser.findUnique({ where: { email } });
        if (!user || !user.passwordHash) return null;

        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.username,
          image: user.image ?? undefined,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Initial sign-in: populate from the user object returned by authorize()
      if (user) {
        token.id = user.id;
        token.username = user.name ?? "";
        token.image = user.image ?? null;
        token.role = (user as { role?: string }).role ?? "USER";
      }
      // When the client calls useSession().update(), re-sync from the DB
      // so username + picture changes are reflected in the session/JWT.
      if (trigger === "update" && token.id) {
        const fresh = await db.tlpUser.findUnique({
          where: { id: token.id as string },
          select: { username: true, image: true, role: true },
        });
        if (fresh) {
          token.username = fresh.username;
          token.image = fresh.image;
          token.role = fresh.role;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = token.id as string;
        (session.user as { username?: string }).username =
          (token.username as string) ?? "";
        (session.user as { role?: string }).role =
          (token.role as string) ?? "USER";
        session.user.image = (token.image as string | null) ?? undefined;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};