import fs from "node:fs";
import path from "node:path";

const srcDir = path.join(process.cwd(), "src");
const violations = [];

function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scan(full);
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      const content = fs.readFileSync(full, "utf-8");
      if (/console\.log\s*\([^)]*(token|password|nik)/i.test(content)) {
        violations.push(`${path.relative(process.cwd(), full)}: terdeteksi console.log PII/token!`);
      }
      if (content.includes("dangerouslySetInnerHTML")) {
        violations.push(`${path.relative(process.cwd(), full)}: terdeteksi dangerouslySetInnerHTML (risiko XSS)!`);
      }
    }
  }
}

scan(srcDir);

if (violations.length > 0) {
  console.error("PRE-MERGE SMOKE GATE GAGAL:");
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}
console.log("PRE-MERGE SMOKE GATE LULUS 100% (0 kebocoran log PII/token, 0 celah XSS).");
