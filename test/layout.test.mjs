import assert from "node:assert/strict";
import {
  paperDims,
  resolveLayout,
  cellLongEdgeMm,
  preferredLengthUnit,
  resolveUnit,
  formatLength,
  unitToMm,
  buildPrintDocument,
  PRINT_LAYOUT,
} from "../dist/index.js";

assert.equal(preferredLengthUnit("nl-NL"), "cm");
assert.equal(preferredLengthUnit("en-US"), "inch");
assert.equal(resolveUnit("auto", "nl-NL"), "cm");
assert.equal(resolveUnit("mm", "en-US"), "mm");
assert.equal(formatLength(210, "cm"), "21.0 cm");
assert.equal(formatLength(25.4, "inch"), "1.0 in");
assert.equal(unitToMm(2, "cm"), 20);

const portrait = paperDims("a4", "portrait");
assert.equal(portrait.w, 210);
assert.equal(portrait.h, 297);
const landscape = paperDims("a4", "landscape");
assert.equal(landscape.w, 297);
assert.equal(landscape.h, 210);
const square = paperDims("20x20", "landscape");
assert.equal(square.w, 200);
assert.equal(square.h, 200);
const custom = paperDims("custom", "landscape", 180, 240);
assert.equal(custom.w, 240);
assert.equal(custom.h, 180);

const contact = resolveLayout("4x3");
assert.equal(contact.cols, 4);
assert.equal(contact.rows, 3);
const customGrid = resolveLayout("contact-custom", 6, 2);
assert.equal(customGrid.cols, 6);
assert.equal(customGrid.rows, 2);

const cell = cellLongEdgeMm(210, 297, 10, 4, 3, 2);
assert.equal(Math.round(cell), 91);

const html = buildPrintDocument({
  pageW: 210,
  pageH: 297,
  marginMm: 10,
  gapMm: 2,
  cols: 4,
  rows: 3,
  pages: [[{
    src: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
    captionLines: ["a.jpg", "12/21/2026"],
  }]],
  fitMode: "contain",
  showCaptions: true,
});
assert.match(html, /size: 210mm 297mm/);
assert.match(html, /padding: 10mm/);
assert.match(html, /gap: 2mm/);
assert.match(html, /class="sl-photo"/);
assert.match(html, /a\.jpg/);
assert.match(html, /12\/21\/2026/);
assert.match(html, /flex-direction: column/);
assert.doesNotMatch(html, /position: absolute; left: 0; right: 0; bottom: 0/);
assert.equal(PRINT_LAYOUT.captionFontPt, 9);

console.log("layout tests passed");
