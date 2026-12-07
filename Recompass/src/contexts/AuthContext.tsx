import { useCallback, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { DEMO_PROFILE, DEMO_UID } from "@/data/demoData";
import { clearAllCachedData } from "@/lib/dataCache";
import { auth } from "@/lib/firebase/config";
import { activateDemoStore, deactivateDemoStore, getDemoState, isDemoModeActive } from "@/services/demoStore";
import { getUserProfile } from "@/services/profileService";
import type { UserProfile } from "@/types/nutrition";
import { AuthContext } from "./authContextValue";

const DEMO_FIREBASE_USER_SHIM = {
  uid: DEMO_UID,
  email: DEMO_PROFILE.email,
  displayName: DEMO_PROFILE.name,
} as unknown as User;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(() =>
    isDemoModeActive() ? DEMO_FIREBASE_USER_SHIM : null
  );
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() =>
    isDemoModeActive() ? structuredClone(getDemoState().profile) : null
  );
  const [isDemo, setIsDemo] = useState<boolean>(() => isDemoModeActive());
  const [loading, setLoading] = useState(true);

  const fetchProfileForUser = useCallback(async (uid: string) => {
    try {
      const profile = await getUserProfile(uid);
      setUserProfile(profile);
    } catch (e) {
      console.error("Failed to fetch profile:", e);
      setUserProfile(null);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (isDemoModeActive()) {
      setUserProfile(structuredClone(getDemoState().profile));
      return;
    }
    if (currentUser) {
      await fetchProfileForUser(currentUser.uid);
    }
  }, [currentUser, fetchProfileForUser]);

  const enterDemoMode = useCallback(() => {
    clearAllCachedData();
    activateDemoStore();
    setIsDemo(true);
    setCurrentUser(DEMO_FIREBASE_USER_SHIM);
    setUserProfile(structuredClone(getDemoState().profile));
    setLoading(false);
  }, []);

  const exitDemoMode = useCallback(() => {
    deactivateDemoStore();
    clearAllCachedData();
    setIsDemo(false);
    setCurrentUser(null);
    setUserProfile(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (user) {
        deactivateDemoStore();
        setIsDemo(false);
        setCurrentUser(user);
        await fetchProfileForUser(user.uid);
      } else if (isDemoModeActive()) {
        setIsDemo(true);
        setCurrentUser(DEMO_FIREBASE_USER_SHIM);
        setUserProfile(structuredClone(getDemoState().profile));
      } else {
        setIsDemo(false);
        setCurrentUser(null);
        setUserProfile(null);
        clearAllCachedData();
      }
      setLoading(false);
    });

    return unsubscribe;
  }, [fetchProfileForUser]);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        isDemo,
        refreshProfile,
        enterDemoMode,
        exitDemoMode,
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
}
