export function planFiles(files, options = {}) {
  if (!files.length || files.length > 100)
    throw Error("Choose between 1 and 100 files.");
  if (files.reduce((total, f) => total + f.size, 0) > 25000000)
    throw Error("Use up to 25 MB of files per batch.");
  const seen = new Set();
  return files.map((file, index) => {
    const dot = file.name.lastIndexOf("."),
      stem = dot > 0 ? file.name.slice(0, dot) : file.name,
      extension = dot > 0 ? file.name.slice(dot) : "";
    let base = options.find
      ? stem.split(options.find).join(options.replace || "")
      : stem;
    if (options.lowercase) base = base.toLowerCase();
    const name = `${options.prefix || ""}${options.numbered ? String(index + 1).padStart(3, "0") + "-" : ""}${base}${extension}`;
    if (
      !name.trim() ||
      name === "." ||
      name === ".." ||
      /[\\/\x00-\x1f:]/.test(name) ||
      name.length > 180 ||
      /[. ]$/.test(name)
    )
      throw Error(
        "Names must be below 180 characters, with no paths, control characters, colons or trailing dots/spaces.",
      );
    if (
      new TextEncoder().encode(name).length > 240 ||
      /[<>"|?*]/.test(name) ||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
    )
      throw Error(
        `The output name “${name}” is not portable. Shorten it or change the naming rule.`,
      );
    const normalized = name.normalize("NFC").toLowerCase();
    if (seen.has(normalized))
      throw Error(
        `The output name “${name}” is repeated. Add numbering or change the naming rule.`,
      );
    seen.add(normalized);
    return { original: file.name, name, size: file.size };
  });
}
export function decodeTextFile(buffer, name) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    if (text.includes("\0")) throw Error();
    return text;
  } catch {
    throw Error(
      `“${name}” is not a UTF-8 text file. Convert its encoding before combining it.`,
    );
  }
}
