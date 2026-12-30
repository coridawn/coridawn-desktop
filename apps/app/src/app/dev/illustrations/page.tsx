import { promises as fs } from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IllustrationContactSheet } from "./contact-sheet";
import type {
  IllustrationStatusEntry,
  ManifestEntry,
} from "@/app/api/dev/illustrations/route";

export const metadata: Metadata = {
  title: "Illustration contact sheet (dev)",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

const MANIFEST_PATH = path.resolve(
  process.cwd(),
  "../../design/illustrations.manifest.json",
);
const PUBLIC_ILLUSTRATIONS_DIR = path.resolve(
  process.cwd(),
  "public/illustrations",
);

async function loadEntries(): Promise<IllustrationStatusEntry[]> {
  try {
    const raw = await fs.readFile(MANIFEST_PATH, "utf8");
    const parsed = JSON.parse(raw) as ManifestEntry[];
    return Promise.all(
      parsed.map(async (entry) => {
        const filePath = path.join(
          PUBLIC_ILLUSTRATIONS_DIR,
          `${entry.id}.webp`,
        );
        try {
          const stat = await fs.stat(filePath);
          return { ...entry, exists: true, sizeBytes: stat.size };
        } catch {
          return { ...entry, exists: false, sizeBytes: null };
        }
      }),
    );
  } catch {
    return [];
  }
}

export default async function DevIllustrationsPage() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEV_ROUTES !== "true"
  ) {
    notFound();
  }

  const entries = await loadEntries();
  return <IllustrationContactSheet initialEntries={entries} />;
}
