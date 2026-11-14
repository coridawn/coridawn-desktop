"use client";

import * as React from "react";
import {
  IspProvider as BaseIspProvider,
  type IspProviderProps,
} from "@indisoftpro/ui/components/patterns";

export function IspProvider({ children, ...props }: IspProviderProps) {
  return <BaseIspProvider {...props}>{children}</BaseIspProvider>;
}
