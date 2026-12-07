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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chat history"
      className="fixed inset-0 lg:left-64 z-50 flex justify-center bg-black/80 backdrop-blur-sm p-4 md:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl h-full flex flex-col bg-[#0a0a0a] rounded-3xl border border-white/10 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-6 border-b border-white/5 bg-white/5">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <History className="w-5 h-5 text-emerald-400" /> Chat History
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close chat history"
            className="w-8 h-8 flex items-center justify-center rounded-full glass hover:bg-white/20 text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 flex-1 overflow-y-auto">
          <button
            type="button"
            onClick={onStartNewChat}
            className="w-full glass bg-emerald-500/10 border-emerald-500/20 py-4 rounded-xl flex items-center justify-center gap-2 mb-6 font-bold text-emerald-400 hover:bg-emerald-500/20 transition-colors shadow-lg"
          >
            <Plus className="w-5 h-5" /> Start New Chat
          </button>

          <div className="space-y-2">
            {sessions.length === 0 && (
              <p className="text-white/40 text-center mt-10">No previous chats found.</p>
            )}
            {sessions.map(s => (
              <div
                key={s.id}
                className={`w-full text-left p-4 rounded-xl transition-all flex items-center justify-between group ${
                  s.id === currentSessionId
                    ? "bg-white/10 border border-white/20 shadow-md"
                    : "hover:bg-white/5 border border-transparent"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSwitchSession(s.id)}
                  className="flex-1 min-w-0 flex items-center gap-3"
                >
                  <MessageSquare
                    className={`w-5 h-5 shrink-0 ${
                      s.id === currentSessionId ? "text-white" : "text-white/40"
                    }`}
                  />
                  <div className="flex-1 min-w-0 text-left">
                    <p
                      className={`truncate font-semibold ${
                        s.id === currentSessionId ? "text-white" : "text-white/70"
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
                  className="shrink-0 w-8 h-8 rounded-lg bg-black/40 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-500/20 hover:text-red-400 text-white/50 border border-white/10 ml-2"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
