import { NextResponse } from "next/server";
import { getActiveSessionFromHeaders } from "@indisoftpro/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getActiveSessionFromHeaders(request.headers);
  return NextResponse.json(
    session
      ? {
          authenticated: true,
          userId: session.userId,
          email: session.email,
          name: session.name,
        }
      : { authenticated: false },
    {
      headers: {
        "Cache-Control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
        Pragma: "no-cache",
      },
    },
  );
}
