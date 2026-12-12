// npm run check — runs every gate (schema, README layout, size, static scan, secrets,
// generated files up to date) over the repo. Exits 1 on any finding.
import { checkRepo, formatFindings } from './lib/gates.ts';

const findings = checkRepo(process.cwd());
if (findings.length) {
  console.error(formatFindings(findings));
  console.error(`\n${findings.length} problem(s).`);
  process.exit(1);
}
console.log('All gates pass.');
