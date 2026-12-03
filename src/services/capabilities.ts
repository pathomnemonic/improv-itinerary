// The notify and locate capabilities behind owned interfaces, one function
// signature each. Phase 1 implementations are local and small: notify uses
// the browser Notification API when granted and otherwise records the
// message in memory; locate builds a maps search or directions link out to
// the system maps app, with no key and no bundled map of our own.

export interface NotifyMessage {
  title: string;
  body: string;
  atISO?: string;
}

export interface NotifyService {
  notify(message: NotifyMessage): Promise<void>;
}

export class LocalNotifyService implements NotifyService {
  sent: NotifyMessage[] = [];

  async notify(message: NotifyMessage): Promise<void> {
    this.sent.push(message);
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(message.title, { body: message.body });
    }
  }
}

export interface LocateService {
  // A link out to the system maps app for a place or an address.
  placeUrl(query: string): string;
  directionsUrl(query: string): string;
}

export class MapsLinkLocateService implements LocateService {
  placeUrl(query: string): string {
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
  }

  directionsUrl(query: string): string {
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(query);
  }
}
