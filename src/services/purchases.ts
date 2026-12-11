// The store half of Pro: buying a subscription in the App Store or Google Play from inside the app.
// Everything native sits behind one owned interface (PurchaseService), exactly like the other native
// capabilities, so no core or UI code knows which plugin is underneath. The plugin is registered by
// name (the same pattern as services/auth-native.ts); on the web nothing is bundled and every call is
// a harmless "not available".
//
// This layer only talks to the store and returns PROOFS (a transaction id or a purchase token). It
// never decides who has Pro: the server does, by asking the store itself (see
// supabase/functions/verify-purchase and services/pro-purchases.ts).

import { Capacitor, registerPlugin, WebPlugin } from '@capacitor/core';
import { nativePlatform } from './auth-native';
import { cadenceOf, PRO_PRODUCT_IDS, type Platform, type StoreProduct } from '../core/pro-offer';

export type PurchaseProof =
  | { store: 'apple'; transactionId: string }
  | { store: 'google'; purchaseToken: string };

export interface PurchaseService {
  /** True inside the installed app with the store plugin, where Pro can be bought. */
  available(): boolean;
  platform(): Platform;
  products(): Promise<StoreProduct[]>;
  /** Show the store's sheet. Rejects on cancel and pending (see purchaseFailureKind). */
  purchase(product: StoreProduct, accountId: string): Promise<PurchaseProof>;
  /** Ask the store to sync purchases (iOS may ask for the Apple ID password), then list them. */
  restore(): Promise<PurchaseProof[]>;
  /** Active Pro subscriptions the store holds for this device, newest first. */
  current(): Promise<PurchaseProof[]>;
  /** Open the store's own subscription management page. */
  manage(): Promise<void>;
  /** Called when the store reports a renewal, a purchase from elsewhere, or a deferred approval. */
  onUpdate(listener: (proof: PurchaseProof) => void): () => void;
}

// The slice of the plugin this app uses (@capgo/native-purchases). Declared here so nothing else in the
// app imports the package.
interface PluginTransaction {
  transactionId: string;
  productIdentifier: string;
  purchaseToken?: string;
  isActive?: boolean;
  expirationDate?: string;
  purchaseDate?: string;
  revocationDate?: string;
}
interface PluginProduct {
  identifier: string;
  title: string;
  price: number;
  priceString: string;
  currencyCode: string;
  planIdentifier?: string;
  offerToken?: string;
  offerId?: string | null;
}
interface NativePurchasesPlugin {
  getProducts(o: { productIdentifiers: string[]; productType?: string }): Promise<{ products: PluginProduct[] }>;
  purchaseProduct(o: {
    productIdentifier: string;
    productType?: string;
    planIdentifier?: string;
    offerToken?: string;
    appAccountToken?: string;
    autoAcknowledgePurchases?: boolean;
  }): Promise<PluginTransaction>;
  restorePurchases(): Promise<void>;
  getPurchases(o?: { productType?: string; onlyCurrentEntitlements?: boolean }): Promise<{ purchases: PluginTransaction[] }>;
  manageSubscriptions(): Promise<void>;
  isBillingSupported(): Promise<{ isBillingSupported: boolean }>;
  addListener(event: 'transactionUpdated', fn: (t: PluginTransaction) => void): Promise<{ remove(): Promise<void> }>;
}

class NativePurchasesWeb extends WebPlugin {
  private notHere(): Promise<never> {
    return Promise.reject(new Error('Purchases are available in the iPhone and Android app'));
  }
  getProducts = (): Promise<never> => this.notHere();
  purchaseProduct = (): Promise<never> => this.notHere();
  restorePurchases = (): Promise<never> => this.notHere();
  getPurchases = (): Promise<never> => this.notHere();
  manageSubscriptions = (): Promise<never> => this.notHere();
  isBillingSupported = (): Promise<never> => this.notHere();
}

const NativePurchases = registerPlugin<NativePurchasesPlugin>('NativePurchases', {
  web: () => new NativePurchasesWeb() as unknown as NativePurchasesPlugin,
});

const SUBS = 'subs';

