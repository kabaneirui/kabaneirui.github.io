import {createWeatherProvider} from './weather.js';
import {FarmError, createWorld, validateWorld, validateCommand, applyFarmAction, worldView} from '../../assets/farm/world.js';
import {GitHubArchive} from './github.js';

const ARCHIVE_DELAY = 60000, MAX_BODY = 2048;
const json = (data, status = 200) => new Response(JSON.stringify(data), {status,
  headers: {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'}});
const errorResponse = e => json({error: e instanceof FarmError ? e.message : '共享农场暂时不可用，请稍后重试。'},
  e instanceof FarmError ? e.status : 503);
async function commandBody(request) {
  if ((request.headers.get('content-type') || '').split(';')[0].trim() !== 'application/json') {
    throw new FarmError('农场操作只接受 JSON。', 415);
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY) throw new FarmError('操作请求太大。', 413);
  let bytes = 0, text = '';
  const reader = request.body?.getReader();
  if (!reader) throw new FarmError('缺少农场操作。');
  const decoder = new TextDecoder('utf-8', {fatal: true});
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY) { await reader.cancel(); throw new FarmError('操作请求太大。', 413); }
      text += decoder.decode(value, {stream: true});
    }
    text += decoder.decode();
    return validateCommand(JSON.parse(text));
  } catch (e) { if (e instanceof FarmError) throw e; throw new FarmError('操作 JSON 格式不正确。'); }
}
function allowedOrigins(env) {
  return new Set((env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean));
}
async function clientKey(request, salt) {
  // This header is supplied by Cloudflare, not the body or a caller-selected identity.
  const ip = request.headers.get('CF-Connecting-IP');
  if (!salt || salt.length < 32 || !ip) throw new FarmError('共享服务防滥用配置尚未就绪。', 503);
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b => b.toString(16).padStart(2, '0')).join('');
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin'), permitted = origin && allowedOrigins(env).has(origin);
    let response;
    try {
      const path = new URL(request.url).pathname;
      if (!['/world', '/action'].includes(path)) throw new FarmError('没有这个农场接口。', 404);
      if (origin && !permitted) throw new FarmError('这个网页尚未获准连接共享农场。', 403);
      if (request.method === 'OPTIONS') {
        if (!permitted) throw new FarmError('缺少受信任网页来源。', 403);
        response = new Response(null, {status: 204});
      } else {
        if ((path === '/world' && request.method !== 'GET') || (path === '/action' && request.method !== 'POST')) {
          throw new FarmError('接口方法不支持。', 405);
        }
        if (path === '/action' && !permitted) throw new FarmError('操作需要受信任网页来源。', 403);
        const key = await clientKey(request, env.RATE_LIMIT_SALT);
        const action = path === '/action' ? await commandBody(request) : null;
        const stub = env.FARM.get(env.FARM.idFromName('shared-farm'));
        response = await stub.fetch(new Request('https://farm.internal' + path, {method: request.method,
          headers: {'Content-Type': 'application/json', 'X-Farm-Client': key},
          ...(action ? {body: JSON.stringify(action)} : {})}));
      }
    } catch (e) { response = errorResponse(e); }
    const result = new Response(response.body, response);
    result.headers.set('Vary', 'Origin');
    result.headers.set('Cache-Control', 'no-store');
    if (permitted) {
      result.headers.set('Access-Control-Allow-Origin', origin);
      result.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      result.headers.set('Access-Control-Allow-Headers', 'Content-Type');
      result.headers.set('Access-Control-Max-Age', '600');
    }
    return result;
  },
};

