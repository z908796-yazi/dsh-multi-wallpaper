// 冒烟测试：不需要 DSH 运行时，直接跑宿主端路由 + 客户端模块注册
// 用法：node scripts/smoke-test.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))
let fails = 0
const ok = (cond, msg) => {
  console.log((cond ? '  ✓ ' : '  ✗ ') + msg)
  if (!cond) fails++
}

// ---------------------------------------------------------------- 宿主端
console.log('[1] 宿主端 index.js')

// 本机可能已有自定义来源，先挪开，保证「内置 17 个」这个断言是确定的
const extraFile = path.join(os.homedir(), '.dsh', 'bing-wallpaper-sources.json')
const hadExtra = fs.existsSync(extraFile)
const backup = hadExtra ? fs.readFileSync(extraFile) : null
if (hadExtra) fs.rmSync(extraFile, { force: true })

const loadHost = async (bust) => {
  const mod = await import(new URL('../index.js' + (bust || ''), import.meta.url).href)
  let route = null
  const inner = { webServer: { register: (o) => { route = o; return () => {} } }, effect: (fn) => fn() }
  mod.apply({ inject: (deps, fn) => fn(inner) }, { pixivCookie: 'C:/nonexistent-cookie.json' })
  const call = (p) => new Promise((resolve) => {
    const res = { writeHead() {}, end(b) { resolve(b) } }
    route.handler({ url: p, method: 'GET', headers: {} }, res)
  })
  return { mod, route, call }
}

try {
  const { mod, route, call } = await loadHost()
  ok(typeof mod.apply === 'function', 'apply 是函数')
  ok(!!route && route.path === '/bing-wallpaper', '注册了 /bing-wallpaper 前缀路由')

  const builtin = JSON.parse(await call('/bing-wallpaper/sources'))
  ok(builtin.ok === true, 'sources 返回 ok')
  ok(builtin.sources.length === 17, '内置来源 17 个（实际 ' + builtin.sources.length + '）')
  ok(builtin.default === 'bing-recent', '默认源 bing-recent')
  ok(!builtin.sources.some((s) => /r18/i.test(s.id)), '内置列表不含 R18 来源')

  const notFoundRaw = await call('/bing-wallpaper/nope')
  ok(String(notFoundRaw).includes('not found'), '未知路径回 404 文案而不是抛错')

  const badImg = JSON.parse(await call('/bing-wallpaper/img?u=' + encodeURIComponent('https://evil.example.com/a.jpg')))
  ok(badImg.ok === false, '图片代理拒绝非白名单域名')
  const badWarm = JSON.parse(await call('/bing-wallpaper/warm?u=' + encodeURIComponent('https://evil.example.com/a.jpg')))
  ok(badWarm.ok === false, '预缓存接口拒绝非白名单域名')

  // 自定义来源：带 BOM 也要能读，非法 kind 要丢掉（换一个模块实例才读得到新文件）
  fs.mkdirSync(path.dirname(extraFile), { recursive: true })
  fs.writeFileSync(extraFile, '\uFEFF' + JSON.stringify([
    { id: 'smoke-tag', label: '冒烟 · 标签', kind: 'pixiv', q: 'テスト' },
    { id: 'smoke-bad', label: '冒烟 · 非法', kind: 'nope' },
  ]))
  const again = await loadHost('?extra=1')
  const merged = JSON.parse(await again.call('/bing-wallpaper/sources'))
  ok(merged.sources.length === 18, '自定义来源并入（实际 ' + merged.sources.length + '）')
  ok(merged.sources.some((s) => s.id === 'smoke-tag'), '合法自定义来源被采用')
  ok(!merged.sources.some((s) => s.id === 'smoke-bad'), '非法 kind 被丢弃')
  // 热加载：同一个实例不重启，改完文件再请求一次就该看到新来源
  const hot1 = JSON.parse(await call('/bing-wallpaper/sources'))
  ok(hot1.sources.length === 18 && hot1.sources.some((s) => s.id === 'smoke-tag'), '改完 json 不重启即生效（实际 ' + hot1.sources.length + '）')
  fs.writeFileSync(extraFile, JSON.stringify([{ id: 'smoke-tag2', label: '冒烟 · 热加载', kind: 'pixiv', q: 'テスト2' }]))
  const hot2 = JSON.parse(await call('/bing-wallpaper/sources'))
  ok(hot2.sources.length === 18 && hot2.sources.some((s) => s.id === 'smoke-tag2'), '再改一次也立刻读到（实际 ' + hot2.sources.length + '）')
} finally {
  if (hadExtra) fs.writeFileSync(extraFile, backup)
  else fs.rmSync(extraFile, { force: true })
}

