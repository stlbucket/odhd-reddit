// Wire shapes from docs/contracts/feedback.md (weld_spec::feedback is the source of truth).

/** Caps (contract §7). */
export const TITLE_MAX = 120;
export const TEXT_MAX = 4_000;
export const CONTACT_MAX = 254;
export const META_FIELD_MAX = 256;
export const CUSTOM_FIELDS_MAX = 20;
export const CUSTOM_KEY_MAX = 64;
export const CUSTOM_VALUE_MAX = 256;
export const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;
export const SCREENSHOT_SEND_PX = 1920;
export const SCREENSHOT_QUALITY = 0.85;
export const LOG_MAX_BYTES = 512 * 1024;
export const SEALED_MAX_BYTES = 3 * 1024 * 1024;
export const QUEUE_MAX_REPORTS = 10;
export const QUEUE_MAX_BYTES = 20 * 1024 * 1024;
export const QUEUE_MAX_DAYS = 30;
export const STAMP_FILE = 'weld-build.json';
export const RELAY_URL = 'https://weldhq.dev/api/feedback/v1';
/** Weld's page for players: what a report holds, who sees it, how to delete it. Every dialog links it. */
export const WELD_PRIVACY_URL = 'https://weldhq.dev/privacy/feedback';
/** The node's loopback server (crates/weld-node DEFAULT_LISTEN). */
export const NODE_PORT = 7421;
export const LIBRARY_VERSION = '0.1.0';

/** `weld-build.json`, schema 1. */
export interface BuildStamp {
  schema: number;
  game: string;
  game_name: string;
  build: string;
  commit: string;
  platform: string;
  config: string;
  version: string;
  packaged_at: string;
  intake: { url: string; key: string; hub_key: string; turnstile?: boolean };
}

export type AttachmentRole = 'screenshot' | 'log';

export interface SealedAttachment {
  role: AttachmentRole;
  content_type: string;
  size: number;
  sha256: string;
  encoding?: 'gzip';
}

export interface ReportMetadata {
  os?: string;
  os_version?: string;
  device?: string;
  gpu?: string;
  driver?: string;
  rhi?: string;
  map?: string;
  level?: string;
  location?: string;
  url?: string;
  engine_version?: string;
  config?: string;
  locale?: string;
  custom?: Record<string, string>;
}

export const METADATA_KEYS = [
  'os',
  'os_version',
  'device',
  'gpu',
  'driver',
  'rhi',
  'map',
  'level',
  'location',
  'url',
  'engine_version',
  'config',
  'locale',
] as const;

/** The header of the plaintext (`SealedReport`, contract §4). */
export interface SealedReport {
  schema: 1;
  report_id: string;
  kind: 'player_report';
  game: string;
  build?: string;
  commit?: string;
  platform: string;
  install?: { id_hash: string; secret_hash: string };
  title?: string;
  text: string;
  metadata: ReportMetadata;
  attachments: SealedAttachment[];
  consent?: { screenshot: boolean; log: boolean; crashes: 'ask'; notify: boolean; follow: boolean };
  library?: { engine: string; version: string };
  created_at?: string;
}

export interface SealedSizes {
  sealed: number;
  text: number;
  screenshot: number;
  log: number;
}

/** `POST /reports` body. */
export interface RelayReportPost {
  report_id: string;
  game: string;
  build: string;
  sizes: SealedSizes;
  sealed: string;
  contact?: { email: string; follow: boolean };
  turnstile?: string;
}

export type RelayErrorCode =
  | 'bad_key'
  | 'wrong_build'
  | 'revoked'
  | 'not_registered'
  | 'rate_limited'
  | 'too_large'
  | 'turnstile_required'
  | 'suspended'
  | 'over_cap'
  | 'unavailable'
  | 'bad_request'
  | 'other';

const CODES: RelayErrorCode[] = [
  'bad_key',
  'wrong_build',
  'revoked',
  'not_registered',
  'rate_limited',
  'too_large',
  'turnstile_required',
  'suspended',
  'over_cap',
  'unavailable',
  'bad_request',
];

/** Unknown codes read as `other` (contract §5.4). */
export const relayCode = (c: unknown): RelayErrorCode =>
  CODES.includes(c as RelayErrorCode) ? (c as RelayErrorCode) : 'other';

/** `RelayErrorCode::library_keeps_report`. */
export const keepsReport = (c: RelayErrorCode): boolean =>
  c === 'not_registered' || c === 'rate_limited' || c === 'over_cap' || c === 'unavailable' || c === 'turnstile_required';

/** `RelayErrorCode::weld_code`. */
export function weldCode(c: RelayErrorCode): string {
  const n =
    c === 'revoked'
      ? 5331
      : c === 'not_registered'
        ? 5332
        : c === 'rate_limited' || c === 'over_cap'
          ? 5330
          : c === 'too_large'
            ? 5329
            : c === 'suspended'
              ? 5334
              : c === 'unavailable'
                ? 5333
                : 5328;
  return `WELD-E${n}`;
}

/** What the player reads (contract §5.4). */
export const MESSAGES = {
  sent: 'Thanks! Your report was sent.',
  queued: "Saved. It'll be sent later.",
  checkUnreachable: "Couldn't reach the spam check. Your report is saved and will be sent later.",
  revoked: 'Feedback is closed for this version. Please update the game.',
  dropped: "This report couldn't be sent.",
  noNode: "Weld isn't running on this computer, so this dev build's report can't be sent.",
  devSent: 'Sent to your Weld node.',
} as const;