/** One serialized world; no client may upload a replacement save. */
export class SharedFarm {
  constructor(ctx, env, dependencies = {}) {
    this.ctx = ctx;
    this.clock = dependencies.clock || Date.now;
    this.archive = dependencies.archive || null;
    this.env = env;
    this.weather = createWeatherProvider(env, dependencies.weather || {});
    this.queue = Promise.resolve();
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.archive ||= new GitHubArchive(env);
      const record = await ctx.storage.get('farm');
      if (record) {
        this.state = validateWorld(record.state);
        this.backup = this.validBackup(record.backup);
      } else {
        const remote = await this.archive.read();
        this.state = remote.state || createWorld(this.clock());
        if (this.state.updatedAt > this.clock()) throw new FarmError('存档时间比服务器晚；不会重置存档。', 503);
        this.backup = {sha: remote.sha, revision: remote.state ? remote.state.revision : -1,
          lastAt: remote.state ? this.clock() : null, failures: 0, error: null};
        await ctx.storage.put('farm', {state: this.state, backup: this.backup});
      }
      this.rate = (await ctx.storage.get('rate')) || {window: 0, read: 0, write: 0, clients: {}};
      if (this.backup.revision < this.state.revision && await ctx.storage.getAlarm() === null) {
        await ctx.storage.setAlarm(this.clock() + ARCHIVE_DELAY);
      }
    });
    // Retain initialization failure for fetch; avoid an unhandled rejection in local tests.
    this.ready.catch(() => {});
  }
  validBackup(raw) {
    if (!raw || !Number.isSafeInteger(raw.revision) || raw.revision < -1 || raw.revision > this.state.revision ||
      !(raw.sha === null || (typeof raw.sha === 'string' && /^[a-f0-9]{40,64}$/.test(raw.sha))) ||
      !Number.isInteger(raw.failures) || raw.failures < 0 ||
      !(raw.lastAt === null || Number.isSafeInteger(raw.lastAt))) throw new FarmError('后端归档记录损坏；不会重置。', 503);
    return {sha: raw.sha, revision: raw.revision, lastAt: raw.lastAt, failures: raw.failures,
      error: typeof raw.error === 'string' ? raw.error : null};
  }
  serial(fn) {
    const result = this.queue.then(() => this.ready).then(fn);
    this.queue = result.catch(() => {});
    return result;
  }
  async throttle(key, write) {
    if (!/^[a-f0-9]{64}$/.test(key || '')) throw new FarmError('无效的访客请求。', 403);
    const window = Math.floor(this.clock() / 60000);
    const rate = window === this.rate.window ? structuredClone(this.rate) : {window, read: 0, write: 0, clients: {}};
    const type = write ? 'write' : 'read', limit = write ? 24 : 120, globalLimit = write ? 240 : 900;
    if (rate[type] >= globalLimit || (rate.clients[key]?.[type] || 0) >= limit) {
      throw new FarmError('大家操作得有点快，请一分钟后再来。', 429);
    }
    if (!rate.clients[key] && Object.keys(rate.clients).length >= 512) throw new FarmError('农场暂时繁忙，请稍后再来。', 429);
    rate.clients[key] ||= {read: 0, write: 0};
    rate[type]++; rate.clients[key][type]++;
    await this.ctx.storage.put('rate', rate);
    this.rate = rate;
  }
  payload(extra = {}) {
    const now = Math.max(this.clock(), this.state.updatedAt);
    return {state: worldView(this.state, now, {realWeather:true}), serverTime: now, capabilities:{layout:1,realWeather:1,decorations:1,cottageLayout:1}, backup: {
      status: this.backup.error ? 'error' : this.backup.revision === this.state.revision ? 'synced' : 'pending',
      revision: this.backup.revision, lastAt: this.backup.lastAt,
    }, ...extra};
  }
  async fetch(request) {
    try {
      const response = await this.serial(async () => {
        const path = new URL(request.url).pathname, write = path === '/action';
        if (!['/world', '/action'].includes(path) || request.method !== (write ? 'POST' : 'GET')) throw new FarmError('没有这个农场接口。', 404);
        await this.throttle(request.headers.get('X-Farm-Client'), write);
        if (!write) return json(this.payload());
        const action = await commandBody(request);
        const result = applyFarmAction(this.state, action, Math.max(this.clock(), this.state.updatedAt), {realWeather:true});
        if (!result.replay) {
          // Install the alarm first: if persistence fails, it sees the old state and does no harm.
          // If acknowledgement is lost, the same command ID safely replays from durable storage.
          if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(this.clock() + ARCHIVE_DELAY);
          await this.ctx.storage.put('farm', {state: result.state, backup: this.backup});
          this.state = result.state;
        }
        return json(this.payload({message: result.message, replay: result.replay}));
      });
      const data=await response.json();data.realWeather=await this.weather.get(Math.max(this.clock(),this.state.updatedAt));return json(data,response.status);
    } catch (e) { return errorResponse(e); }
  }
  alarm() {
    // At most one GitHub writer; unlike actions, network I/O does not hold the world lock.
    if (!this.alarmTask) this.alarmTask = this.archiveSnapshot().finally(() => { this.alarmTask = null; });
    return this.alarmTask;
  }
  async archiveSnapshot() {
    const captured = await this.serial(() => {
      if (this.backup.revision === this.state.revision && !this.backup.error) return null;
      return {snapshot: validateWorld(this.state), backup: {...this.backup}};
    });
    if (!captured) return;
    const {snapshot, backup} = captured;
    try {
      const remote = await this.archive.read();
      const same = remote.state && JSON.stringify(remote.state) === JSON.stringify(snapshot);
      if (same) {
        // Recovers a PUT whose response was lost; at-least-once alarms don't duplicate commits.
        backup.sha = remote.sha;
      } else {
        if (remote.sha !== backup.sha) throw new FarmError('GitHub 存档存在外部变更，请站长处理；不会覆盖。', 409);
        backup.sha = await this.archive.write(snapshot, backup.sha);
      }
      backup.revision = snapshot.revision; backup.lastAt = this.clock();
      backup.failures = 0; backup.error = null;
    } catch (e) {
      backup.failures = Math.min(backup.failures + 1, 20);
      backup.error = e instanceof FarmError ? e.message : 'GitHub 归档暂时失败。';
    }
    return this.serial(async () => {
      // Merge archive metadata with the LATEST world, never the old network snapshot.
      if (backup.error) {
        await this.ctx.storage.setAlarm(this.clock() + Math.min(3600000, ARCHIVE_DELAY * 2 ** Math.min(backup.failures, 6)));
      } else if (this.state.revision > backup.revision && await this.ctx.storage.getAlarm() === null) {
        await this.ctx.storage.setAlarm(this.clock() + ARCHIVE_DELAY);
      }
      // A failed metadata put throws so the platform retries; remote reconciliation is safe.
      await this.ctx.storage.put('farm', {state: this.state, backup});
      this.backup = backup;
    });
  }
}
