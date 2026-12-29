import { parse, serialize } from "parse5";

// A bounded HTML reader for the fixed selectors used by legacy inspection and
// project checks. This is deliberately not a general CSS selector engine.
export function load(source) {
  const document = parse(source),
    nodes = [],
    stack = [{ node: document, depth: 0 }];
  while (stack.length) {
    const { node, depth } = stack.pop();
    if (depth > 300 || nodes.length > 100000)
      throw new Error("HTML exceeds the inspection depth or node limit.");
    nodes.push(node);
    node.attribs = Object.fromEntries(
      (node.attrs || []).map((a) => [a.name, a.value]),
    );
    for (const child of [
      ...(node.childNodes || []),
      ...(node.content ? [node.content] : []),
    ].reverse())
      stack.push({ node: child, depth: depth + 1 });
  }
  const text = (node) => {
    let out = "",
      queue = [node];
    while (queue.length) {
      const n = queue.pop();
      if (n.nodeName === "#text") out += n.value;
      for (const c of (n.childNodes || []).slice().reverse()) queue.push(c);
    }
    return out;
  };
  const matches = (node, selector) => {
    if (!node.tagName) return false;
    const m = selector.match(/^([\w-]+|\*)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/);
    if (!m) throw new Error("Unsupported internal HTML selector.");
    return (
      (!m[1] || m[1] === "*" || node.tagName === m[1]) &&
      (!m[2] ||
        (Object.hasOwn(node.attribs, m[2]) &&
          (m[3] === undefined || node.attribs[m[2]] === m[3])))
    );
  };
  const wrap = (list) => ({
    length: list.length,
    toArray: () => list,
    map: (fn) => ({ get: () => list.map((n, i) => fn(i, n)) }),
    each(fn) {
      list.forEach((n, i) => fn(i, n));
      return this;
    },
    text: () => list.map(text).join(""),
    html: () => (list[0] ? serialize(list[0]) : null),
    attr(name, value) {
      if (value === undefined) return list[0]?.attribs[name];
      for (const n of list) {
        n.attribs[name] = String(value);
        const a = n.attrs.find((a) => a.name === name);
        if (a) a.value = String(value);
        else n.attrs.push({ name, value: String(value) });
      }
      return this;
    },
    removeAttr(name) {
      for (const n of list) {
        delete n.attribs[name];
        n.attrs = (n.attrs || []).filter((a) => a.name !== name);
      }
      return this;
    },
    remove() {
      for (const n of list) {
        const parent = n.parentNode;
        if (parent)
          parent.childNodes = parent.childNodes.filter((c) => c !== n);
      }
      return this;
    },
  });
  return (selector) =>
    typeof selector === "string"
      ? wrap(
          nodes.filter((n) =>
            selector.split(",").some((s) => matches(n, s.trim())),
          ),
        )
      : wrap(selector ? [selector] : []);
}
