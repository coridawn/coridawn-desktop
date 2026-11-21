import {
  createHash,
  createVerify,
  KeyObject,
  createPublicKey,
} from "node:crypto";

/** Base64url encode/decode helpers */
export function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString("base64url");
}

export function fromBase64Url(str: string): Buffer {
  return Buffer.from(str, "base64url");
}

/** Minimal deterministic CBOR decoder for WebAuthn attestationObject & COSE keys */
function decodeCborValue(
  buf: Buffer,
  offset = 0,
): { value: unknown; nextOffset: number } {
  const initial = buf[offset];
  if (initial === undefined) {
    throw new Error("Unexpected end of CBOR input.");
  }
  const major = initial >> 5;
  const info = initial & 0x1f;
  let pos = offset + 1;

  const readUint = (lenInfo: number): number => {
    if (lenInfo < 24) return lenInfo;
    if (lenInfo === 24) {
      const v = buf.readUInt8(pos);
      pos += 1;
      return v;
    }
    if (lenInfo === 25) {
      const v = buf.readUInt16BE(pos);
      pos += 2;
      return v;
    }
    if (lenInfo === 26) {
      const v = buf.readUInt32BE(pos);
      pos += 4;
      return v;
    }
    throw new Error(`Unsupported CBOR length info: ${lenInfo}`);
  };

  if (major === 0) {
    return { value: readUint(info), nextOffset: pos };
  }
  if (major === 1) {
    return { value: -1 - readUint(info), nextOffset: pos };
  }
  if (major === 2) {
    const len = readUint(info);
    const bytes = buf.subarray(pos, pos + len);
    if (bytes.length !== len) throw new Error("Truncated CBOR byte string.");
    return { value: bytes, nextOffset: pos + len };
  }
  if (major === 3) {
    const len = readUint(info);
    const str = buf.subarray(pos, pos + len).toString("utf8");
    return { value: str, nextOffset: pos + len };
  }
  if (major === 4) {
    const count = readUint(info);
    const arr: unknown[] = [];
    for (let i = 0; i < count; i++) {
      const item = decodeCborValue(buf, pos);
      arr.push(item.value);
      pos = item.nextOffset;
    }
    return { value: arr, nextOffset: pos };
  }
  if (major === 5) {
    const count = readUint(info);
    const map = new Map<unknown, unknown>();
    for (let i = 0; i < count; i++) {
      const k = decodeCborValue(buf, pos);
      pos = k.nextOffset;
      const v = decodeCborValue(buf, pos);
      pos = v.nextOffset;
      map.set(k.value, v.value);
    }
    return { value: map, nextOffset: pos };
  }
  if (major === 7) {
    if (info === 20) return { value: false, nextOffset: pos };
    if (info === 21) return { value: true, nextOffset: pos };
    if (info === 22) return { value: null, nextOffset: pos };
  }
  throw new Error(`Unsupported CBOR major type ${major} info ${info}`);
}

/** Converts a COSE key Map into a Node KeyObject (supports ES256 -7 and RS256 -257) */
export function coseKeyToPublicKey(coseMap: Map<unknown, unknown>): {
  alg: number;
  spkiPem: string;
} {
  const kty = coseMap.get(1);
  const alg = Number(coseMap.get(3));

  if (kty === 2 && alg === -7) {
    // EC2 P-256
    const crv = coseMap.get(-1);
    const x = coseMap.get(-2) as Buffer | undefined;
    const y = coseMap.get(-3) as Buffer | undefined;
    if (crv !== 1 || !Buffer.isBuffer(x) || !Buffer.isBuffer(y)) {
      throw new Error("Unsupported EC2 COSE key parameters.");
    }
    const keyObj = createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: x.toString("base64url"),
        y: y.toString("base64url"),
      },
      format: "jwk",
    });
    return {
      alg,
      spkiPem: keyObj.export({ type: "spki", format: "pem" }).toString(),
    };
  }

  if (kty === 3 && alg === -257) {
    // RSA RS256
    const n = coseMap.get(-1) as Buffer | undefined;
    const e = coseMap.get(-2) as Buffer | undefined;
    if (!Buffer.isBuffer(n) || !Buffer.isBuffer(e)) {
      throw new Error("Invalid RSA COSE key parameters.");
    }
    const keyObj = createPublicKey({
      key: {
        kty: "RSA",
        n: n.toString("base64url"),
        e: e.toString("base64url"),
      },
      format: "jwk",
    });
    return {
      alg,
      spkiPem: keyObj.export({ type: "spki", format: "pem" }).toString(),
    };
  }

  throw new Error(
    `Unsupported COSE key algorithm (kty=${String(kty)}, alg=${alg}).`,
  );
}

export interface ParsedRegistrationCredential {
  credentialId: string;
  publicKeyPem: string;
  counter: number;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
}

