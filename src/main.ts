import { installTips } from './ui/tip';
import { startUpdateChecks } from './ui/update-check';
import { App } from './ui/app';
import { applyTheme, watchSystemTheme } from './ui/theme-settings';
import { watchCalm } from './ui/calm-mode';
import { watchDaylight } from './ui/daylight';

import { Repo } from './services/repo';
import { SqliteStore } from './services/store';
import { TieredParseService } from './services/parse';
import { CapacitorNotifyService } from './services/notify-capacitor';
import { CapacitorLocateService } from './services/locate-capacitor';
import { createVaultEngine } from './services/vault-native';
import { EngineVaultService } from './services/vault';
import { EncryptedVaultEngine, KeyVault } from './services/vault-crypto';
import { LockingVaultService, WebAuthnGate } from './services/vault-lock';
import { PinFallbackGate, PinStore } from './services/vault-pin';
import { NativeBiometricGate } from './services/vault-biometric-native';
import { isNative } from './services/auth-native';
import { promptPin } from './ui/pin-pad';
import { createSupabaseClient } from './services/supabase-client';
import { createAuthService } from './services/auth';
import { initProfileService } from './ui/profile';
import {
  LocalStorageSyncState,
  SupabaseStore,
} from './services/supabase-store';
import { AccountSyncController, SyncGateStore } from './services/account-sync';
import { createProService } from './services/pro';
import { getIap } from './services/iap';
import { ProController } from './services/pro-controller';
import { startSafetyCopy } from './services/safety-copy';
import { PushShareService, SupabasePushShareGateway } from './services/push-share';
import { CollaborationService } from './services/collaboration';
import { DefaultSharedSpaceService } from './services/shared-space';
import { attachStopSocial } from './ui/stop-social';
import { profileService } from './ui/profile';
import { memberLabel } from './core/profile';
import { toRemoteId } from './services/id-map';
import { createFeedbackService } from './services/feedback';
import {
  getErrorLog,
  installErrorCapture,
} from './services/error-log';
import { isKeepItSimpleEnabled } from './ui/now-screen';
import {
  renderBootFailure,
  withBootDeadline,
  withStepDeadline,
  STEP_DEADLINE_MS,
} from './ui/boot-failure';
import { LazyVaultService } from './services/vault-lazy';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

// The error boundary goes in before anything else can throw: from
// here on, uncaught errors and unhandled rejections land in the on
// device log (services/error-log.ts), where Settings can show and
// export them. Nothing is transmitted anywhere.
installErrorCapture(getErrorLog());
// Theme watchers run after error capture exists, so a throw in one is logged.
applyTheme();
watchSystemTheme();
watchCalm();
watchDaylight();

// Boot resilience (Defect 35): the boot steps are injectable so tests
// can force failures without a device. The BootSteps interface names
// every awaited operation in boot(); main.ts's shipped wiring passes
// the real implementations, and the test file injects fakes. This is
// the factoring seam the gate drives.
export interface BootSteps {
  createStore: () => SqliteStore;
  initStore: (store: SqliteStore) => Promise<void>;
  createSupabaseClient: () => ReturnType<typeof createSupabaseClient>;
  createAuthService: (client: ReturnType<typeof createSupabaseClient>) => ReturnType<typeof createAuthService>;
  initAccount: (account: AccountSyncController) => Promise<void>;
  initPro: (proController: ProController) => Promise<void>;
  createVaultEngine: () => Promise<import('./services/vault').VaultEngine>;
  getAppRoot: () => HTMLElement | null;
  createApp: (...args: Parameters<typeof buildApp>) => App;
  startApp: (app: App) => void;
}

function buildApp(
  root: HTMLElement,
  repo: Repo,
  parseService: TieredParseService,
  locateService: CapacitorLocateService,
  notifyService: CapacitorNotifyService,
  vaultService: LockingVaultService | LazyVaultService,
  account: AccountSyncController,
  pushShare: PushShareService | null,
  collab: CollaborationService | null,
  feedbackService: ReturnType<typeof createFeedbackService>,
  ecbFetcher: undefined,
  recovery: import('./services/store').SqliteRecoveryInfo | null,
  proController: ProController,
): App {
  return new App(
    root,
    repo,
    parseService,
    locateService,
    notifyService,
    vaultService,
    account,
    pushShare,
    collab,
    feedbackService,
    ecbFetcher,
    recovery,
    proController,
  );
}

// The default steps: the real implementations used in production.
function defaultSteps(): BootSteps {
  return {
    createStore: () =>
      new SqliteStore({
        locateWasm: () => sqlWasmUrl,
        persist: true,
      }),
    initStore: (store) => store.init(),
    createSupabaseClient,
    createAuthService,
    initAccount: (account) => account.init(),
    initPro: (proController) => proController.init(),
    createVaultEngine: () => createVaultEngine(),
    getAppRoot: () => document.getElementById('app'),
    createApp: buildApp,
    startApp: (app) => app.start(),
  };
}

