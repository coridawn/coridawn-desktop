"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getActiveSessionFromHeaders } from "@coridawn/auth";
import {
  updateAccountPersonalProfile,
  upsertAccountBillingProfile,
  type AccountBillingProfileData,
  type AccountPersonalProfile,
  type updateBillingProfileSchema,
  type updatePersonalProfileSchema,
} from "@coridawn/services";
import type { z } from "zod";

export async function updatePersonalProfileAction(
  input: z.input<typeof updatePersonalProfileSchema>,
): Promise<
  | { ok: true; data: AccountPersonalProfile }
  | { ok: false; error: string }
> {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    return { ok: false, error: "Please sign in to update your profile." };
  }
  try {
    const data = await updateAccountPersonalProfile(session.userId, input);
    revalidatePath("/settings/account");
    revalidatePath("/welcome");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Could not update your profile.",
    };
  }
}

export async function updateBillingProfileAction(
  input: z.input<typeof updateBillingProfileSchema>,
): Promise<
  | { ok: true; data: AccountBillingProfileData }
  | { ok: false; error: string }
> {
  const session = await getActiveSessionFromHeaders(await headers());
  if (!session?.userId) {
    return { ok: false, error: "Please sign in to update billing details." };
  }
  try {
    const data = await upsertAccountBillingProfile(session.userId, input);
    revalidatePath("/billing");
    return { ok: true, data };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Could not save billing profile.",
    };
  }
}
