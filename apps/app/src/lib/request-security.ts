import { APP_URL } from "@indisoftpro/config/urls";

const appOrigin = new URL(APP_URL).origin;

export function isTrustedAppOrigin(request: Request): boolean {
  return request.headers.get("origin") === appOrigin;
}
