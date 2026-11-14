import { useEffect, useRef } from "react";

interface SmartFocusZoomOptions {
  enabled: boolean;
  currentScale: number;
  fitScale: number;
  onScaleChange: (nextScale: number) => void;
  deskRef: React.RefObject<HTMLElement | null>;
}

export function useSmartFocusZoom({
  enabled,
  currentScale,
  fitScale,
  onScaleChange,
  deskRef,
}: SmartFocusZoomOptions) {
  const isZoomedByFocusRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    const desk = deskRef.current;
    if (!desk) return;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !desk.contains(target)) return;

      // Only activate smart focus-zoom if we are currently zoomed out (< 0.9)
      if (currentScale < 0.9 && !isZoomedByFocusRef.current) {
        isZoomedByFocusRef.current = true;
        onScaleChange(1.05);

        // Smoothly center the focused section
        setTimeout(() => {
          target.scrollIntoView({
            behavior: "smooth",
            block: "center",
            inline: "center",
          });
        }, 100);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isZoomedByFocusRef.current) {
        isZoomedByFocusRef.current = false;
        onScaleChange(fitScale);
      }
    };

    desk.addEventListener("focusin", handleFocusIn);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      desk.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [enabled, currentScale, fitScale, onScaleChange, deskRef]);

  const resetSmartZoom = () => {
    if (isZoomedByFocusRef.current) {
      isZoomedByFocusRef.current = false;
      onScaleChange(fitScale);
    }
  };

  return { resetSmartZoom };
}
