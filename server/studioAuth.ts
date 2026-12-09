import { randomBytes } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { hashPassword, verifyPassword } from 'better-auth/crypto';
import { getMigrations } from 'better-auth/db/migration';
import { fromNodeHeaders } from 'better-auth/node';
import { admin } from 'better-auth/plugins/admin';
import { username } from 'better-auth/plugins/username';
import { APP_NAME } from '../src/branding';
import { STUDIO_AUTH_PATH, STUDIO_PASSWORD_LIMIT, STUDIO_SESSION_PATH, STUDIO_USERNAME } from '../src/director/studioAuth';
import { BodyError, json, readBody } from './localHttp';

const OWNER_EMAIL = 'studio@screenlife.invalid';
const AUTH_BODY_LIMIT = 32 * 1024;
const SESSION_LIFETIME = 7 * 24 * 60 * 60;

async function persistedSecret(directory: string) {
  const path = join(directory, 'auth-secret');
  try {
    const secret = randomBytes(32).toString('hex');
    await writeFile(path, secret, { flag: 'wx', mode: 0o600, flush: true });
    return secret;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const secret = (await readFile(path, 'utf8')).trim();
    if (!/^[0-9a-f]{64}$/.test(secret)) throw new Error('Studio authentication secret file is invalid');
    return secret;
  }
}

