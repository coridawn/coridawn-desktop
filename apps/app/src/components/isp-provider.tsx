"use client";

import * as React from "react";
import {
  IspProvider as BaseIspProvider,
  type IspDensity,
  type IspProviderProps,
} from "@indisoftpro/ui/components/patterns";

export function IspProvider({ children, ...props }: IspProviderProps) {
  const [hydratedDensity, setHydratedDensity] = React.useState<IspDensity | undefined>(
    props.defaultDensity,
  );

  React.useEffect(() => {
    try {
      const contrast = localStorage.getItem("indisoftpro_contrast");
      if (contrast === "high") {
        document.documentElement.dataset.contrast = "high";
      }
      const motion = localStorage.getItem("indisoftpro_reduced_motion");
      if (motion === "reduce") {
        document.documentElement.dataset.reducedMotion = "reduce";
      }
      const density = localStorage.getItem("indisoftpro_density");
      if (density === "compact" || density === "comfortable") {
        document.documentElement.dataset.density = density;
        setHydratedDensity(density);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  return (
    <BaseIspProvider {...props} defaultDensity={hydratedDensity}>
      {children}
    </BaseIspProvider>
  );
}
