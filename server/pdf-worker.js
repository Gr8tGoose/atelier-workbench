// Runs in its own short-lived process so a hostile PDF cannot take the server
// with it. Reads the file on stdin and writes one JSON result on stdout.
import { fileURLToPath } from "node:url";
import { getDocument, VerbosityLevel } from "pdfjs-dist/legacy/build/pdf.mjs";

const MAX_PAGES = 100;
const MAX_CHARS = 400_000;
const asset = (name) =>
  fileURLToPath(new URL(`../node_modules/pdfjs-dist/${name}/`, import.meta.url));

async function read(bytes) {
  const task = getDocument({
    data: bytes,
    cMapUrl: asset("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: asset("standard_fonts"),
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: VerbosityLevel.ERRORS,
  });
  const doc = await task.promise;
  // Permissions are only present on encrypted files.
  if (await doc.getPermissions()) return { error: "encrypted" };
  if (doc.numPages > MAX_PAGES) return { error: "pages" };
  const pages = [];
  let total = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let text = "";
    for (const item of content.items) {
      if (typeof item.str !== "string") continue;
      text += item.str + (item.hasEOL ? "\n" : "");
      if (total + text.length > MAX_CHARS) return { error: "text" };
    }
    total += text.length;
    pages.push(text);
  }
  return { pages };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
let result;
try {
  result = await read(new Uint8Array(Buffer.concat(chunks)));
} catch (e) {
  result = { error: e?.name === "PasswordException" ? "encrypted" : "corrupt" };
}
process.stdout.write(JSON.stringify(result), () => process.exit(0));
