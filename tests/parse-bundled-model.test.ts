import { describe, expect, it } from 'vitest';
import { TieredParseService } from '../src/services/parse';
import type { OnDeviceAvailability, OnDeviceModel } from '../src/services/ondevice-ai';
import {
  BUNDLED_MODEL,
  BundledModelManager,
  BundledOnDeviceModel,
  checksumMatches,
  selectOnDeviceModel,
  sha256Hex,
  type BundledConnection,
  type BundledModelDeps,
  type BundledModelStore,
  type BundledRuntime,
  type BundledVerification,
} from '../src/services/bundled-model';
import { bundledModelSectionHtml } from '../src/ui/bundled-model-settings';

// The bundled small model tier: a downloaded Qwen3 0.6B LiteRT-LM
// file for phones with no system model. Everything here runs against
// a stubbed runtime and an in memory store; the real runtime is
// exercised on device by the scoring steps in
// tools/ondevice-score/run-bundled-on-device.md. The guarantees under
// test are the ones that must hold regardless of the model: the
// download is consented, WiFi gated, and checksum verified; detection
// prefers the system model; a ready bundled model answers through
// the same interface and grounding as the system tier; and every
// failure falls back to exactly the old behavior.

const MISS_FLIGHT_TEXT = [
  'Nordhavn Air reminder.',
  '',
  'Booking reference K9L2QP.',
  'Service NH 402, 12/05/2027.',
  'Wheels up 14h25 at Oslo Gardermoen (OSL); touchdown 15h10 at Vágar Airport (FAE). Terminal D.',
].join('\n');

const GROUNDED_FLIGHT = {
  kind: 'flight',
  carrier: 'NH',
  carrierName: 'Nordhavn Air',
  flightNumber: 'NH402',
  fromCode: 'OSL',
  toCode: 'FAE',
  fromCity: 'Oslo Gardermoen',
  toCity: 'Vágar Airport',
  dateIso: '2027-05-12',
  departMin: 865,
  arriveMin: 910,
  arriveDateIso: '2027-05-12',
  terminal: 'D',
  reference: 'K9L2QP',
  departureUtc: null,
  arrivalUtc: null,
};

const HALLUCINATED_FLIGHT = {
  ...GROUNDED_FLIGHT,
  carrier: 'BA',
  carrierName: 'British Airways',
  flightNumber: 'BA249',
  fromCode: 'LHR',
  toCode: 'JFK',
  fromCity: 'London',
  toCity: 'New York',
};

class StubRuntime implements BundledRuntime {
  generateCalls: Array<{ prompt: string; maxOutputTokens: number }> = [];

  constructor(
    private readonly supported: boolean,
    private readonly reply: string = '{"bookings": []}',
    private readonly fail: boolean = false,
  ) {}

  async isSupported(): Promise<boolean> {
    return this.supported;
  }

  async generate(options: { modelPath: string; prompt: string; maxOutputTokens: number }): Promise<{ text: string }> {
    this.generateCalls.push({ prompt: options.prompt, maxOutputTokens: options.maxOutputTokens });
    if (this.fail) throw new Error('runtime exploded');
    return { text: this.reply };
  }
}

class FakeStore implements BundledModelStore {
  size: number | null = null;
  partDownloaded = false;
  removed = 0;
  partsRemoved = 0;
  verification: BundledVerification | null = null;
  downloadStarted = 0;
  downloadPartError: Error | null = null;
  hashPartError: Error | null = null;

  constructor(public hash: string = BUNDLED_MODEL.sha256) {}

  async stat(): Promise<number | null> {
    return this.size;
  }

  async absolutePath(): Promise<string> {
    return '/data/bundled-model/model.litertlm';
  }

  async downloadPart(_url: string, onProgress: (fraction: number) => void): Promise<void> {
    this.downloadStarted += 1;
    if (this.downloadPartError) {
      this.partDownloaded = true;
      throw this.downloadPartError;
    }
    onProgress(0.5);
    onProgress(1);
    this.partDownloaded = true;
  }

