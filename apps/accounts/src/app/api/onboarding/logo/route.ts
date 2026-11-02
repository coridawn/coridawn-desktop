import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@indisoftpro/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@indisoftpro/config/urls";
import { processLogoUpload, generateIdenticonDataUri } from "@/lib/logo";

const seedSchema = z.object({
  seed: z.string().min(1),
});

export async function POST(req: Request) {
  if (!isAllowedOrigin(req.headers.get("origin"), ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";

  // 1. JSON identicon request
  if (contentType.includes("application/json")) {
    const body = await req.json();
    const parsed = seedSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid seed parameter" },
        { status: 400 },
      );
    }

    const dataUri = generateIdenticonDataUri(parsed.data.seed, 512);
    return NextResponse.json({
      success: true,
      dataUri,
      seed: parsed.data.seed,
      isIdenticon: true,
    });
  }

  // 2. Multipart file upload
  if (contentType.includes("multipart/form-data")) {
    try {
      const formData = await req.formData();
      const file = formData.get("file");

      if (!file || !(file instanceof File)) {
        return NextResponse.json(
          { error: "No image file provided" },
          { status: 400 },
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await processLogoUpload(buffer, 1024 * 1024); // 1 MB cap

      return NextResponse.json({
        success: true,
        dataUri: result.dataUri,
        format: result.format,
        width: result.width,
        height: result.height,
        isIdenticon: false,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Image processing failed";
      return NextResponse.json({ error: msg }, { status: 400 });
    }
  }

  return NextResponse.json(
    { error: "Unsupported content type" },
    { status: 415 },
  );
}