export async function boot(steps: BootSteps = defaultSteps()): Promise<void> {
  // On device scoring harness (dev only): ?ondevice-score=1 replaces
  // the app with the round 2 corpus score run against this device's
  // own model. See src/dev/ondevice-score.ts and
  // tools/ondevice-score/run-on-device.md. The gate rests on
  // import.meta.env.VITE_ONDEVICE_SCORE, an opt in that only the
  // dev:ondevice and build:ondevice package scripts set: a plain
  // production build replaces it with undefined whatever NODE_ENV
  // the shell exported (import.meta.env.DEV would fold from
  // NODE_ENV instead, and a stray NODE_ENV=test leaked the harness
  // into a "production" bundle), so this whole branch is dropped
  // and the harness is neither reachable nor bundled in the shipped
  // app (pinned by tests/dev-harness-guard.test.ts).
  if (
    import.meta.env.VITE_ONDEVICE_SCORE === '1' &&
    new URLSearchParams(window.location.search).get('ondevice-score') === '1'
  ) {
    const { renderOnDeviceScore } = await import('./dev/ondevice-score');
    await renderOnDeviceScore();
    return;
  }

  // Item 1: store init with per-step deadline. The WASM load failure
  // is caught inside SqliteStore.init itself (the initSqlJs seam);
  // a timeout is the other failure shape.
  const store = steps.createStore();
  await withStepDeadline('store.init', steps.initStore(store), STEP_DEADLINE_MS.storeInit);

  // If the WASM load failed, the store recorded it in recoveryInfo
  // and is running in memory. Log the step for Diagnostics.
  const recovery = store.recoveryInfo();
  if (recovery && recovery.reason === 'engine-load-failed') {
    getErrorLog().record('boot', new Error('The database engine could not be loaded. The app is running without saving for this session.'), 'store.init (WASM load)');
  }

  // Account sync wiring (decision 0001). The gate starts with the toggle
  // off, so until the persisted Settings toggle is loaded the repository
  // is local only; the controller loads it before the app starts. When
  // Supabase is not configured for this build, the client is null, the
  // auth service is the local stand in, and sync can never engage.
  const client = steps.createSupabaseClient();
  const auth = steps.createAuthService(client);
  const syncStore = new SupabaseStore({
    local: store,
    client,
    auth,
    persistence: new LocalStorageSyncState(),
  });
  const gate = new SyncGateStore(store, syncStore, auth);
  const iap = getIap();
  const pro = createProService(client, iap);
  const proController = new ProController(pro, iap, () => account.currentUser()?.id ?? null);
  const account = new AccountSyncController({
    local: store,
    gate,
    remote: syncStore,
    auth,
    pro,
  });
  // Keep it simple (device local, ui/now-screen.ts): if the traveler
  // left the mode on, pause sync before the controller's init can
  // make its first sync attempt. The app re applies the pause on
  // every render from the same setting.
  syncStore.setSyncPaused(isKeepItSimpleEnabled());

  // Item 2: account init failure degrades sync, does not fail boot.
  // The app opens signed out with sync off, the same state as when
  // the toggle is off.
  try {
    await withStepDeadline('account.init', steps.initAccount(account), STEP_DEADLINE_MS.accountInit);
  } catch (err: unknown) {
    getErrorLog().record('boot', err, 'account.init');
    // The gate stays disabled (its default), so the app is local
    // only. The auth service clears its cached promise on failure,
    // so the traveler can sign in later from Settings.
  }

  // Item 3: pro controller init failure is recorded and boot continues.
  try {
    await withStepDeadline('proController.init', steps.initPro(proController), STEP_DEADLINE_MS.proInit);
  } catch (err: unknown) {
    getErrorLog().record('boot', err, 'proController.init');
  }

  // On sign-in, identify the purchaser; on sign-out, reset.
  auth.onAuthStateChange((user) => {
    if (user) {
      void proController.onSignIn(user.id);
    } else {
      void proController.onSignOut();
    }
  });

  // If already signed in at boot, refresh Pro state.
  if (account.currentUser()) {
    void proController.refresh();
  }

  initProfileService(client, () => account.currentUser()?.id ?? null);

  // Collaboration foundation (parity build step 1): membership,
  // comments, presence, and invite links over the same client and
  // auth as account sync. No client (Supabase not configured) means
  // no collaboration surfaces, exactly like sync itself.
  const collab = client ? new CollaborationService({ client, auth, syncEnabled: () => gate.isEnabled() }) : null;

  const repo = new Repo(gate);
  // The trip database sits in WebView storage, which an OS may clear under pressure. Ask for
  // persistent storage, and keep a rolling copy in the app's own folder (native only).
  if (typeof navigator !== 'undefined') void navigator.storage?.persist?.().catch(() => undefined);
  if (typeof window !== 'undefined') startSafetyCopy(repo.rawStore(), window);
  // Push and share (foundation): with no Supabase client the service
  // is unavailable and every push and snapshot surface hides, the
  // same degradation as account sync itself.
  const pushShare = client ? new PushShareService(new SupabasePushShareGateway(client)) : null;
  const root = steps.getAppRoot();
  if (!root) return;
  installTips();
  startUpdateChecks();

  // Item 4: vault engine creation failure degrades the vault, not the
  // app. We use a LazyVaultService that defers engine creation to
  // first vault use, keeping every existing vault behavior and test
  // intact. If creation fails at first use the vault surfaces show
  // it as unavailable. The success path engine choice is unchanged.
  let vaultService: LockingVaultService | LazyVaultService;
  try {
    const engine = await withStepDeadline(
      'createVaultEngine',
      steps.createVaultEngine(),
      STEP_DEADLINE_MS.vaultEngine,
    );
    vaultService = new LockingVaultService(
      new EngineVaultService({
        engine: new EncryptedVaultEngine(engine, new KeyVault()),
      }),
      { gate: new PinFallbackGate(isNative() ? new NativeBiometricGate() : new WebAuthnGate(), new PinStore(localStorage), promptPin, undefined, () => auth.currentUser() !== null) },
    );
  } catch (err: unknown) {
    getErrorLog().record('boot', err, 'createVaultEngine');
    // The vault is unavailable for this session. LazyVaultService
    // surfaces this to the documents UI the same way push and share
    // surface absence when there is no client: the vault service
    // is null-like and vault surfaces can check for it.
    vaultService = new LazyVaultService(async () => {
      const engine = await createVaultEngine();
      return new LockingVaultService(
        new EngineVaultService({
          engine: new EncryptedVaultEngine(engine, new KeyVault()),
        }),
        { gate: new PinFallbackGate(isNative() ? new NativeBiometricGate() : new WebAuthnGate(), new PinStore(localStorage), promptPin, undefined, () => auth.currentUser() !== null) },
      );
    });
  }

  const app = steps.createApp(
    root,
    repo,
    new TieredParseService({
      cloudFunctions: client?.functions ?? null,
      // Tier 3 cloud parsing is the app's one Pro gate: it fires
      // only for a traveler whose Pro reads active.
      cloudGate: async () => (await pro.myPro()).active,
    }),
    new CapacitorLocateService(),
    new CapacitorNotifyService(),
    vaultService as never,
    account,
    pushShare,
    collab,
    createFeedbackService(client),
    // ecbFetcher keeps its default; the trailing argument is the
    // recovery signal read once, right after store.init() above.
    undefined,
    recovery,
    proController,
  );
  // Reactions and nudges on an opened stop, for a trip with other members (D6). Absent without a
  // client; each stop draws nothing on a solo trip, offline, signed out or with sync off.
  if (client && collab) {
    const space = new DefaultSharedSpaceService({ client, auth });
    attachStopSocial(root, {
      space,
      tripIdOf: async (id) => (await repo.getItem(id))?.tripId ?? null,
      members: async (tripId) => {
        const list = await collab.listMembers(tripId);
        const faces = await profileService().faces(toRemoteId(tripId));
        const me = account.currentUser()?.id ?? null;
        return list.map((m) => ({ userId: m.userId, label: memberLabel(faces.get(m.userId), m.userId, me) }));
      },
      myId: () => account.currentUser()?.id ?? null,
      syncPaused: () => collab.pausedBySyncToggle,
    });
  }
  steps.startApp(app);
}