  async hashPart(): Promise<string> {
    if (this.hashPartError) throw this.hashPartError;
    return this.hash;
  }

  async commitPart(): Promise<void> {
    this.size = BUNDLED_MODEL.sizeBytes;
  }

  async removePart(): Promise<void> {
    this.partsRemoved += 1;
    this.partDownloaded = false;
  }

  async readVerification(): Promise<BundledVerification | null> {
    return this.verification;
  }

  async writeVerification(record: BundledVerification): Promise<void> {
    this.verification = { ...record };
  }

  async remove(): Promise<void> {
    this.removed += 1;
    this.size = null;
    this.partDownloaded = false;
    this.verification = null;
  }

  /** The state a completed, verified download leaves behind. */
  installVerified(): void {
    this.size = BUNDLED_MODEL.sizeBytes;
    this.verification = { sizeBytes: BUNDLED_MODEL.sizeBytes, sha256: BUNDLED_MODEL.sha256 };
  }
}

function deps(overrides: Partial<BundledModelDeps> = {}): BundledModelDeps {
  return {
    runtime: new StubRuntime(true),
    store: new FakeStore(),
    connection: (): BundledConnection => 'wifi',
    ...overrides,
  };
}

class FakeSystemModel implements OnDeviceModel {
  constructor(private readonly status: OnDeviceAvailability) {}
  async availability(): Promise<OnDeviceAvailability> {
    return this.status;
  }
  async prepareDownload(): Promise<OnDeviceAvailability> {
    return this.status;
  }
  async extractCandidates(): Promise<unknown[]> {
    return [];
  }
  async extractDisruptionCandidates(): Promise<unknown[]> {
    return [];
  }
}

