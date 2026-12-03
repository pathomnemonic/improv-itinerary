#!/usr/bin/env python3
"""Regenerate src/dev/ondevice-cases.ts from the round 2 corpus file.

Usage: python3 tools/ondevice-score/extract-cases.py <path-to-simulated-travelers-gemini-2026-11-30.md>
The corpus of record lives in the apps goal files; the generated TS module
embeds it so the on device scoring harness can run inside the app WebView.
"""
import json
import re
import sys

src = open(sys.argv[1]).read()
cases = []
for chunk in re.split(r'^## ', src, flags=re.M)[1:]:
    tname = chunk.split('\n', 1)[0]
    for i, em in enumerate(re.split(r'^### Email ', chunk, flags=re.M)[1:], 1):
        title, _, body = em.partition('\n')
        cases.append({'traveler': tname, 'n': i, 'title': title.strip(), 'text': body.strip()})

out = [
    '// Round 2 simulated traveler corpus (Gemini generated, Nov 30, 2026),',
    '// embedded for the on device scoring harness. Source of record:',
    '// files/simulated-travelers-gemini-2026-11-30.md in the apps goal;',
    '// regenerate with tools/ondevice-score/extract-cases.py. All fictional.',
    '',
    'export interface OnDeviceCase {',
    '  id: string;',
    '  traveler: string;',
    '  title: string;',
    '  text: string;',
    '}',
    '',
    'export const ONDEVICE_CASES: OnDeviceCase[] = [',
]
for idx, c in enumerate(cases):
    tid = 'maren' if idx < 5 else 'kenji'
    out += [
        '  {',
        f"    id: '{tid}-{c['n']}',",
        f"    traveler: {json.dumps(c['traveler'])},",
        f"    title: {json.dumps(c['title'])},",
        f"    text: {json.dumps(c['text'])},",
        '  },',
    ]
out.append('];')
open('src/dev/ondevice-cases.ts', 'w').write('\n'.join(out) + '\n')
print(f'wrote {len(cases)} cases')
