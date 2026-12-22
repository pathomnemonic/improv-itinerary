// Safety check-in service: arm, checkin, disarm, status.
// Follows the port, service, factory, and lazy getter shape of
// src/services/email-inbox.ts.

import { createSupabaseClient } from './supabase-client';
import { getErrorLog } from './error-log';
import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Interfaces
// ---------------------------------------------------------------------------

export interface SafetyCheckinExpectation {
  id: string;
  tripId: string;
  enabled: boolean;
  contactUserId: string | null;
  contactEmail: string | null;
  expectedAt: string;
  windowMinutes: number;
  checkedInAt: string | null;
  alertSentAt: string | null;
  alertChannel: string | null;
}

export interface SafetyCheckinPort {
  arm(params: {
    tripId: string;
    contactUserId: string | null;
    contactEmail: string | null;
    expectedAt: string;
    windowMinutes: number;
  }): Promise<string>;
  checkin(tripId: string): Promise<void>;
  disarm(tripId: string): Promise<void>;
  status(tripId: string): Promise<SafetyCheckinExpectation | null>;
}

export interface SafetyCheckinService {
  arm(params: {
    tripId: string;
    contactUserId: string | null;
    contactEmail: string | null;
    expectedAt: string;
    windowMinutes: number;
  }): Promise<string>;
  checkin(tripId: string): Promise<void>;
  disarm(tripId: string): Promise<void>;
  status(tripId: string): Promise<SafetyCheckinExpectation | null>;
}

// ---------------------------------------------------------------------------
// Port: Supabase RPC
// ---------------------------------------------------------------------------

class SupabaseSafetyCheckinPort implements SafetyCheckinPort {
  constructor(private readonly client: SupabaseClient) {}

  async arm(params: {
    tripId: string;
    contactUserId: string | null;
    contactEmail: string | null;
    expectedAt: string;
    windowMinutes: number;
  }): Promise<string> {
    const { data, error } = await this.client.rpc('improv_safety_arm', {
      p_trip_id: params.tripId,
      p_contact_user_id: params.contactUserId,
      p_contact_email: params.contactEmail || null,
      p_expected_at: params.expectedAt,
      p_window_minutes: params.windowMinutes,
    });
    if (error) throw error;
    if (typeof data !== 'string') throw new Error('Arm command returned no id');
    return data;
  }

  async checkin(tripId: string): Promise<void> {
    const { error } = await this.client.rpc('improv_safety_checkin', {
      p_trip_id: tripId,
    });
    if (error) throw error;
  }

  async disarm(tripId: string): Promise<void> {
    const { error } = await this.client.rpc('improv_safety_disarm', {
      p_trip_id: tripId,
    });
    if (error) throw error;
  }

  async status(tripId: string): Promise<SafetyCheckinExpectation | null> {
    const { data, error } = await this.client
      .from('improv_safety_checkins')
      .select('*')
      .eq('trip_id', tripId)
      .is('checked_in_at', null)
      .is('alert_sent_at', null)
      .eq('enabled', true)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as Record<string, unknown>;
    return {
      id: row.id as string,
      tripId: row.trip_id as string,
      enabled: row.enabled as boolean,
      contactUserId: (row.contact_user_id as string) ?? null,
      contactEmail: (row.contact_email as string) ?? null,
      expectedAt: row.expected_at as string,
      windowMinutes: row.window_minutes as number,
      checkedInAt: (row.checked_in_at as string) ?? null,
      alertSentAt: (row.alert_sent_at as string) ?? null,
      alertChannel: (row.alert_channel as string) ?? null,
    };
  }
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

export class DefaultSafetyCheckinService implements SafetyCheckinService {
  private readonly port: SafetyCheckinPort;

  constructor(port: SafetyCheckinPort) {
    this.port = port;
  }

  async arm(params: {
    tripId: string;
    contactUserId: string | null;
    contactEmail: string | null;
    expectedAt: string;
    windowMinutes: number;
  }): Promise<string> {
    return this.port.arm(params);
  }

  async checkin(tripId: string): Promise<void> {
    return this.port.checkin(tripId);
  }

  async disarm(tripId: string): Promise<void> {
    return this.port.disarm(tripId);
  }

  async status(tripId: string): Promise<SafetyCheckinExpectation | null> {
    try {
      return await this.port.status(tripId);
    } catch (err) {
      getErrorLog().record('error', err, 'safety checkin status');
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

let _lazyService: SafetyCheckinService | null = null;
let _lazyUserId: string | null = null;

export function createSafetyCheckinPort(client: SupabaseClient): SafetyCheckinPort {
  return new SupabaseSafetyCheckinPort(client);
}

export function createSafetyCheckinService(port: SafetyCheckinPort): SafetyCheckinService {
  return new DefaultSafetyCheckinService(port);
}

export async function getDefaultSafetyCheckinService(): Promise<SafetyCheckinService | null> {
  const client = createSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  const userId = data?.user?.id;
  if (!userId) return null;
  if (_lazyService && _lazyUserId === userId) return _lazyService;
  _lazyUserId = userId;
  _lazyService = new DefaultSafetyCheckinService(new SupabaseSafetyCheckinPort(client));
  return _lazyService;
}

export function resetSafetyCheckinService(): void {
  _lazyService = null;
  _lazyUserId = null;
}
