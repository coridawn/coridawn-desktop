import { createCashfreeWebhookHandler } from "@/features/billing/cashfree-webhook";
import { createDrizzleBillingWebhookStorage } from "@/features/billing/drizzle-storage";

export const dynamic = "force-dynamic";

const handler = createCashfreeWebhookHandler({
  storage: createDrizzleBillingWebhookStorage(),
});

export async function POST(req: Request): Promise<Response> {
  return handler(req);
}
