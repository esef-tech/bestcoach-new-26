import {
  getApp,
  getApps,
  initializeApp,
  type FirebaseOptions,
} from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";
import { firebaseConfig } from "@/lib/firebase-config";

export const firebaseAuthConfigured = [
  firebaseConfig.apiKey,
  firebaseConfig.authDomain,
  firebaseConfig.projectId,
].every(Boolean);

export const firebaseConfigured = [
  firebaseConfig.apiKey,
  firebaseConfig.authDomain,
  firebaseConfig.projectId,
  firebaseConfig.storageBucket,
  firebaseConfig.messagingSenderId,
  firebaseConfig.appId,
].every(Boolean);
const isBrowser = typeof window !== "undefined";
const RUNTIME_AUTH_APP_NAME = "bestcoach-runtime-auth";
const app = firebaseAuthConfigured
  ? getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const auth: Auth = isBrowser && app && firebaseAuthConfigured
  ? getAuth(app)
  : (null as unknown as Auth);
export const db: Firestore = isBrowser && app && firebaseConfigured
  ? getFirestore(app)
  : (null as unknown as Firestore);
export const storage: FirebaseStorage | null = isBrowser && app && firebaseConfigured
  ? getStorage(app)
  : null;

let runtimeAuthPromise: Promise<Auth | null> | null = null;

function isFirebaseAuthConfig(value: unknown): value is FirebaseOptions {
  if (typeof value !== "object" || value === null) return false;
  const config = value as Record<string, unknown>;
  return (
    typeof config.apiKey === "string" &&
    typeof config.authDomain === "string" &&
    typeof config.projectId === "string"
  );
}

async function loadRuntimeFirebaseAuth(): Promise<Auth | null> {
  if (!isBrowser) return null;

  const response = await fetch("/api/firebase-config", { cache: "no-store" });
  if (response.status === 503) return null;
  if (!response.ok) {
    throw new Error(`Firebase config request failed (${response.status}).`);
  }

  const config: unknown = await response.json();
  if (!isFirebaseAuthConfig(config)) return null;

  const runtimeApp =
    getApps().find((firebaseApp) => firebaseApp.name === RUNTIME_AUTH_APP_NAME) ??
    initializeApp(config, RUNTIME_AUTH_APP_NAME);

  return getAuth(runtimeApp);
}

export function getFirebaseAuth(): Promise<Auth | null> {
  if (!runtimeAuthPromise) {
    runtimeAuthPromise = loadRuntimeFirebaseAuth().catch((error: unknown) => {
      runtimeAuthPromise = null;
      throw error;
    });
  }

  return runtimeAuthPromise;
}