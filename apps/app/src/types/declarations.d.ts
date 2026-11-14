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
    chunks: any[];
    version: number;
    location: any;
  }
  export default function jsQR(
    data: Uint8ClampedArray,
    width: number,
    height: number,
    options?: any
  ): QRCode | null;
}
