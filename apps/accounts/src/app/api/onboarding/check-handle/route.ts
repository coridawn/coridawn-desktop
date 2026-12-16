import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@coridawn/auth";
import { checkCompanyHandleAvailability } from "@coridawn/services";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const rawHandle = url.searchParams.get("handle") ?? "";
  if (!rawHandle.trim()) {
    return NextResponse.json(
      {
        valid: false,
        available: false,
        normalizedHandle: "",
        reason: "Enter a workspace handle.",
        suggestions: [],
      },
      { status: 400 },
    );
  }

  const result = await checkCompanyHandleAvailability(rawHandle);
  return NextResponse.json(result);
}
