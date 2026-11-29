import { CompanionClient } from "../companion-client";

export const dynamic = "force-dynamic";

export default async function CompanionTokenPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <CompanionClient initialToken={token} />;
}
