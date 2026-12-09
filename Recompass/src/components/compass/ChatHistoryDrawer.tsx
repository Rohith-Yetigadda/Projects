import { createPortal } from "react-dom";
import { History, MessageSquare, Plus, Trash2, X } from "lucide-react";
import { useEscapeClose } from "@/hooks/useEscapeClose";
import type { ChatSession } from "@/types/chat";

interface ChatHistoryDrawerProps {
  open: boolean;
  sessions: ChatSession[];
  currentSessionId: string | null;
  onClose: () => void;
  onStartNewChat: () => void;
  onSwitchSession: (sessionId: string) => void;
  onRequestDelete: (session: ChatSession) => void;
}

export function ChatHistoryDrawer({
  open,
  sessions,
  currentSessionId,
  onClose,
  onStartNewChat,
  onSwitchSession,
  onRequestDelete,
}: ChatHistoryDrawerProps) {
  useEscapeClose(open, onClose);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chat history"
      className="fixed inset-0 lg:left-64 z-[120] flex justify-center bg-black/80 backdrop-blur-sm p-3.5 sm:p-4 md:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl h-full flex flex-col bg-[#121418] rounded-3xl border border-white/[0.08] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-5 sm:p-6 border-b border-white/[0.06] bg-white/[0.02]">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
            <History className="w-5 h-5 text-emerald-400" /> Chat History
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat history"
            className="w-10 h-10 flex items-center justify-center rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <button
            type="button"
            onClick={onStartNewChat}
            className="w-full bg-emerald-500/10 border border-emerald-500/25 py-3.5 rounded-2xl flex items-center justify-center gap-2 mb-5 font-bold text-emerald-400 hover:bg-emerald-500/20 transition-colors shadow-lg"
          >
            <Plus className="w-5 h-5" /> Start New Chat
          </button>

          <div className="space-y-2">
            {sessions.length === 0 && (
              <p className="text-white/40 text-center mt-10 text-sm">No previous chats found.</p>
            )}
            {sessions.map(s => (
              <div
                key={s.id}
                className={`w-full text-left p-3.5 sm:p-4 rounded-2xl transition-all flex items-center justify-between group ${
                  s.id === currentSessionId
                    ? "bg-white/[0.08] border border-white/20 shadow-md"
                    : "hover:bg-white/[0.04] border border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSwitchSession(s.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 py-1"
                >
                  <MessageSquare
                    className={`w-5 h-5 shrink-0 ${
                      s.id === currentSessionId ? "text-white" : "text-white/40"
                    }`}
                  />
                  <div className="flex-1 min-w-0 text-left">
                    <p
                      className={`truncate font-semibold text-sm ${
                        s.id === currentSessionId ? "text-white" : "text-white/75"
                      }`}
                    >
                      {s.title}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete chat ${s.title}`}
                  onClick={e => {
                    e.stopPropagation();
                    onRequestDelete(s);
                  }}
                  className="shrink-0 w-10 h-10 rounded-xl bg-black/40 flex items-center justify-center opacity-90 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity hover:bg-rose-500/20 hover:text-rose-400 text-white/60 border border-white/10 ml-2"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