function proofOf(platform: Platform, t: PluginTransaction): PurchaseProof | null {
  if (platform === 'android') {
    const token = t.purchaseToken || t.transactionId;
    return token ? { store: 'google', purchaseToken: token } : null;
  }
  return t.transactionId ? { store: 'apple', transactionId: String(t.transactionId) } : null;
}

const isProProduct = (t: PluginTransaction): boolean => PRO_PRODUCT_IDS.includes(t.productIdentifier);

export class NativePurchaseService implements PurchaseService {
  constructor(private readonly plugin: NativePurchasesPlugin = NativePurchases, private readonly platformName: Platform = nativePlatform()) {}

  available(): boolean {
    return this.platformName !== 'web' && Capacitor.isPluginAvailable('NativePurchases');
  }

  platform(): Platform {
    return this.platformName;
  }

  async products(): Promise<StoreProduct[]> {
    const { products } = await this.plugin.getProducts({ productIdentifiers: [...PRO_PRODUCT_IDS], productType: SUBS });
    const out = new Map<string, StoreProduct>();
    for (const p of products) {
      if (cadenceOf(p.identifier) === null) continue;
      const base = !p.offerId; // Google lists one entry per offer; the plain base plan is the one sold
      if (out.has(p.identifier) && !base) continue;
      out.set(p.identifier, {
        id: p.identifier,
        title: p.title,
        price: p.price,
        priceString: p.priceString,
        currencyCode: p.currencyCode,
        planIdentifier: p.planIdentifier,
        offerToken: p.offerToken,
      });
    }
    return [...out.values()];
  }

  async purchase(product: StoreProduct, accountId: string): Promise<PurchaseProof> {
    const tx = await this.plugin.purchaseProduct({
      productIdentifier: product.id,
      productType: SUBS,
      planIdentifier: product.planIdentifier,
      offerToken: product.offerToken,
      // Binds the purchase to this account on the store's side; the server refuses any other account.
      appAccountToken: accountId,
      autoAcknowledgePurchases: true,
    });
    const proof = proofOf(this.platformName, tx);
    if (!proof) throw new Error('The store did not return a purchase');
    return proof;
  }

  async current(): Promise<PurchaseProof[]> {
    const { purchases } = await this.plugin.getPurchases({ productType: SUBS, onlyCurrentEntitlements: true });
    const live = purchases.filter((t) => isProProduct(t) && t.isActive !== false && !t.revocationDate);
    live.sort((a, b) => Date.parse(b.expirationDate ?? b.purchaseDate ?? '') - Date.parse(a.expirationDate ?? a.purchaseDate ?? '') || 0);
    return live.map((t) => proofOf(this.platformName, t)).filter((p): p is PurchaseProof => p !== null);
  }

  async restore(): Promise<PurchaseProof[]> {
    await this.plugin.restorePurchases();
    return this.current();
  }

  manage(): Promise<void> {
    return this.plugin.manageSubscriptions();
  }

  onUpdate(listener: (proof: PurchaseProof) => void): () => void {
    let handle: { remove(): Promise<void> } | null = null;
    let removed = false;
    this.plugin
      .addListener('transactionUpdated', (t) => {
        if (!isProProduct(t)) return;
        const proof = proofOf(this.platformName, t);
        if (proof) listener(proof);
      })
      .then((h) => {
        if (removed) void h.remove();
        else handle = h;
      })
      .catch(() => undefined);
    return () => {
      removed = true;
      if (handle) void handle.remove();
    };
  }
}

/** Used on the web and wherever the plugin is missing: Pro cannot be bought here, only read. */
export class NoPurchaseService implements PurchaseService {
  available(): boolean {
    return false;
  }
  platform(): Platform {
    return 'web';
  }
  products(): Promise<StoreProduct[]> {
    return Promise.resolve([]);
  }
  purchase(): Promise<PurchaseProof> {
    return Promise.reject(new Error('Purchases are available in the iPhone and Android app'));
  }
  current(): Promise<PurchaseProof[]> {
    return Promise.resolve([]);
  }
  restore(): Promise<PurchaseProof[]> {
    return Promise.resolve([]);
  }
  manage(): Promise<void> {
    return Promise.resolve();
  }
  onUpdate(): () => void {
    return () => undefined;
  }
}

export function createPurchaseService(): PurchaseService {
  const native = new NativePurchaseService();
  return native.available() ? native : new NoPurchaseService();
}
