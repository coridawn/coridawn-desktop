declare module "pngjs" {
  export class PNG {
    data: Buffer;
    width: number;
    height: number;
    static sync: {
      read(buffer: Buffer): PNG;
      write(png: PNG): Buffer;
    };
  }
}

declare module "jsqr" {
  export interface QRCode {
    binaryData: number[];
    data: string;
    chunks: unknown[];
    version: number;
    location: Record<string, unknown>;
  }
  export default function jsQR(
    data: Uint8ClampedArray,
    width: number,
    height: number,
    options?: {
      inversionAttempts?:
        | "dontInvert"
        | "onlyInvert"
        | "attemptBoth"
        | "invertFirst";
    },
  ): QRCode | null;
}
