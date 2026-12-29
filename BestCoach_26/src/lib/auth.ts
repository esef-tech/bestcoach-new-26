import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { getFirebaseServerConfig } from "@/lib/firebase-server-config";

type FirebaseAccount = {
  localId: string;
  email?: string;
  displayName?: string;
  photoUrl?: string;
  disabled?: boolean;
};

async function verifyFirebaseToken(idToken: string): Promise<FirebaseAccount | null> {
  const apiKey = getFirebaseServerConfig().apiKey;
  if (!apiKey) return null;

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      cache: "no-store",
    }
  );
  if (!response.ok) return null;

  const data = (await response.json()) as { users?: FirebaseAccount[] };
  return data.users?.[0] ?? null;
}

function usernameFromAccount(account: FirebaseAccount) {
  const fallback = account.email?.split("@")[0] || "Bestcoach User";
  return (account.displayName || fallback).trim().slice(0, 40) || "Bestcoach User";
}

function sessionImage(image: unknown): string | null {
  if (typeof image !== "string" || image.startsWith("data:image/")) return null;
  return image.length <= 2048 ? image : null;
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
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;

        const user = await db.user.findUnique({ where: { email } });
        if (!user || !user.passwordHash) return null;

        const ok = await bcrypt.compare(password, user.passwordHash);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.username,
          image: user.image ?? undefined,
        };
      },
    }),
    CredentialsProvider({
      id: "firebase",
      name: "Firebase",
      credentials: {
        idToken: { label: "Firebase ID token", type: "text" },
      },
      async authorize(credentials) {
        const idToken = credentials?.idToken;
        if (!idToken) return null;

        const account = await verifyFirebaseToken(idToken);
        const email = account?.email?.trim().toLowerCase();
        if (!account?.localId || !email) return null;

        const existing = await db.user.findUnique({ where: { email } });
        const user = existing ?? (await db.user.create({
          data: {
            email,
            username: usernameFromAccount(account),
            passwordHash: await bcrypt.hash(randomUUID(), 10),
            image: account.photoUrl ?? null,
          },
        }));

        if (existing && account.photoUrl && !existing.image) {
          await db.user.update({
            where: { id: existing.id },
            data: { image: account.photoUrl },
          });
        }

        return {
          id: user.id,
          email: user.email,
          name: user.username,
          image: user.image ?? account.photoUrl ?? undefined,
        };
      },
    }),
    CredentialsProvider({
      id: "tlp-email",
      name: "TLP Email Verification",
      credentials: {
        tlpLoginToken: { label: "One-time TLP login token", type: "text" },
      },
      async authorize(credentials) {
        const presentedToken = credentials?.tlpLoginToken;
        const separator = presentedToken?.indexOf(".") ?? -1;
        if (
          !presentedToken ||
          separator <= 0 ||
          separator === presentedToken.length - 1
        ) {
          return null;
        }

        const userId = presentedToken.slice(0, separator);
        const secret = presentedToken.slice(separator + 1);
        const user = await db.tlpSignUpUser.findUnique({
          where: { id: userId },
        });
        const now = new Date();
        if (
          !user ||
          user.role !== "TLP_MEMBER" ||
          !user.emailVerified ||
          !user.loginToken ||
          !user.loginTokenExpires ||
          user.loginTokenExpires <= now
        ) {
          return null;
        }

        const matches = await bcrypt.compare(secret, user.loginToken);
        if (!matches) return null;

        const consumed = await db.tlpSignUpUser.updateMany({
          where: {
            id: user.id,
            emailVerified: true,
            loginToken: user.loginToken,
            loginTokenExpires: { gt: now },
          },
          data: { loginToken: null, loginTokenExpires: null },
        });
        if (consumed.count !== 1) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.username,
          image: user.image ?? undefined,
          role: user.role,
        };
      },
    }),
    CredentialsProvider({
      id: "tlp",
      name: "TLP Google",
      credentials: {
        firebaseIdToken: { label: "Firebase ID token", type: "text" },
      },
      async authorize(credentials) {
        const idToken = credentials?.firebaseIdToken;
        if (!idToken) return null;

        const account = await verifyFirebaseToken(idToken);
        const email = account?.email?.trim().toLowerCase();
        if (!account?.localId || !email || account.disabled) return null;

        const username =
          (account.displayName || email.split("@")[0]).trim() || "TLP Member";
        const image = account.photoUrl ?? null;
        const user = await db.tlpUser.upsert({
          where: { email },
          update: { username, image, role: "TLP_MEMBER" },
          create: {
            email,
            username,
            passwordHash: "",
            image,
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
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      // Initial sign-in: populate from the user object returned by authorize()
      if (user) {
        token.id = user.id;
        token.username = user.name ?? "";
        token.image = sessionImage(user.image);
        token.role = user.role ?? "USER";
      }
      // When the client calls useSession().update(), re-sync from the DB
      // so username + picture changes are reflected in the session/JWT.
      if (trigger === "update" && token.id) {
        const fresh = await db.user.findUnique({
          where: { id: token.id as string },
          select: { username: true, image: true },
        });
        if (fresh) {
          token.username = fresh.username;
          token.image = sessionImage(fresh.image);
        }
      }
      token.image = sessionImage(token.image);
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = token.id as string;
        (session.user as { username?: string }).username =
          (token.username as string) ?? "";
        session.user.image = sessionImage(token.image);
        session.user.role = token.role ?? "USER";
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};