export async function createStudioAuth(password: string, publicOrigin?: URL) {
  if (password.length > STUDIO_PASSWORD_LIMIT) throw new Error('DIRECTOR_STUDIO_PASSWORD is too long');
  const override = process.env.DIRECTOR_AI_CONFIG_DIR?.trim();
  const directory = override ? resolve(override) : join(homedir(), '.config', APP_NAME);
  const databasePath = join(directory, 'studio-auth.sqlite');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const secret = await persistedSecret(directory);
  const database = new DatabaseSync(databasePath);
  try {
    await chmod(databasePath, 0o600);
    database.exec('PRAGMA busy_timeout = 5000');
    const auth = betterAuth({
      appName: APP_NAME,
      basePath: STUDIO_AUTH_PATH,
      baseURL: publicOrigin?.origin ?? { allowedHosts: ['*'], fallback: 'http://localhost' },
      database,
      secret,
      emailAndPassword: { enabled: true, disableSignUp: true, maxPasswordLength: STUDIO_PASSWORD_LIMIT },
      session: { expiresIn: SESSION_LIFETIME, disableSessionRefresh: true },
      logger: { level: 'error' },
      rateLimit: {
        enabled: true,
        customRules: {
          '/get-session': false,
          '/sign-out': false,
          '/sign-in/username': { window: 60, max: 5 },
        },
      },
      advanced: {
        cookiePrefix: 'screenlife',
        // Keep cookie names consistent between HTTP loopback and a TLS-terminating proxy.
        useSecureCookies: false,
        ipAddress: { ipAddressHeaders: ['x-real-ip'] },
      },
      telemetry: { enabled: false },
      plugins: [username(), admin()],
    });

    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
    await syncOwner();

    async function syncOwner() {
      const owner = database.prepare('SELECT id, username FROM user WHERE email = ?').get(OWNER_EMAIL);
      if (!owner) {
        await auth.api.createUser({ body: {
          name: 'Studio', email: OWNER_EMAIL, password,
          data: { username: STUDIO_USERNAME, displayUsername: STUDIO_USERNAME },
        } });
        return;
      }
      const credential = database.prepare(`
        SELECT id, "accountId", password FROM account WHERE "userId" = ? AND "providerId" = 'credential'
        ORDER BY ("accountId" = "userId") DESC, id LIMIT 1
      `).get(owner.id);
      const storedHash = typeof credential?.password === 'string' ? credential.password : undefined;
      const verifiedHash = storedHash && await verifyPassword({ hash: storedHash, password }).catch(() => false) ? storedHash : undefined;
      const usernameChanged = owner.username !== STUDIO_USERNAME;
      if (verifiedHash && !usernameChanged && credential?.accountId === owner.id) return;

      const hashed = verifiedHash ?? await hashPassword(password);
      database.exec('BEGIN IMMEDIATE');
      try {
        // The environment controls the single owner. Repair its binding and revoke its old sessions together.
        if (usernameChanged) {
          database.prepare('UPDATE user SET username = ?, "displayUsername" = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE id = ?').run(STUDIO_USERNAME, STUDIO_USERNAME, owner.id);
        }
        if (credential) {
          database.prepare('UPDATE account SET "accountId" = ?, password = ?, "updatedAt" = CURRENT_TIMESTAMP WHERE id = ?').run(owner.id, hashed, credential.id);
        } else {
          database.prepare(`
            INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
            VALUES (?, ?, 'credential', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          `).run(randomBytes(16).toString('hex'), owner.id, owner.id, hashed);
        }
        database.prepare('DELETE FROM session WHERE \"userId\" = ?').run(owner.id);
        database.exec('COMMIT');
      } catch (failure) {
        database.exec('ROLLBACK');
        throw failure;
      }
    }

    function headers(request: IncomingMessage, origin: URL) {
      const result = fromNodeHeaders(request.headers);
      const client = request.headers['x-forwarded-for'] ?? request.headers['x-real-ip'];
      const address = typeof client === 'string' ? client.split(',').at(-1)?.trim() : undefined;
      result.set('x-real-ip', address && isIP(address) ? address : request.socket.remoteAddress || '127.0.0.1');
      result.set('host', origin.host);
      result.delete('authorization');
      return result;
    }

    return {
      async hasSession(request: IncomingMessage, origin: URL) {
        if (!request.headers.cookie) return false;
        const active = await auth.api.getSession({ headers: headers(request, origin), query: { disableRefresh: true } });
        return active?.user.username === STUDIO_USERNAME;
      },
      async handle(request: IncomingMessage, response: ServerResponse, origin: URL, path: string) {
        const body = request.method === 'POST' ? (await readBody(request, AUTH_BODY_LIMIT)).toString('utf8') : undefined;
        const webHeaders = headers(request, origin);
        webHeaders.delete('content-length');
        webHeaders.delete('transfer-encoding');
        const result = await auth.handler(new Request(origin.origin + path, { method: request.method, headers: webHeaders, body: body || undefined }));
        const cookies = result.headers.getSetCookie();
        if (cookies.length) {
          // Derive transport security from the validated public origin, even behind a TLS proxy.
          const secure = origin.protocol === 'https:';
          response.setHeader('Set-Cookie', cookies.map(cookie => secure && !/;\s*Secure(?:;|$)/i.test(cookie) ? `${cookie}; Secure` : cookie));
        }
        const retryAfter = result.headers.get('retry-after');
        if (retryAfter) response.setHeader('Retry-After', retryAfter);
        const data = await result.json().catch(() => null) as { user?: { username?: string }; code?: string } | null;
        if (result.ok) {
          json(response, result.status, path === STUDIO_SESSION_PATH
            ? { authenticated: data?.user?.username === STUDIO_USERNAME }
            : { success: true });
          return;
        }
        const message = result.status === 429 ? '登录尝试太频繁，请一分钟后再试。'
          : result.status === 401 ? '访问密码未通过校验。若已更新部署密码，请确认新版容器已重新部署。'
          : result.status === 403 ? '登录请求来源与站点地址不一致。'
          : result.status < 500 ? '登录请求无效。' : '登录服务暂时不可用。';
        json(response, result.status, { code: data?.code, message });
      },
      close: () => database.close(),
    };
  } catch (failure) {
    database.close();
    throw failure;
  }
}

export function writeAuthError(response: ServerResponse, failure: unknown) {
  if (response.headersSent) { response.end(); return; }
  if (!(failure instanceof BodyError)) console.error('Studio authentication request failed');
  json(response, failure instanceof BodyError ? failure.status : 503, { message: failure instanceof BodyError ? failure.message : '导演台登录服务暂时不可用。' });
}
