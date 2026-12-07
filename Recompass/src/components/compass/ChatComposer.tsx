import { useRef, type ChangeEvent } from "react";
import { ImagePlus, Send, X } from "lucide-react";

interface ChatComposerProps {
  input: string;
  loading: boolean;
  selectedImage: string | null;
  onInputChange: (val: string) => void;
  onImageFilePicked: (file: File) => void;
  onClearImage: () => void;
  onSend: () => void;
}

export function ChatComposer({
  input,
  loading,
  selectedImage,
  onInputChange,
  onImageFilePicked,
  onClearImage,
  onSend,
}: ChatComposerProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onImageFilePicked(file);
  };

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:bottom-6 left-0 lg:left-64 right-0 px-4 lg:px-6 z-40 pointer-events-none">
      <div className="max-w-3xl mx-auto pointer-events-auto relative">
        {selectedImage && (
          <div className="absolute -top-24 left-4 p-2 rounded-2xl bg-[#121418] border border-white/20 shadow-2xl animate-in fade-in zoom-in-95 duration-200 group">
            <img src={selectedImage} alt="Preview" className="w-16 h-16 object-cover rounded-xl" />
            <button
              type="button"
              onClick={onClearImage}
              aria-label="Remove attached image"
              className="absolute -top-2 -right-2 bg-rose-500 text-white p-1 rounded-full shadow-lg opacity-95 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="rounded-full p-2 flex items-center gap-2 shadow-2xl border border-white/[0.08] bg-[#121418]/90 backdrop-blur-2xl">
          <input type="file" accept="image/*" ref={fileRef} onChange={handleChange} className="hidden" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Attach food photo"
            className="w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white/50 hover:text-white hover:bg-white/[0.06] transition-colors ml-1"
          >
            <ImagePlus className="w-4 h-4" />
          </button>

          <textarea
            value={input}
            aria-label="Message Compass AI"
            onChange={e => onInputChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder="Ask anything or upload a meal..."
            className="flex-1 bg-transparent border-0 resize-none max-h-32 min-h-[38px] py-2 px-1 text-white placeholder-white/35 focus:outline-none focus:ring-0 text-xs font-sans"
            rows={1}
          />
          <button
            type="button"
            onClick={onSend}
            aria-label="Send message"
            disabled={(!input.trim() && !selectedImage) || loading}
            className="w-9 h-9 shrink-0 bg-white rounded-full flex items-center justify-center text-black disabled:opacity-40 disabled:bg-white/20 disabled:text-white transition-all mr-1 shadow-sm"
          >
            <Send className="w-4 h-4 ml-0.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
