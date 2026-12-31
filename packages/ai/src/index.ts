// The assistant's own code: intent matching, tool contracts, the digit rule and
// the provider ladder. No arithmetic happens in here — the model picks a tool,
// the server runs it, and a formatter fills the sentence.
export * from "./env-sanitize";
export * from "./thinking-level";
export * from "./types";
export * from "./tools";
export * from "./intent";
export * from "./guard";
export * from "./provider";
export * from "./templates";
export * from "./hinglish";
export * from "./models-config";
export * from "./provider-types";
export * from "./masking";
export * from "./router";
export * from "./adapters/gemini";
export * from "./adapters/vertex-ai";
export * from "./adapters/openai-compatible";
export * from "./adapters/local-fallback";
export * from "./assistant.models";
export * from "./budget-limiter";
export * from "./json-tool-protocol";
export * from "./date-parser";
export * from "./entity-resolver";
export * from "./grounding";
export * from "./agent-loop";
export * from "./assistant.identity";
export * from "./title-generator";
export * from "./voucher-parser";
export * from "./sanitizer";
export * from "./assist-registry";
export * from "./knowledge/app-atlas";
export * from "./sdk/redaction";
export * from "./sdk/intent-router";
export * from "./sdk/tool-dedupe";
export * from "./copilot-types";
export type {
  ScoutEffortLevel,
  ScoutModelConfig,
  ScoutModelTier,
} from "./sdk/provider";
export type { ScoutSourceItem, ScoutActionCardData } from "./sdk/chat-stream";
export type { ScoutAttachmentContext, ScoutMentionContext } from "./sdk/prompt";
export * from "./decimal-money";
export * from "./capture/barcode-qr-resolver";
export * from "./capture/paper-to-books";
export * from "./cost-router";
export * from "./automations/playbook-engine";
