import { useState, useRef } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { X, Check, Loader2, ImagePlus, ChevronRight, Plus, FileText, Sparkles, Coffee, Sun, Moon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cleanFoodName } from "@/lib/portionClassifier";
import { extractWeeklyMenuAI, saveExtractedMenu } from "@/services/menuService";
import { createClientId } from "@/lib/idUtils";

type MealPlan = {
  day: string;
  breakfast: string[];
  lunch: string[];
  dinner: string[];
};

type FileItem = {
  id: string;
  preview: string;       // data URL for preview (image) or empty for pdf
  base64: string;        // raw base64 (no prefix)
  mimeType: string;
  name: string;
  isPdf: boolean;
};

const EXT_TO_MIME: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
};

function resolveMenuFileMime(file: File): string {
  if (file.type) return file.type;
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  return EXT_TO_MIME[ext] || "";
}

const compressMenuImage = (file: File, fallbackMime: string): Promise<{ preview: string; base64: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);
        resolve({ preview: dataUrl, base64: dataUrl.split(",")[1], mimeType: "image/jpeg" });
      } else {
        const reader = new FileReader();
        reader.onload = ev => {
          const url = (ev.target?.result as string) || "";
          resolve({ preview: url, base64: url.split(",")[1] || "", mimeType: fallbackMime || "image/jpeg" });
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = ev => {
        const url = (ev.target?.result as string) || "";
        resolve({ preview: url, base64: url.split(",")[1] || "", mimeType: fallbackMime || "image/jpeg" });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
};

export default function MenuUpload() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const [files, setFiles] = useState<FileItem[]>([]);
  const [compressingCount, setCompressingCount] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractedMenu, setExtractedMenu] = useState<MealPlan[] | null>(null);
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | "all">(0);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files;
    if (!selected) return;
    setError("");

    const incoming = Array.from(selected);
    const availableSlots = Math.max(0, 8 - files.length);
    if (availableSlots === 0) {
      setError("You can attach up to 8 menu files at once.");
      e.target.value = "";
      return;
    }
    if (incoming.length > availableSlots) {
      setError("Up to 8 menu files are allowed per upload.");
    }

    incoming.slice(0, availableSlots).forEach(async file => {
      const mimeType = resolveMenuFileMime(file);
      const isPdf = mimeType === "application/pdf";
      const isImage = mimeType.startsWith("image/");
      if (!isPdf && !isImage) {
        setError("Only image files and PDFs are supported.");
        return;
      }

      if (isPdf) {
        if (file.size > 4.5 * 1024 * 1024) {
          setError(`"${file.name}" exceeds the 4.5 MB PDF limit. Try a smaller PDF or screenshots.`);
          return;
        }
        setCompressingCount(c => c + 1);
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = (ev.target?.result as string) || "";
          const base64 = dataUrl.split(",")[1] || "";
          if (!base64) {
            setError(`Could not read "${file.name}".`);
          } else {
            setFiles(prev => [...prev, {
              id: createClientId(),
              preview: "",
              base64,
              mimeType: "application/pdf",
              name: file.name,
              isPdf: true,
            }]);
          }
          setCompressingCount(c => Math.max(0, c - 1));
        };
        reader.onerror = () => {
          setError(`Failed reading "${file.name}".`);
          setCompressingCount(c => Math.max(0, c - 1));
        };
        reader.readAsDataURL(file);
      } else {
        setCompressingCount(c => c + 1);
        try {
          const compressed = await compressMenuImage(file, mimeType);
          setFiles(prev => [...prev, {
            id: createClientId(),
            preview: compressed.preview,
            base64: compressed.base64,
            mimeType: compressed.mimeType,
            name: file.name,
            isPdf: false,
          }]);
        } catch {
          setError("Could not read selected image file.");
        } finally {
          setCompressingCount(c => Math.max(0, c - 1));
        }
      }
    });

    e.target.value = "";
  };

  const removeFile = (id: string) => {
    setFiles(prev => prev.filter(f => f.id !== id));
  };

  const processMenu = async () => {
    if (files.length === 0 || compressingCount > 0 || isExtracting) return;
    setIsExtracting(true);
    setError("");

    try {
      const data = await extractWeeklyMenuAI(
        files.map(f => ({ base64: f.base64, mimeType: f.mimeType }))
      );
      if (data.menu && Array.isArray(data.menu) && data.menu.length > 0) {
        // Run cleaning rule to eliminate any "-1pc" or portion string from food titles
        const cleaned: MealPlan[] = data.menu.map((d: MealPlan) => ({
          day: d.day || "Unknown",
          breakfast: (d.breakfast || []).map(cleanFoodName).filter(Boolean),
          lunch: (d.lunch || []).map(cleanFoodName).filter(Boolean),
          dinner: (d.dinner || []).map(cleanFoodName).filter(Boolean),
        }));
        setExtractedMenu(cleaned);
        setSelectedDayIndex(0);
      } else {
        throw new Error("Could not detect any menu schedule in those files. Please try clearer photos.");
      }
    } catch (err: any) {
      const details = Array.isArray(err?.details)
        ? err.details.join("; ")
        : typeof err?.details === "string"
        ? err.details
        : "";
      setError(details || err?.message || "An error occurred while reading the menu.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleItemChange = (dayIndex: number, meal: "breakfast" | "lunch" | "dinner", itemIndex: number, value: string) => {
    setExtractedMenu(prev => {
      if (!prev) return prev;
      return prev.map((dayPlan, idx) =>
        idx === dayIndex
          ? {
              ...dayPlan,
              [meal]: dayPlan[meal].map((v, i) => (i === itemIndex ? value : v)),
            }
          : dayPlan
      );
    });
  };

  const handleAddItem = (dayIndex: number, meal: "breakfast" | "lunch" | "dinner") => {
    setExtractedMenu(prev => {
      if (!prev) return prev;
      return prev.map((dayPlan, idx) =>
        idx === dayIndex ? { ...dayPlan, [meal]: [...dayPlan[meal], ""] } : dayPlan
      );
    });
  };

  const handleRemoveItem = (dayIndex: number, meal: "breakfast" | "lunch" | "dinner", itemIndex: number) => {
    setExtractedMenu(prev => {
      if (!prev) return prev;
      return prev.map((dayPlan, idx) =>
        idx === dayIndex
          ? { ...dayPlan, [meal]: dayPlan[meal].filter((_, i) => i !== itemIndex) }
          : dayPlan
      );
    });
  };

  const confirmMenu = async () => {
    if (!currentUser || !extractedMenu) return;
    setIsExtracting(true);
    try {
      const finalized = extractedMenu.map(d => ({
        day: d.day,
        breakfast: d.breakfast.map(cleanFoodName).filter(Boolean),
        lunch: d.lunch.map(cleanFoodName).filter(Boolean),
        dinner: d.dinner.map(cleanFoodName).filter(Boolean),
      }));

      await saveExtractedMenu(currentUser.uid, new Date().toISOString(), finalized);
      navigate("/app/week");
    } catch {
      setError("Failed to save menu.");
    } finally {
      setIsExtracting(false);
    }
  };

  if (extractedMenu) {
    const visiblePlans = selectedDayIndex === "all" 
      ? extractedMenu.map((p, idx) => ({ plan: p, realIdx: idx }))
      : [{ plan: extractedMenu[selectedDayIndex] || extractedMenu[0], realIdx: typeof selectedDayIndex === "number" ? selectedDayIndex : 0 }];

    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-500 pb-6">
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-emerald-400 mb-2.5">
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>Mess Timetable</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">Review Mess Menu</h1>
            <p className="text-sm font-normal text-white/45 mt-1.5">
              Review each day before confirming your weekly timetable.
            </p>
          </div>

          {/* Header Action Button (Single primary confirm remains in bottom bar to avoid clutter) */}
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => setExtractedMenu(null)}
            className="text-white/60 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] text-xs uppercase tracking-wider font-bold rounded-full px-4 h-9 border border-white/[0.08] transition-all self-start sm:self-auto shrink-0 cursor-pointer disabled:opacity-40"
          >
            Start Over
          </button>
        </header>

        {/* Day Selector Pill Tabs to drastically reduce mobile scrolling */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {extractedMenu.map((plan, idx) => {
            const isSelected = selectedDayIndex === idx;
            const shortName = (plan.day || "Day").slice(0, 3);
            return (
              <button
                key={plan.day + idx}
                type="button"
                onClick={() => setSelectedDayIndex(idx)}
                className={`px-4 py-2 rounded-full text-xs font-bold tracking-wider uppercase transition-all shrink-0 ${
                  isSelected
                    ? "bg-white text-black shadow-md"
                    : "bg-white/[0.03] border border-white/[0.06] text-white/50 hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                {shortName}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedDayIndex("all")}
            className={`px-4 py-2 rounded-full text-xs font-bold tracking-wider uppercase transition-all shrink-0 ${
              selectedDayIndex === "all"
                ? "bg-white text-black shadow-md"
                : "bg-white/[0.03] border border-white/[0.06] text-white/50 hover:text-white hover:bg-white/[0.06]"
            }`}
          >
            All Days
          </button>
        </div>

        {/* Meal cards for the active day(s) */}
        <div className="space-y-6">
          {visiblePlans.map(({ plan, realIdx }) => (
            <div key={plan.day + realIdx} className="rounded-3xl bg-[#121418] border border-white/[0.06] p-5 sm:p-7 space-y-6">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                <h2 className="text-base font-extrabold text-white tracking-tight">{plan.day}</h2>
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                  {plan.breakfast.length + plan.lunch.length + plan.dinner.length} items
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {[
                  { key: "breakfast" as const, label: "Breakfast", icon: Coffee, color: "text-amber-400" },
                  { key: "lunch" as const, label: "Lunch", icon: Sun, color: "text-emerald-400" },
                  { key: "dinner" as const, label: "Dinner", icon: Moon, color: "text-blue-400" },
                ].map(meal => {
                  const Icon = meal.icon;
                  const items = plan[meal.key];
                  return (
                    <div key={meal.key} className="space-y-3">
                      <div className="flex items-center gap-2">
                        <Icon className={`w-3.5 h-3.5 ${meal.color}`} />
                        <h3 className="text-xs font-bold uppercase tracking-widest text-white/60">{meal.label}</h3>
                      </div>

                      <div className="space-y-2">
                        {items.map((item, itemIdx) => (
                          <div key={itemIdx} className="flex items-center gap-2 group">
                            <Input
                              value={item}
                              onChange={(e) => handleItemChange(realIdx, meal.key, itemIdx, e.target.value)}
                              className="bg-white/[0.03] border-white/[0.08] text-sm text-white font-medium h-9 rounded-xl focus:border-white/30"
                              placeholder="Food item name..."
                            />
                            <button
                              onClick={() => handleRemoveItem(realIdx, meal.key, itemIdx)}
                              className="w-8 h-8 rounded-xl flex items-center justify-center text-white/30 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                              title="Remove item"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}

                        <button
                          onClick={() => handleAddItem(realIdx, meal.key)}
                          className="w-full py-2 rounded-xl border border-dashed border-white/10 hover:border-white/25 text-white/40 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all mt-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add item
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* In-Flow Confirmation Footer (No fixed overlay leaking into desktop sidebar or mobile quick access) */}
        <div className="rounded-3xl bg-[#111317]/90 border border-white/[0.08] p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4 mt-6">
          <div className="text-center sm:text-left">
            <h3 className="text-white text-sm font-bold tracking-tight">Ready with your weekly menu?</h3>
            <p className="text-white/45 text-xs mt-0.5">Confirming updates your weekly schedule, automated meal notifications, and daily macro targets.</p>
          </div>
          <div className="flex items-center gap-3 w-full sm:w-auto justify-end shrink-0">
            <Button
              variant="ghost"
              disabled={isExtracting}
              onClick={() => setExtractedMenu(null)}
              className="flex-1 sm:flex-none text-white/60 hover:text-white hover:bg-white/[0.06] text-xs uppercase tracking-wider font-bold rounded-full px-5 h-11 border border-white/[0.08] transition-all disabled:opacity-40"
            >
              Start Over
            </Button>
            <Button
              onClick={confirmMenu}
              disabled={isExtracting}
              className="flex-1 sm:flex-none bg-white text-black font-bold text-xs uppercase tracking-wider rounded-full px-6 h-11 hover:bg-neutral-200 active:scale-[0.98] transition-all shadow-xl"
            >
              {isExtracting ? (
                <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Saving Schedule...</>
              ) : (
                <><Check className="w-4 h-4 mr-2 text-emerald-600 stroke-[3]" /> Confirm Menu</>
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 md:space-y-8 animate-in fade-in duration-500 pb-2 sm:pb-4">
      <header>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-bold tracking-widest uppercase text-white/50 mb-2.5">
          <Sparkles className="w-3 h-3 text-emerald-400" />
          <span>Mess Timetable Parser</span>
        </div>
        <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tightest font-sans">Upload Mess Menu</h1>
        <p className="text-sm font-normal text-white/45 mt-1.5">
          Upload a photo or PDF of your hostel mess schedule to automatically generate your weekly meal timetable.
        </p>
      </header>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/10 text-rose-400 font-semibold text-xs border border-rose-500/20">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {files.map((file, i) => (
          <div key={file.id} className="relative aspect-[3/4] rounded-2xl overflow-hidden group bg-white/[0.03] border border-white/[0.08] flex items-center justify-center p-2">
            {file.isPdf ? (
              <div className="flex flex-col items-center justify-center gap-2 p-3 text-center w-full min-w-0 overflow-hidden">
                <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-white/60">
                  <FileText className="w-5 h-5 text-white/70" />
                </div>
                <p className="text-xs text-white/80 font-medium truncate w-full px-2" title={file.name}>
                  {file.name}
                </p>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-[9px] text-white/40 font-bold uppercase tracking-widest">
                  PDF
                </span>
              </div>
            ) : (
              <img src={file.preview} alt={`Menu page ${i + 1}`} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity rounded-xl" />
            )}
            <button
              type="button"
              onClick={() => removeFile(file.id)}
              aria-label={`Remove ${file.name}`}
              className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 backdrop-blur text-white flex items-center justify-center hover:bg-rose-500 transition-colors shadow-md"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}

        <button
          onClick={() => fileInputRef.current?.click()}
          className="aspect-[3/4] rounded-2xl border-2 border-dashed border-white/10 hover:border-white/30 hover:bg-white/[0.02] transition-all flex flex-col items-center justify-center gap-3 text-white/40 hover:text-white"
        >
          <ImagePlus className="w-7 h-7" />
          <div className="text-center">
            <span className="text-xs font-bold block">Add Document</span>
            <span className="text-[10px] text-white/30">Photo or PDF</span>
          </div>
        </button>
      </div>

      <input
        type="file"
        multiple
        accept="image/*,application/pdf"
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileSelect}
      />

      <div className="flex justify-end pt-4 border-t border-white/[0.06]">
        <Button
          onClick={processMenu}
          disabled={files.length === 0 || isExtracting || compressingCount > 0}
          className="w-full sm:w-auto bg-white text-black font-bold h-12 px-8 rounded-full hover:bg-neutral-200 active:scale-[0.99] transition-all text-xs uppercase tracking-wider shadow-lg disabled:opacity-40"
        >
          {compressingCount > 0 ? (
            <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Preparing files...</>
          ) : isExtracting ? (
            <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Extracting weekly menu...</>
          ) : (
            <>Extract Weekly Menu <ChevronRight className="w-4 h-4 ml-2" /></>
          )}
        </Button>
      </div>
    </div>
  );
}
