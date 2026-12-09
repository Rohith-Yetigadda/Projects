import { type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Sparkles, X } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Sidebar, BottomNav, MobileHeader } from "./Navigation";

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { isDemo, exitDemoMode } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isCompassRoute = pathname.startsWith("/app/compass");

  const handleExitDemo = (target: "/" | "/signup") => {
    exitDemoMode();
    navigate(target);
  };

  return (
    <div className="flex h-[100dvh] bg-background overflow-clip">
      <Sidebar />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 h-full relative overflow-clip">
        <MobileHeader />
        {isDemo && (
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-3.5 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs shrink-0 z-30">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-emerald-200 font-medium truncate">
                <strong className="font-bold text-white">Interactive Demo Sandbox</strong>
                <span className="hidden sm:inline text-emerald-200/75">
                  {" "}
                  — Sample mess menu, pantry &amp; 7-day logs (changes stay local)
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => handleExitDemo("/signup")}
                className="px-3 py-1.5 rounded-full bg-white text-black font-bold text-[10px] uppercase tracking-wider hover:bg-white/90 transition-all"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => handleExitDemo("/")}
                aria-label="Exit demo mode"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-white/80 hover:text-white text-[10px] font-semibold transition-all"
              >
                <X className="w-3 h-3" />
                <span className="hidden sm:inline">Exit</span>
              </button>
            </div>
          </div>
        )}

        {isCompassRoute ? (
          <div className="flex-1 min-h-0 flex flex-col overflow-clip pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:pb-0">
            {children}
          </div>
        ) : (
          <div
            id="main-scroll-container"
            className="flex-1 min-h-0 overflow-y-auto overflow-x-clip overscroll-contain"
          >
            <div className="px-3.5 sm:px-4 md:px-6 pt-3.5 md:pt-6 pb-[calc(6.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8 w-full max-w-full">
              {children}
            </div>
          </div>
        )}
      </main>

      <BottomNav />
    </div>
  );
}
