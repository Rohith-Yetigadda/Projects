import { useEffect, useId, useRef } from "react";

const modalStack: string[] = [];

function syncScrollLock() {
  if (typeof document === "undefined") return;
  const scrollContainer = document.getElementById("main-scroll-container");
  if (scrollContainer) {
    scrollContainer.style.overflowY = modalStack.length > 0 ? "hidden" : "";
  }
}

/**
 * Registers a modal on a LIFO stack so pressing Escape only closes the topmost
 * active modal/dialog, while locking background container scroll underneath.
 */
export function useEscapeClose(isOpen: boolean, onClose: () => void) {
  const modalId = useId();
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    modalStack.push(modalId);
    syncScrollLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === modalId) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const idx = modalStack.lastIndexOf(modalId);
      if (idx !== -1) modalStack.splice(idx, 1);
      syncScrollLock();
    };
  }, [isOpen, modalId]);
}