// ---------------------------------------------------------------- 客户端
console.log('[2] 客户端 client.js')
const el = () => ({
  id: '', className: '', style: {}, dataset: {}, children: [],
  setAttribute() {}, appendChild(c) { this.children.push(c) }, remove() {},
  addEventListener() {}, removeEventListener() {},
  classList: { toggle() {}, add() {}, remove() {} },
})
const styleEls = []
const stored = {}
globalThis.window = {
  __ModuleLoader__: { load(def) { globalThis.__client = def } },
  localStorage: {
    getItem: (k) => (k in stored ? stored[k] : null),
    setItem: (k, v) => { stored[k] = String(v) },
    removeItem: (k) => { delete stored[k] },
  },
  addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
  setTimeout, clearTimeout, console,
}
globalThis.localStorage = globalThis.window.localStorage
globalThis.document = {
  documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
  head: { appendChild(e) { styleEls.push(e) } },
  body: { appendChild() {}, insertBefore() {}, firstChild: null, children: [], classList: { toggle() {}, add() {}, remove() {} } },
  getElementById: () => null,
  querySelectorAll: () => [],
  querySelector: () => null,
  createElement: () => el(),
  addEventListener() {}, removeEventListener() {},
}
globalThis.Image = class { set src(_v) {} }

await import(new URL('../client.js', import.meta.url).href)
const def = globalThis.__client
ok(!!def && typeof def.factory === 'function', 'client.js 向 loader 注册了模块')
ok(def.id === 'dsh-multi-wallpaper', 'client 模块 id 与包名一致（实际 ' + def.id + '）')

const React = { createElement: (t, p, ...c) => ({ t, p, c }) }
const clientMod = def.factory((name) => (name === 'react' ? React : {}))
ok(typeof clientMod.apply === 'function', 'factory 返回 apply')

const registered = []
const ctx = {
  effect: (fn) => fn(),
  slots: { inject: (name, fn) => fn(), register: (opts) => { registered.push(opts); return () => {} } },
}
let applyErr = null
try { clientMod.apply(ctx) } catch (e) { applyErr = e }
ok(!applyErr, 'apply() 不抛错' + (applyErr ? '：' + applyErr.message : ''))
ok(styleEls.length > 0, '注入了 <style> 样式表')
ok(styleEls.some((s) => String(s.textContent || '').includes('--bw-veil')), '样式里带 --bw-veil 遮罩变量')
const names = registered.map((r) => r.name)
ok(names.includes('conversation.header.leading'), '注册标题区「界面变淡」开关')
ok(names.includes('conversation.composer.dock'), '注册输入框控制条')
ok(names.includes('settings.section'), '注册设置页滑条')

const tune = globalThis.window.bwTune({ dark: 0.4, veil: 0.05 })
ok(tune && tune.dark === 0.4 && tune.veil === 0.05, 'bwTune() 能改参数')
ok(styleEls.some((s) => String(s.textContent || '').includes('rgba(9,12,18,0.40)')), '改完参数后样式重新生成')
const clamped = globalThis.window.bwTune({ dark: 0.2, darkFade: 0.9 })
ok(clamped.darkFade <= clamped.dark, '变淡档被夹到不超过常态（' + clamped.darkFade + ' <= ' + clamped.dark + '）')
const reset = globalThis.window.bwTune({ reset: 1 })
ok(reset.dark === 0.52 && reset.veil === 0.14, 'reset 回到默认值')

