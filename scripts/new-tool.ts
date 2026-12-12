// npm run new -- <slug> --type <type> --goal <goal> --name "<Name>" --job "<One sentence.>"
// Scaffolds tools/<slug>/ from its template, then regenerates the catalog and README.
import { parseArgs } from 'node:util';
import { build } from './build.ts';
import { TYPES, type ToolType } from './lib/model.ts';
import { scaffold } from './lib/scaffold.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { type: { type: 'string' }, goal: { type: 'string' }, name: { type: 'string' }, job: { type: 'string' } },
});
const [slug] = positionals;
if (!slug || !values.type || !values.goal || !values.name || !values.job) {
  console.error(`Usage: npm run new -- <slug> --type <${TYPES.join('|')}> --goal <goal> --name "<Name>" --job "<One sentence.>"`);
  process.exit(1);
}
try {
  const dir = scaffold(process.cwd(), { slug, type: values.type as ToolType, goal: values.goal, name: values.name, job: values.job });
  build(process.cwd());
  console.log(`Created ${dir}. Next: replace the template logic, the example output and the tests.`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
