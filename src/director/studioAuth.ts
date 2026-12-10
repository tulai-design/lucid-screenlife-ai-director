import { STUDIO_PATH } from './stageApi.ts';
import { APP_NAME } from '../branding.ts';

export const STUDIO_LOGIN_PATH = `${STUDIO_PATH}/login`;
export const STUDIO_AUTH_PATH = '/api/auth';
export const STUDIO_SESSION_PATH = `${STUDIO_AUTH_PATH}/get-session`;
export const STUDIO_USERNAME = 'studio';
export const STUDIO_PASSWORD_LIMIT = 4096;
export const STUDIO_SESSION_REQUIRED = 'STUDIO_SESSION_REQUIRED';
export const STUDIO_SESSION_EXPIRED = `${APP_NAME}:studio-session-expired`;

export function studioReturnPath(value: string | null) {
  if (!value?.startsWith('/') || value.startsWith('//') || value.includes('\\')) return STUDIO_PATH;
  try {
    const url = new URL(value, 'https://studio.invalid');
    const path = decodeURIComponent(url.pathname).replace(/\/+$/, '');
    if ((path === STUDIO_PATH || path.startsWith(`${STUDIO_PATH}/`)) &&
        !path.includes('\\') && path !== STUDIO_LOGIN_PATH && !path.startsWith(`${STUDIO_LOGIN_PATH}/`)) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Fall back when the destination cannot be parsed. */ }
  return STUDIO_PATH;
}

export function studioLoginUrl(next: string) {
  return `${STUDIO_LOGIN_PATH}?${new URLSearchParams({ next: studioReturnPath(next) })}`;
}
