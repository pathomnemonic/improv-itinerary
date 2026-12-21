/**
 * Battery report for background recording — the fog proof's app side.
 *
 * This module provides the on-device battery measurement and reporting
 * surface described in the device farm bundle section 6. It reads the
 * fog recording state record's counters and shows them as counts, never
 * percentages of a whole. It does not add or change any counter in the
 * recording state record.
 *
 * CI does not prove the fog battery ceiling. The proof is: the owner's
 * phone, a defined 12 hour mixed travel day in Balanced mode, and the
 * ceiling of 5 percentage points.
 */

// --- Types ---

/** The counters the fog recording state record carries. */
export interface RecordingStateCounters {
  fixesTaken: number;
  fixesDropped: number;
  sleepWakeTransitions: number;
  recordingMinutesByMode: Record<string, number>;
}

export interface RecordingStateRecord {
  tripId: string;
  counters: RecordingStateCounters;
  batteryAtStart: number | null;
  batteryAtEnd: number | null;
  recordedHours: number;
}

export interface BatteryReportResult {
  available: boolean;
  counters: RecordingStateCounters | null;
  batteryAtStart: number | null;
  batteryAtEnd: number | null;
  recordedHours: number;
  pointsUsed: number | null;
  pointsPer12Hours: number | null;
  verdict: string;
}

// --- Core logic ---

const CEILING_POINTS = 5;
const MINIMUM_HOURS = 2;

export function computeBatteryReport(
  record: RecordingStateRecord | null
): BatteryReportResult {
  if (!record) {
    return {
      available: false,
      counters: null,
      batteryAtStart: null,
      batteryAtEnd: null,
      recordedHours: 0,
      pointsUsed: null,
      pointsPer12Hours: null,
      verdict: 'The battery check appears after background recording has run on this phone.',
    };
  }

  const { counters, batteryAtStart, batteryAtEnd, recordedHours } = record;

  if (recordedHours < MINIMUM_HOURS) {
    return {
      available: true,
      counters,
      batteryAtStart,
      batteryAtEnd,
      recordedHours,
      pointsUsed: null,
      pointsPer12Hours: null,
      verdict: 'Not enough recorded time to judge. At least 2 recorded hours are needed.',
    };
  }

  if (batteryAtStart === null || batteryAtEnd === null) {
    return {
      available: true,
      counters,
      batteryAtStart,
      batteryAtEnd,
      recordedHours,
      pointsUsed: null,
      pointsPer12Hours: null,
      verdict: 'Battery levels are not available. Enter the start and current levels to see the result.',
    };
  }

  const pointsUsed = batteryAtStart - batteryAtEnd;
  const pointsPer12Hours = recordedHours > 0
    ? Math.round((pointsUsed / recordedHours) * 12 * 10) / 10
    : null;

  let verdict: string;
  if (pointsPer12Hours !== null && pointsPer12Hours <= CEILING_POINTS) {
    verdict = `About ${pointsPer12Hours} battery points used over 12 hours. Inside the 5 point ceiling.`;
  } else if (pointsPer12Hours !== null) {
    verdict = `About ${pointsPer12Hours} battery points used over 12 hours. Over the 5 point ceiling.`;
  } else {
    verdict = 'Battery levels are not available.';
  }

  return {
    available: true,
    counters,
    batteryAtStart,
    batteryAtEnd,
    recordedHours,
    pointsUsed,
    pointsPer12Hours,
    verdict,
  };
}

// --- Export text ---

