import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@coridawn/auth";
import { ACCOUNTS_URL, isAllowedOrigin } from "@coridawn/config/urls";
import {
  createBillingService,
  upsertOnboardingDraft,
} from "@coridawn/services";

export const dynamic = "force-dynamic";

const CheckoutPostSchema = z.object({
  draftId: z.string().uuid(),
  mode: z.enum(["initial", "new-company"]).default("initial"),
  interval: z.enum(["monthly", "yearly"]).default("monthly"),
  paymentMethod: z.enum(["upi", "card", "netbanking"]).default("upi"),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin, ACCOUNTS_URL)) {
    return NextResponse.json(
      { error: "Invalid request origin", code: "INVALID_ORIGIN" },
      { status: 403 },
    );
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = CheckoutPostSchema.safeParse(
    await req.json().catch(() => null),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid checkout parameters." },
      { status: 400 },
    );
  }

  const returnBase = new URL("/onboarding", ACCOUNTS_URL);
  if (parsed.data.mode === "new-company") {
    returnBase.searchParams.set("mode", "new-company");
  }
  returnBase.searchParams.set("checkout", "return");
  returnBase.searchParams.set("draft_id", parsed.data.draftId);

  try {
    const billingSvc = createBillingService();
    const out = await billingSvc.createOnboardingCheckoutSession({
      draftId: parsed.data.draftId,
      userId: session.user.id,
      userEmail: session.user.email ?? undefined,
      planName: "pro",
      interval: parsed.data.interval,
      paymentMethod: parsed.data.paymentMethod,
      returnUrl: returnBase.toString(),
    });

    await upsertOnboardingDraft(session.user.id, {
      draftId: parsed.data.draftId,
      mode: parsed.data.mode,
      currentStep: 5,
      selectedPlan: "pro_trial",
      billingInterval: parsed.data.interval,
      checkoutSubscriptionId: out.subscriptionId,
      checkoutStatus: "pending",
    });

    return NextResponse.json({
      ok: true,
      subscriptionId: out.subscriptionId,
      authSessionId: out.authSessionId,
      paymentUrl: out.paymentUrl,
      providerMode: out.providerMode ?? "mock",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : "Could not start Cashfree trial checkout.",
      },
      { status: 502 },
    );
  }
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const subscriptionId = url.searchParams.get("subscription_id")?.trim() ?? "";
  const statusParam = url.searchParams.get("status");
  const draftId = url.searchParams.get("draft_id")?.trim();
  const mode =
    url.searchParams.get("mode") === "new-company" ? "new-company" : "initial";

  if (!subscriptionId) {
    return NextResponse.json({
      ok: true,
      verified: false,
      cancelled: true,
      remoteStatus: "CANCELLED",
    });
  }

  const billingSvc = createBillingService();
  const check = await billingSvc.verifyOnboardingCheckoutReturn({
    subscriptionId,
    statusParam,
  });

  if (draftId) {
    await upsertOnboardingDraft(session.user.id, {
      draftId,
      mode,
      currentStep: check.verified ? 6 : 5,
      selectedPlan: "pro_trial",
      checkoutSubscriptionId: subscriptionId,
      checkoutStatus: check.verified ? "verified" : "cancelled",
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    subscriptionId,
    ...check,
  });
}