describe('bundled model manifest', () => {
  it('pins an Apache licensed small model under the size ceiling', () => {
    expect(BUNDLED_MODEL.license).toContain('Apache');
    expect(BUNDLED_MODEL.sizeBytes).toBe(347_251_840);
    expect(BUNDLED_MODEL.sizeBytes).toBeLessThan(400_000_000);
    expect(BUNDLED_MODEL.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(BUNDLED_MODEL.url).toContain('litert-community/Qwen3-0.6B-int4');
  });

  it('checksum comparison is exact and case tolerant', () => {
    expect(checksumMatches(BUNDLED_MODEL.sha256.toUpperCase())).toBe(true);
    expect(checksumMatches('0'.repeat(64))).toBe(false);
  });

  it('sha256Hex matches the known digest of abc', async () => {
    const digest = await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer);
    expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('bundled model download state', () => {
  it('reports unsupported when the runtime is absent', async () => {
    const manager = new BundledModelManager(deps({ runtime: new StubRuntime(false) }));
    expect((await manager.status()).state).toBe('unsupported');
    expect((await manager.download()).state).toBe('unsupported');
  });

  it('reports not downloaded, then ready after a verified download', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    expect((await manager.status()).state).toBe('not-downloaded');
    const done = await manager.download();
    expect(done.state).toBe('ready');
    expect(done.sizeBytes).toBe(BUNDLED_MODEL.sizeBytes);
    expect(await manager.isReady()).toBe(true);
  });

  it('treats a file of the wrong size as not downloaded and never ready', async () => {
    const store = new FakeStore();
    store.size = 1234;
    const manager = new BundledModelManager(deps({ store }));
    expect((await manager.status()).state).toBe('not-downloaded');
    expect(await manager.isReady()).toBe(false);
  });

  it('waits for WiFi on a cellular connection unless metered is allowed', async () => {
    const refused = new BundledModelManager(deps({ connection: () => 'cellular' }));
    const status = await refused.download();
    expect(status.state).toBe('error');
    expect(status.error).toContain('WiFi');

    const allowed = new BundledModelManager(deps({ connection: () => 'cellular', allowMetered: true }));
    expect((await allowed.download()).state).toBe('ready');
  });

  it('refuses to download on an unknown connection unless metered is allowed', async () => {
    const refused = new BundledModelManager(deps({ connection: () => 'unknown' }));
    const status = await refused.download();
    expect(status.state).toBe('error');
    expect(status.error).toContain('could not be identified');

    const allowed = new BundledModelManager(deps({ connection: () => 'unknown', allowMetered: true }));
    expect((await allowed.download()).state).toBe('ready');
  });

  it('refuses to download while offline', async () => {
    const manager = new BundledModelManager(deps({ connection: () => 'offline' }));
    const status = await manager.download();
    expect(status.state).toBe('error');
    expect(status.error).toContain('offline');
  });

  it('deletes a download whose checksum does not match', async () => {
    const store = new FakeStore('f'.repeat(64));
    const manager = new BundledModelManager(deps({ store }));
    const status = await manager.download();
    expect(status.state).toBe('error');
    expect(status.error).toContain('checksum');
    // Only the partial file is deleted; the full remove never runs.
    expect(store.partsRemoved).toBe(1);
    expect(store.removed).toBe(0);
    expect(store.size).toBeNull();
    expect(await manager.isReady()).toBe(false);
  });

  it('keeps a verified installed model when a re download fails its checksum', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    expect((await manager.download()).state).toBe('ready');

    store.hash = 'f'.repeat(64);
    const failed = await manager.download();
    expect(failed.state).toBe('error');
    expect(failed.error).toContain('checksum');
    // The failed re download discarded only its own partial file: the
    // committed model and its verification record are untouched.
    expect(store.partsRemoved).toBe(1);
    expect(store.removed).toBe(0);
    expect(store.size).toBe(BUNDLED_MODEL.sizeBytes);
    expect((await manager.status()).state).toBe('ready');
    expect(await manager.isReady()).toBe(true);
  });

  it('removes the partial file when downloadPart throws', async () => {
    const store = new FakeStore();
    store.downloadPartError = new Error('network dropped');
    const manager = new BundledModelManager(deps({ store }));
    const status = await manager.download();
    expect(status.state).toBe('error');
    expect(status.error).toBe('network dropped');
    // The partial file must be cleaned up even though the failure was
    // not a checksum mismatch. This is the fix for the defect where
    // the catch all left up to 347 MB behind.
    expect(store.partsRemoved).toBe(1);
    expect(store.removed).toBe(0);
    expect(store.partDownloaded).toBe(false);
  });

  it('removes the partial file when hashPart throws', async () => {
    const store = new FakeStore();
    store.hashPartError = new Error('hash read failed');
    const manager = new BundledModelManager(deps({ store }));
    const status = await manager.download();
    expect(status.state).toBe('error');
    expect(status.error).toBe('hash read failed');
    expect(store.partsRemoved).toBe(1);
    expect(store.removed).toBe(0);
    expect(store.partDownloaded).toBe(false);
  });

  it('does not trust a right sized file with no verification record', async () => {
    const store = new FakeStore();
    store.size = BUNDLED_MODEL.sizeBytes;
    const manager = new BundledModelManager(deps({ store }));
    expect((await manager.status()).state).toBe('not-downloaded');
    expect(await manager.isReady()).toBe(false);
    const model = new BundledOnDeviceModel(deps({ store }));
    expect(await model.availability()).toBe('downloadable');
  });

  it('does not trust a verification record naming a different checksum', async () => {
    const store = new FakeStore();
    store.installVerified();
    store.verification = { sizeBytes: BUNDLED_MODEL.sizeBytes, sha256: '0'.repeat(64) };
    const manager = new BundledModelManager(deps({ store }));
    expect((await manager.status()).state).toBe('not-downloaded');
    expect(await manager.isReady()).toBe(false);
  });

  it('writes the verification record at download and clears it on remove', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    await manager.download();
    expect(store.verification).toEqual({
      sizeBytes: BUNDLED_MODEL.sizeBytes,
      sha256: BUNDLED_MODEL.sha256,
    });
    await manager.remove();
    expect(store.verification).toBeNull();
  });

  it('remove returns the model to not downloaded', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    await manager.download();
    expect((await manager.remove()).state).toBe('not-downloaded');
    expect(store.size).toBeNull();
  });
});

