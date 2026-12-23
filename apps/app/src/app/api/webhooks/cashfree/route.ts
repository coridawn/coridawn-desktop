import {
  createCashfreeWebhookHandler,
  getDefaultBillingWebhookStorage,
} from "@/features/billing/cashfree-webhook";

export const dynamic = "force-dynamic";

const handler = createCashfreeWebhookHandler({
  storage: getDefaultBillingWebhookStorage(),
});

export async function POST(req: Request): Promise<Response> {
  return handler(req);
}
