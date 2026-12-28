import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_SDK = "D:/Projects/Desktop/FlxSuite/brand_kit/pip/flx-pip.js";
const TARGET_SDK = path.resolve(__dirname, "../src/vendor/flx-pip.js");

if (!fs.existsSync(SOURCE_SDK)) {
  console.error(`Source Pip SDK not found: ${SOURCE_SDK}`);
  process.exit(1);
}

fs.mkdirSync(path.dirname(TARGET_SDK), { recursive: true });
fs.copyFileSync(SOURCE_SDK, TARGET_SDK);
console.log(`Synced flx-pip.js (${fs.statSync(TARGET_SDK).size} bytes) -> ${TARGET_SDK}`);
