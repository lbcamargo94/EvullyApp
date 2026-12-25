// Fails if any installed dependency (runtime, bundled or tooling) uses a strong copyleft license, which is
// incompatible with Evully's proprietary license (ARCHITECTURE.md §8).
// Usage: node scripts/check-licenses.mjs
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const BLOCKED = /\b(A?GPL|LGPL|SSPL|EUPL|OSL)\b/i;

// Build-only exception (ARCHITECTURE.md §9, 25/12/2026): Next.js installs sharp, whose libvips
// binaries are LGPL, as an optional dependency for next/image. The site is exported as static
// HTML and never uses next/image, so sharp runs nowhere and ships nowhere. The exception holds
// only while no site file imports next/image; this script fails otherwise.
const BUILD_ONLY = /^@img\/sharp-/;
const SITE = 'apps/site';

function siteFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', '.next', 'out'].includes(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return siteFiles(path);
    return /\.(tsx?|mjs|js)$/.test(entry.name) ? [path] : [];
  });
}

const usesNextImage = siteFiles(SITE).filter((file) =>
  /from\s+['"]next\/image['"]|images\s*:\s*\{/.test(readFileSync(file, 'utf8')),
);
if (usesNextImage.length) {
  for (const file of usesNextImage) {
    console.error(
      `blocked: ${file} uses next/image, which needs sharp (LGPL); see ARCHITECTURE.md §9`,
    );
  }
  process.exit(1);
}

const packages = JSON.parse(
  execSync('npm query "*"', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }),
);
const external = packages.filter((p) => !p.name?.startsWith('@evully/') && p.name !== 'evully');

const licenseOf = (p) =>
  typeof p.license === 'string' ? p.license : (p.license?.type ?? 'UNKNOWN');

const blocked = external.filter((p) => BLOCKED.test(licenseOf(p)) && !BUILD_ONLY.test(p.name));
const unknown = external.filter((p) => licenseOf(p) === 'UNKNOWN');

for (const p of unknown) console.warn(`warn: no license declared: ${p.name}@${p.version}`);
if (blocked.length) {
  for (const p of blocked) console.error(`blocked: ${p.name}@${p.version} (${licenseOf(p)})`);
  process.exit(1);
}
console.log(`ok: ${external.length} packages checked, no copyleft licenses`);
