import test from "node:test";
import assert from "node:assert/strict";
import { transform, readCSV, writeCSV } from "../shared/toolkit.js";
import { publicAddress, inspectHTML } from "../server/web-tools.js";
test("CSV conversion preserves long identifiers, quoted newlines and blocks malformed cells", () => {
  assert.deepEqual(readCSV('ID,Note\r\n9007199254740993,"a\nb"'), [
    { ID: "9007199254740993", Note: "a\nb" },
  ]);
  assert.throws(() => readCSV("a,a\n1,2"));
  assert.throws(() => readCSV('a\n"unterminated'));
  assert.throws(() => readCSV('a\n"x"tail'));
  assert.match(writeCSV([{ Name: "=SUM(1,2)" }]), /'\u200B=SUM/);
});
test("text tools preserve Unicode and chain deterministically", () => {
  const text = "é 😀";
  assert.equal(
    transform("base64-decode", transform("base64-encode", text)),
    text,
  );
  assert.equal(transform("dedupe", transform("trim", " b \n a\n b ")), "b\na");
  assert.throws(() => transform("url-decode", "%zz"));
  assert.throws(() => transform("json-format", "oops"));
});
test("website inspection rejects local addresses and returns inert content", () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "172.16.0.2",
    "192.168.1.1",
    "100.64.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(publicAddress(address), false, address);
  assert.equal(publicAddress("93.184.216.34"), true);
  const report = inspectHTML(
    '<title>Hi</title><h1>Welcome</h1><script>alert(1)</script><a href="/about">About</a><style>a{color:#ff00cc}</style>',
    "https://example.com",
  );
  assert.equal(report.title, "Hi");
  assert.equal(report.links[0].url, "https://example.com/about");
  assert.equal(report.text.includes("alert"), false);
  assert.deepEqual(report.colors, ["#ff00cc"]);
});
