import assert from "node:assert/strict";
import test from "node:test";
import { generateXlsx } from "./export";

test("generateXlsx creates an Open XML workbook with typed safe cells", () => {
  const workbook = generateXlsx(
    ["Description", "Amount", "Active"],
    [{ Description: "=1+1 & review\u0001", Amount: 125.5, Active: true }],
    { sheetName: "QA & Review" },
  );
  const view = new DataView(workbook.buffer, workbook.byteOffset);
  const decoder = new TextDecoder();
  const entries = new Map<string, string>();
  let offset = 0;

  assert.equal(view.getUint32(0, true), 0x0403_4b50);
  while (view.getUint32(offset, true) === 0x0403_4b50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameSize = view.getUint16(offset + 26, true);
    const extraSize = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const contentStart = nameStart + nameSize + extraSize;
    const name = decoder.decode(
      workbook.slice(nameStart, nameStart + nameSize),
    );
    assert.equal(method, 0, `${name} uses the ZIP store method`);
    entries.set(
      name,
      decoder.decode(workbook.slice(contentStart, contentStart + size)),
    );
    offset = contentStart + size;
  }

  const centralStart = offset;
  const centralNames: string[] = [];
  while (view.getUint32(offset, true) === 0x0201_4b50) {
    const nameSize = view.getUint16(offset + 28, true);
    const extraSize = view.getUint16(offset + 30, true);
    const commentSize = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const name = decoder.decode(
      workbook.slice(nameStart, nameStart + nameSize),
    );
    assert.equal(view.getUint32(localOffset, true), 0x0403_4b50);
    centralNames.push(name);
    offset = nameStart + nameSize + extraSize + commentSize;
  }

  const endOffset = offset;
  assert.equal(view.getUint32(endOffset, true), 0x0605_4b50);
  assert.deepEqual(centralNames, [...entries.keys()]);
  assert.equal(view.getUint16(endOffset + 10, true), entries.size);
  assert.equal(view.getUint32(endOffset + 12, true), endOffset - centralStart);
  assert.equal(view.getUint32(endOffset + 16, true), centralStart);
  assert.match(entries.get("xl/workbook.xml") ?? "", /name="QA &amp; Review"/);

  const sheet = entries.get("xl/worksheets/sheet1.xml") ?? "";
  assert.match(sheet, /t="inlineStr".*=1\+1 &amp; review\uFFFD/);
  assert.match(sheet, /<c r="B2"><v>125\.5<\/v><\/c>/);
  assert.match(sheet, /<c r="C2" t="b"><v>1<\/v><\/c>/);
});
