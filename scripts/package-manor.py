"""Export the self-contained Web game, never the backend, credentials or private saves."""
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'dist' / 'march-rabbit-manor-web.zip'
LAUNCHER = '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>三月兔的小庄园 · Web 游戏包</title><link rel="icon" href="assets/arcade/retro-art/favicon.svg" type="image/svg+xml"><style>body{max-width:720px;margin:60px auto;padding:20px;background:#111020;color:#f4edf9;font:16px/1.9 system-ui}img{width:100%;image-rendering:auto}a{display:inline-block;color:#9bdc9c;padding:12px;border:1px solid #795a94;margin:8px}p{color:#c0b3cd}</style><h1>三月兔的小庄园</h1><img src="assets/farm/art/estate/cover-v2.png" alt="像素小庄园"><p>独立 Web 游戏包。请通过本机 HTTP 服务或 HTTPS 网站打开，不要直接双击 HTML。</p><a href="farm/?demo=1">本机试玩 · 不共享</a><a href="farm/">在线共享 · 需配置站点来源</a><p>本机试玩不访问共享后端。部署到新域名后，需要站长在共享后端添加精确的 ALLOWED_ORIGINS；不会自动绕过来源校验。</p></html>'''
README = '''# 三月兔的小庄园：独立 Web 游戏包

这是可移植的 HTML / Canvas 游戏，不是桌面安装包或微信小游戏成品。
仅包含场景、规则、客户端、原创素材与字体、共享布局、室外装修、小屋室内、自主居家生活与天气显示；没有后端、密钥、Git 信息或公共世界快照。

## 本机试玩
解压后运行 `python3 -m http.server 4173 --bind 127.0.0.1`，在浏览器打开本机服务。
首页选择「本机试玩」，或访问 `/farm/?demo=1`；明确使用独立浏览器样例存档，不上传 GitHub。

## 部署与嵌入
将本包部署到 HTTPS 站点，独立入口是 `/farm/`，嵌入入口是 `/farm/?embed=1`。
在线共享 API 位于 `assets/farm/config.json`，这里只有公共地址，不能放凭证。
新站点需要站长在后端的 ALLOWED_ORIGINS 添加精确 Origin；本包不授予新来源访问权限。
如只做独立试玩，可把 apiBase 设置为 null，使用页面里的主动试种按钮。

## 适配其他平台
estate-map / estate-render / layout 是独立场景、布局与投影代码；manor-map 负责移动；manor-game 封装 Canvas 和浏览器输入。
decorations 是有限装修规则，decoration-ui 是网页装修控件；预览不保存，确认才提交。
cottage 是独立室内场景、动态家具与寻路，只读世界，不自行存档。
cottage-layout 是六件家具位置与碰撞／通路纯规则；cottage-editor 是显式预览和确认的布置台。
小屋第一版 385c1b8 与室内布置 49443da 已推送且 Pages 构建完成；布置 Worker 已于 2026 年 12 月 11 日部署，版本 b3ae770f-1958-4f93-9dcf-81617c07d6aa。
cottage-life 为纯表现模块，接受活动帧时间、当前北京天气与动态家具，使用现有寻路和素材。
自主居家生活是本包中的本机待验收版本，尚未推送网站；纯前端，无需更新 Worker，不增加存档字段或网络命令。
进屋空闲约 8 秒自主读书、理毛、看窗外、散步、暖爪；夜间睡眠保持，手动操作优先，手动家具动作保持到移动。
手动后约 30 秒有效空闲恢复；气泡显示 5 秒、至少间隔 65 秒。关动画／系统减少动态效果／装修／隐藏／离屏暂停，无离线补跑。
不新增饥饿、死亡或离线惩罚；公共成长不暂停。全量 1046 项测试通过，验收未提交生产测试操作。
布置 demo 仅写浏览器；共享需 capability cottageLayout:1，旧后端禁用。本包不含家具买卖、增删、旋转或原生平台安装器。
world 是纯农场规则；client 与 ui 对接共享状态和操作。
共享规划和装修需要对应后端能力；装修 Worker 已于 2026 年 12 月 11 日升级，新域名仍需精确来源授权。
真实天气需要站长在后端指定固定地点。不要把带装饰／室内家具的新存档交给不理解 decorations / cottageLayout 的旧版本。
迁移时保留规则与画面，替换平台输入、图片载入、页面控件和网络适配。
仍需遵守目标平台的账户、域名、审核和发布要求；本包不是一键通用安装包。
'''

def main():
    files = [ROOT / 'farm' / 'index.html']
    files += sorted(p for p in (ROOT / 'assets' / 'farm').rglob('*') if p.is_file())
    files += [ROOT / 'assets' / 'arcade' / 'fonts' / 'fusion-pixel-12px-zh-hans.woff2',
              ROOT / 'assets' / 'arcade' / 'retro-art' / 'favicon.svg']
    for path in files:
        if path.is_symlink() or not path.is_file():
            raise RuntimeError(f'Unsupported or missing game file: {path.name}')
        relative = path.relative_to(ROOT)
        if any(part.startswith('.') or part in ('node_modules', 'server', 'world.json') for part in relative.parts):
            raise RuntimeError('Refusing to package private or backend data')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUTPUT, 'w', compression=zipfile.ZIP_DEFLATED) as bundle:
        for path in files:
            bundle.write(path, path.relative_to(ROOT).as_posix())
        bundle.writestr('index.html', LAUNCHER)
        bundle.writestr('README.md', README)
    print(f'Packaged {len(files)} public game files: {OUTPUT}')

if __name__ == '__main__':
    main()
