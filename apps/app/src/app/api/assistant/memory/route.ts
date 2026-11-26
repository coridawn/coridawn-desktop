import { NextResponse } from "next/server";
import {
  deleteUserPreferenceMemory,
  listUserPreferenceMemories,
  upsertUserPreferenceMemory,
} from "@indisoftpro/services/ai";
import { scopeFor } from "@/lib/ai-context";
import { resolveTenant } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export async function GET() {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const items = await listUserPreferenceMemories(scopeFor(resolution.tenant));
  return NextResponse.json({ ok: true, items });
}

export async function POST(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as {
    key?: string;
    value?: string;
  };
  if (!body.key?.trim() || !body.value?.trim()) {
    return NextResponse.json(
      { ok: false, error: "key and value are required" },
      { status: 400 },
    );
  }
  const item = await upsertUserPreferenceMemory(scopeFor(resolution.tenant), {
    key: body.key,
    value: body.value,
  });
  return NextResponse.json({ ok: true, item });
}

export async function DELETE(request: Request) {
  const resolution = await resolveTenant();
  if (!resolution.ok) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 },
    );
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const all = url.searchParams.get("all") === "true";
  const result = await deleteUserPreferenceMemory(
    scopeFor(resolution.tenant),
    all ? null : id,
  );
  return NextResponse.json({ ok: true, ...result });
}
