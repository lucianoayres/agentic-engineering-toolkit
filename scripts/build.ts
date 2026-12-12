// npm run build — writes every generated file (catalog.json, marketplace, plugin.json
// files, README sections, docs/compatibility.md) from goals/ and tools/*/tool.yaml.
// Refuses to build while the schema gate fails.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { formatFindings } from './lib/gates.ts';
import { generatedFiles } from './lib/generate.ts';
import { loadGoals, loadListings, loadTools } from './lib/model.ts';
import { checkSchema } from './lib/schema.ts';

export function build(root: string): string[] {
  const goals = loadGoals(root);
  const tools = loadTools(root);
  const listings = loadListings(root);
  const schema = checkSchema(root, goals, tools, listings);
  if (schema.length) throw new Error(`Fix these first:\n${formatFindings(schema)}`);
  const written: string[] = [];
  for (const [path, content] of generatedFiles(root, goals, tools, listings)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
    written.push(path);
  }
  return written;
}

if (import.meta.main) {
  try {
    const files = build(process.cwd());
    console.log(`Generated ${files.length} files.`);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
