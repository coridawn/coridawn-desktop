import { APP_URL, isAllowedOrigin } from "@indisoftpro/config/urls";

export function isTrustedAppOrigin(request: Request): boolean {
  return isAllowedOrigin(request.headers.get("origin"), APP_URL);
}
