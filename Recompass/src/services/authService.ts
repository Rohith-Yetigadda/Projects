import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import { auth } from "@/lib/firebase/config";
import { clearAllCachedData } from "@/lib/dataCache";
import { ensureUserProfile, getUserProfile } from "./profileService";

export async function signInWithEmail(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await getUserProfile(cred.user.uid);
  return { user: cred.user, onboardingComplete: Boolean(profile?.onboardingComplete) };
}

export async function signUpWithEmail(name: string, email: string, password: string) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (name.trim()) {
    await updateProfile(cred.user, { displayName: name.trim() });
  }
  await ensureUserProfile(cred.user.uid, {
    name: name.trim() || "Student",
    email: email.trim(),
  });
  return cred.user;
}

export async function signInWithGoogleProvider() {
  const provider = new GoogleAuthProvider();
  const res = await signInWithPopup(auth, provider);
  const { onboardingComplete } = await ensureUserProfile(res.user.uid, {
    name: res.user.displayName || "Student",
    email: res.user.email || "",
  });
  return { user: res.user, onboardingComplete };
}

export async function sendResetPasswordEmail(email: string) {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutFirebaseUser() {
  await signOut(auth);
  clearAllCachedData();
}
