import type { D1DatabaseLike } from './d1.ts';

export interface Env {
  SESSION_SECRET?: string;
  DEMO_MODE?: string;
  SF2_LANG?: string;
  SF2_LOCATION?: string;
  ADMIN_PASSWORD?: string;
  DB?: D1DatabaseLike;
}

export const BRAND_NAME = 'smatpren';
export const VERSION = '0.1.0';

export const HOSTS = {
  custinfo: 'https://custinfo.smartfren.com',
  legacyRpc: 'https://custinfo.smartfren.com/api/index.php/hot7api',
  sfpasV4: 'https://custinfo.smartfren.com/sfpas/registry/v4',
  info: 'https://transactional-mysf.smartfren.com/info-service/api',
  paggr: 'https://custinfo.smartfren.com/paggr-mysf-services',
  engine: 'https://custinfo.smartfren.com/engine',
  rewardWeb: 'https://sp-web.smartfren.com',
} as const;

export const DEVICE = {
  osVersion: '13',
  manufacturer: 'samsung',
  model: 'SM-G991B',
  deviceOS: 'Android',
  appName: 'MySmartfren',
  appVersion: '7.58.0',
  smsid: '1',
  width: '1080',
  smsNotif: '2935',
  display: 'NYC',
  connectionType: 'mobile',
  network: 'Smartfren',
  buildNumber: '7.58.0.21',
} as const;

export function isDemo(env: Env): boolean {
  return env.DEMO_MODE === '1' || env.DEMO_MODE === 'true';
}

export function sessionSecret(env: Env): string {
  const secret = env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) return secret;
  if (isDemo(env)) return 'smatpren-local-demo-only-secret';
  throw new Error('SESSION_SECRET must be set to at least 16 characters when DEMO_MODE is off');
}

export function lang(env: Env): string {
  return env.SF2_LANG || 'id';
}

export function deviceHeaders(env: Env): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'Accept-Encoding': 'gzip',
    'Accept-Language': lang(env),
    'Cache-Control': 'no-cache',
    carrierName: DEVICE.network,
    connectionType: DEVICE.connectionType,
    'X-Device-Id': DEVICE.manufacturer,
    'X-Device-Model': DEVICE.model,
    'X-App-Version': DEVICE.appVersion,
    'X-Os-Type': DEVICE.deviceOS,
    'X-Os-Version': DEVICE.osVersion,
    'X-Build-Number': DEVICE.buildNumber,
    'X-Width-Screen': DEVICE.width,
    'X-Network': DEVICE.network,
    'X-Type-Of-Connection': DEVICE.connectionType,
    'User-Agent': `MySmartfren/${DEVICE.appVersion} (Linux; Android 13; ${DEVICE.model})`,
  };
}
