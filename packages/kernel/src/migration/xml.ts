/**
 * Minimal, dependency-free XML parser for TallyPrime export/collection responses.
 *
 * Tally's XML dialect is well-formed but uses element names containing dots
 * (`LEDGERENTRIES.LIST`, `NAME.LIST`), attributes with either quote style, CDATA for
 * narration text, and numeric character references. We parse to a tiny DOM so the
 * mapper never relies on element order.
 *
 * Deliberately not a general XML implementation: no namespace resolution, no DTD
 * entity expansion (DOCTYPE is skipped). That is safe here because the input is
 * Tally's own machine format, and any malformed document is rejected with an error
 * that the importer quarantines rather than partially interpreting.
 */

export interface XmlNode {
  /** Local tag name as written (case preserved; helpers compare case-insensitively). */
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

export function decodeXmlEntities(value: string): string {
  return value.replace(
    /&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g,
    (whole, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      if (entity.startsWith("#")) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
      }
      return ENTITIES[entity.toLowerCase()] ?? whole;
    },
  );
}

export class XmlParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XmlParseError";
  }
}

/**
 * Decodes raw uploaded bytes from Windows/Mac/Linux ERP exports.
 * Handles UTF-16 LE/BE (with or without BOM — common in Tally.ERP 9 on Windows)
 * as well as UTF-8 (with or without BOM).
 */
export function decodeErpBuffer(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
    return buffer.subarray(2).toString("utf16le");
  }
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.from(buffer.subarray(2));
    swapped.swap16();
    return swapped.toString("utf16le");
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
  ) {
    return buffer.subarray(3).toString("utf8");
  }
  // Heuristic for BOM-less UTF-16 LE / BE ASCII headers (e.g. "<\0E\0N\0V...")
  if (buffer.length >= 4) {
    if (
      buffer[0] !== 0 &&
      buffer[1] === 0 &&
      buffer[2] !== 0 &&
      buffer[3] === 0
    ) {
      return buffer.toString("utf16le");
    }
    if (
      buffer[0] === 0 &&
      buffer[1] !== 0 &&
      buffer[2] === 0 &&
      buffer[3] !== 0
    ) {
      const evenLen = buffer.length - (buffer.length % 2);
      const swapped = Buffer.from(buffer.subarray(0, evenLen));
      swapped.swap16();
      return swapped.toString("utf16le");
    }
  }
  const text = buffer.toString("utf8");
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Removes illegal XML 1.0 control characters and disallowed numeric character
 * references emitted by Tally/BUSY while keeping tabs, newlines, and `&#4;`,
 * and normalizing `&#4; Primary` → `Primary`.
 */
export function cleanTallyXml(raw: string): string {
  const withoutNumeric = raw.replace(
    /&#(x[0-9a-fA-F]+|\d+);/g,
    (whole, body: string) => {
      const code =
        body.startsWith("x") || body.startsWith("X")
          ? Number.parseInt(body.slice(1), 16)
          : Number.parseInt(body, 10);
      if (!Number.isFinite(code)) return "";
      if (
        code === 4 ||
        code === 9 ||
        code === 10 ||
        code === 13 ||
        (code >= 32 && code !== 0x7f)
      ) {
        return whole;
      }
      return "";
    },
  );
  let out = "";
  for (let i = 0; i < withoutNumeric.length; i += 1) {
    const code = withoutNumeric.charCodeAt(i);
    if (
      code === 4 ||
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code !== 0x7f)
    ) {
      out += withoutNumeric[i]!;
    }
  }
  const normalized = out.replace(
    new RegExp(
      `(?:&#0*4;|&#x0*4;|${String.fromCharCode(4)})\\s*Primary\\b`,
      "gi",
    ),
    "Primary",
  );
  return normalized.charCodeAt(0) === 0xfeff ? normalized.slice(1) : normalized;
}

