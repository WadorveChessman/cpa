import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const DEFAULT_PUBLIC_SUPABASE_URL = 'https://pzohxtbcrgfrdrvdgujr.supabase.co';
const DEFAULT_PUBLIC_SUPABASE_KEY = 'sb_publishable_amXGH-AE4ZrKI_GzRmfhig_0zsratQk';

const cleanEnvValue = (val?: string): string | undefined => {
  if (!val) return undefined;
  const trimmed = val.trim().replace(/^["']+|["']+$/g, '').trim();
  return trimmed || undefined;
};

const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const supabaseUrl = cleanEnvValue(metaEnv?.VITE_SUPABASE_URL) || DEFAULT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = cleanEnvValue(metaEnv?.VITE_SUPABASE_ANON_KEY) || DEFAULT_PUBLIC_SUPABASE_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && /^https?:\/\//i.test(supabaseUrl)
);

export const supabaseUrlHost = (() => {
  if (!supabaseUrl) return '';
  try {
    return new URL(supabaseUrl).host;
  } catch {
    return supabaseUrl;
  }
})();

export const supabaseProjectRef = (() => {
  if (!supabaseUrlHost) return 'local';
  const match = supabaseUrlHost.match(/^([a-z0-9-]+)\.supabase\.co$/i);
  return match ? match[1] : supabaseUrlHost;
})();

let clientInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return clientInstance;
}

export function createEphemeralSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured || !supabaseUrl || !supabaseAnonKey) {
    return null;
  }
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export interface ParsedSupabaseError {
  code: string;
  userMessage: string;
  technicalHint: string;
  isPermissionOrSchemaError: boolean;
}

export function parseSupabaseError(error: unknown, fallback = 'Erreur lors de la synchronisation Supabase.'): ParsedSupabaseError {
  const errObj = (error && typeof error === 'object' ? error : {}) as {
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
    status?: number;
  };
  const code = String(errObj.code ?? errObj.status ?? '');
  const msg = String(errObj.message ?? fallback);

  if (code === '42501' || msg.toLowerCase().includes('permission denied') || errObj.status === 401) {
    return {
      code: '42501',
      userMessage:
        'Accès refusé par Supabase (droits GRANT ou politique RLS manquants). Exécutez la migration non destructive 009 (et 005/006 si non appliquées).',
      technicalHint: msg,
      isPermissionOrSchemaError: true,
    };
  }
  if (code === '42P17' || msg.toLowerCase().includes('infinite recursion')) {
    return {
      code: '42P17',
      userMessage: 'Récursion infinie détectée dans les règles RLS Supabase. Appliquez la migration SQL 009 (ou 005).',
      technicalHint: msg,
      isPermissionOrSchemaError: true,
    };
  }
  if (code === 'PGRST205' || msg.toLowerCase().includes('could not find the table')) {
    return {
      code: 'PGRST205',
      userMessage: 'Une table requise est absente du schéma Supabase. Appliquez les migrations SQL 005, 006 et 009.',
      technicalHint: msg,
      isPermissionOrSchemaError: true,
    };
  }
  if (code === '23505' || msg.toLowerCase().includes('duplicate key')) {
    return {
      code: '23505',
      userMessage: 'Un enregistrement identique existe déjà (code, slug ou e-mail en double).',
      technicalHint: msg,
      isPermissionOrSchemaError: false,
    };
  }
  if (msg.toLowerCase().includes('failed to fetch') || msg.toLowerCase().includes('networkerror')) {
    return {
      code: 'NETWORK',
      userMessage: 'Connexion réseau vers Supabase impossible pour le moment.',
      technicalHint: msg,
      isPermissionOrSchemaError: false,
    };
  }

  return {
    code: code || 'SUPABASE_ERROR',
    userMessage: msg || fallback,
    technicalHint: errObj.details || errObj.hint || msg,
    isPermissionOrSchemaError: false,
  };
}

/**
 * Hachage cryptographique SHA-256 côté navigateur (audit ou empreinte d'intégrité)
 */
export async function hashPasswordSecure(password: string, salt = 'cpa-aliane-v10'): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
