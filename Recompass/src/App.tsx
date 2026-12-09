import { Suspense, lazy, type ReactElement } from "react";
import { BrowserRouter as Router, Navigate, Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AppShell } from "./components/layout/AppShell";
import { AuthProvider } from "./contexts/AuthContext";
import { useAuth } from "./hooks/useAuth";

const Landing = lazy(() => import("./pages/marketing/Landing"));
const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const Onboarding = lazy(() => import("./pages/onboarding/Onboarding"));
const Home = lazy(() => import("./pages/dashboard/Home"));
const MenuUpload = lazy(() => import("./pages/dashboard/MenuUpload"));
const ThisWeek = lazy(() => import("./pages/dashboard/ThisWeek"));
const DailyLog = lazy(() => import("./pages/dashboard/DailyLog"));
const Profile = lazy(() => import("./pages/dashboard/Profile"));
const CompassChat = lazy(() => import("./pages/dashboard/CompassChat"));
const Progress = lazy(() => import("./pages/dashboard/Progress"));
const Groceries = lazy(() => import("./pages/dashboard/Groceries"));
const Pantry = lazy(() => import("./pages/dashboard/Pantry"));
const Cook = lazy(() => import("./pages/dashboard/Cook"));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0b0e] text-white">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
        <p className="text-[10px] font-bold tracking-widest uppercase text-white/40">
          Loading Recompass
        </p>
      </div>
    </div>
  );
}

import { signOutFirebaseUser } from "./services/authService";

function ProfileErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0b0e] text-white p-6">
      <div className="max-w-sm w-full rounded-3xl bg-[#121418] border border-white/[0.08] p-6 text-center space-y-4">
        <h2 className="text-lg font-bold text-white">Connection Interrupted</h2>
        <p className="text-xs text-white/55 leading-relaxed">
          We couldn&apos;t load your profile right now. Check your internet connection and retry.
        </p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="w-full h-10 rounded-xl bg-white text-black font-bold text-xs hover:bg-white/90 transition-colors"
          >
            Retry Connection
          </button>
          <button
            type="button"
            onClick={() => signOutFirebaseUser().catch(() => {})}
            className="w-full h-10 rounded-xl bg-white/[0.05] text-white/70 hover:text-white text-xs font-semibold transition-colors"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

function GuestRoute({ children, allowDemo }: { children: ReactElement; allowDemo?: boolean }) {
  const { currentUser, userProfile, loading, isDemo, profileLoadError, refreshProfile } = useAuth();
  if (loading) return <PageLoader />;
  if (currentUser) {
    if (isDemo && allowDemo) return children;
    if (profileLoadError && !userProfile) return <ProfileErrorScreen onRetry={refreshProfile} />;
    if (!userProfile?.onboardingComplete) {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to="/app" replace />;
  }
  return children;
}

function ProtectedRoute({ children }: { children: ReactElement }) {
  const { currentUser, loading, profileLoadError, userProfile, refreshProfile } = useAuth();
  if (loading) return <PageLoader />;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (profileLoadError && !userProfile) return <ProfileErrorScreen onRetry={refreshProfile} />;
  return children;
}

function InShellLoader() {
  return (
    <div className="flex-1 flex items-center justify-center min-h-[60vh] text-white">
      <div className="w-8 h-8 rounded-full border-2 border-white/20 border-t-white animate-spin" />
    </div>
  );
}

function AppRoute({ children }: { children: ReactElement }) {
  const { currentUser, userProfile, loading, profileLoadError, refreshProfile } = useAuth();
  if (loading) return <PageLoader />;
  if (!currentUser) return <Navigate to="/login" replace />;
  if (profileLoadError && !userProfile) return <ProfileErrorScreen onRetry={refreshProfile} />;
  if (!userProfile?.onboardingComplete) return <Navigate to="/onboarding" replace />;
  return (
    <AppShell>
      <Suspense fallback={<InShellLoader />}>{children}</Suspense>
    </AppShell>
  );
}

function FallbackRoute() {
  const { currentUser, userProfile, loading, profileLoadError } = useAuth();
  if (loading) return null;
  if (currentUser) {
    if (profileLoadError && !userProfile) return <Navigate to="/app" replace />;
    if (!userProfile?.onboardingComplete) return <Navigate to="/onboarding" replace />;
    return <Navigate to="/app" replace />;
  }
  return <Navigate to="/" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <ErrorBoundary>
        <Router>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<GuestRoute><Landing /></GuestRoute>} />
              <Route path="/login" element={<GuestRoute allowDemo><Login /></GuestRoute>} />
              <Route path="/signup" element={<GuestRoute allowDemo><Signup /></GuestRoute>} />

              <Route
                path="/onboarding"
                element={
                  <ProtectedRoute>
                    <Onboarding />
                  </ProtectedRoute>
                }
              />

              <Route path="/app" element={<AppRoute><Home /></AppRoute>} />
              <Route path="/app/menu-upload" element={<AppRoute><MenuUpload /></AppRoute>} />
              <Route path="/app/week" element={<AppRoute><ThisWeek /></AppRoute>} />
              <Route path="/app/this-week" element={<Navigate to="/app/week" replace />} />
              <Route path="/app/log" element={<AppRoute><DailyLog /></AppRoute>} />
              <Route path="/app/profile" element={<AppRoute><Profile /></AppRoute>} />
              <Route path="/app/compass" element={<AppRoute><CompassChat /></AppRoute>} />
              <Route path="/app/groceries" element={<AppRoute><Groceries /></AppRoute>} />
              <Route path="/app/pantry" element={<AppRoute><Pantry /></AppRoute>} />
              <Route path="/app/cook" element={<AppRoute><Cook /></AppRoute>} />
              <Route path="/app/progress" element={<AppRoute><Progress /></AppRoute>} />

              <Route path="*" element={<FallbackRoute />} />
            </Routes>
          </Suspense>
        </Router>
      </ErrorBoundary>
    </AuthProvider>
  );
}
