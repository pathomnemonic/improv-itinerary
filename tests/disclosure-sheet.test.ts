// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { createDisclosureSheet } from '../src/ui/disclosure-sheet';
import { disclosureCopy } from '../src/services/background-recording';

describe('Disclosure sheet', () => {
  it('show resolves true when Continue is tapped', async () => {
    const sheet = createDisclosureSheet();
    const promise = sheet.show({
      tripName: 'Test Trip',
      mode: 'balanced',
      batteryExpectation: 'about 4 percent a day',
    });

    // The sheet should be in the DOM.
    const dialog = document.querySelector('.disclosure-sheet');
    expect(dialog).not.toBeNull();

    // The body text should be the disclosure copy.
    const bodyText = dialog!.querySelector('p')!.textContent;
    expect(bodyText).toBe(disclosureCopy('balanced'));

    // Click Continue.
    const buttons = dialog!.querySelectorAll('button');
    const continueBtn = Array.from(buttons).find((b) => b.textContent === 'Continue');
    expect(continueBtn).toBeDefined();
    continueBtn!.click();

    const result = await promise;
    expect(result).toBe(true);

    // Sheet should be removed from DOM.
    expect(document.querySelector('.disclosure-sheet')).toBeNull();
  });

  it('show resolves false when Not now is tapped', async () => {
    const sheet = createDisclosureSheet();
    const promise = sheet.show({
      tripName: 'Test Trip',
      mode: 'balanced',
      batteryExpectation: 'about 4 percent a day',
    });

    const dialog = document.querySelector('.disclosure-sheet');
    const buttons = dialog!.querySelectorAll('button');
    const notNowBtn = Array.from(buttons).find((b) => b.textContent === 'Not now');
    expect(notNowBtn).toBeDefined();
    notNowBtn!.click();

    const result = await promise;
    expect(result).toBe(false);
    expect(document.querySelector('.disclosure-sheet')).toBeNull();
  });

  it('show resolves false when backdrop is clicked', async () => {
    const sheet = createDisclosureSheet();
    const promise = sheet.show({
      tripName: 'Test Trip',
      mode: 'balanced',
      batteryExpectation: 'about 4 percent a day',
    });

    const backdrop = document.querySelector('.disclosure-sheet-backdrop') as HTMLElement;
    expect(backdrop).not.toBeNull();
    backdrop.click();

    const result = await promise;
    expect(result).toBe(false);
  });

  it('a second show settles the first as false', async () => {
    const sheet = createDisclosureSheet();
    const first = sheet.show({
      tripName: 'Trip 1',
      mode: 'balanced',
      batteryExpectation: 'about 4 percent a day',
    });
    const second = sheet.show({
      tripName: 'Trip 2',
      mode: 'detailed',
      batteryExpectation: 'about 8 to 10 percent a day',
    });

    // First should resolve false (settled by the second show).
    const firstResult = await first;
    expect(firstResult).toBe(false);

    // Second is still open; tap Continue.
    const dialog = document.querySelector('.disclosure-sheet');
    const continueBtn = Array.from(dialog!.querySelectorAll('button')).find(
      (b) => b.textContent === 'Continue',
    );
    continueBtn!.click();

    const secondResult = await second;
    expect(secondResult).toBe(true);
  });

  it('shows the disclosure copy, not new words', async () => {
    const sheet = createDisclosureSheet();
    void sheet.show({
      tripName: 'Walk Trip',
      mode: 'light',
      batteryExpectation: 'about 2 percent a day',
    });

    const dialog = document.querySelector('.disclosure-sheet');
    const bodyText = dialog!.querySelector('p')!.textContent;
    expect(bodyText).toBe(disclosureCopy('light'));

    // Clean up.
    const backdrop = document.querySelector('.disclosure-sheet-backdrop') as HTMLElement;
    backdrop?.click();
  });
});
