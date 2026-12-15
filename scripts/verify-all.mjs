import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const scripts = [
  'verify-core-integrity.mjs',
  'verify-articles-keywords.mjs',
  'verify-articles-baseline.mjs',
  'verify-seo-links.mjs',
  'verify-security.mjs',
  'verify-disclosure-and-rules.mjs',
  'verify-originality.mjs',
  'verify-conversion-and-404.mjs'
];

for (const s of scripts) {
  console.log(`\n=== Running ${s} ===`);
  execFileSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit' });
}

console.log('\nALL QUALITY GATES (verify:all) PASSED CLEANLY.');
