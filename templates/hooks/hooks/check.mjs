#!/usr/bin/env node
// Hook entry point. Written in syntax that old Node versions can still parse, so that
// on a too-old runtime it warns instead of crashing: a crashing hook lets every
// action through without telling anyone. The logic lives in rules.mjs.
import { readFileSync } from 'fs';

var major = parseInt(process.versions.node.split('.')[0], 10);
if (major < 20) {
  process.stderr.write('__SLUG__: needs Node.js 20 or later (found ' + process.version + '), so this hook is OFF.\n');
  process.exit(1);
}

var input = '';
try { input = readFileSync(0, 'utf8'); } catch (e) { /* no input: nothing to check */ }

import('./rules.mjs')
  .then(function (r) {
    var out = r.run(input);
    if (out) process.stdout.write(JSON.stringify(out));
  })
  .catch(function (e) {
    process.stderr.write('__SLUG__: ' + (e && e.message) + ' (this action was not checked).\n');
    process.exit(1);
  });