export function batteryReportExportText(report: BatteryReportResult, dayCount: number): string {
  const lines: string[] = [];
  lines.push('Battery check for background recording');
  lines.push('');
  lines.push('Trip day count: ' + dayCount);

  if (report.counters) {
    lines.push('');
    lines.push('Counters:');
    lines.push('  Fixes taken: ' + report.counters.fixesTaken);
    lines.push('  Fixes dropped: ' + report.counters.fixesDropped);
    lines.push('  Sleep and wake transitions: ' + report.counters.sleepWakeTransitions);
    lines.push('');
    lines.push('Recording minutes by mode:');
    for (const [mode, minutes] of Object.entries(report.counters.recordingMinutesByMode)) {
      lines.push('  ' + mode + ': ' + minutes + ' minutes');
    }
  }

  lines.push('');
  lines.push('Battery level at start: ' + (report.batteryAtStart !== null ? report.batteryAtStart : 'not available'));
  lines.push('Battery level at end: ' + (report.batteryAtEnd !== null ? report.batteryAtEnd : 'not available'));
  lines.push('Recorded hours: ' + report.recordedHours);
  lines.push('');
  lines.push(report.verdict);

  return lines.join('\n');
}

// --- Render (mounts inside the recording settings surface) ---

export function renderBatteryReport(
  container: HTMLElement,
  record: RecordingStateRecord | null,
  dayCount: number,
  onShare: (text: string) => void,
  onBatteryLevelChange?: (field: 'start' | 'end', value: number) => void
): void {
  container.innerHTML = '';
  const section = document.createElement('section');
  section.className = 'battery-report';

  const heading = document.createElement('h3');
  heading.textContent = 'Battery check for background recording';
  section.appendChild(heading);

  const report = computeBatteryReport(record);

  if (!report.available) {
    const p = document.createElement('p');
    p.textContent = report.verdict;
    section.appendChild(p);
    container.appendChild(section);
    return;
  }

  // Counters
  if (report.counters) {
    const dl = document.createElement('dl');
    dl.className = 'battery-report__counters';

    const addItem = (label: string, value: string | number) => {
      const dt = document.createElement('dt');
      dt.textContent = label;
      dl.appendChild(dt);
      const dd = document.createElement('dd');
      dd.textContent = String(value);
      dl.appendChild(dd);
    };

    addItem('Fixes taken', report.counters.fixesTaken);
    addItem('Fixes dropped', report.counters.fixesDropped);
    addItem('Sleep and wake transitions', report.counters.sleepWakeTransitions);

    for (const [mode, minutes] of Object.entries(report.counters.recordingMinutesByMode)) {
      addItem(mode + ' minutes', minutes);
    }

    section.appendChild(dl);
  }

  // Battery levels
  const levelsDiv = document.createElement('div');
  levelsDiv.className = 'battery-report__levels';

  const addLevelField = (label: string, value: number | null, field: 'start' | 'end') => {
    const wrapper = document.createElement('div');
    const lbl = document.createElement('label');
    lbl.textContent = label;
    wrapper.appendChild(lbl);

    if (value !== null) {
      const span = document.createElement('span');
      span.textContent = String(value);
      wrapper.appendChild(span);
    } else if (onBatteryLevelChange) {
      const input = document.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = '100';
      input.placeholder = 'Enter level';
      input.addEventListener('change', () => {
        const v = parseInt(input.value, 10);
        if (!isNaN(v) && v >= 0 && v <= 100) {
          onBatteryLevelChange(field, v);
        }
      });
      wrapper.appendChild(input);
    } else {
      const span = document.createElement('span');
      span.textContent = 'not available';
      wrapper.appendChild(span);
    }

    levelsDiv.appendChild(wrapper);
  };

  addLevelField('Battery at start', report.batteryAtStart, 'start');
  addLevelField('Battery at end', report.batteryAtEnd, 'end');
  section.appendChild(levelsDiv);

  // Recorded hours
  const hoursP = document.createElement('p');
  hoursP.textContent = 'Recorded hours: ' + report.recordedHours;
  section.appendChild(hoursP);

  // Verdict
  const verdictP = document.createElement('p');
  verdictP.className = 'battery-report__verdict';
  verdictP.textContent = report.verdict;
  section.appendChild(verdictP);

  // Share action
  const shareBtn = document.createElement('button');
  shareBtn.textContent = 'Share battery report';
  shareBtn.className = 'battery-report__share';
  shareBtn.addEventListener('click', () => {
    const text = batteryReportExportText(report, dayCount);
    onShare(text);
  });
  section.appendChild(shareBtn);

  container.appendChild(section);
}