/** Parses a document and returns its root element. Throws XmlParseError on malformed input. */
export function parseXml(source: string): XmlNode {
  const src = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let i = 0;

  const appendText = (value: string) => {
    const top = stack[stack.length - 1];
    if (top && value) top.text += decodeXmlEntities(value);
  };

  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt === -1) {
      appendText(src.slice(i));
      break;
    }
    if (lt > i) appendText(src.slice(i, lt));

    if (src.startsWith("<!--", lt)) {
      const end = src.indexOf("-->", lt + 4);
      if (end === -1) throw new XmlParseError("Unterminated comment");
      i = end + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const end = src.indexOf("]]>", lt + 9);
      if (end === -1) throw new XmlParseError("Unterminated CDATA section");
      const top = stack[stack.length - 1];
      if (top) top.text += src.slice(lt + 9, end);
      i = end + 3;
      continue;
    }
    if (src.startsWith("<?", lt)) {
      const end = src.indexOf("?>", lt + 2);
      if (end === -1)
        throw new XmlParseError("Unterminated processing instruction");
      i = end + 2;
      continue;
    }
    if (src.startsWith("<!", lt)) {
      // DOCTYPE / declarations: skip to the closing '>' (Tally never nests these).
      const end = src.indexOf(">", lt + 2);
      if (end === -1) throw new XmlParseError("Unterminated declaration");
      i = end + 1;
      continue;
    }

    const end = findTagEnd(src, lt + 1);
    if (end === -1) throw new XmlParseError("Unterminated tag");
    const raw = src.slice(lt + 1, end);
    i = end + 1;

    if (raw.startsWith("/")) {
      const name = raw.slice(1).trim().toLowerCase();
      const top = stack.pop();
      if (!top) throw new XmlParseError(`Unexpected closing tag </${name}>`);
      if (top.name.toLowerCase() !== name) {
        throw new XmlParseError(
          `Mismatched closing tag </${name}>, expected </${top.name}>`,
        );
      }
      continue;
    }

    const selfClosing = raw.endsWith("/");
    const body = selfClosing ? raw.slice(0, -1) : raw;
    const space = body.search(/\s/);
    const name = (space === -1 ? body : body.slice(0, space)).trim();
    if (!name) throw new XmlParseError("Empty tag name");

    const node: XmlNode = {
      name,
      attrs: space === -1 ? {} : parseAttributes(body.slice(space)),
      children: [],
      text: "",
    };

    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(node);
    else if (!root) root = node;
    else throw new XmlParseError("Multiple root elements");

    if (!selfClosing) stack.push(node);
  }

  if (stack.length > 0)
    throw new XmlParseError(`Unclosed tag <${stack[stack.length - 1]!.name}>`);
  if (!root) throw new XmlParseError("No root element");
  return root;
}

function findTagEnd(src: string, from: number): number {
  let quote: string | null = null;
  for (let i = from; i < src.length; i++) {
    const ch = src[i]!;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      return i;
    }
  }
  return -1;
}

function parseAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    attrs[match[1]!.toLowerCase()] = decodeXmlEntities(
      match[3] ?? match[4] ?? "",
    );
  }
  return attrs;
}

/** All direct children with a matching tag name (case-insensitive). */
export function childNodes(node: XmlNode, ...names: string[]): XmlNode[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  return node.children.filter((c) => wanted.has(c.name.toLowerCase()));
}

/** First direct child with a matching tag name. */
export function childNode(
  node: XmlNode,
  ...names: string[]
): XmlNode | undefined {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  return node.children.find((c) => wanted.has(c.name.toLowerCase()));
}

function directText(node: XmlNode, name: string): string | undefined {
  const found = childNode(node, name);
  if (!found) return undefined;
  const text = found.text.trim();
  return text === "" ? undefined : text;
}

/**
 * Text of the first direct child among `names`. When a list wrapper is passed
 * (`NAME.LIST`), its first non-empty child value is returned.
 */
export function tagText(node: XmlNode, ...names: string[]): string | undefined {
  for (const name of names) {
    const direct = directText(node, name);
    if (direct !== undefined) return direct;
    const wrapper = childNode(node, `${name}.LIST`);
    if (wrapper) {
      const values = wrapper.children
        .map((c) => c.text.trim())
        .filter((t) => t !== "");
      if (values.length > 0) return values[0];
      const inline = wrapper.text.trim();
      if (inline) return inline.split("\n")[0]!.trim();
    }
  }
  return undefined;
}

/** All values of a repeated element or list wrapper, in document order. */
export function tagList(node: XmlNode, ...names: string[]): string[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const out: string[] = [];
  for (const child of node.children) {
    const lower = child.name.toLowerCase();
    if (wanted.has(lower)) {
      const text = child.text.trim();
      if (text) out.push(text);
      continue;
    }
    if (lower.endsWith(".list") && wanted.has(lower.slice(0, -5))) {
      const inline = child.text.trim();
      if (inline)
        out.push(
          ...inline
            .split("\n")
            .map((t) => t.trim())
            .filter(Boolean),
        );
      for (const grand of child.children) {
        const text = grand.text.trim();
        if (text) out.push(text);
      }
    }
  }
  return out;
}

/** Recursively collects all nodes whose tag matches, in document order. */
export function findNodes(node: XmlNode, ...names: string[]): XmlNode[] {
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const out: XmlNode[] = [];
  const walk = (current: XmlNode) => {
    for (const child of current.children) {
      if (wanted.has(child.name.toLowerCase())) out.push(child);
      walk(child);
    }
  };
  walk(node);
  return out;
}

/** Converts a node to a plain JSON-safe value, retaining every Tally field. */
export function nodeToJson(node: XmlNode): unknown {
  if (node.children.length === 0) {
    return node.text.trim() === "" ? null : node.text.trim();
  }
  const grouped: Record<string, unknown> = {};
  for (const child of node.children) {
    const key = child.name;
    const value = nodeToJson(child);
    if (key in grouped) {
      const existing = grouped[key];
      if (Array.isArray(existing)) existing.push(value);
      else grouped[key] = [existing, value];
    } else {
      grouped[key] = value;
    }
  }
  if (node.text.trim() !== "") grouped["#text"] = node.text.trim();
  return grouped;
}
