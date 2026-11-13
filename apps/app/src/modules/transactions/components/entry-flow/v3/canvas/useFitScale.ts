import { useEffect, useState, type RefObject } from "react";
import { V3_TOKENS } from "../tokens";

export function useFitScale(
  deskRef: RefObject<HTMLElement | null>,
  padding = 32,
): number {
  const [fitScale, setFitScale] = useState(0.85);

  useEffect(() => {
    const el = deskRef.current;
    if (!el) return;

    const compute = () => {
      const rect = el.getBoundingClientRect();
      const availableW = Math.max(rect.width - padding * 2, 200);
      const availableH = Math.max(rect.height - padding * 2, 200);

      const scaleW = availableW / V3_TOKENS.paper.a4WidthPx;
      const scaleH = availableH / V3_TOKENS.paper.a4HeightPx;

      // Scale to fit entire A4 document into visible canvas with 0 scrolling
      const fit = Math.min(scaleW, scaleH);
      const clamped = Math.max(0.35, Math.min(1.25, fit));
      setFitScale(Number(clamped.toFixed(3)));
    };

    compute();

    const ro = new ResizeObserver(() => {
      compute();
    });
    ro.observe(el);

    window.addEventListener("resize", compute);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", compute);
    };
  }, [deskRef, padding]);

  return fitScale;
}
