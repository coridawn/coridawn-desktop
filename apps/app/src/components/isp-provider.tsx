"use client";

import * as React from "react";
import {
  IspProvider as BaseIspProvider,
  type IspDensity,
  type IspProviderProps,
} from "@coridawn/ui/components/ui/isp-ui";
import {
  A11Y_CHANGE_EVENT,
  applyA11yPreferencesToDocument,
  readA11yPreferencesClient,
  type A11yPreferences,
} from "@/lib/a11y-preferences";

export function IspProvider({ children, ...props }: IspProviderProps) {
  const [hydratedDensity, setHydratedDensity] = React.useState<
    IspDensity | undefined
  >(props.defaultDensity);

  React.useEffect(() => {
    const prefs = readA11yPreferencesClient();
    applyA11yPreferencesToDocument(prefs, { persist: false });
    setHydratedDensity(prefs.density);

    const onChange = (ev: Event) => {
      const detail = (ev as CustomEvent<A11yPreferences>).detail;
      if (detail) {
        setHydratedDensity(detail.density);
      }
    };
    window.addEventListener(A11Y_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(A11Y_CHANGE_EVENT, onChange);
  }, []);

  return (
    <BaseIspProvider {...props} defaultDensity={hydratedDensity}>
      {children}
    </BaseIspProvider>
  );
}
