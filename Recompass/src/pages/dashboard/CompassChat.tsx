import { useCallback, useEffect, useRef, useState } from "react";
import { Compass, History } from "lucide-react";
import { ChatComposer } from "@/components/compass/ChatComposer";
import { ChatHistoryDrawer } from "@/components/compass/ChatHistoryDrawer";
import { ChatMessageList } from "@/components/compass/ChatMessageList";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useAuth } from "@/hooks/useAuth";
import { getLocalDateStr } from "@/lib/dateUtils";
import {
  appendChatMessage,
  buildCompassContextPrompt,
  createOrTouchChatSession,
  deleteChatSessionById,
  loadChatSessions,
  loadSessionMessages,
  sendCompassChat,
} from "@/services/chatService";
import type { ChatMessage, ChatSession } from "@/types/chat";

function compressImageFile(file: File, maxWidth = 768): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let quality = 0.72;
        let out = canvas.toDataURL("image/jpeg", quality);
        while (out.length > 650_000 && quality > 0.35) {
          quality -= 0.12;
          out = canvas.toDataURL("image/jpeg", quality);
        }
        resolve(out);
      } else {
        const reader = new FileReader();
        reader.onload = ev => resolve((ev.target?.result as string) || "");
        reader.onerror = reject;
        reader.readAsDataURL(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Failed to load image"));
    };
    img.src = objectUrl;
  });
}

const DEFAULT_SUGGESTIONS = [
  "Am I hitting my protein goal today?",
  "What's the healthiest option for dinner?",
  "Can I fit a Gulab Jamun into my calories?",
];

