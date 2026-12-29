import test from "node:test";
import assert from "node:assert/strict";
import { load } from "../server/html.js";
test("bounded HTML reader preserves inspection selectors, text, attributes and safe removal", () => {
  const $ = load(
    '<title>Example &amp; title</title><style>body{color:#123456}</style><body><h1>Hello <em>world</em></h1><a href="/next" onclick="bad()">Next</a><form action="/post"><button>Go</button></form><script>bad()</script></body>',
  );
  assert.equal($("title").text(), "Example & title");
  assert.equal($("h1,h2,h3").length, 1);
  assert.equal($("a[href]").text(), "Next");
  assert.equal($("[onclick]").length, 1);
  $("script,style").remove();
  $("a").removeAttr("onclick").attr("href", "https://example.com/next");
  $("form").removeAttr("action");
  $("button").attr("type", "button");
  const html = $("body").html();
  assert.match(html, /<h1>Hello <em>world<\/em><\/h1>/);
  assert.match(html, /href="https:\/\/example.com\/next"/);
  assert.match(html, /type="button"/);
  assert.ok(!html.includes("bad()"));
  assert.ok(!html.includes("action="));
  assert.deepEqual(
    $("h1")
      .map((_, n) => ({ tag: n.tagName, text: $(n).text() }))
      .get(),
    [{ tag: "h1", text: "Hello world" }],
  );
});
test("HTML reader refuses deeply nested inputs", () =>
  assert.throws(
    () => load("<div>".repeat(400) + "x" + "</div>".repeat(400)),
    /depth/,
  ));
