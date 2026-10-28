"use client";

import { createContext, useContext } from "react";

export const AiPanelContext = createContext<{
  open: boolean;
  setOpen: (open: boolean) => void;
}>({
  open: false,
  setOpen: () => {},
});

export const useAiPanel = () => useContext(AiPanelContext);
