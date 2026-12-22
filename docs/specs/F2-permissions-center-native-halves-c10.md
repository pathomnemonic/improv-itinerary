# F2. Permissions center, native halves (C10)

One file per item, extracted from `fleet-specs-batch-1.md` (which keeps the whole batch and its shared rules). Read the batch header for the rules that apply to every Fleet item.

**What.** The web side (mine) owns one registry of permissions and their copy. The native side supplies the real state and the request call for each.

**Interface (add to `src/services/capabilities.ts`).**

```
type PermissionName = 'camera' | 'location' | 'notifications' | 'photos' | 'contacts' | 'motion' | 'calendar';
type PermissionState = 'granted' | 'denied' | 'prompt' | 'limited' | 'unavailable';
interface PermissionsPort {
  state(name: PermissionName): Promise<PermissionState>;
  request(name: PermissionName): Promise<PermissionState>;
  openSettings(): Promise<void>;
}
```

**Build.** A Capacitor implementation of `PermissionsPort` over the existing plugins, a web implementation over the Permissions API where it exists (`unavailable` where it does not), and a fake for tests. `limited` is iOS limited photo access and Android selected photos. `openSettings` deep links to the app's system settings page.

**Must not.** Request anything on app start or when the port is only queried. `state` never prompts.

**Proof.** Tests with the fake for each state transition; the Capacitor implementation compiled on Codemagic. Release gate: a real device walk through each prompt on iOS and Android.

---

