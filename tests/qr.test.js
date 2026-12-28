"use strict";
// A real reader (jsQR) could read these three codes on December 28, 2026. This checks that they still come out the same.
const test = require("node:test"), assert = require("node:assert/strict"), crypto = require("node:crypto");
const { load } = require("./load.js");
load("qr.js");

const READ = [
  ["https://example.org/", 25, "b4d9d79e77bb5c3b"],
  ["https://example.org/#pa/east-broad-top-railroad", 33, "2d1dc9a0434300cf"],
  [`https://example.org/#pa/plan/${"aZ9-_x".repeat(40)}`, 65, "19f14fc425c5cf95"],
];
test("the codes are the ones that a reader could read", () => {
  for (const [text, size, print] of READ) {
    const grid = window.qr.draw(text);
    assert.equal(grid.length, size);
    assert.equal(crypto.createHash("sha256").update(grid.map((row) => row.join("")).join("\n")).digest("hex").slice(0, 16), print, text);
  }
});
test("what is too long for a code gives none", () => assert.equal(window.qr.draw("x".repeat(700)), null));
