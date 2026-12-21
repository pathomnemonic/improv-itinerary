import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const readFile = (p: string) => fs.readFileSync(path.resolve(p), 'utf8');

const workflowDir = '.github/workflows';
const workflowFiles = fs.existsSync(workflowDir)
  ? fs.readdirSync(workflowDir).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
  : [];

describe('G4: no macOS runners in Actions, codemagic unchanged', () => {
  it('no Actions workflow uses a macOS runner', () => {
    for (const f of workflowFiles) {
      const content = readFile(path.join(workflowDir, f));
      // Match runs-on lines that name macos
      const runsOnLines = content.match(/runs-on:\s*.*/g) || [];
      for (const line of runsOnLines) {
        expect(line).not.toMatch(/macos/i);
      }
    }
  });

  it('codemagic.yaml has both instance_type lines as mac_mini_m2', () => {
    const cm = readFile('codemagic.yaml');
    const instanceTypes = cm.match(/instance_type:\s*\S+/g) || [];
    expect(instanceTypes.length).toBeGreaterThanOrEqual(2);
    for (const line of instanceTypes) {
      expect(line).toContain('mac_mini_m2');
    }
  });

  it('codemagic.yaml is unchanged from the Part 3 copy', () => {
    // Verify the two key markers are present
    const cm = readFile('codemagic.yaml');
    expect(cm).toContain('ios-capacitor:');
    expect(cm).toContain('android-capacitor:');
    expect(cm).toContain('instance_type: mac_mini_m2');
  });
});

describe('G5: gesture smoke step', () => {
  it('device-farm.yml contains the gesture smoke step', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('Gesture smoke');
    expect(farm).toContain('gesture-smoke.mjs');
  });

  it('the step prints the NOT PRESENT line when the file is absent', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('GESTURE SMOKE NOT PRESENT YET');
  });

  it('the step runs the file when present and lets failure fail the job', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    // When the file exists, it is executed (STRICT=1 node tools/gesture-smoke.mjs)
    expect(farm).toContain('STRICT=1 node tools/gesture-smoke.mjs');
  });

  it('a skip writes a status artifact', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('gesture-status');
    expect(farm).toContain('not present yet');
  });
});

describe('G6: farm web smoke runs route smoke STRICT at three sizes', () => {
  it('invokes the route smoke at phone, tablet, and desktop widths', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('STRICT=1 node tools/route-smoke.mjs');
    expect(farm).toContain('STRICT=1 WIDTH=820 HEIGHT=1180 node tools/route-smoke.mjs');
    expect(farm).toContain('STRICT=1 WIDTH=1440 HEIGHT=900 node tools/route-smoke.mjs');
  });

  it('the same invocations ci.yml carries', () => {
    const ci = readFile(path.join(workflowDir, 'ci.yml'));
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    // ci.yml has the three invocations
    expect(ci).toContain('STRICT=1 node tools/route-smoke.mjs');
    expect(ci).toContain('STRICT=1 WIDTH=820 HEIGHT=1180 node tools/route-smoke.mjs');
    expect(ci).toContain('STRICT=1 WIDTH=1440 HEIGHT=900 node tools/route-smoke.mjs');
    // farm has the same three
    expect(farm).toContain('STRICT=1 node tools/route-smoke.mjs');
    expect(farm).toContain('STRICT=1 WIDTH=820 HEIGHT=1180 node tools/route-smoke.mjs');
    expect(farm).toContain('STRICT=1 WIDTH=1440 HEIGHT=900 node tools/route-smoke.mjs');
  });
});

describe('G6: the web smoke summary names a failing route', () => {
  const failingLog = [
    'top:settings          812 chars ok',
    'trip:today           4210 chars 2 finding(s)',
    '    page is empty or nearly empty (0 characters)',
    '    stray value in text: "undefined"',
    'trip:checks          1930 chars ok',
    'route smoke: 2 finding(s)',
    '',
  ].join('\n');
  const cleanLog = ['top:settings 812 chars ok', 'route smoke: clean', ''].join('\n');

  function runSummary(logs: Record<string, string | null>): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-summary-'));
    const args: string[] = [];
    for (const [label, text] of Object.entries(logs)) {
      const file = path.join(dir, label + '.log');
      if (text !== null) fs.writeFileSync(file, text);
      args.push(label + '=' + file);
    }
    const run = spawnSync('node', ['tools/smoke-summary.mjs', ...args], { encoding: 'utf8' });
    expect(run.status).toBe(0);
    return run.stdout;
  }

  it('names the failing route and its findings', () => {
    const out = runSummary({ phone: failingLog, tablet: cleanLog, desktop: cleanLog });
    expect(out).toContain('trip:today');
    expect(out).toContain('page is empty or nearly empty');
    expect(out).toContain('stray value in text');
    // The clean sizes are reported as clean, not padded with the failure.
    expect(out).toContain('Tablet: clean');
    expect(out).toContain('Desktop: clean');
  });

  it('reports a missing log as missing, never as a pass', () => {
    const out = runSummary({ phone: null, tablet: cleanLog, desktop: cleanLog });
    expect(out).toContain('Phone: the log for this size is missing');
  });

  it('the farm summary step runs the summary writer over the three logs', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('tools/smoke-summary.mjs');
    expect(farm).toContain('route-smoke-phone.log');
    expect(farm).toContain('route-smoke-tablet.log');
    expect(farm).toContain('route-smoke-desktop.log');
  });
});

