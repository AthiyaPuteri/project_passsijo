import fs from "node:fs";
import path from "node:path";

const cwd = process.cwd();
const checks = [
  {
    name: "Dimensi 1 — SPA Rewrite (vercel.json)",
    ok: () => {
      const p = path.join(cwd, "vercel.json");
      if (!fs.existsSync(p)) return false;
      const cfg = JSON.parse(fs.readFileSync(p, "utf-8"));
      return Array.isArray(cfg.rewrites) && cfg.rewrites.some((r) => r.destination === "/index.html");
    },
  },
  {
    name: "Dimensi 2 — Struktur Atomic Design (src/components/atoms/)",
    ok: () => fs.existsSync(path.join(cwd, "src", "components", "atoms")),
  },
  {
    name: "Dimensi 3 — Kebersihan .env.example (Nol Secret VITE_*)",
    ok: () => {
      const p = path.join(cwd, ".env.example");
      if (!fs.existsSync(p)) return false;
      const lines = fs
        .readFileSync(p, "utf-8")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"));
      return (
        lines.some((l) => l.startsWith("VITE_API_BASE_URL=")) &&
        !lines.some((l) => /(SECRET|PASSWORD|PRIVATE_KEY)/i.test(l.split("=")[0]))
      );
    },
  },
  {
    name: "Dimensi 4 — Manifest Squad & Data 100% Sintetis (mvp-manifest.json)",
    ok: () => {
      const p = path.join(cwd, "mvp-manifest.json");
      if (!fs.existsSync(p)) return false;
      const m = JSON.parse(fs.readFileSync(p, "utf-8"));
      return Boolean(m.squadName) && m.syntheticDataOnly === true && m.minTestsPassing >= 3;
    },
  },
];

let passed = 0;
console.log("=== AUDIT KESIAPAN WEB MVP ALP (4 DIMENSI) ===");
for (const c of checks) {
  const res = c.ok();
  console.log(`  [${res ? "PASS" : "FAIL"}] ${c.name}`);
  if (res) passed += 1;
}

if (passed < checks.length) {
  console.error(`Hasil: ${passed}/${checks.length} — Lengkapi item FAIL sebelum Demo ALP!`);
  process.exit(1);
}
console.log(`Hasil: ${passed}/${checks.length} — 100% SIAP DEMO MILESTONE ALP!`);
