import { NextResponse } from "next/server";
import { getActiveSessionFromHeaders } from "@indisoftpro/auth";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getActiveSessionFromHeaders(request.headers);
  const accountsUrl =
    process.env.ACCOUNTS_ORIGIN ?? process.env.ACCOUNTS_URL ?? ACCOUNTS_URL;
  return NextResponse.json(
    session
      ? {
          authenticated: true,
          userId: session.userId,
          email: session.email,
          name: session.name,
          accountsUrl,
        }
      : { authenticated: false, accountsUrl },
    {
      headers: {
        "Cache-Control":
          "private, no-cache, no-store, max-age=0, must-revalidate",
        Pragma: "no-cache",
      },
    },
  );
}
