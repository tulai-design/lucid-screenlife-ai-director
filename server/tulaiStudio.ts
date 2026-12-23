import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { STUDIO_AUTH_PATH, STUDIO_SESSION_PATH, STUDIO_SESSION_REQUIRED, studioLoginUrl, studioReturnPath } from '../src/director/studioAuth.ts';
import { TULAI_AUTH, TULAI_CALLBACK, TULAI_PICTURE, TULAI_VIEW, type StudioIdentity } from '../src/director/tulai.ts';
import { json, readJson } from './localHttp.ts';
import type { Connect, Login, ProductOptions, ProductSession, TulaiUser } from './tulaiClient.ts';

interface Pending {
  login: Login;
  next: string;
  tasks: boolean;
  prior?: StudioSession;
}
export interface StudioSession {
  client: ProductSession;
  identity: StudioIdentity;
  lifetime: AbortController;
}

const opaque = () => randomBytes(32).toString('hex');
function cookie(request: IncomingMessage, name: string) {
  const values = (request.headers.cookie ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(name + '='));
  if (values.length === 1) return values[0].slice(name.length + 1);
  return '';
}
function redirect(response: ServerResponse, location: string) {
  response.writeHead(303, { Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  response.end();
}
function required(response: ServerResponse) {
  json(response, 401, { code: STUDIO_SESSION_REQUIRED, message: '请重新登录图来账号。' });
}
function wallet({ benefits }: TulaiUser) {
  return { available: benefits.totalUnits, sharedUnits: benefits.sharedUnits, exclusiveUnits: benefits.exclusiveUnits };
}

function unavailable(response: ServerResponse) {
  json(response, 503, { message: '图来账号暂时无法连接，请稍后重试。' });
}

// One local, browser-bound session per login. The SDK holds the verifier and
// access and rotating refresh tokens in memory. Never send either in HTML, cookies, URLs or logs.
export function createTulaiStudio({ connect, options }: { connect: Connect; options: Omit<ProductOptions, 'tasks'> }) {
  const pending = new Map<string, Pending>();
  const sessions = new Map<string, StudioSession>();
  const verifying = new WeakMap<StudioSession, Promise<TulaiUser>>();
  const prefix = options.development ? 'lucid-' : '__Host-lucid-';
  const sessionName = prefix + 'session';
  const loginName = prefix + 'login';
  const issue = (name: string, key = '', seconds = 0) =>
    name + '=' + key + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds + (options.development ? '' : '; Secure');
  function forget(key: string) {
    const session = sessions.get(key);
    if (!session) return;
    sessions.delete(key);
    session.lifetime.abort();
    for (const [id, p] of pending) if (p.prior === session) pending.delete(id);
    void session.client.close().catch(() => {});
  }
  function prune() {
    const now = Date.now();
    for (const [id, p] of pending) if (p.login.expiresAt <= now) pending.delete(id);
    for (const [key, s] of sessions) if (s.identity.expiresAt <= now) forget(key);
  }
  const timer = setInterval(prune, 60_000);
  timer.unref();
  function active(request: IncomingMessage) {
    const key = cookie(request, sessionName);
    const s = sessions.get(key);
    if (!s) return;
    if (s.identity.expiresAt > Date.now()) return s;
    forget(key);
  }
  function workspace(user: TulaiUser) {
    if (user.product_id !== options.productId || user.application_id !== options.clientId || !user.product_user_id) throw Error('应用身份不匹配');
    return createHash('sha256').update(JSON.stringify([options.origin, user.product_id, user.product_user_id])).digest('hex');
  }
  function view(request: IncomingMessage, response: ServerResponse) {
    const session = active(request);
    if (!session || request.headers[TULAI_VIEW] !== session.identity.view) { required(response); return; }
    return session;
  }
  async function resolveSession(request: IncomingMessage, response: ServerResponse, requireView: boolean) {
    const s = active(request);
    if (!s || (requireView && request.headers[TULAI_VIEW] !== s.identity.view)) { required(response); return; }
    try {
      // Coalesce concurrent reads only. A later request must see revocation.
      let checking = verifying.get(s);
      if (!checking) {
        checking = s.client.info().finally(() => verifying.delete(s));
        verifying.set(s, checking);
      }
      const user = await checking;
      if (active(request) === s && workspace(user) === s.identity.workspace && user.uid === s.identity.uid && user.tasks === s.identity.tasks) {
        s.identity.nickname = user.nickname;
        Object.assign(s.identity, wallet(user));
        return { session: s, user };
      }
    } catch (error) {
      if ((error as { status?: number })?.status === 429) {
        json(response, 429, { message: '账号服务繁忙，请稍后再试。' });
        return;
      }
      if (![401, 403].includes((error as { status?: number })?.status ?? 0)) { unavailable(response); return; }
    }
    forget(cookie(request, sessionName));
    required(response);
  }
  async function verify(request: IncomingMessage, response: ServerResponse) {
    return (await resolveSession(request, response, true))?.session;
  }
  async function begin(request: IncomingMessage, response: ServerResponse) {
    const body = await readJson(request, 4096) as { next?: unknown; tasks?: unknown; renew?: unknown } | null;
    const next = studioReturnPath(typeof body?.next === 'string' ? body.next : null);
    const renew = body?.renew === true;
    const signedIn = renew || body?.tasks === true;
    const prior = signedIn ? await verify(request, response) : undefined;
    if (signedIn && !prior) return;
    if (!signedIn && active(request)) { json(response, 409, { message: '已有登录，请刷新页面。' }); return; }
    // Renew only the current grants. Adding AI access is a separate action.
    const tasks = renew ? prior!.identity.tasks : body?.tasks === true;
    prune();
    if (pending.size >= 500 || sessions.size >= 2000) { unavailable(response); return; }
    try {
      const login = await (await connect({ ...options, tasks, renewable: true })).begin();
      if (login.url.origin !== options.origin || active(request) !== prior || !login.state || login.expiresAt <= Date.now()) {
        unavailable(response); return;
      }
      pending.delete(cookie(request, loginName));
      const id = opaque();
      pending.set(id, { login, prior, next, tasks });
      response.setHeader('Set-Cookie', issue(loginName, id, 300));
      json(response, 200, { url: login.url.href });
    } catch { unavailable(response); }
  }
  async function complete(request: IncomingMessage, response: ServerResponse, query: string) {
    const id = cookie(request, loginName);
    const flow = pending.get(id);
    const target = new URL(options.redirectUri);
    target.search = query;
    const states = target.searchParams.getAll('state');
    if (!flow || flow.login.expiresAt <= Date.now() || states.length !== 1 || states[0] !== flow.login.state || flow.prior !== active(request)) {
      redirect(response, studioLoginUrl('/studio') + '&reason=expired'); return;
    }
    pending.delete(id);
    const { login, prior, next } = flow;
    response.setHeader('Set-Cookie', issue(loginName));
    const failure = (denied: boolean) => {
      if (prior && active(request) === prior) {
        prior.identity.notice = denied ? '已取消授权，仍可继续编辑。' : '创作授权未完成，请使用当前图来账号重试。';
        redirect(response, next);
      } else redirect(response, studioLoginUrl(next) + (denied ? '&reason=cancelled' : '&reason=expired'));
    };
    if (target.searchParams.has('error')) { failure(target.searchParams.get('error') === 'access_denied'); return; }
    let client: ProductSession | undefined;
    try {
      client = await login.complete(target);
      const user = await client.info();
      const space = workspace(user);
      const seconds = Math.floor((client.expiresAt - Date.now()) / 1000);
      if (seconds <= 0 || active(request) !== prior || user.tasks !== flow.tasks ||
          (prior && (prior.identity.workspace !== space || prior.identity.uid !== user.uid))) throw Error('账号或权限已变化');
      const identity = { uid: user.uid, nickname: user.nickname, workspace: space, tasks: user.tasks, ...wallet(user), account: options.origin,
        view: randomUUID(), expiresAt: client.expiresAt };
      const key = opaque();
      forget(cookie(request, sessionName));
      sessions.set(key, { client, identity, lifetime: new AbortController() });
      response.setHeader('Set-Cookie', [issue(loginName), issue(sessionName, key, seconds)]);
      redirect(response, next);
    } catch {
      if (client) void client.close().catch(() => {});
      failure(false);
    }
  }
  async function handle(request: IncomingMessage, response: ServerResponse, path: string, query: string) {
    if (request.method === 'GET' && path === TULAI_CALLBACK) return complete(request, response, query);
    if (request.method === 'POST' && path === TULAI_AUTH + '/begin') return begin(request, response);
    if (request.method === 'GET' && path === STUDIO_SESSION_PATH) {
      const resolved = await resolveSession(request, response, false);
      if (!resolved) return;
      const { session, user } = resolved;
      // The SDK already selects the product photo or the account default.
      // Don't retain uploads in server sessions or send them on every heartbeat.
      const { avatar, picture } = user;
      const display: StudioIdentity = { ...session.identity, avatar };
      // Profile refreshes normally need one read. Distinguish a held wallet
      // from an empty one before the composer suggests buying more.
      if (display.tasks && !display.available) {
        const balance = await session.client.tasks({ action: 'balance' });
        if (balance.productId !== 'lucid' || active(request) !== session) { required(response); return; }
        const { available, sharedUnits, exclusiveUnits, held, pendingChat } = balance;
        Object.assign(display, { available, sharedUnits, exclusiveUnits, held, pendingChat });
      }
      if (avatar === 'custom' && picture && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(picture)) {
        display.pictureKey = createHash('sha256').update(display.view).update(picture).digest('hex');
        if (request.headers[TULAI_PICTURE] !== display.pictureKey) display.picture = picture;
      }
      json(response, 200, display);
      delete session.identity.notice;
      return;
    }
    if (request.method === 'POST' && path === TULAI_AUTH + '/enter') {
      // The entry endpoint validates the product grant itself.
      const s = view(request, response);
      if (!s) return;
      await s.client.enterWorkspace();
      json(response, 200, { success: true });
      return;
    }
    if (request.method === 'POST' && path === STUDIO_AUTH_PATH + '/sign-out') {
      const current = active(request);
      if (current && request.headers[TULAI_VIEW] !== current.identity.view) { required(response); return; }
      pending.delete(cookie(request, loginName));
      forget(cookie(request, sessionName));
      response.setHeader('Set-Cookie', [issue(loginName), issue(sessionName)]);
      json(response, 200, { success: true });
      return;
    }
    json(response, 404, { message: '找不到图来登录接口。' });
  }
  function close() {
    clearInterval(timer);
    pending.clear();
    for (const key of sessions.keys()) forget(key);
  }
  return { active, view, verify, handle, close };
}
