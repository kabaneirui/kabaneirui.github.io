import {FarmError, validateWorld} from '../../assets/farm/world.js';

const MAX_SAVE_BYTES = 128 * 1024;
async function boundedJSON(response) {
  if (Number(response.headers.get('content-length')) > 256 * 1024) throw Error('archive response too large');
  const reader = response.body?.getReader();
  if (!reader) throw Error('empty archive response');
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0, text = '';
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 256 * 1024) { await reader.cancel(); throw Error('archive response too large'); }
    text += decoder.decode(value, {stream: true});
  }
  return JSON.parse(text + decoder.decode());
}
export class GitHubArchive {
  constructor(env, fetcher = fetch) {
    const {GITHUB_OWNER: owner, GITHUB_REPO: repo, GITHUB_BRANCH: branch,
      GITHUB_PATH: path, GITHUB_TOKEN: token} = env;
    if (![owner, repo].every(v => typeof v === 'string' && /^[\w.-]+$/.test(v)) ||
      !branch || !path || path.startsWith('/') || path.split('/').some(s => !s || s === '..') || !token) {
      throw new FarmError('GitHub 归档尚未配置，请站长在后端设置仓库和密钥。', 503);
    }
    this.fetcher = fetcher;
    this.branch = branch;
    this.root = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    this.url = `${this.root}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
    this.headers = {Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'march-rabbit-shared-farm',
      'Content-Type': 'application/json'};
  }
  async send(url, init = {}) {
    // Native Worker fetch rejects an arbitrary receiver; call it as a plain function.
    const fetcher = this.fetcher;
    try { return await fetcher(url, {...init, headers: this.headers, signal: AbortSignal.timeout(10000)}); }
    catch { throw new FarmError('GitHub 网络暂时不可用；共享存档仍由后端保管。', 503); }
  }
  async read() {
    const r = await this.send(this.url + '?ref=' + encodeURIComponent(this.branch));
    if (r.status === 404) {
      // Contents 404 also means a missing branch: never treat that as an empty world.
      const branch = await this.send(`${this.root}/branches/${encodeURIComponent(this.branch)}`);
      if (!branch.ok) throw new FarmError('GitHub 存档分支不存在或无法读取；不会新建世界覆盖它。', 503);
      return {state: null, sha: null};
    }
    if (!r.ok) throw new FarmError(`GitHub 归档读取失败（${r.status}）；不会覆盖已有存档。`, 503);
    let file;
    try { file = await boundedJSON(r); } catch { throw new FarmError('GitHub 归档响应不正确。', 503); }
    if (!file || file.type !== 'file' || file.encoding !== 'base64' ||
      typeof file.sha !== 'string' || !/^[a-f0-9]{40,64}$/.test(file.sha) ||
      !Number.isInteger(file.size) || file.size < 0 || file.size > MAX_SAVE_BYTES ||
      typeof file.content !== 'string' || file.content.length > MAX_SAVE_BYTES * 1.5) {
      throw new FarmError('GitHub 存档不是受支持的小型 JSON 文件；不会覆盖。', 503);
    }
    try {
      const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), c => c.charCodeAt(0));
      if (bytes.length > MAX_SAVE_BYTES) throw Error();
      return {state: validateWorld(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes))), sha: file.sha};
    } catch { throw new FarmError('GitHub 农场存档损坏或版本不支持；不会自动重置。', 503); }
  }
  async write(state, sha) {
    const text = JSON.stringify(validateWorld(state), null, 2) + '\n';
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > MAX_SAVE_BYTES) throw new FarmError('农场存档超过归档大小限制。', 503);
    const content = btoa(Array.from(bytes, c => String.fromCharCode(c)).join(''));
    const r = await this.send(this.url, {method: 'PUT', body: JSON.stringify({
      message: `farm: archive revision ${state.revision}`, branch: this.branch, content,
      ...(sha ? {sha} : {}),
    })});
    if (r.status === 409 || r.status === 422) throw new FarmError('GitHub 文件发生冲突；不会覆盖外部编辑，请站长处理。', 409);
    if (!r.ok) throw new FarmError(`GitHub 归档写入失败（${r.status}）。`, 503);
    let data;
    try { data = await boundedJSON(r); } catch { throw new FarmError('GitHub 写入结果无法确认，将在稍后核对。', 503); }
    const nextSha = data?.content?.sha;
    if (typeof nextSha !== 'string' || !/^[a-f0-9]{40,64}$/.test(nextSha)) {
      throw new FarmError('GitHub 写入结果无法确认，将在稍后核对。', 503);
    }
    return nextSha;
  }
}
