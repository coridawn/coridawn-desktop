import { createAuthClient } from "better-auth/client";

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_ACCOUNTS_URL ?? "http://localhost:3001",
});