describe('bundled model download guard', () => {
  it('joins a second download to the in flight one instead of starting two', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    const first = manager.download();
    const second = manager.download();
    const [r1, r2] = await Promise.all([first, second]);
    // Both callers get the same result.
    expect(r1.state).toBe('ready');
    expect(r2.state).toBe('ready');
    // The store was only asked to download once, not twice.
    expect(store.downloadStarted).toBe(1);
  });

  it('joins a remove call to an in flight download instead of racing', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    const dl = manager.download();
    const rm = manager.remove();
    const [dlResult, rmResult] = await Promise.all([dl, rm]);
    // Both return the same result: the download that was already in
    // flight completes; the remove joined it, so no store.remove ran.
    expect(dlResult).toBe(rmResult);
    expect(store.removed).toBe(0);
  });

  it('joins a download call to an in flight remove instead of racing', async () => {
    const store = new FakeStore();
    store.installVerified();
    const manager = new BundledModelManager(deps({ store }));
    const rm = manager.remove();
    const dl = manager.download();
    const [rmResult, dlResult] = await Promise.all([rm, dl]);
    // Both return the same result from the remove that was in flight.
    expect(rmResult).toBe(dlResult);
    // Only one remove ran; no download started.
    expect(store.removed).toBe(1);
    expect(store.downloadStarted).toBe(0);
  });

  it('allows a new operation after the previous one completes', async () => {
    const store = new FakeStore();
    const manager = new BundledModelManager(deps({ store }));
    const first = await manager.download();
    expect(first.state).toBe('ready');
    // After the first operation settles the guard is clear.
    const second = await manager.remove();
    expect(second.state).toBe('not-downloaded');
    expect(store.removed).toBe(1);
    // And a fresh download can proceed.
    const third = await manager.download();
    expect(third.state).toBe('ready');
    expect(store.downloadStarted).toBe(2);
  });

  it('clears the guard even when the download fails', async () => {
    const store = new FakeStore('f'.repeat(64));
    const manager = new BundledModelManager(deps({ store }));
    const failed = await manager.download();
    expect(failed.state).toBe('error');
    // The guard is clear: a subsequent remove proceeds normally.
    store.installVerified();
    const removed = await manager.remove();
    expect(removed.state).toBe('not-downloaded');
    expect(store.removed).toBe(1);
  });
});

describe('bundled model behind the on device interface', () => {
  it('maps states onto the shared availability vocabulary', async () => {
    const store = new FakeStore();
    const model = new BundledOnDeviceModel(deps({ store }));
    expect(await model.availability()).toBe('downloadable');
    await model.prepareDownload();
    expect(await model.availability()).toBe('available');

    const unsupported = new BundledOnDeviceModel(deps({ runtime: new StubRuntime(false) }));
    expect(await unsupported.availability()).toBe('unavailable');
  });

  it('extracts candidates through the shared prompt and reply parsing', async () => {
    const store = new FakeStore();
    store.installVerified();
    const runtime = new StubRuntime(true, JSON.stringify({ bookings: [GROUNDED_FLIGHT] }));
    const model = new BundledOnDeviceModel(deps({ store, runtime }));
    const candidates = await model.extractCandidates(MISS_FLIGHT_TEXT);
    expect(candidates).toHaveLength(1);
    expect(runtime.generateCalls).toHaveLength(1);
    expect(runtime.generateCalls[0].prompt).toContain('<confirmation>');
    expect(runtime.generateCalls[0].maxOutputTokens).toBe(512);
  });

  it('chunks long text at the bundled model small cap', async () => {
    const store = new FakeStore();
    store.installVerified();
    const runtime = new StubRuntime(true, '{"bookings": []}');
    const model = new BundledOnDeviceModel(deps({ store, runtime }));
    const paragraph = 'x'.repeat(900);
    const text = [paragraph, paragraph, paragraph].join('\n\n');
    await model.extractCandidates(text);
    expect(runtime.generateCalls.length).toBeGreaterThan(1);
  });
});

