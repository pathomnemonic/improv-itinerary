// The pure mapping from a core/wallet.ts WalletPass to the fields a
// system wallet pass may carry. Exactly three fields: the booking
// title, the time (whenLabel), and the code (reference) the traveler
// already holds. No other field of the pass, the item, the day, or
// the vault document metadata crosses this boundary.

import type { WalletPass } from './wallet';

/** The three fields a system wallet pass carries and nothing else. */
export interface WalletPassFields {
  /** The booking title shown on the pass. */
  title: string;
  /** The time label shown on the pass, e.g. "Today, 10:40 AM". */
  when: string;
  /** The booking reference code, or null when none exists. */
  code: string | null;
}

/**
 * Map a WalletPass to the exact three fields a system wallet pass
 * may carry. This is the allowlist: nothing else leaves the device
 * through the wallet pass port.
 */
export function walletPassFields(pass: WalletPass): WalletPassFields {
  return {
    title: pass.title,
    when: pass.whenLabel,
    code: pass.reference,
  };
}