export function verifyRegistrationPayload(params: {
  expectedChallenge: string;
  expectedOrigins: string[];
  expectedRpId: string;
  clientDataJSONBase64Url: string;
  attestationObjectBase64Url: string;
}): ParsedRegistrationCredential {
  const clientDataBuf = fromBase64Url(params.clientDataJSONBase64Url);
  const clientData = JSON.parse(clientDataBuf.toString("utf8")) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientData.type !== "webauthn.create") {
    throw new Error("Invalid WebAuthn registration clientData type.");
  }
  if (clientData.challenge !== params.expectedChallenge) {
    throw new Error("WebAuthn registration challenge mismatch.");
  }
  if (
    !clientData.origin ||
    !params.expectedOrigins.includes(clientData.origin)
  ) {
    throw new Error("WebAuthn registration origin mismatch.");
  }

  const attBuf = fromBase64Url(params.attestationObjectBase64Url);
  const decodedAtt = decodeCborValue(attBuf).value as Map<unknown, unknown>;
  const authData = decodedAtt.get("authData");
  if (!Buffer.isBuffer(authData) || authData.length < 55) {
    throw new Error("Invalid WebAuthn authenticatorData.");
  }

  const rpIdHash = authData.subarray(0, 32);
  const expectedRpIdHash = createHash("sha256")
    .update(params.expectedRpId)
    .digest();
  if (!rpIdHash.equals(expectedRpIdHash)) {
    throw new Error("WebAuthn RP ID hash mismatch.");
  }

  const flags = authData[32]!;
  const userPresent = (flags & 0x01) !== 0;
  const hasAttestedCredentialData = (flags & 0x40) !== 0;
  const backedUp = (flags & 0x10) !== 0;
  const backupEligible = (flags & 0x08) !== 0;
  if (!userPresent || !hasAttestedCredentialData) {
    throw new Error("WebAuthn credential did not include attested public key.");
  }

  const signCount = authData.readUInt32BE(33);
  const credIdLen = authData.readUInt16BE(53);
  const credIdStart = 55;
  const credIdEnd = credIdStart + credIdLen;
  const credIdBytes = authData.subarray(credIdStart, credIdEnd);
  if (credIdBytes.length !== credIdLen) {
    throw new Error("Truncated credential ID in authenticatorData.");
  }

  const coseBytes = authData.subarray(credIdEnd);
  const coseDecoded = decodeCborValue(coseBytes).value;
  if (!(coseDecoded instanceof Map)) {
    throw new Error("Invalid COSE public key map.");
  }
  const { spkiPem } = coseKeyToPublicKey(coseDecoded);

  return {
    credentialId: toBase64Url(credIdBytes),
    publicKeyPem: spkiPem,
    counter: signCount,
    deviceType: backupEligible ? "multiDevice" : "singleDevice",
    backedUp,
  };
}

export function verifyAuthenticationPayload(params: {
  expectedChallenge: string;
  expectedOrigins: string[];
  expectedRpId: string;
  storedPublicKeyPem: string;
  storedCounter: number;
  clientDataJSONBase64Url: string;
  authenticatorDataBase64Url: string;
  signatureBase64Url: string;
}): { newCounter: number } {
  const clientDataBuf = fromBase64Url(params.clientDataJSONBase64Url);
  const clientData = JSON.parse(clientDataBuf.toString("utf8")) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };

  if (clientData.type !== "webauthn.get") {
    throw new Error("Invalid WebAuthn assertion clientData type.");
  }
  if (clientData.challenge !== params.expectedChallenge) {
    throw new Error("WebAuthn authentication challenge mismatch.");
  }
  if (
    !clientData.origin ||
    !params.expectedOrigins.includes(clientData.origin)
  ) {
    throw new Error("WebAuthn authentication origin mismatch.");
  }

  const authData = fromBase64Url(params.authenticatorDataBase64Url);
  if (authData.length < 37) {
    throw new Error("Invalid WebAuthn assertion authenticatorData.");
  }

  const rpIdHash = authData.subarray(0, 32);
  const expectedRpIdHash = createHash("sha256")
    .update(params.expectedRpId)
    .digest();
  if (!rpIdHash.equals(expectedRpIdHash)) {
    throw new Error("WebAuthn RP ID hash mismatch.");
  }

  const flags = authData[32]!;
  if ((flags & 0x01) === 0) {
    throw new Error("WebAuthn assertion missing user-present flag.");
  }

  const newCounter = authData.readUInt32BE(33);
  if (
    params.storedCounter > 0 &&
    newCounter > 0 &&
    newCounter <= params.storedCounter
  ) {
    throw new Error("WebAuthn signature counter rollback detected.");
  }

  const clientDataHash = createHash("sha256").update(clientDataBuf).digest();
  const signedData = Buffer.concat([authData, clientDataHash]);
  const signature = fromBase64Url(params.signatureBase64Url);

  const keyObj: KeyObject = createPublicKey(params.storedPublicKeyPem);
  const verifier = createVerify("SHA256");
  verifier.update(signedData);
  const verified = verifier.verify(keyObj, signature);

  if (!verified) {
    throw new Error("Invalid WebAuthn passkey signature.");
  }

  return { newCounter };
}