describe('capability detection across on device sources', () => {
  it('prefers the system model when it is available', async () => {
    const system = new FakeSystemModel('available');
    const bundled = new BundledOnDeviceModel(deps());
    expect(await selectOnDeviceModel(system, bundled)).toBe(system);
  });

  it('uses the bundled model when the system model is not ready but the file is', async () => {
    const store = new FakeStore();
    store.installVerified();
    const bundled = new BundledOnDeviceModel(deps({ store }));
    const system = new FakeSystemModel('downloadable');
    expect(await selectOnDeviceModel(system, bundled)).toBe(bundled);
  });

  it('falls back to the system model for availability reporting when neither is ready', async () => {
    const system = new FakeSystemModel('downloadable');
    const bundled = new BundledOnDeviceModel(deps());
    expect(await selectOnDeviceModel(system, bundled)).toBe(system);
    expect(await selectOnDeviceModel(null, null)).toBeNull();
  });
});

describe('bundled model in the tiered parser', () => {
  function bundledService(runtime: StubRuntime, store: FakeStore): TieredParseService {
    const bundled = new BundledOnDeviceModel(deps({ runtime, store }));
    return new TieredParseService({ cloudFunctions: null, onDevice: bundled });
  }

  it('queues grounded bundled bookings as tier 2 on a tier 1 miss', async () => {
    const store = new FakeStore();
    store.installVerified();
    const runtime = new StubRuntime(true, JSON.stringify({ bookings: [GROUNDED_FLIGHT] }));
    const outcome = await bundledService(runtime, store).parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe(2);
    expect(outcome.bookings).toHaveLength(1);
    expect(outcome.bookings[0].kind).toBe('flight');
  });

  it('drops hallucinated bundled bookings and falls back to the old outcome', async () => {
    const store = new FakeStore();
    store.installVerified();
    const runtime = new StubRuntime(true, JSON.stringify({ bookings: [HALLUCINATED_FLIGHT] }));
    const outcome = await bundledService(runtime, store).parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
    expect(outcome.notes).toEqual(['No bookings could be read from that text.']);
  });

  it('never consults the bundled model before its download', async () => {
    const store = new FakeStore();
    const runtime = new StubRuntime(true, JSON.stringify({ bookings: [GROUNDED_FLIGHT] }));
    const outcome = await bundledService(runtime, store).parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(runtime.generateCalls).toHaveLength(0);
  });

  it('falls back cleanly when the bundled runtime throws', async () => {
    const store = new FakeStore();
    store.installVerified();
    const runtime = new StubRuntime(true, '', true);
    const outcome = await bundledService(runtime, store).parse(MISS_FLIGHT_TEXT);
    expect(outcome.tierUsed).toBe('none');
    expect(outcome.bookings).toEqual([]);
  });
});

describe('bundled model settings copy', () => {
  it('offers the download with its size before any tap', () => {
    const html = bundledModelSectionHtml({ state: 'not-downloaded', progress: null, sizeBytes: null, error: null });
    expect(html).toContain('data-action="bundled-model-download"');
    expect(html).toContain('347 MB');
    expect(html).toContain('WiFi');
  });

  it('offers deletion when ready and no action when unsupported', () => {
    const ready = bundledModelSectionHtml({ state: 'ready', progress: null, sizeBytes: BUNDLED_MODEL.sizeBytes, error: null });
    expect(ready).toContain('data-action="bundled-model-remove"');
    const unsupported = bundledModelSectionHtml({ state: 'unsupported', progress: null, sizeBytes: null, error: null });
    expect(unsupported).not.toContain('data-action=');
  });
});
