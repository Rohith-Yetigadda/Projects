import { useEffect, useRef, type ChangeEvent } from "react";
import { ImagePlus, Send, X } from "lucide-react";

interface ChatComposerProps {
  input: string;
  loading: boolean;
  selectedImage: string | null;
  imageError?: string | null;
  onInputChange: (val: string) => void;
  onImageFilePicked: (file: File) => void;
  onClearImage: () => void;
  onSend: () => void;
}

export function ChatComposer({
  input,
  loading,
  selectedImage,
  imageError,
  onInputChange,
  onImageFilePicked,
  onClearImage,
  onSend,
}: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [input]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onImageFilePicked(file);
  };

  return (
    <div className="shrink-0 w-full px-3.5 sm:px-4 md:px-6 pt-2 pb-3 lg:pb-5 bg-gradient-to-t from-[#0a0b0e] via-[#0a0b0e]/95 to-transparent z-20">
      <div className="max-w-3xl mx-auto relative">
        {imageError && (
          <p className="mb-2 px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-[11px] text-rose-300 font-medium">
            {imageError}
          </p>
        )}

        {selectedImage && (
          <div className="mb-2.5 inline-block p-2 rounded-2xl bg-[#121418] border border-white/20 shadow-2xl animate-in fade-in zoom-in-95 duration-200 relative">
            <img src={selectedImage} alt="Preview" className="w-16 h-16 object-cover rounded-xl" />
            <button
              type="button"
              onClick={onClearImage}
              aria-label="Remove attached image"
              className="absolute -top-2 -right-2 bg-rose-500 text-white p-1.5 rounded-full shadow-lg hover:bg-rose-400 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="rounded-3xl p-2 flex items-end gap-2 shadow-2xl border border-white/[0.08] bg-[#121418]/95 backdrop-blur-2xl">
          <input type="file" accept="image/*" ref={fileRef} onChange={handleChange} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach food photo"
            className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.06] transition-colors ml-0.5"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <textarea
            ref={textareaRef}
            value={input}
            aria-label="Message Compass AI"
            onChange={e => onInputChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="Ask anything or upload a meal..."
            className="flex-1 bg-transparent border-0 resize-none max-h-32 min-h-[38px] py-2 px-1 text-white placeholder-white/35 focus:outline-none focus:ring-0 text-sm sm:text-xs font-sans"
            rows={1}
          />
          <button
            type="button"
            onClick={onSend}
            aria-label="Send message"
            disabled={(!input.trim() && !selectedImage) || loading}
            className="w-10 h-10 shrink-0 bg-white rounded-full flex items-center justify-center text-black disabled:opacity-40 disabled:bg-white/20 disabled:text-white transition-all mr-0.5 shadow-sm"
          >
            <Send className="w-4 h-4 ml-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
