import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  createUserWithEmailAndPassword,
  User,
} from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: Array<{
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }>;
  };
}

export const firebaseApp = initializeApp(firebaseConfig);

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    firebaseApp,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
      ignoreUndefinedProperties: true,
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreInstance;
export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  return errInfo;
}

export async function testFirestoreConnection(): Promise<{ ok: boolean; offline?: boolean; error?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const offline = message.toLowerCase().includes('offline') || (typeof navigator !== 'undefined' && !navigator.onLine);
    return { ok: false, offline, error: message };
  }
}

export interface EnsureAuthResult {
  ok: boolean;
  uid?: string;
  isAnonymous?: boolean;
  anonymousDisabled?: boolean;
  offline?: boolean;
  timeout?: boolean;
  code?: string;
  message?: string;
}

const FIREBASE_AUTH_TIMEOUT_MS = 10_000;

function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error('FIREBASE_TIMEOUT'));
    }, ms);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function ensureAnonymousFirebaseAuth(): Promise<EnsureAuthResult> {
  if (auth.currentUser) {
    return {
      ok: true,
      uid: auth.currentUser.uid,
      isAnonymous: auth.currentUser.isAnonymous,
    };
  }
  try {
    const cred = await raceTimeout(signInAnonymously(auth), FIREBASE_AUTH_TIMEOUT_MS);
    return {
      ok: true,
      uid: cred.user.uid,
      isAnonymous: cred.user.isAnonymous,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'FIREBASE_TIMEOUT') {
      return {
        ok: false,
        timeout: true,
        code: 'auth/timeout',
        message: 'O servidor demorou a responder. Verifique a internet e tente de novo.',
      };
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    const anonymousDisabled =
      code === 'auth/operation-not-allowed' ||
      code === 'auth/admin-restricted-operation' ||
      msg.includes('operation-not-allowed') ||
      msg.includes('admin-restricted-operation');
    const offline =
      code === 'auth/network-request-failed' ||
      msg.toLowerCase().includes('network') ||
      (typeof navigator !== 'undefined' && !navigator.onLine);
    return {
      ok: false,
      anonymousDisabled,
      offline,
      code,
      message: anonymousDisabled
        ? 'Login anônimo desativado no Firebase Console. Ative em Authentication > Método de login > Anônimo.'
        : offline
        ? 'Sem conexão com a internet para autenticar no Firebase.'
        : `Falha no login anônimo (${code || msg}).`,
    };
  }
}

export function getDiagnosticFirebaseInstances(): {
  diagApp: FirebaseApp;
  diagAuth: ReturnType<typeof getAuth>;
  diagDb: Firestore;
} {
  const existing = getApps().find((a) => a.name === 'diag-anon-probe');
  const diagApp = existing ?? initializeApp(firebaseConfig, 'diag-anon-probe');
  const diagAuth = getAuth(diagApp);
  const diagDb = getFirestore(diagApp, firebaseConfig.firestoreDatabaseId);
  return { diagApp, diagAuth, diagDb };
}

const REDIRECT_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/operation-not-supported-in-this-environment',
]);

export async function loginDirecaoGoogle(): Promise<User | null> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (REDIRECT_FALLBACK_CODES.has(code)) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function handleDirecaoRedirectResult(): Promise<{
  user: User | null;
  error?: string;
}> {
  try {
    const cred = await getRedirectResult(auth);
    return { user: cred?.user ?? null };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { user: null, error: msg };
  }
}

export async function loginDirecaoEmail(email: string, senha: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), senha);
  return cred.user;
}

export async function cadastrarDirecaoEmail(email: string, senha: string): Promise<User> {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), senha);
  try {
    await sendEmailVerification(cred.user);
  } catch {
    // Email verification best-effort
  }
  return cred.user;
}

export async function enviarRedefinicaoSenha(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

export const FIREBASE_CONSOLE_GUIDE = {
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  configFilePath: 'firebase-applet-config.json',
};
