import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_ALERT_TOAST_CONFIG } from "@indisoftpro/ui/lib/alerts-toasts-tokens";

export const dynamic = "force-dynamic";

const TOKENS_FILE_PATH = path.resolve(
  process.cwd(),
  "../../packages/ui/src/styles/alerts-toasts.json",
);

const presetSpecSchema = z.object({
  label: z.string().min(1).max(40),
  description: z.string().min(1).max(200),
  durationMs: z.number().int().min(50).max(2000),
  ease: z.string().min(1).max(120),
  enterScale: z.number().min(0.85).max(1.05),
  enterOffset: z.string().min(1).max(32),
});

const payloadSchema = z.object({
  motionPreset: z.enum(["subtle", "slide", "spring", "fade"]),
  toastPosition: z.enum([
    "top-left",
    "top-center",
    "top-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
  ]),
  toastDurationMs: z.number().int().min(1000).max(30000),
  toastMaxStack: z.number().int().min(1).max(8),
  toastWidthPx: z.number().int().min(280).max(520),
  alertEmphasis: z.enum(["soft", "left-accent"]),
  alertBorderLeftWidthPx: z.number().int().min(2).max(8),
  presets: z.object({
    subtle: presetSpecSchema,
    slide: presetSpecSchema,
    spring: presetSpecSchema,
    fade: presetSpecSchema,
  }),
});

export async function GET() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const raw = await fs.readFile(TOKENS_FILE_PATH, "utf8");
    return NextResponse.json(JSON.parse(raw));
  } catch {
    return NextResponse.json(DEFAULT_ALERT_TOAST_CONFIG);
  }
}

export async function POST(request: Request) {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: z.infer<typeof payloadSchema>;
  try {
    body = payloadSchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: "Invalid alerts-toasts configuration" },
      { status: 400 },
    );
  }

  await fs.writeFile(
    TOKENS_FILE_PATH,
    `${JSON.stringify(body, null, 2)}\n`,
    "utf8",
  );
  return NextResponse.json({ ok: true, config: body });
}
