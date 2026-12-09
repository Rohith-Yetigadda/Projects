import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { DEMO_PROFILE, DEMO_UID } from "@/data/demoData";
import { clearAllCachedData, getCachedData, setCachedData } from "@/lib/dataCache";
import { clearPortionAndMacroCaches } from "@/lib/portionClassifier";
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
  const [profileLoadError, setProfileLoadError] = useState(false);

  const activeUidRef = useRef<string | null>(isDemoModeActive() ? DEMO_UID : null);

  const fetchProfileForUser = useCallback(async (uid: string) => {
    const cachedProfile = getCachedData<UserProfile>(`user_profile_${uid}`, 1000 * 60 * 60 * 24);
    if (cachedProfile && activeUidRef.current === uid) {
      setUserProfile(cachedProfile);
    }
    try {
      const profile = await getUserProfile(uid);
      if (activeUidRef.current !== uid) return;
      if (profile) {
        setCachedData(`user_profile_${uid}`, profile);
      }
      setUserProfile(profile);
      setProfileLoadError(false);
    } catch (e) {
      console.error("Failed to fetch profile:", e);
      if (activeUidRef.current !== uid) return;
      if (cachedProfile) {
        setUserProfile(cachedProfile);
        setProfileLoadError(false);
      } else {
        setProfileLoadError(true);
      }
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (isDemoModeActive()) {
      setUserProfile(structuredClone(getDemoState().profile));
      setProfileLoadError(false);
      return;
    }
    if (currentUser) {
      await fetchProfileForUser(currentUser.uid);
    }
  }, [currentUser, fetchProfileForUser]);

  const enterDemoMode = useCallback(() => {
    clearAllCachedData();
    clearPortionAndMacroCaches();
    activateDemoStore();
    activeUidRef.current = DEMO_UID;
    setIsDemo(true);
    setProfileLoadError(false);
    setCurrentUser(DEMO_FIREBASE_USER_SHIM);
    setUserProfile(structuredClone(getDemoState().profile));
    setLoading(false);
  }, []);

  const exitDemoMode = useCallback(() => {
    deactivateDemoStore();
    clearAllCachedData();
    clearPortionAndMacroCaches();
    activeUidRef.current = null;
    setIsDemo(false);
    setProfileLoadError(false);
    setCurrentUser(null);
    setUserProfile(null);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async user => {
      const prevUid = activeUidRef.current;
      const nextUid = user ? user.uid : isDemoModeActive() ? DEMO_UID : null;

      if (prevUid && prevUid !== nextUid) {
        clearAllCachedData();
        clearPortionAndMacroCaches();
      }
      activeUidRef.current = nextUid;

      if (user) {
        deactivateDemoStore();
        setIsDemo(false);
        setProfileLoadError(false);
        setCurrentUser(user);
        await fetchProfileForUser(user.uid);
      } else if (isDemoModeActive()) {
        setIsDemo(true);
        setProfileLoadError(false);
        setCurrentUser(DEMO_FIREBASE_USER_SHIM);
        setUserProfile(structuredClone(getDemoState().profile));
      } else {
        setIsDemo(false);
        setProfileLoadError(false);
        setCurrentUser(null);
        setUserProfile(null);
        clearAllCachedData();
        clearPortionAndMacroCaches();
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
        profileLoadError,
        refreshProfile,
        enterDemoMode,
        exitDemoMode,
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
}
