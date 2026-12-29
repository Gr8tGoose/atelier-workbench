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
test("JSON tools never round numbers or drop repeated keys silently", () => {
  const source = '{"2":12345678901234567890,"1":1e400,"a":1,"a":2,"e":[],"o":{}}';
  assert.equal(transform("json-minify", source), source);
  assert.equal(transform("json-minify", transform("json-format", source)), source);
  assert.match(transform("json-format", source), /"2": 12345678901234567890,\n/);
  assert.throws(() => transform("json-to-csv", '[{"id":12345678901234567890}]'), /rounded/);
  assert.throws(() => transform("json-to-csv", '[{"n":1e400}]'), /rounded/);
  assert.throws(() => transform("json-to-csv", '[{"a":1,"a":2}]'), /repeats/);
  assert.throws(() => transform("json-format", "[".repeat(101) + "]".repeat(101)), /nested/);
  assert.match(transform("json-to-csv", '[{"a":1.50,"b":-0.0,"c":1E3,"d":"a,\\"b"}]'), /"1.5","0","1000"/);
});
test("CSV round-trips exactly and keeps empty records", () => {
  const rows = [{ n: -2, f: "=1", g: "'\u200Bown", e: "" }, { n: 0, f: "", g: "", e: "" }];
  const back = transform("csv-to-json", transform("json-to-csv", JSON.stringify(rows)));
  assert.deepEqual(JSON.parse(back), rows.map((r) => ({ ...r, n: String(r.n) })));
  assert.match(writeCSV([{ n: -2 }]), /"-2"/);
  assert.deepEqual(readCSV('a\n""\n\nx\n'), [{ a: "" }, { a: "x" }]);
  assert.deepEqual(readCSV("a,b\n,\n"), [{ a: "", b: "" }]);
  assert.deepEqual(readCSV('\uFEFF"a"\n1'), [{ a: "1" }]);
  assert.equal(writeCSV([{ constructor: 1 }, { b: 2 }]), '"constructor","b"\r\n"1",""\r\n"","2"');
});
test("text tools keep non-English text and ignore trailing newlines", () => {
  assert.equal(transform("sort", "b\na\n"), "a\nb");
  assert.equal(transform("dedupe", "a\na\n\n"), "a");
  assert.equal(transform("slug", "Ørsted Café\n日本 語"), "ørsted-cafe\n日本-語");
  assert.throws(() => transform("base64-encode", "\uD800"), /Unicode/);
});
test("hostile HTML is read in linear time", () => {
  for (const page of ["<script>", "<a>", "<", "<a ", '<a b="', "<!--", "<h1>", "<title>"]) {
    const start = performance.now();
    inspectHTML(page.repeat(1_000_000 / page.length), "https://example.com");
    assert.ok(performance.now() - start < 2000, page);
  }
  const report = inspectHTML(
    '<a data-href="/no" href=/q?a=1&amp;b=2>x</a><meta content="it\'s" name=description><p>1 < 2 &amp;lt;</p><script>s="</scripts>";hide()</script>',
    "https://example.com",
  );
  assert.equal(report.links[0].url, "https://example.com/q?a=1&b=2");
  assert.equal(report.description, "it's");
  assert.equal(report.text, "x 1 < 2 &lt;");
  for (const ip of ["2002:7f00:1::1", "2001::1", "2001:db8::1", "203.0.113.5"])
    assert.equal(publicAddress(ip), false, ip);
  for (const ip of ["2001:4860:4860::8888", "2606:4700::1111", "2400:cb00::1"])
    assert.equal(publicAddress(ip), true, ip);
});
