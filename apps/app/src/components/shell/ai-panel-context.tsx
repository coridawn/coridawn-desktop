"use client";

import { createContext, useContext } from "react";

export const AiPanelContext = createContext<{
  open: boolean;
  setOpen: (open: boolean) => void;
  clearPreset: () => void;
  /** Question an Explain action queued for the assistant; null when there is none. */
  preset: string | null;
  /** Opens the panel with `question` ready to send. */
  ask: (question: string) => void;
}>({
  open: false,
  setOpen: () => {},
  clearPreset: () => {},
  preset: null,
  ask: () => {},
});

export const useAiPanel = () => useContext(AiPanelContext);