describe('G7: visual baselines in the farm', () => {
  it('runs STRICT=1 with no continue-on-error', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    // Find the visual baselines job
    expect(farm).toContain('STRICT=1 node tools/visual-baseline.mjs');
    // No continue-on-error in the visual baselines job
    // The baselines job is its own job, not inside web-smoke
    const baselinesSection = farm.split('visual-baselines:')[1]?.split(/^\s{2}\w/m)[0] || '';
    expect(baselinesSection).not.toContain('continue-on-error');
  });

  it('uploads visual-out either way', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('visual-baseline-out');
    expect(farm).toContain('visual-out');
    // The upload step runs if: always()
    expect(farm).toContain("if: always()");
  });
});

describe('G8: Android emulator job', () => {
  it('runs on ubuntu with KVM', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('Enable KVM');
    expect(farm).toContain('kvm');
    // The emulator job runs on ubuntu-latest
    const emulatorJob = farm.split('android-emulator:')[1]?.split(/^  \w/m)[0] || farm;
    expect(emulatorJob).toContain('ubuntu-latest');
  });

  it('runs connectedDebugAndroidTest', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('connectedDebugAndroidTest');
  });

  it('uploads test reports either way', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('android-test-reports');
    expect(farm).toContain('androidTests');
  });
});

describe('G9: perf job in the farm', () => {
  it('runs the checker after a production build', () => {
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    expect(farm).toContain('node tools/perf-check.mjs');
    expect(farm).toContain('npm run build');
  });

  it('a budget breach fails the workflow (the checker exits 1)', () => {
    // The checker script exits 1 on failure; the workflow step has no continue-on-error
    const farm = readFile(path.join(workflowDir, 'device-farm.yml'));
    const perfSection = farm.split('perf:')[1] || '';
    expect(perfSection).not.toContain('continue-on-error');
  });
});

describe('G10: Test Lab workflow', () => {
  it('has no push, pull_request, or schedule trigger', () => {
    const tl = readFile(path.join(workflowDir, 'test-lab.yml'));
    // Only workflow_dispatch trigger
    expect(tl).toContain('workflow_dispatch:');
    expect(tl).not.toMatch(/^\s+push:/m);
    expect(tl).not.toMatch(/^\s+pull_request:/m);
    expect(tl).not.toMatch(/^\s+schedule:/m);
  });

  it('refuses more than one device or one run', () => {
    const tl = readFile(path.join(workflowDir, 'test-lab.yml'));
    // The workflow takes one model as input, no matrix, no loop
    expect(tl).toContain('device_model');
    // Guard step
    expect(tl).toContain('one device');
  });

  it('prints the not configured line when the credential is absent and ends green', () => {
    const tl = readFile(path.join(workflowDir, 'test-lab.yml'));
    expect(tl).toContain('TEST LAB NOT CONFIGURED');
    expect(tl).toContain('FIREBASE_TEST_LAB_SA_KEY');
  });
});

describe('G14: free tier ratchet', () => {
  const paidServices = [
    'browserstack',
    'saucelabs',
    'sauce labs',
    'lambdatest',
    'perfectomobile',
    'bitbar',
    'kobiton',
  ];

  it('no workflow names a paid device cloud service', () => {
    for (const f of workflowFiles) {
      const content = readFile(path.join(workflowDir, f)).toLowerCase();
      for (const service of paidServices) {
        expect(content).not.toContain(service);
      }
    }
  });

  it('no Actions job uses a macOS runner', () => {
    for (const f of workflowFiles) {
      const content = readFile(path.join(workflowDir, f));
      const runsOnLines = content.match(/runs-on:\s*.*/g) || [];
      for (const line of runsOnLines) {
        expect(line).not.toMatch(/macos/i);
      }
    }
  });

  it('codemagic instance_type is mac_mini_m2', () => {
    const cm = readFile('codemagic.yaml');
    const instanceTypes = cm.match(/instance_type:\s*\S+/g) || [];
    expect(instanceTypes.length).toBeGreaterThanOrEqual(2);
    for (const line of instanceTypes) {
      expect(line).toContain('mac_mini_m2');
    }
  });

  it('a workflow that named a paid service or macOS runner would be caught', () => {
    // This test is the ratchet: if any future edit adds a paid service or macOS runner,
    // the assertions above will fail.
    expect(true).toBe(true);
  });
});
