import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";

export const dynamic = "force-dynamic";

const MANIFEST_PATH = path.resolve(
  process.cwd(),
  "../../design/illustrations.manifest.json",
);
const PUBLIC_ILLUSTRATIONS_DIR = path.resolve(
  process.cwd(),
  "public/illustrations",
);

export interface ManifestEntry {
  id: string;
  module: string;
  accentRamp: "gold" | "jade" | "iris" | "red";
  seed?: boolean;
  context: string;
  metaphor: string;
  avoid: string;
  usedIn: string[];
  status: "pending" | "generated" | "approved";
}

export interface IllustrationStatusEntry extends ManifestEntry {
  exists: boolean;
  sizeBytes: number | null;
}

const patchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["pending", "generated", "approved"]),
});

function isDevRouteBlocked(): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  );
}

async function readManifestWithStats(): Promise<IllustrationStatusEntry[]> {
  const raw = await fs.readFile(MANIFEST_PATH, "utf8");
  const parsed = JSON.parse(raw) as ManifestEntry[];
  return Promise.all(
    parsed.map(async (entry) => {
      const filePath = path.join(PUBLIC_ILLUSTRATIONS_DIR, `${entry.id}.webp`);
      try {
        const stat = await fs.stat(filePath);
        return { ...entry, exists: true, sizeBytes: stat.size };
      } catch {
        return { ...entry, exists: false, sizeBytes: null };
      }
    }),
  );
}

export async function GET() {
  if (isDevRouteBlocked()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  try {
    const entries = await readManifestWithStats();
    return NextResponse.json({ entries });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not read illustration manifest",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  if (isDevRouteBlocked()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: "Invalid illustration status payload" },
      { status: 400 },
    );
  }

  const raw = await fs.readFile(MANIFEST_PATH, "utf8");
  const entries = JSON.parse(raw) as ManifestEntry[];
  const target = entries.find((e) => e.id === body.id);
  if (!target) {
    return NextResponse.json(
      { error: `Illustration "${body.id}" not found in manifest` },
      { status: 404 },
    );
  }

  target.status = body.status;
  await fs.writeFile(
    MANIFEST_PATH,
    `${JSON.stringify(entries, null, 2)}\n`,
    "utf8",
  );

  let exists = false;
  let sizeBytes: number | null = null;
  try {
    const stat = await fs.stat(
      path.join(PUBLIC_ILLUSTRATIONS_DIR, `${target.id}.webp`),
    );
    exists = true;
    sizeBytes = stat.size;
  } catch {
    // Asset has not been generated yet.
  }

  return NextResponse.json({
    ok: true,
    entry: { ...target, exists, sizeBytes },
  });
}