const cssAll = styleEls.map((s) => String(s.textContent || '')).join('\n')
ok(cssAll.includes('.bw-layer') && cssAll.includes('--bw-fade-ms:350ms'), '样式里带双层背景 + 渐变时长变量')
ok(cssAll.includes('@property --bw-s-base') && cssAll.includes('html.bw-ui-anim body'), '样式里带界面变淡的亮度渐变（@property + bw-ui-anim）')
ok(cssAll.includes('--bw-ui-fade-ms:180ms'), '开关切换渐变时长 180ms（和拇指同步）')
ok(
  cssAll.includes('html[data-windows-titlebar] div:has(> [data-shell-bottom])')
    && cssAll.includes('linear-gradient(to bottom,transparent 0,transparent var(--dsh-windows-titlebar-height,0px),var(--bw-s-side'),
  'Windows 标题栏圆角处补一层侧栏底色（不再漏出亮缝）'
)
const anim = globalThis.window.bwAnim({ fadeMs: 0, preload: 5 })
ok(anim && anim.fadeMs === 0 && anim.preload === 5, 'bwAnim() 能改动画/预缓存参数')
const animReset = globalThis.window.bwAnim({ reset: 1 })
ok(animReset.fadeMs === 350 && animReset.preload === 3, '动画参数 reset 回默认值（' + animReset.fadeMs + '/' + animReset.preload + '）')
ok(animReset.edge === true, '边缘填充默认开启')
const edgeOff = globalThis.window.bwAnim({ edge: false })
ok(edgeOff.edge === false, 'bwAnim({ edge: false }) 能关掉边缘填充')
ok(cssAll.includes('.bw-edge') && cssAll.includes('.bw-edge.bw-on'), '样式里带边缘填充层')
ok(cssAll.includes('background-size:cover') && !cssAll.includes('background-size:var(--bw-size'), '每个背景层各自算尺寸（不再共用 --bw-size）')
const animMax = globalThis.window.bwAnim({ fadeMs: 9999 })
ok(animMax.fadeMs === 3000, '渐变时长上限 3000ms（实际 ' + animMax.fadeMs + '）')
globalThis.window.bwAnim({ reset: 1 })
ok(cssAll.includes('#root{transition:opacity') && cssAll.includes('html.bw-fish #root{opacity:0!important') && cssAll.includes('html.bw-fish #bing-wallpaper-scrim{opacity:0!important;}'), '只看图进出走透明度渐变（不再直接 display:none 硬切）')
ok(!cssAll.includes('html.bw-fish body > *:not(#bing-wallpaper-bg):not(#bing-wallpaper-scrim):not(#bw-fish-restore){display:none'), '只看图不再整屏硬藏')
const clientSrc = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
ok(clientSrc.includes("k === 'ArrowLeft'") && clientSrc.includes("k === 'ArrowRight'") && clientSrc.includes('fishStep(isLeft ? -1 : 1)'), '只看图模式监听键盘 ← / → 并调用换图')
ok(clientSrc.includes('fishStep = step') && clientSrc.includes('if (fishStep === step) fishStep = null'), '方向键在控制条挂载时接上 go()，卸载时清掉')
ok(cssAll.includes('html.bw-fish body::after{content:"按 ← / → 方向键切换图片"') && cssAll.includes('text-shadow:0 1px 2px rgba(0,0,0,0.95)') && cssAll.includes('@keyframes bw-fish-note-in') && cssAll.includes('pointer-events:none;white-space:nowrap'), '只看图底部用纯 CSS 伪元素加带多层阴影、淡入的批注文字')
ok(!clientSrc.includes('bw-fish-hint'), '批注不建 DOM、不挂 JS，不干扰方向键换图')

const auto = globalThis.window.bwAuto({ minutes: 5 })
ok(auto && auto.minutes === 5, 'bwAuto() 能设定时切换间隔')
const autoBig = globalThis.window.bwAuto({ minutes: 99999 })
ok(autoBig.minutes === 1440, '自动切换间隔被夹到上限（' + autoBig.minutes + ' 分钟）')
const autoReset = globalThis.window.bwAuto({ reset: 1 })
ok(autoReset.minutes === 0, '自动切换 reset 回关闭')

// ---------------------------------------------------------------- 汇总
console.log(fails === 0 ? '\n全部通过' : '\n失败 ' + fails + ' 项')
process.exit(fails === 0 ? 0 : 1)