export default function CompassChat() {
  const { currentUser, userProfile, refreshProfile } = useAuth();

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [sessionToDelete, setSessionToDelete] = useState<ChatSession | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [contextStr, setContextStr] = useState("");
  const [isInitializing, setIsInitializing] = useState(true);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>("");
  const endRef = useRef<HTMLDivElement>(null);
  const skipNextSessionLoadRef = useRef<string | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    if (!currentUser) return;
    loadChatSessions(currentUser.uid)
      .then(loaded => {
        setSessions(loaded);
        if (loaded.length > 0) {
          setCurrentSessionId(loaded[0].id);
        } else {
          setIsInitializing(false);
        }
      })
      .catch(e => {
        console.error("Error loading sessions:", e);
        setIsInitializing(false);
      });
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser || !currentSessionId) {
      Promise.resolve().then(() => {
        setIsInitializing(false);
      });
      return;
    }

    if (skipNextSessionLoadRef.current === currentSessionId) {
      skipNextSessionLoadRef.current = null;
      return;
    }

    let isMounted = true;
    Promise.resolve().then(() => {
      if (!isMounted) return;
      setIsInitializing(true);
      loadSessionMessages(currentUser.uid, currentSessionId)
        .then(loaded => {
          if (isMounted) setMessages(loaded);
        })
        .catch(e => console.error("Error loading messages:", e))
        .finally(() => {
          if (isMounted) setIsInitializing(false);
        });
    });

    return () => { isMounted = false; };
  }, [currentUser, currentSessionId]);

  const loadContextData = useCallback(async () => {
    if (!currentUser) return;
    try {
      const today = getLocalDateStr();
      const dayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
      const prompt = await buildCompassContextPrompt(currentUser.uid, today, dayName, userProfile);
      setContextStr(prompt);
    } catch (err) {
      console.error("Failed loading Compass context:", err);
    }
  }, [currentUser, userProfile]);

  useEffect(() => {
    Promise.resolve().then(() => {
      void loadContextData();
    });
  }, [loadContextData]);

  const handleImagePick = async (file: File) => {
    try {
      const compressed = await compressImageFile(file, 768);
      const mimeMatch = compressed.match(/^data:([^;]+);base64,/i);
      setMimeType(mimeMatch?.[1] || file.type || "image/jpeg");
      setSelectedImage(compressed);
    } catch (err) {
      console.error("Image compression failed:", err);
    }
  };

  const handleDeleteSession = async (id: string | null) => {
    if (!id || !currentUser) return;
    try {
      await deleteChatSessionById(currentUser.uid, id);
      setSessions(prev => prev.filter(s => s.id !== id));
      setSessionToDelete(null);
      if (currentSessionId === id) {
        setMessages([]);
        setCurrentSessionId(null);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSend = async (rawText: string) => {
    if ((!rawText.trim() && !selectedImage) || loading || !currentUser) return;

    const base64 = selectedImage
      ? selectedImage.includes(",")
        ? selectedImage.split(",")[1]
        : selectedImage
      : "";

    const userMsg: ChatMessage = {
      role: "user",
      text: rawText.trim(),
      image: selectedImage || undefined,
    };

    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setSelectedImage(null);
    setLoading(true);

    try {
      const title =
        rawText.trim().slice(0, 30) + (rawText.trim().length > 30 ? "..." : "") || "Photo Analysis";
      const existingSessionTitle = sessions.find(s => s.id === currentSessionId)?.title;
      const sessionRes = await createOrTouchChatSession(
        currentUser.uid,
        currentSessionId,
        existingSessionTitle || title
      );
      const targetSessionId = sessionRes.sessionId;
      if (sessionRes.isNew) {
        skipNextSessionLoadRef.current = targetSessionId;
        setCurrentSessionId(targetSessionId);
        setSessions(prev => [sessionRes.session, ...prev]);
      }

      await appendChatMessage(currentUser.uid, targetSessionId, {
        role: userMsg.role,
        text: userMsg.text,
        image: userMsg.image && userMsg.image.length <= 680_000 ? userMsg.image : null,
      });

      const apiHistory = messages.slice(-24).map(m => ({
        role: m.role,
        text: m.text || "Attached an image.",
      }));

      const weightVal = userProfile?.weight ? Number(userProfile.weight) : undefined;
      const result = await sendCompassChat({
        message: rawText.trim() || (base64 ? "Please analyze this attached photo." : ""),
        history: apiHistory,
        context: contextStr,
        images: base64 ? [{ base64, mimeType }] : [],
        localDate: getLocalDateStr(),
        currentWeightFallback: weightVal && Number.isFinite(weightVal) ? weightVal : undefined,
        customTargetsFallback: userProfile?.targetOverrides
          ? {
              calories: Number(userProfile.targetOverrides.calories) || undefined,
              protein: Number(userProfile.targetOverrides.protein) || undefined,
              carbs: Number(userProfile.targetOverrides.carbs) || undefined,
              fats: Number(userProfile.targetOverrides.fats) || undefined,
            }
          : undefined,
      });

      const modelMsg: ChatMessage = {
        role: "model",
        text: result.text || "Done!",
        actions: result.actions || [],
      };
      setMessages(prev => [...prev, modelMsg]);

      await appendChatMessage(currentUser.uid, targetSessionId, {
        role: modelMsg.role,
        text: modelMsg.text,
        image: null,
        actions: modelMsg.actions,
      });

      if ((result.touchedStores || []).includes("profile")) {
        await refreshProfile().catch(() => {});
      }
      if ((result.actions || []).length > 0 && !(result.touchedStores || []).includes("profile")) {
        loadContextData().catch(() => {});
      }
    } catch (err: any) {
      console.error("[CompassChat] Error:", err);
      const errText =
        err?.message && !/request failed with status/i.test(String(err.message))
          ? String(err.message)
          : "Network or server error connecting to Compass AI. Please retry.";
      setMessages(prev => [...prev, { role: "model", text: errText }]);
    } finally {
      setLoading(false);
    }
  };

  if (isInitializing) {
    return (
      <div className="flex items-center justify-center min-h-[80vh]">
        <Compass className="w-8 h-8 text-emerald-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto flex flex-col relative animate-in fade-in duration-500">
      <ChatHistoryDrawer
        open={showHistory}
        sessions={sessions}
        currentSessionId={currentSessionId}
        onClose={() => setShowHistory(false)}
        onStartNewChat={() => {
          setCurrentSessionId(null);
          setMessages([]);
          setShowHistory(false);
        }}
        onSwitchSession={id => {
          if (id === currentSessionId) return;
          setCurrentSessionId(id);
          setShowHistory(false);
        }}
        onRequestDelete={setSessionToDelete}
      />

      <header className="sticky top-14 lg:top-0 z-30 -mt-3.5 md:-mt-6 py-3 md:pt-5 md:pb-3 mb-5 bg-[#0a0b0e]/95 backdrop-blur-xl border-b border-white/[0.06] -mx-3.5 sm:-mx-4 md:-mx-6 px-3.5 sm:px-4 md:px-6 transition-all">
        <div className="max-w-3xl mx-auto flex items-center justify-between w-full">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-white text-black flex items-center justify-center shadow-sm shrink-0">
              <Compass className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl md:text-2xl font-bold tracking-tight text-white font-sans">
                Compass AI
              </h1>
              <p className="text-white/40 font-medium text-xs flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>Nutrition Intelligence</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowHistory(true)}
            aria-label="Open chat history"
            className="w-9 h-9 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-white/60 hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all shadow-sm"
            title="Chat History"
          >
            <History className="w-4 h-4" />
          </button>
        </div>
      </header>

      <ChatMessageList
        messages={messages}
        loading={loading}
        userFirstName={userProfile?.name?.split(" ")[0]}
        suggestions={DEFAULT_SUGGESTIONS}
        onSuggestionClick={s => handleSend(s)}
        endRef={endRef}
      />

      <ChatComposer
        input={input}
        loading={loading}
        selectedImage={selectedImage}
        onInputChange={setInput}
        onImageFilePicked={handleImagePick}
        onClearImage={() => setSelectedImage(null)}
        onSend={() => handleSend(input)}
      />

      <ConfirmDialog
        open={!!sessionToDelete}
        title="Delete chat session?"
        description={
          sessionToDelete
            ? `Are you sure you want to permanently delete "${sessionToDelete.title}"?`
            : ""
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        icon="warning"
        onConfirm={() => handleDeleteSession(sessionToDelete?.id || null)}
        onCancel={() => setSessionToDelete(null)}
      />
    </div>
  );
}
