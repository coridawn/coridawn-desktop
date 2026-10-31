import { NextResponse } from "next/server";
import { z } from "zod";
import { createQaSession } from "@indisoftpro/auth/testing/session";

const requestSchema = z.object({
  email: z.string().email().optional(),
  name: z.string().min(1).optional(),
  companyId: z.string().uuid().optional(),
  role: z.enum(["owner", "accountant", "staff", "viewer"]).optional(),
});

export async function POST(request: Request) {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.QA_SESSION_ROUTE_ENABLED !== "1"
  ) {
    return new NextResponse(null, { status: 404 });
  }

  const parsed = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid QA session request." },
      { status: 400 },
    );
  }

  const session = await createQaSession(
    parsed.data,
    request.headers.get("x-qa-session-secret") ?? "",
  );
  return NextResponse.json(
    { userId: session.userId, email: session.email, name: session.name },
    {
      headers: {
        "Cache-Control": "no-store",
        "Set-Cookie": session.setCookie,
      },
    },
  );
}
