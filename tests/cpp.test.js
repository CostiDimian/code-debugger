import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { repairLineBreaks, stripComments, tokenize } from "../src/utils/cpp.js";

const catalog = JSON.parse(fs.readFileSync(new URL("../src/data/problems.json", import.meta.url), "utf8"));
const typeOf = (code, text) => tokenize(code).find((t) => t.text === text)?.type;

test("tokenize is lossless on the whole catalog", () => {
  for (const p of catalog) assert.equal(tokenize(p.correct_code).map((t) => t.text).join(""), p.correct_code, p.id);
});

test("tokenize handles multi-line comments, escapes and headers", () => {
  assert.equal(typeOf("/* a\nint b */ int c;", "/* a\nint b */"), "cmt");
  assert.equal(typeOf('x = "\\\\"; int y;', '"\\\\"'), "str");
  assert.equal(typeOf("  #include <map>", " <map>"), "str");
  assert.equal(typeOf("a / b; // \"x", '// "x'), "cmt");
  assert.equal(typeOf("x = 1e-9;", "1e-9"), "num");
  assert.equal(typeOf("/* never closed\nint x;", "/* never closed\nint x;"), "cmt");
});

test("stripComments removes comments but not strings", () => {
  assert.equal(stripComments('int a; // BUG\n// gone\n\nstring s = "// kept";\n'), 'int a;\n\nstring s = "// kept";\n');
  assert.equal(stripComments("int/* x */a;\n/* one\ntwo */\nint b;"), "int a;\nint b;");
});

test("repairLineBreaks splits code glued to an include", () => {
  assert.equal(repairLineBreaks("#include <map> using namespace std;"), "#include <map>\nusing namespace std;");
  assert.equal(repairLineBreaks("#include <map> // ok\nint a;"), "#include <map> // ok\nint a;");
});

test("repairLineBreaks frees a brace swallowed by a comment, and only then", () => {
  assert.equal(repairLineBreaks("void f() { // TODO }"), "void f() { // TODO\n}");
  const fine = "// interval {a, b}\nint main() { return 0; }";
  assert.equal(repairLineBreaks(fine), fine);
  for (const p of catalog) assert.equal(repairLineBreaks(p.correct_code), p.correct_code, p.id);
});
