/**
 * `packages/ai/src/json-tool-protocol.ts`
 *
 * Implements a prompted JSON tool protocol for models that lack native function
 * calling or when native tool calling fails, with schema injection and automatic JSON repair.
 */

import type { AiToolCall, AiToolDefinition } from "./provider-types";

export function injectPromptedToolSchema(
  systemPrompt: string,
  tools: AiToolDefinition[],
): string {
  if (tools.length === 0) return systemPrompt;

  const toolsSummary = tools
    .map(
      (t) =>
        `- \`${t.name}\`: ${t.description}\n  Parameters: ${JSON.stringify(t.parameters)}`,
    )
    .join("\n\n");

  return `${systemPrompt}

## AVAILABLE TOOLS
You can invoke tools to look up real company data. If you need a tool, emit a JSON block in this exact structure:
\`\`\`json
{
  "tool": "TOOL_NAME",
  "arguments": { ... }
}
\`\`\`

Available tool definitions:
${toolsSummary}

Only call available tools with valid parameters. If no tool is needed, respond directly in plain text.`;
}

export function parsePromptedToolCall(text: string): AiToolCall | null {
  if (!text) return null;

  // Check for ```json { ... } ``` or raw JSON
  const match =
    text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/) ||
    text.match(/(\{[\s\S]*"tool"[\s\S]*\})/);
  if (!match || !match[1]) return null;

  try {
    const raw = match[1].trim();
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.tool === "string"
    ) {
      return {
        id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: parsed.tool,
        arguments:
          parsed.arguments && typeof parsed.arguments === "object"
            ? parsed.arguments
            : {},
      };
    }
  } catch {
    // Attempt repair
    const repaired = repairMalformedJson(match[1]);
    if (repaired && typeof repaired.tool === "string") {
      return {
        id: `call_${Date.now()}_repaired`,
        name: repaired.tool,
        arguments:
          repaired.arguments && typeof repaired.arguments === "object"
            ? (repaired.arguments as Record<string, unknown>)
            : {},
      };
    }
  }

  return null;
}

export function repairMalformedJson(
  raw: string,
): Record<string, unknown> | null {
  try {
    const cleaned = raw
      .replace(/^[^{]*/, "") // remove leading text before {
      .replace(/[^}]*$/, "") // remove trailing text after }
      .replace(/,\s*}/g, "}") // trailing comma in object
      .replace(/,\s*]/g, "]") // trailing comma in array
      .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":') // unquoted keys
      .replace(/'/g, '"'); // single quotes to double quotes

    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}
