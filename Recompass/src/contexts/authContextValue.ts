import { createContext } from "react";
import type { User } from "firebase/auth";
import type { UserProfile } from "@/types/nutrition";

export interface AuthContextType {
  currentUser: User | null;
  userProfile: UserProfile | null;
  loading: boolean;
  isDemo: boolean;
  profileLoadError: boolean;
  refreshProfile: () => Promise<void>;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
}

export const AuthContext = createContext<AuthContextType>({
  currentUser: null,
  userProfile: null,
  loading: true,
  isDemo: false,
  profileLoadError: false,
  refreshProfile: async () => {},
  enterDemoMode: () => {},
  exitDemoMode: () => {},
});
