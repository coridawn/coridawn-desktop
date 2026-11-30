import { createAuthClient } from "better-auth/client";
import { getClientAccountsUrl } from "@indisoftpro/config/urls";

export const authClient = createAuthClient({
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : getClientAccountsUrl(),
});

const AUTH_CHANNEL_NAME = "isp_auth_channel";
const LOGOUT_STORAGE_KEY = "isp_auth_logout_at";

export function broadcastLogout(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOGOUT_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(AUTH_CHANNEL_NAME);
      ch.postMessage({ type: "LOGOUT", timestamp: Date.now() });
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel errors
  }
}

export function subscribeLogoutEvents(onLogout: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key === LOGOUT_STORAGE_KEY && e.newValue) {
      onLogout();
    }
  };

  window.addEventListener("storage", handleStorage);

  let channel: BroadcastChannel | null = null;
  const handleMessage = (e: MessageEvent) => {
    if (e.data && typeof e.data === "object" && e.data.type === "LOGOUT") {
      onLogout();
    }
  };
  try {
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.addEventListener("message", handleMessage);
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener("storage", handleStorage);
    if (channel) {
      channel.removeEventListener("message", handleMessage);
      channel.close();
    }
  };
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    view[i] = raw.charCodeAt(i);
  }
  return view;
}

function bufferToBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function createWebAuthnPasskeyCredential(optionsJson: {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: "public-key"; alg: number }>;
  timeout?: number;
  attestation?: AttestationConveyancePreference;
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  excludeCredentials?: Array<{ id: string; type: "public-key" }>;
}) {
  if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
    throw new Error("Passkeys are not supported in this browser.");
  }

  const cred = (await navigator.credentials.create({
    publicKey: {
      ...optionsJson,
      challenge: base64UrlToUint8Array(optionsJson.challenge),
      user: {
        ...optionsJson.user,
        id: base64UrlToUint8Array(optionsJson.user.id),
      },
      excludeCredentials: optionsJson.excludeCredentials?.map((c) => ({
        ...c,
        id: base64UrlToUint8Array(c.id),
      })),
    },
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error("Passkey creation was cancelled.");
  }

  const resp = cred.response as AuthenticatorAttestationResponse;
  return {
    id: cred.id,
    rawId: bufferToBase64Url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64Url(resp.clientDataJSON),
      attestationObject: bufferToBase64Url(resp.attestationObject),
      transports:
        typeof resp.getTransports === "function"
          ? resp.getTransports()
          : ["internal"],
    },
  };
}

export async function getWebAuthnPasskeyAssertion(optionsJson: {
  challenge: string;
  timeout?: number;
  rpId?: string;
  userVerification?: UserVerificationRequirement;
  allowCredentials?: Array<{ id: string; type: "public-key" }>;
  mediation?: CredentialMediationRequirement;
}) {
  if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
    throw new Error("Passkeys are not supported in this browser.");
  }

  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(optionsJson.challenge),
      timeout: optionsJson.timeout ?? 60000,
      rpId: optionsJson.rpId,
      userVerification: optionsJson.userVerification ?? "preferred",
      allowCredentials: optionsJson.allowCredentials?.map((c) => ({
        ...c,
        id: base64UrlToUint8Array(c.id),
      })),
    },
    mediation: optionsJson.mediation,
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error("Passkey sign-in was cancelled.");
  }

  const resp = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: bufferToBase64Url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64Url(resp.clientDataJSON),
      authenticatorData: bufferToBase64Url(resp.authenticatorData),
      signature: bufferToBase64Url(resp.signature),
    },
  };
}
