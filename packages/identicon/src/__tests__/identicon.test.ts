import { describe, expect, it } from "vitest";
import {
  identiconDataUri,
  identiconSprite,
  identiconSvg,
  md5Hex,
} from "../index";

const row = (pattern: string): boolean[] =>
  [...pattern].map((pixel) => pixel === "#");

describe("@indisoftpro/identicon: MD5", () => {
  it("matches RFC 1321 test vectors", () => {
    expect(md5Hex("")).toBe("d41d8cd98f00b204e9800998ecf8427e");
    expect(md5Hex("abc")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(md5Hex("The quick brown fox jumps over the lazy dog")).toBe(
      "9e107d9d372bb6826bd81d3542a419d6",
    );
  });

  it("hashes a string and its UTF-8 bytes identically", () => {
    const text = "Sharma Electricals & Traders ₹";
    expect(md5Hex(text)).toBe(md5Hex(new TextEncoder().encode(text)));
  });
});

describe("@indisoftpro/identicon: GitHub-compatible sprite", () => {
  it("reproduces GitHub's identicon for user 6104 exactly", () => {
    const sprite = identiconSprite("6104");

    expect(sprite.cells).toEqual([
      row("#####"),
      row("#.#.#"),
      row("##.##"),
      row("#####"),
      row("#####"),
    ]);
    expect(sprite.color).toBe("#83d6a7");
  });

  it("mirrors every row around the centre column", () => {
    for (const seed of ["6104", "Acme Solutions Ltd", "company_123", "0"]) {
      for (const line of identiconSprite(seed).cells) {
        expect(line).toHaveLength(5);
        expect(line[0]).toBe(line[4]);
        expect(line[1]).toBe(line[3]);
      }
    }
  });

  it("is deterministic and seed-sensitive", () => {
    expect(identiconSprite("Acme Solutions Ltd")).toEqual(
      identiconSprite("Acme Solutions Ltd"),
    );
    expect(identiconSprite("Acme Solutions Ltd").color).toBe(
      identiconSprite("Acme Solutions Ltd").color,
    );
    expect(identiconSvg("Acme Solutions Ltd")).not.toBe(
      identiconSvg("Acme Solutions Pvt Ltd"),
    );
  });

  it("treats numeric and string seeds identically", () => {
    expect(identiconSprite(6104)).toEqual(identiconSprite("6104"));
  });
});

describe("@indisoftpro/identicon: SVG output", () => {
  it("renders a 6x6 viewBox on GitHub's grey background", () => {
    const svg = identiconSvg("6104");

    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('width="420"');
    expect(svg).toContain('height="420"');
    expect(svg).toContain('viewBox="0 0 6 6"');
    expect(svg).toContain('fill="#f0f0f0"');
    expect(svg).toContain('fill="#83d6a7"');
    expect(svg.match(/<rect /g)).toHaveLength(9); // 1 background + 8 merged runs
  });

  it("honours size and background overrides", () => {
    const svg = identiconSvg("6104", { size: 128, background: "#ffffff" });

    expect(svg).toContain('width="128"');
    expect(svg).toContain('height="128"');
    expect(svg).toContain('fill="#ffffff"');
  });

  it("falls back to safe defaults for invalid options", () => {
    const svg = identiconSvg("6104", {
      size: -1,
      background: '"></svg><script>',
    });

    expect(svg).toContain('width="420"');
    expect(svg).toContain('fill="#f0f0f0"');
    expect(svg).not.toContain("<script>");
  });

  it("returns a decodable base64 data URI", () => {
    const uri = identiconDataUri("6104", { size: 64 });

    expect(uri.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const svg = Buffer.from(uri.split(",")[1]!, "base64").toString("utf-8");
    expect(svg).toBe(identiconSvg("6104", { size: 64 }));
  });
});