// Item 7: automatic retry. The owner reports that reloading usually
// fixes it, which is evidence the failures are largely transient. One
// automatic retry before the failure screen saves the traveler that
// manual step. The deadline applies per attempt. Both attempts are
// recorded as separate entries. The code cannot distinguish transient
// from permanent failures, so both are retried.
const MAX_BOOT_ATTEMPTS = 2;

async function bootWithRetry(): Promise<void> {
  for (let attempt = 1; attempt <= MAX_BOOT_ATTEMPTS; attempt++) {
    try {
      await withBootDeadline(boot());
      return; // success
    } catch (error: unknown) {
      console.error('[boot] attempt ' + attempt, error);
      const entry = getErrorLog().record(
        'boot',
        error,
        attempt < MAX_BOOT_ATTEMPTS
          ? 'boot attempt ' + attempt + ' of ' + MAX_BOOT_ATTEMPTS
          : 'boot attempt ' + attempt + ' of ' + MAX_BOOT_ATTEMPTS + ' (final)',
      );
      if (attempt === MAX_BOOT_ATTEMPTS) {
        // Both attempts failed. Show the failure screen with the
        // diagnostics from the final attempt.
        const root = document.getElementById('app');
        if (root) renderBootFailure(root, entry);
      }
      // Otherwise loop for the automatic retry.
    }
  }
}

// Hardware back: close a sheet, then go back a screen, then leave. A no-op off native.
void import('./services/native-back').then((m) => m.installBackButton()).catch(() => undefined);

// Swipe in from the left edge to go back from a pushed screen; the screen follows the finger.
void import('./ui/edge-back')
  .then((m) => {
    const root = document.getElementById('app');
    if (root) m.attachEdgeBack(root, () => history.back());
  })
  .catch(() => undefined);

void bootWithRetry();
