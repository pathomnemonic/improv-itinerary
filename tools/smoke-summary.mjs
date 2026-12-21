/* Web smoke summary writer for the device farm workflow.

   Reads the route smoke logs the farm's web smoke job captured and writes
   a plain words markdown summary for the job summary: per size, either
   clean, or the name of every route with findings and what the findings
   said. A missing log is reported as missing, never as a pass.

   Usage:
     node tools/smoke-summary.mjs phone=route-smoke-phone.log \
       tablet=route-smoke-tablet.log desktop=route-smoke-desktop.log

   Each argument is a label and a log path joined by "=". The labels name
   the sizes in the summary, in the order given. */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// One route smoke log becomes a list of checks: a name, how many findings
// it had, and the finding lines themselves. Route lines carry a character
// count ("trip:today  1234 chars 2 finding(s)"); the extra groups after
// them (the re render check) carry only the finding count. Finding lines
// are the indented lines that follow a check line.
export function parseSmokeLog(text) {
  const checks = [];
  let current = null;
  for (const line of text.split('\n')) {
    const route = line.match(/^(\S+)\s+\d+ chars (ok|(\d+) finding\(s\))\s*$/);
    const group = line.match(/^(\S+)\s+(\d+) finding\(s\)\s*$/);
    if (route) {
      current = { name: route[1], findings: [] };
      checks.push(current);
      continue;
    }
    if (group && !line.startsWith('route smoke')) {
      current = { name: group[1], findings: [] };
      checks.push(current);
      continue;
    }
    if (current && /^ {4}\S/.test(line)) {
      current.findings.push(line.trim());
    }
  }
  return checks.filter((c) => c.findings.length > 0);
}

export function summarizeSmoke(logs) {
  const lines = [];
  lines.push('## Web smoke');
  lines.push('');
  lines.push('Route smoke ran STRICT at phone (440x956), tablet (820x1180), and desktop (1440x900).');
  for (const log of logs) {
    lines.push('');
    if (log.text === null) {
      lines.push(capitalize(log.label) + ': the log for this size is missing, so nothing can be reported for it.');
      continue;
    }
    const failing = parseSmokeLog(log.text);
    if (failing.length === 0) {
      lines.push(capitalize(log.label) + ': clean. Every route loaded with no findings.');
    } else {
      lines.push(capitalize(log.label) + ': ' + failing.length + ' check(s) with findings:');
      for (const check of failing) {
        for (const finding of check.findings) {
          lines.push('- ' + check.name + ': ' + finding);
        }
      }
    }
  }
  return lines.join('\n') + '\n';
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const logs = process.argv.slice(2).map((arg) => {
    const eq = arg.indexOf('=');
    const label = eq === -1 ? arg : arg.slice(0, eq);
    const file = eq === -1 ? arg : arg.slice(eq + 1);
    let text = null;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      text = null;
    }
    return { label, text };
  });
  process.stdout.write(summarizeSmoke(logs));
}
