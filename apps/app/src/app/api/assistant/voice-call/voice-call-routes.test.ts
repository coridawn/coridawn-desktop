import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  getVoiceCallEntitlement: vi.fn(),
  checkTenantQuota: vi.fn(),
  createAuthToken: vi.fn(),
  executeTool: vi.fn(),
}));

vi.mock("@/features/capture/barcode-lookup", () => ({
  lookupBarcodeWaterfall: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/ai/scout-live-tools", async () => {
  return await vi.importActual<typeof import("../../../../lib/ai/scout-live-tools")>(
    "../../../../lib/ai/scout-live-tools",
  );
});

vi.mock("@/lib/tenant-context", () => ({
  resolveTenant: mocks.resolveTenant,
}));

vi.mock("@/lib/ai-context", () => ({
  scopeFor: (tenant: { companyId: string; userId: string }) => ({
    companyId: tenant.companyId,
    userId: tenant.userId,
    period: { key: "this_fy", from: "2026-04-01", to: "2027-03-31" },
  }),
}));

vi.mock("@coridawn/services", () => ({
  getVoiceCallEntitlement: mocks.getVoiceCallEntitlement,
}));

vi.mock("@coridawn/ai/server", () => ({
  getScoutModelConfig: () => ({ fastModel: "gemini-2.5-flash" }),
  checkTenantQuota: mocks.checkTenantQuota,
}));

vi.mock("@coridawn/services/ai", () => ({
  VOICE_CALL_TOOL_NAMES: [
    "get_business_snapshot",
    "stage_draft_item",
    "navigate_to_page",
  ],
  createScoutVoiceCallTools: () => ({
    stage_draft_item: {
      execute: mocks.executeTool,
    },
    get_business_snapshot: {
      execute: mocks.executeTool,
    },
    navigate_to_page: {
      execute: mocks.executeTool,
    },
  }),
}));

vi.mock("@google/genai", () => ({
  Modality: { AUDIO: "AUDIO" },
  Type: {
    OBJECT: "OBJECT",
    STRING: "STRING",
    INTEGER: "INTEGER",
  },
  GoogleGenAI: class {
    authTokens = {
      create: mocks.createAuthToken,
    };
  },
}));

import { POST as sessionPost } from "./session/route";
import { POST as toolPost } from "./tool/route";

const authedTenant = {
  ok: true as const,
  tenant: {
    companyId: "comp-123",
    userId: "user-456",
    companyName: "Aranya Crafts",
    role: "owner",
    stateCode: "27",
  },
};

describe("voice-call API routes", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveTenant.mockResolvedValue(authedTenant);
    mocks.getVoiceCallEntitlement.mockResolvedValue({ allowed: true });
    mocks.checkTenantQuota.mockReturnValue({ allowed: true });
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  it("POST /session returns 401 when unauthenticated", async () => {
    mocks.resolveTenant.mockResolvedValueOnce({ ok: false });
    const res = await sessionPost(
      new Request("http://localhost/api/assistant/voice-call/session", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(401);
  });

  it("POST /session returns clean fallback with no-store when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await sessionPost(
      new Request("http://localhost/api/assistant/voice-call/session", {
        method: "POST",
        body: JSON.stringify({ pathname: "/items" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as { mode: string; reason: string };
    expect(json.mode).toBe("fallback");
    expect(json.reason).toBe("GEMINI_API_KEY_MISSING");
  });

  it("POST /session mints a single-use ephemeral token without exposing GEMINI_API_KEY", async () => {
    process.env.GEMINI_API_KEY = "super-secret-server-key";
    mocks.createAuthToken.mockResolvedValueOnce({
      name: "authTokens/ephemeral-abc",
    });

    const res = await sessionPost(
      new Request("http://localhost/api/assistant/voice-call/session", {
        method: "POST",
        body: JSON.stringify({ pathname: "/items", voiceName: "Kore" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const rawText = await res.text();
    expect(rawText).not.toContain("super-secret-server-key");

    const json = JSON.parse(rawText) as {
      mode: string;
      ephemeralToken: string;
      apiVersion: string;
    };
    expect(json.mode).toBe("live");
    expect(json.ephemeralToken).toBe("authTokens/ephemeral-abc");
    expect(json.apiVersion).toBe("v1alpha");
    expect(mocks.createAuthToken).toHaveBeenCalledTimes(1);
  });

  it("POST /tool rejects disallowed tool names with 400", async () => {
    const res = await toolPost(
      new Request("http://localhost/api/assistant/voice-call/tool", {
        method: "POST",
        body: JSON.stringify({ toolName: "drop_all_tables", args: {} }),
      }),
    );
    expect(res.status).toBe(400);
    expect(mocks.executeTool).not.toHaveBeenCalled();
  });

  it("POST /tool executes stage_draft_item and returns stage_draft uiAction", async () => {
    mocks.executeTool.mockResolvedValueOnce({
      kind: "staged_workspace_change",
      label: "Brass Diya",
      routeHint: "/items",
      fields: { name: "Brass Diya" },
    });

    const res = await toolPost(
      new Request("http://localhost/api/assistant/voice-call/tool", {
        method: "POST",
        body: JSON.stringify({
          toolName: "stage_draft_item",
          args: { name: "Brass Diya", sellingPrice: "499" },
          companyId: "attacker-company-id",
        }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const json = (await res.json()) as {
      ok: boolean;
      toolName: string;
      uiAction: { type: string; label: string; href: string };
    };
    expect(json.ok).toBe(true);
    expect(json.toolName).toBe("stage_draft_item");
    expect(json.uiAction.type).toBe("stage_draft");
    expect(json.uiAction.href).toBe("/items");
  });

  it("POST /tool extracts navigate uiAction from executor action blocks", async () => {
    mocks.executeTool.mockResolvedValueOnce({
      facts: [
        { id: "f_route", label: "Screen", value: "Add Item" },
        { id: "f_path", label: "Route", value: "/items/new" },
      ],
      blocks: [
        {
          kind: "action",
          variant: "navigation",
          title: "Add Item",
          description: "Create a new stock item or service.",
          actionLabel: "Open Add Item",
          href: "/items/new",
          moduleLabel: "studio",
        },
      ],
      sources: [],
    });

    const res = await toolPost(
      new Request("http://localhost/api/assistant/voice-call/tool", {
        method: "POST",
        body: JSON.stringify({
          toolName: "navigate_to_page",
          args: { targetRoute: "add item" },
        }),
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      toolName: string;
      uiAction: { type: string; label: string; href: string };
    };
    expect(json.ok).toBe(true);
    expect(json.toolName).toBe("navigate_to_page");
    expect(json.uiAction).toMatchObject({
      type: "navigate",
      label: "Open Add Item",
      href: "/items/new",
    });
  });
});
