import { createAuthClient } from "better-auth/client";
import { ACCOUNTS_URL } from "@indisoftpro/config/urls";

export const authClient = createAuthClient({
  baseURL: ACCOUNTS_URL,
});
