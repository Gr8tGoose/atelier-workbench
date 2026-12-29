// Create or reset an account: node server/add-user.js <name> <admin|editor|viewer>
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { openStore } from "./store.js";
import { saveUser } from "./auth.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [name, role] = process.argv.slice(2);
if (!name || !role) {
  console.error("Usage: node server/add-user.js <name> <admin|editor|viewer>");
  process.exit(1);
}
let password = process.env.ATELIER_PASSWORD;
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  process.stdout.write("Password (12+ characters, not shown): ");
  rl._writeToOutput = () => {};
  password = await rl.question("");
  rl.close();
  process.stdout.write("\n");
}
saveUser(openStore(process.env.ATELIER_DATA_DIR || path.join(root, "data")), name, password, role);
console.log(`Saved ${role} account "${name}".`);
