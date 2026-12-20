import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const appSource = readFileSync(new URL('../src/ui/app.ts', import.meta.url), 'utf8');
const cssSource = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const stageSource = readFileSync(new URL('../src/ui/today-stage.ts', import.meta.url), 'utf8');
const settingsSource = readFileSync(new URL('../src/ui/product-settings.ts', import.meta.url), 'utf8');

describe('Defect 10: one page rule', () => {
  describe('Plan page: single entry link, no plan-tools stack', () => {
    const renderTrip = appSource.slice(
      appSource.indexOf('private async renderTrip('),
      appSource.indexOf('// ---------- Kit tab'),
    );

    it('renders the collapsed plan-tools entry link', () => {
      expect(renderTrip).toContain('plan-tools--collapsed');
      expect(renderTrip).toContain('plan-tools__entry');
      expect(renderTrip).toContain('Add to trip');
    });

    it('does not render the full plan-tools stack with paste box', () => {
      expect(renderTrip).not.toContain('id="paste-box"');
      expect(renderTrip).not.toContain('id="ai-prompt-text"');
      expect(renderTrip).not.toContain('icsOffersHtml');
    });
  });

  describe('Import page: carries the chooser routes', () => {
    const renderImport = appSource.slice(
      appSource.indexOf('private async renderAddImport('),
      appSource.indexOf('private async renderGuide('),
    );

    it('renders the paste box', () => {
      expect(renderImport).toContain('id="paste-box"');
    });

    it('does not render the dead AI prompt card; the AI route is the import hub', () => {
      // The .ai-prompt block was dead markup (CSS display: none) and the
      // de stacking bundle removed it, not revived it: the one AI route on
      // this page is the import hub mount.
      expect(renderImport).not.toContain('id="ai-prompt-text"');
      expect(renderImport).not.toContain('ai-prompt-copy');
      expect(renderImport).not.toContain('ai-prompt-toggle');
      expect(renderImport).toContain('importHubHtml(');
    });

    it('renders the calendar file offers', () => {
      expect(renderImport).toContain('icsOffersHtml');
    });

    it('renders the wallet pass input', () => {
      expect(renderImport).toContain('id="pkpass-input"');
    });

    it('renders the connect card', () => {
      expect(renderImport).toContain('connectTitle');
    });

    it('wires the ICS file input', () => {
      expect(renderImport).toContain('#ics-file');
      expect(renderImport).toContain('parseIcs');
    });
  });

  describe('Trip hub: stamps and cities inside their sections', () => {
    const renderHub = appSource.slice(
      appSource.indexOf('private async renderTripHub('),
      appSource.indexOf('private async groupVotesHtml('),
    );

    it('stamps div is inside the memories section', () => {
      const memoriesIdx = renderHub.indexOf('data-sec="memories"');
      const stampsIdx = renderHub.indexOf('id="hub-stamps"');
      expect(stampsIdx).toBeGreaterThan(memoriesIdx);
    });

    it('cities div is inside the manage section', () => {
      const manageIdx = renderHub.indexOf('data-sec="manage"');
      const citiesIdx = renderHub.indexOf('id="hub-cities"');
      expect(citiesIdx).toBeGreaterThan(manageIdx);
    });

    it('stamps and cities are not at the top level flow', () => {
      const tilesEnd = renderHub.indexOf('hub-tiles');
      const photosStart = renderHub.indexOf('data-sec="photos"');
      const between = renderHub.slice(tilesEnd, photosStart);
      expect(between).not.toContain('hub-stamps');
      expect(between).not.toContain('hub-cities');
    });
  });

  describe('Settings: progressive disclosure', () => {
    const renderSettings = appSource.slice(
      appSource.indexOf('private async renderSettings('),
      appSource.indexOf('// ---------- Push notification settings'),
    );

    it('puts feedback behind a disclosure', () => {
      const feedbackIdx = renderSettings.indexOf('settings-card--feedback');
      const detailsAfter = renderSettings.indexOf('<details', feedbackIdx);
      const summaryAfter = renderSettings.indexOf('<summary', feedbackIdx);
      expect(detailsAfter).toBeGreaterThan(feedbackIdx);
      expect(summaryAfter).toBeGreaterThan(feedbackIdx);
    });

    it('puts diagnostics behind a disclosure', () => {
      const diagIdx = renderSettings.indexOf('settings-card--diagnostics');
      const detailsAfter = renderSettings.indexOf('<details', diagIdx);
      expect(detailsAfter).toBeGreaterThan(diagIdx);
    });

    it('puts data behind a disclosure', () => {
      const dataIdx = renderSettings.indexOf('settings-card--data');
      const detailsAfter = renderSettings.indexOf('<details', dataIdx);
      expect(detailsAfter).toBeGreaterThan(dataIdx);
    });
  });

  describe('Capture routes to import page for bookings', () => {
    const captureSection = appSource.slice(
      appSource.indexOf('private openCapture('),
      appSource.indexOf('private fillWhenReady('),
    );

    it('navigates booking captures to the import page', () => {
      expect(captureSection).toContain('/import');
    });
  });

  describe('CSS: plan-tools collapsed rules exist', () => {
    it('has the collapsed margin rule', () => {
      expect(cssSource).toContain('.plan-tools--collapsed');
    });

    it('has the entry link layout rule', () => {
      expect(cssSource).toContain('.plan-tools__entry');
    });
  });

  describe('Today stage: day one behind disclosure', () => {
    it('wraps day one in a details element', () => {
      expect(stageSource).toContain('<details');
      expect(stageSource).toContain('stage-dayone');
    });
  });
});
