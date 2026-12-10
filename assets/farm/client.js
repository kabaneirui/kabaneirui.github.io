import {validateRealWeather} from './weather.js';
import {createDemoWorld, validateWorld, applyFarmAction} from './world.js?furnish-v1';
export const FARM_DEMO_KEY = 'march-rabbit:farm-demo:v1';

/** Shared writes are authoritative, without optimistic updates or silent local fallback. */
export function createFarmClient({base = null, fetcher = fetch, storage = null,
  clock = () => Date.now(), mono = () => performance.now()}) {
  let state = null, mode = base ? 'shared' : 'disconnected';
  let serverAt = clock(), syncedAt = mono(), busy = false, backup = null;
  let issued = 0, accepted = 0, refreshing = null, capabilities=null,realWeather={status:'unconfigured',current:null};
  if (base) {
    const u = new URL(base);
    if (!['https:', 'http:'].includes(u.protocol) ||
      (u.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(u.hostname))) {
      throw Error('共享农场服务必须使用 HTTPS。');
    }
    if (u.username || u.password || u.search || u.hash) throw Error('农场服务地址不能包含密钥或参数。');
    base = u.href.replace(/\/$/, '');
  }
  const now = () => mode === 'shared' ? serverAt + Math.max(0, mono() - syncedAt) : clock();
  async function request(path, options = {}) {
    const order = ++issued;
    const r = await fetcher(base + path, {...options, cache: 'no-store', signal: AbortSignal.timeout(12000)});
    const data = await r.json();
    if (!r.ok) throw Error(data.error || '农场服务暂时不可用。');
    const next = validateWorld(data.state);
    if (!Number.isSafeInteger(data.serverTime) || data.serverTime < next.updatedAt) {
      throw Error('共享农场返回了无效时间。');
    }
    // An older poll cannot replace a newer action response, even at the same revision.
    if (!state || next.revision > state.revision || (next.revision === state.revision && order >= accepted)) {
      const previousTime = state ? now() : data.serverTime;
      state = next;
      serverAt = Math.max(previousTime, data.serverTime);
      syncedAt = mono();
      backup = data.backup ?? null;
      capabilities = data.capabilities?.layout===1?{layout:1,...(data.capabilities?.decorations===1?{decorations:1}:{}),...(data.capabilities?.cottageLayout===1?{cottageLayout:1}:{})}:null;
      let current=null;try{if(data.realWeather?.current)current=validateRealWeather(data.realWeather.current,data.serverTime);}catch{}
      realWeather={status:current?'available':data.realWeather?.status==='unconfigured'?'unconfigured':'unavailable',current};
      accepted = Math.max(accepted, order);
    }
    return data;
  }
  const get = () => ({mode, state: state ? structuredClone(state) : null,
    now: now(), busy, capabilities:mode==='demo'?{layout:1,decorations:1,cottageLayout:1}:capabilities,realWeather:structuredClone(realWeather),persistent: !!storage, backup: backup ? structuredClone(backup) : null});
  return {
    get,
    async refresh() {
      if (mode !== 'shared' || busy) return null;
      if (!refreshing) refreshing = request('/world').finally(() => { refreshing = null; });
      return refreshing;
    },
    demo() {
      if (base) throw Error('已配置共享农场，不会自动切换成本机试种。');
      let saved = null;
      try {
        const text = storage?.getItem(FARM_DEMO_KEY);
        if (text) saved = validateWorld(JSON.parse(text));
      } catch { throw Error('本机试种存档损坏或无法读取，不会自动覆盖。'); }
      if (saved && saved.updatedAt > clock()) throw Error('本机时钟比存档时间早，请先校准时间；不会覆盖存档。');
      const next = saved ?? createDemoWorld(clock());
      // Persist the starter sample too: reload must not replenish already collected samples.
      if (storage) storage.setItem(FARM_DEMO_KEY, JSON.stringify(next));
      state = next;
      mode = 'demo';
      return get();
    },
    async act(action) {
      if (!state || mode === 'disconnected') throw Error('先连接共享服务，或明确选择本机试种。');
      if (busy) throw Error('正在提交，请稍等。');
      busy = true;
      try {
        if (mode === 'shared') return await request('/action', {method: 'POST',
          headers: {'Content-Type': 'application/json'}, body: JSON.stringify(action)});
        if (clock() < state.updatedAt) throw Error('本机时钟比存档时间早，请先校准时间。');
        const result = applyFarmAction(state, action, clock(), {realWeather:true});
        if (storage) storage.setItem(FARM_DEMO_KEY, JSON.stringify(result.state));
        state = result.state;
        return {message: result.message, replay: result.replay};
      } finally { busy = false; }
    },
  };
}
