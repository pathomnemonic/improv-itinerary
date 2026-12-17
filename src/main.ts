import { installTips } from './ui/tip';
import { startUpdateChecks } from './ui/update-check';
import { App } from './ui/app';
import { applyTheme, watchSystemTheme } from './ui/theme-settings';
import { watchCalm } from './ui/calm-mode';
import { watchDaylight } from './ui/daylight';

applyTheme();
watchSystemTheme();
watchCalm();
watchDaylight();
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
import { PushShareService, SupabasePushShareGateway } from './services/push-share';
import { CollaborationService } from './services/collaboration';
import { createFeedbackService } from './services/feedback';
import {
  currentContext,
  getErrorLog,
  installErrorCapture,
} from './services/error-log';
import { isKeepItSimpleEnabled } from './ui/now-screen';
import { renderBootFailure, withBootDeadline } from './ui/boot-failure';
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

// The error boundary goes in before anything else can throw: from
// here on, uncaught errors and unhandled rejections land in the on
// device log (services/error-log.ts), where Settings can show and
// export them. Nothing is transmitted anywhere.
installErrorCapture(getErrorLog());

async function boot(): Promise<void> {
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
  const store = new SqliteStore({
    locateWasm: () => sqlWasmUrl,
    persist: true,
  });
  await store.init();
  // The one read of the store recovery signal (recoveryInfo caller
  // fix, spec 2.1): held for the rest of boot and passed to the App
  // at its construction below, so a store that started empty (or
  // could not write back) can say so on the trips home and in
  // Settings instead of showing a silent empty app.
  const recovery = store.recoveryInfo();

  // Account sync wiring (decision 0001). The gate starts with the toggle
  // off, so until the persisted Settings toggle is loaded the repository
  // is local only; the controller loads it before the app starts. When
  // Supabase is not configured for this build, the client is null, the
  // auth service is the local stand in, and sync can never engage.
  const client = createSupabaseClient();
  const auth = createAuthService(client);
  const syncStore = new SupabaseStore({
    local: store,
    client,
    auth,
    persistence: new LocalStorageSyncState(),
  });
  const gate = new SyncGateStore(store, syncStore, auth);
  const iap = getIap();
  const pro = createProService(client, iap);
  const proController = new ProController(pro, iap);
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
  await account.init();
  await proController.init();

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
  // Push and share (foundation): with no Supabase client the service
  // is unavailable and every push and snapshot surface hides, the
  // same degradation as account sync itself.
  const pushShare = client ? new PushShareService(new SupabasePushShareGateway(client)) : null;
  const root = document.getElementById('app');
  if (!root) return;
  installTips();
  startUpdateChecks();
  const app = new App(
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
    // The documents vault: the engine is picked by vault-native (the
    // on phone filesystem engine on fresh native installs, IndexedDB
    // everywhere else and wherever documents already live), encrypted
    // at rest, and locked until the user unlocks it for the session
    // (biometrics where available).
    new LockingVaultService(
      new EngineVaultService({
        engine: new EncryptedVaultEngine(await createVaultEngine(), new KeyVault()),
      }),
      { gate: new PinFallbackGate(isNative() ? new NativeBiometricGate() : new WebAuthnGate(), new PinStore(localStorage), promptPin) },
    ),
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
  app.start();
}

// A throw anywhere in boot must not leave a silent blank screen: the
// failure surface is all the traveler gets, and all there is to give
// before any app state exists. The error is recorded so a storage,
// account, or vault engine failure leaves a diagnostic trace. The
// deadline covers the other failure shape, a hang: an init that
// never settles never reaches this catch without it.
void withBootDeadline(boot()).catch((error: unknown) => {
  console.error('[boot]', error);
  getErrorLog().record('boot', error, currentContext());
  const root = document.getElementById('app');
  if (root) renderBootFailure(root);
});
