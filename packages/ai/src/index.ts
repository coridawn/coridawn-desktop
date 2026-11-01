// The assistant's own code: intent matching, tool contracts, the digit rule and
// the provider ladder. No arithmetic happens in here — the model picks a tool,
// the server runs it, and a formatter fills the sentence.
export * from "./types";
export * from "./tools";
export * from "./intent";
export * from "./guard";
export * from "./provider";
export * from "./templates";
export * from "./hinglish";
