import { type RefObject } from "react";
import { Compass, User as UserIcon } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "@/types/chat";
import { AgentActionCard } from "./AgentActionCard";

interface ChatMessageListProps {
  messages: ChatMessage[];
  loading: boolean;
  userFirstName?: string;
  suggestions: string[];
  onSuggestionClick: (text: string) => void;
  endRef: RefObject<HTMLDivElement | null>;
}

export function ChatMessageList({
  messages,
  loading,
  userFirstName,
  suggestions,
  onSuggestionClick,
  endRef,
}: ChatMessageListProps) {
  return (
    <div className="flex-1 space-y-6">
      {messages.length === 0 && (
        <div className="rounded-3xl bg-[#121418] border border-white/[0.06] p-6 md:p-8 space-y-6">
          <h2 className="text-lg md:text-xl font-bold text-white tracking-tight leading-snug">
            Hey, {userFirstName || "there"}.
            <br />
            <span className="text-white/45 font-normal text-sm">
              Upload a plate photo or ask me anything about your nutritional targets.
            </span>
          </h2>
          <div className="flex gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-1 -mx-2 px-2 sm:mx-0 sm:px-0">
            {suggestions.map((s, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onSuggestionClick(s)}
                className="px-3.5 py-1.5 rounded-full bg-white/[0.03] border border-white/[0.08] text-xs font-semibold text-white/70 hover:bg-white/[0.08] hover:text-white transition-all text-left whitespace-nowrap shrink-0 sm:shrink sm:whitespace-normal"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      {messages.map((m, i) => (
        <div key={m.id || i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
          <div
            className={`flex max-w-[85%] md:max-w-[75%] gap-3 ${
              m.role === "user" ? "flex-row-reverse" : "flex-row"
            }`}
          >
            <div
              className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center mt-auto ${
                m.role === "user" ? "bg-white/[0.08] text-white" : "bg-white text-black shadow-sm"
              }`}
            >
              {m.role === "user" ? (
                <UserIcon className="w-4 h-4" />
              ) : (
                <Compass className="w-4 h-4 stroke-[2]" />
              )}
            </div>
            <div
              className={`min-w-0 p-4 rounded-3xl space-y-2 ${
                m.role === "user"
                  ? "bg-white/[0.08] border border-white/[0.1] text-white rounded-br-md"
                  : "bg-[#121418] border border-white/[0.06] text-white/90 rounded-bl-md shadow-sm"
              }`}
            >
              {m.image && (
                <img
                  src={m.image}
                  alt="Uploaded meal photo"
                  className="rounded-2xl max-h-48 object-cover shadow-lg border border-white/10"
                />
              )}
              {m.text && (
                <div className="text-xs md:text-sm leading-relaxed break-words font-sans">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ node: _n, ...props }) => (
                        <h1 className="text-xl font-bold mt-3 mb-1 text-white tracking-tight" {...props} />
                      ),
                      h2: ({ node: _n, ...props }) => (
                        <h2 className="text-lg font-bold mt-3 mb-1 text-white tracking-tight" {...props} />
                      ),
                      h3: ({ node: _n, ...props }) => (
                        <h3 className="text-base font-bold mt-2 mb-1 text-white tracking-tight" {...props} />
                      ),
                      h4: ({ node: _n, ...props }) => (
                        <h4 className="text-sm font-bold mt-2 mb-1 text-white" {...props} />
                      ),
                      p: ({ node: _n, ...props }) => (
                        <p className="mb-2.5 whitespace-pre-wrap last:mb-0 text-white/85" {...props} />
                      ),
                      ul: ({ node: _n, ...props }) => (
                        <ul className="list-disc pl-5 mb-3 space-y-1 text-white/80" {...props} />
                      ),
                      ol: ({ node: _n, ...props }) => (
                        <ol className="list-decimal pl-5 mb-3 space-y-1 text-white/80" {...props} />
                      ),
                      li: ({ node: _n, ...props }) => <li className="marker:text-white/40" {...props} />,
                      strong: ({ node: _n, ...props }) => (
                        <strong className="font-semibold text-white" {...props} />
                      ),
                      em: ({ node: _n, ...props }) => <em className="italic opacity-90" {...props} />,
                      hr: ({ node: _n, ...props }) => (
                        <hr className="border-white/[0.06] my-3" {...props} />
                      ),
                      a: ({ node: _n, ...props }) => (
                        <a
                          className="text-blue-400 underline font-medium"
                          target="_blank"
                          rel="noopener noreferrer"
                          {...props}
                        />
                      ),
                      table: ({ node: _n, ...props }) => (
                        <div className="overflow-x-auto my-2.5 rounded-xl border border-white/[0.08]">
                          <table className="w-full text-left border-collapse text-xs" {...props} />
                        </div>
                      ),
                      th: ({ node: _n, ...props }) => (
                        <th
                          className="bg-white/[0.04] px-3 py-1.5 font-bold text-white border-b border-white/[0.08] whitespace-nowrap"
                          {...props}
                        />
                      ),
                      td: ({ node: _n, ...props }) => (
                        <td className="px-3 py-1.5 border-b border-white/[0.04] text-white/80" {...props} />
                      ),
                      pre: ({ node: _n, ...props }) => (
                        <pre
                          className="overflow-x-auto rounded-xl bg-black/40 border border-white/[0.06] p-3 my-2 text-[11px] font-mono"
                          {...props}
                        />
                      ),
                      code: ({ node: _n, ...props }) => (
                        <code
                          className="px-1 py-0.5 rounded bg-white/[0.06] text-emerald-300 font-mono text-[11px]"
                          {...props}
                        />
                      ),
                    }}
                  >
                    {m.text}
                  </ReactMarkdown>
                </div>
              )}

              {m.actions && m.actions.length > 0 && (
                <div className="space-y-2 mt-2 pt-2 border-t border-white/[0.06]">
                  {m.actions.map(act => (
                    <AgentActionCard key={act.id} action={act} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ))}

      {!loading && messages.length > 0 && messages[messages.length - 1]?.role === "user" && (
        <div className="flex justify-start">
          <div className="max-w-[85%] md:max-w-[75%] px-4 py-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-300">
            Compass AI did not finish replying to the message above. Check your connection or Gemini API configuration and resend.
          </div>
        </div>
      )}

      {loading && (
        <div className="flex justify-start">
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full shrink-0 bg-white flex items-center justify-center mt-auto shadow-sm">
              <Compass className="w-4 h-4 text-black animate-spin" />
            </div>
            <div className="p-4 rounded-3xl bg-[#121418] border border-white/[0.06] rounded-bl-md flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-white/40 animate-pulse" />
              <div className="w-2 h-2 rounded-full bg-white/40 animate-pulse delay-75" />
              <div className="w-2 h-2 rounded-full bg-white/40 animate-pulse delay-150" />
            </div>
          </div>
        </div>
      )}
      <div ref={endRef} className="h-2 shrink-0" />
    </div>
  );
}
