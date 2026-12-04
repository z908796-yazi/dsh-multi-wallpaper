// dsh-multi-wallpaper — 宿主端：多源壁纸元数据（Bing / Safebooru / pixiv），服务端请求绕过 CORS
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import http from 'node:http'
import tls from 'node:tls'

const CACHE_MS = 60 * 60 * 1000
const STALE_RETRY_MS = 5 * 60 * 1000
// 本地持久缓存：pixiv 图片在没开梯子时也要能继续显示上一次看过的图
const STORE_ROOT = path.join(os.homedir(), '.dsh', 'bing-wallpaper-cache')
const META_DIR = path.join(STORE_ROOT, 'meta')
const IMG_DIR = path.join(STORE_ROOT, 'img')
const IMG_MAX_BYTES = 800 * 1024 * 1024
// 屏蔽表：点信息卡里的「屏蔽这张 / 屏蔽画师」会追加到这里；也可以直接手改这个 json（改完刷新页面生效）
const BLOCK_FILE = path.join(os.homedir(), '.dsh', 'bing-wallpaper-block.json')
let _block = null
let _blockKey = null
// pixiv 登录态文件：环境变量 BING_WALLPAPER_PIXIV_COOKIE 或插件配置 pixivCookie 可覆盖，
// 默认 ~/.dsh/bing-wallpaper-pixiv.json（Windows 是 C:\Users\<你>\.dsh\bing-wallpaper-pixiv.json）
const COOKIE_FILE_DEFAULT = path.join(os.homedir(), '.dsh', 'bing-wallpaper-pixiv.json')
let _cookieFile = ''
let _proxyOverride = ''
const UA_PAGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'

const SOURCES = [
  { id: 'bing-recent', label: 'Bing · 最近', kind: 'bing', idx: 0, n: 8 },
  { id: 'bing-history', label: 'Bing · 历史', kind: 'bing', idx: 7, n: 8 },
  { id: 'safebooru-wide', label: 'Safebooru · 横版', kind: 'safebooru', tags: 'rating:safe width:>=1600 height:>=900 score:>=10' },
  { id: 'geo-cng', label: '中国国家地理', kind: 'dili360', columns: [6534, 20364, 20363] },
  { id: 'geo-natgeo', label: '国家地理', kind: 'natgeo' },
  // 联动/乱标图（AI 图常把几个作品的角色标签堆一起）会混进完全不是 P5 的角色：
  // 挂了别的作品标签的直接当联动图跳过，宁缺毋滥。
  { id: 'tag-p5r', label: 'pixiv · P5R', kind: 'pixiv', q: 'ペルソナ5', not: ['ベヨネッタ', 'Fate/GrandOrder', 'Fate', 'ブルーアーカイブ', '绝区零', 'NARUTO', '鳴潮', '結城友奈', 'ロザリオとバンパイア', 'ファイアーエムブレム', 'オリジナルキャラクター', 'うちの子'] },
  { id: 'tag-re0', label: 'pixiv · Re:Zero', kind: 'pixiv', q: 'リゼロ' },
  { id: 'tag-oregairu', label: 'pixiv · 春物', kind: 'pixiv', q: '春物', must: ['春物', '春ノ下', '雪之下', '雪ノ下', '雪乃', '由比ヶ浜', '比企谷', '俺ガイル', 'やはり俺の'] },
  { id: 'tag-ngnl', label: 'pixiv · No Game No Life', kind: 'pixiv', q: 'ノーゲーム・ノーライフ' },
  { id: 'pixiv-rem', label: 'pixiv · 蕾姆', kind: 'pixiv', q: 'レム', not: ['エミリア', 'ラム'] },
  { id: 'pixiv-ram', label: 'pixiv · 拉姆', kind: 'pixiv', q: 'ラム', not: ['エミリア', 'レム'] },
  { id: 'pixiv-emilia', label: 'pixiv · Emilia', kind: 'pixiv', q: 'エミリア', not: ['レム', 'ラム'] },
  { id: 'pixiv-rank-day', label: 'pixiv · 每日最佳', kind: 'pixiv-rank', rank: 'daily' },
  { id: 'pixiv-rank-week', label: 'pixiv · 每周最佳', kind: 'pixiv-rank', rank: 'weekly' },
  { id: 'pixiv-cwu', label: 'pixiv · 鸣潮', kind: 'pixiv', q: '鳴潮' },
  { id: 'pixiv-starrail', label: 'pixiv · 崩铁', kind: 'pixiv', q: 'スターレイル' },
  { id: 'pixiv-naruto', label: 'pixiv · 火影', kind: 'pixiv', q: 'NARUTO', pages: 6 },
]
const DEFAULT_SRC = 'bing-recent'

// 自定义来源：~/.dsh/bing-wallpaper-sources.json 写一个数组，就会和内置来源一起出现在下拉框里。
// 例：[{ "id": "my-hololive", "label": "pixiv · Hololive", "kind": "pixiv", "q": "ホロライブ" }]
const EXTRA_SRC_FILE = path.join(os.homedir(), '.dsh', 'bing-wallpaper-sources.json')
const SOURCE_KINDS = ['bing', 'safebooru', 'dili360', 'natgeo', 'pixiv', 'pixiv-rank']
let _extraSources = null
let _extraKey = null
// 记事本另存的 JSON 常带 BOM，直接 JSON.parse 会炸，先剥掉
function parseJsonLoose(raw) {
  return JSON.parse(String(raw).replace(/^\uFEFF/, ''))
}

function strList(v) {
  return Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []
}
// 画师名带 🔞 / R-18 之类标记的，非 R18 源直接跳过
function artistMarked(name) {
  return /🔞|r[-\s]?18|18\+|成人|nsfw|adult/i.test(String(name || ''))
}
// 按修改时间热加载屏蔽表：页面刷新即可生效，不用重启 DSH
function loadBlock() {
  let stat = null
  try { stat = fs.statSync(BLOCK_FILE) } catch { _block = { links: [], artists: [], tags: [] }; _blockKey = null; return _block }
  const key = stat.mtimeMs + ':' + stat.size
  if (_block && _blockKey === key) return _block
  try {
    const j = parseJsonLoose(fs.readFileSync(BLOCK_FILE, 'utf8'))
    _block = { links: strList(j.links), artists: strList(j.artists), tags: strList(j.tags) }
  } catch {
    _block = { links: [], artists: [], tags: [] }
  }
  _blockKey = key
  return _block
}
async function saveBlock(block) {
  await fsp.mkdir(path.dirname(BLOCK_FILE), { recursive: true })
  const tmp = BLOCK_FILE + '.tmp'
  await fsp.writeFile(tmp, JSON.stringify(block, null, 2), 'utf8')
  await fsp.rename(tmp, BLOCK_FILE)
  _block = block
  const st = fs.statSync(BLOCK_FILE)
  _blockKey = st.mtimeMs + ':' + st.size
}
function blockHit(item) {
  const b = loadBlock()
  if (item.link && b.links.indexOf(item.link) >= 0) return true
  const artist = ((item.copyright || '').split(' · ')[1] || '').toLowerCase()
  if (artist && b.artists.some((a) => artist.indexOf(a.toLowerCase()) >= 0)) return true
  if (b.tags.length) {
    const blob = ((item.title || '') + ' · ' + (item.intro || '')).toLowerCase()
    if (b.tags.some((t) => blob.indexOf(t.toLowerCase()) >= 0)) return true
  }
  return false
}
// R18 源默认屏蔽 R18G（猎奇 / 重口）内容：标签里带这些词的作品不参与轮换
const R18G_TAGS = new Set([
  'r-18g', 'guro', 'gore', 'ryona', 'vore', 'amputee', 'dismemberment', 'necrophilia', 'torture',
  'グロ', 'リョナ', '猟奇', '死体', '解体', '欠損', '四肢欠損', '虐待', '残酷', '人体改造', 'グロテスク',
])
function hasR18GTag(tags) {
  if (!Array.isArray(tags)) return false
  for (const t of tags) {
    const s = (typeof t === 'string' ? t : (t && t.tag) || '').toLowerCase()
    if (R18G_TAGS.has(s)) return true
  }
  return false
}
function blobHasR18G(blob) {
  const s = String(blob || '').toLowerCase()
  for (const t of R18G_TAGS) if (s.indexOf(t) >= 0) return true
  return false
}
// allowMarked=true（R18 源）时不过滤画师名里的 🔞 标记，但额外挡掉 R18G 标签
function filterBlocked(items, allowMarked) {
  return (items || []).filter((it) => {
    if (blockHit(it)) return false
    const blob = ((it.title || '') + ' · ' + (it.intro || ''))
    if (hasTransTag(blob)) return false // 性转 / 女体化 / rule63 类，缓存回放也挡
    if (hasBLTag(blob)) return false // 男同 / BL 类，缓存回放也挡
    if (allowMarked) return !blobHasR18G(blob.toLowerCase())
    const artist = ((it.copyright || '').split(' · ')[1] || '')
    return !artistMarked(artist)
  })
}
function readJsonBody(req, limit) {
  const max = limit || 64 * 1024
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > max) { reject(new Error('body too large')); try { req.destroy() } catch {} return }
      chunks.push(c)
    })
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8')
      if (!raw) return resolve({})
      try { resolve(JSON.parse(raw)) } catch { resolve({}) }
    })
    req.on('error', reject)
  })
}
// 按修改时间热加载：改完 json 保存，刷新页面就能在「源」下拉框里看到，不用重启 DSH
function loadExtraSources() {
  let stat = null
  try { stat = fs.statSync(EXTRA_SRC_FILE) } catch { _extraSources = []; _extraKey = null; return _extraSources }
  const key = stat.mtimeMs + ':' + stat.size
  if (_extraSources && _extraKey === key) return _extraSources
  let raw = null
  try { raw = fs.readFileSync(EXTRA_SRC_FILE, 'utf8') } catch { return _extraSources || [] }
  try {
    const arr = parseJsonLoose(raw)
    _extraSources = (Array.isArray(arr) ? arr : [])
      .filter((s) => s && typeof s.id === 'string' && SOURCE_KINDS.indexOf(s.kind) !== -1)
      .map((s) => Object.assign({}, s, { label: String(s.label || s.id) }))
  } catch { _extraSources = [] }
  _extraKey = key
  return _extraSources
}
function allSources() { return SOURCES.concat(loadExtraSources()) }

// 已知 Bing 壁纸的几十字简介（按 OHR slug 索引）。未来的壁纸没有 intro，客户端自动隐藏该行。
const INTRO = {
  QuiraingSkye: '苏格兰斯凯岛的奎雷英高原，山脊嶙峋、绿草如茵，云雾缠绕其间。',
  SommaroyBridge: '挪威特罗姆瑟的索马若伊大桥，桥面如丝带轻掠湛蓝海面。',
  VltavaPrague: '捷克布拉格老城的伏尔塔瓦河与古桥，晨光中跨越时光。',
  FaceCanyon: '美国犹他州鲍威尔湖畔的脸峡谷，灰金交织的砂岩崖壁。',
  RFHilo: '夏威夷大岛希洛的彩虹瀑布，水雾升腾处常有彩虹落下。',
  SunsetPoint: '美国犹他州布莱斯峡谷的日落点，雪后石林如金色迷宫。',
  CairngormsSquirrel: '苏格兰高地凯恩戈姆斯的红松鼠，秋日棕红与落叶浑然一色。',
  FibonacciFern: '蕨类植物卷曲的嫩叶，螺旋结构暗合斐波那契数列。',
  JustaHermitage: '西班牙坎塔布里亚海岸的圣胡斯塔隐修院，峭壁下小教堂临海而建。',
  RedNice: '法国蔚蓝海岸的尼斯，红陶瓦屋顶绵延至海，地中海阳光小城。',
  Megaptera: '挪威北部峡湾的座头鲸，潜入深海捕食，尾鳍劈开海面。',
  KnowledgeSculpture: '德国法兰克福歌德大学的雕塑《知识之躯》，静立校园一隅。',
  BarnOwlsUnite: '一对仓鸮停栖枝头，从黄昏到黎明，是夜色里的静默猎手。',
  TrailCedars: '美国蒙大拿州冰川国家公园的雪松林步道，积雪小径通向远方。',
  GilaCliff: '美国新墨西哥州的吉拉悬崖民居，崖壁下的古老居所历经岁月不倒。',
}

const cache = new Map() // srcId -> { at, data }

// ---------- 本地持久缓存 ----------
const failAt = new Map() // srcId -> 上次抓取失败时间
let _imgWrites = 0

function metaPath(id) { return path.join(META_DIR, id + '.json') }

async function saveMetaDisk(id, items) {
  try {
    await fsp.mkdir(META_DIR, { recursive: true })
    const tmp = metaPath(id) + '.tmp'
    await fsp.writeFile(tmp, JSON.stringify({ at: Date.now(), src: id, items }))
    await fsp.rename(tmp, metaPath(id))
  } catch {}
}

async function loadMetaDisk(id) {
  try {
    const j = JSON.parse(await fsp.readFile(metaPath(id), 'utf8'))
    if (j && Array.isArray(j.items) && j.items.length) return j
  } catch {}
  return null
}

function imgName(u) { return crypto.createHash('sha1').update(u).digest('hex') }
function imgBin(u) { return path.join(IMG_DIR, imgName(u) + '.bin') }
function imgMeta(u) { return path.join(IMG_DIR, imgName(u) + '.json') }

async function loadImageDisk(u) {
  try {
    const body = await fsp.readFile(imgBin(u))
    if (!body || !body.length) return null
    let ctype = 'image/jpeg'
    try { ctype = JSON.parse(await fsp.readFile(imgMeta(u), 'utf8')).ctype || ctype } catch {}
    return { ctype, body }
  } catch { return null }
}

async function saveImageDisk(u, img) {
  try {
    if (!img || img.status !== 200 || !img.body || img.body.length < 512) return
    await fsp.mkdir(IMG_DIR, { recursive: true })
    const bin = imgBin(u)
    await fsp.writeFile(bin + '.tmp', img.body)
    await fsp.rename(bin + '.tmp', bin)
    await fsp.writeFile(imgMeta(u), JSON.stringify({ ctype: img.ctype || 'image/jpeg', at: Date.now() }))
    if (++_imgWrites % 40 === 0) await pruneImageDisk()
  } catch {}
}

async function pruneImageDisk() {
  try {
    const names = (await fsp.readdir(IMG_DIR)).filter((n) => n.endsWith('.bin'))
    const rows = []
    let total = 0
    for (const n of names) {
      const p = path.join(IMG_DIR, n)
      const st = await fsp.stat(p)
      total += st.size
      rows.push({ p, size: st.size, t: st.mtimeMs })
    }
    if (total <= IMG_MAX_BYTES) return
    rows.sort((a, b) => a.t - b.t)
    for (const r of rows) {
      await fsp.rm(r.p, { force: true })
      await fsp.rm(r.p.replace(/\.bin$/, '.json'), { force: true })
      total -= r.size
      if (total <= IMG_MAX_BYTES * 0.85) break
    }
  } catch {}
}

function fmtYMD(ymd) {
  if (!ymd || ymd.length !== 8) return ''
  return ymd.slice(0, 4) + '年' + ymd.slice(4, 6) + '月' + ymd.slice(6, 8) + '日'
}
function fmtUnix(ts) {
  if (!ts) return ''
  const d = new Date(ts * 1000)
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'
}
function fmtIso(iso) {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日'
}

// ---------- 每日轮换：以本地日期为种子的确定性洗牌，保证同一天稳定、跨天必变 ----------
function daySeed() {
  const d = new Date()
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
}
function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function seededShuffle(arr, seed) {
  const out = arr.slice()
  const rand = mulberry32(seed)
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const t = out[i]
    out[i] = out[j]
    out[j] = t
  }
  return out
}

// 横图优先；竖图只用来少量补足，最多占 8 张（用户嫌竖屏壁纸比例高）
const TARGET_COUNT = 30
const MAX_PORTRAIT = 8
function pickPool(land, others, seed) {
  const landPick = seededShuffle(land, seed).slice(0, TARGET_COUNT)
  const room = Math.max(0, TARGET_COUNT - landPick.length)
  const portrait = seededShuffle(others, seed + 7).slice(0, Math.min(MAX_PORTRAIT, room))
  return landPick.concat(portrait)
}

// ---------- pixiv：cookie 配置 + 走系统 HTTP 代理的 HTTPS 请求 ----------
let _cfgCache = null
let _cfgAt = 0
function loadPixivConfig() {
  const now = Date.now()
  if (_cfgCache && now - _cfgAt < 60000) return _cfgCache
  const cands = []
  if (process.env.BING_WALLPAPER_PIXIV_COOKIE) cands.push(process.env.BING_WALLPAPER_PIXIV_COOKIE)
  if (_cookieFile) cands.push(_cookieFile)
  cands.push(COOKIE_FILE_DEFAULT)
  let raw = null
  for (const f of cands) {
    try { raw = fs.readFileSync(f, 'utf8'); break } catch {}
  }
  if (raw == null) throw new Error('pixiv 未配置：把 cookie JSON 写到 ' + COOKIE_FILE_DEFAULT + '（或设置环境变量 BING_WALLPAPER_PIXIV_COOKIE）')
  let j
  try { j = parseJsonLoose(raw) } catch (e) { throw new Error('pixiv 配置文件不是合法 JSON') }
  if (!j.PHPSESSID) throw new Error('pixiv 配置缺少 PHPSESSID')
  let ph = '127.0.0.1', pp = 7897
  try {
    const pu = new URL(j.proxy || _proxyOverride || 'http://127.0.0.1:7897')
    ph = pu.hostname
    pp = parseInt(pu.port || '7897', 10)
  } catch (e) {}
  const cfg = {
    PHPSESSID: j.PHPSESSID,
    cf_clearance: j.cf_clearance || '',
    UA: j.UA || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    proxyHost: ph,
    proxyPort: pp,
  }
  _cfgCache = cfg
  _cfgAt = now
  return cfg
}

function viaProxy(urlStr, headers, proxy) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr)
    const isHttps = u.protocol === 'https:'
    const port = u.port || (isHttps ? 443 : 80)
    const cr = http.request({
      host: proxy.host,
      port: proxy.port,
      method: 'CONNECT',
      path: u.hostname + ':' + port,
      headers: { Host: u.hostname + ':' + port },
    })
    cr.setTimeout(20000, () => { cr.destroy(); reject(new Error('proxy connect timeout')) })
    cr.on('error', reject)
    cr.on('connect', (res, socket) => {
      if (res.statusCode !== 200) { socket.destroy(); reject(new Error('proxy CONNECT ' + res.statusCode)); return }
      let sock = socket
      if (isHttps) sock = tls.connect({ socket, servername: u.hostname })
      const req = http.request({
        createConnection: () => sock,
        host: u.hostname,
        port,
        method: 'GET',
        path: u.pathname + u.search,
        headers: { Host: u.host, ...headers },
      }, (resp) => {
        const chunks = []
        resp.on('data', (c) => chunks.push(c))
        resp.on('end', () => resolve({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks) }))
        resp.on('error', reject)
      })
      req.on('error', reject)
      req.setTimeout(20000, () => { req.destroy(); reject(new Error('request timeout')) })
      req.end()
    })
    cr.end()
  })
}

function fetchDirectImage(u, referer) {
  return fetch(u, {
    headers: {
      'User-Agent': UA_PAGE,
      'Referer': referer,
      'Accept': 'image/avif,image/webp,image/png,image/*',
    },
  }).then((r) => r.arrayBuffer().then((buf) => ({ status: r.status, ctype: r.headers.get('content-type') || 'image/jpeg', body: Buffer.from(buf) })))
}

export function apply(ctx, config) {
  // 可选配置：{ pixivCookie: 'C:/path/cookie.json', proxy: 'http://127.0.0.1:7897' }
  const userCfg = config || {}
  if (userCfg.pixivCookie) { _cookieFile = String(userCfg.pixivCookie); _cfgCache = null; _cfgAt = 0 }
  if (userCfg.proxy) { _proxyOverride = String(userCfg.proxy); _cfgCache = null; _cfgAt = 0 }
  ctx.inject(['webServer'], (ctx) => {
    const webServer = ctx.webServer

    const sendJson = (res, code, obj) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(obj))
    }

    // 允许 /img 和 /warm 抓的图源；referer 是这些站点的防盗链校验要的
    const IMG_HOSTS = ['i.pximg.net', 'i.natgeofe.com', 'www.bing.com', 'cn.bing.com']
    const IMG_REFERER = {
      'i.pximg.net': 'https://www.pixiv.net/',
      'i.natgeofe.com': 'https://www.nationalgeographic.com/',
      'www.bing.com': 'https://www.bing.com/',
      'cn.bing.com': 'https://cn.bing.com/',
    }
    const isImageHost = (host) => IMG_HOSTS.indexOf(host) >= 0 || /\.dili360\.com$/.test(host)

    async function fetchRemoteImage(u, host) {
      if (host === 'i.pximg.net') {
        const cfg = loadPixivConfig()
        const resp = await viaProxy(u, {
          'User-Agent': cfg.UA,
          'Referer': 'https://www.pixiv.net/',
          'Accept': 'image/avif,image/webp,image/png,image/*',
        }, { host: cfg.proxyHost, port: cfg.proxyPort })
        return { status: resp.status, ctype: resp.headers['content-type'] || 'image/jpeg', body: resp.body }
      }
      if (/\.dili360\.com$/.test(host)) return fetchDirectImage(u, 'https://www.dili360.com/')
      return fetchDirectImage(u, IMG_REFERER[host] || 'https://www.bing.com/')
    }

    // 同一个 url 同时被"预缓存"和"正在显示"请求时只下载一次
    const imgInflight = new Map()
    function fetchImageDedup(u, host) {
      const hit = imgInflight.get(u)
      if (hit) return hit
      const p = fetchRemoteImage(u, host)
      imgInflight.set(u, p)
      const clear = () => { if (imgInflight.get(u) === p) imgInflight.delete(u) }
      p.then(clear, clear)
      return p
    }

    ctx.effect(() => webServer.register({
      kind: 'prefix',
      path: '/bing-wallpaper',
      handler: async (req, res) => {
        try {
          const url = new URL(req.url, 'http://localhost')
          const p = url.pathname

          if (p === '/bing-wallpaper/sources' || p === '/bing-wallpaper/sources/') {
            sendJson(res, 200, { ok: true, sources: allSources().map((s) => ({ id: s.id, label: s.label })), default: DEFAULT_SRC })
            return
          }
          // 预缓存：把图抓下来写进磁盘，之后 /img 直接命中。只回 json 进度，不回图片本身
          if (p === '/bing-wallpaper/warm') {
            const u = url.searchParams.get('u') || ''
            let host = ''
            try { host = new URL(u).hostname } catch { host = '' }
            if (!isImageHost(host)) {
              sendJson(res, 400, { ok: false, error: 'bad image url' })
              return
            }
            const cached = await loadImageDisk(u)
            if (cached) {
              sendJson(res, 200, { ok: true, cached: true, bytes: cached.body.length })
              return
            }
            try {
              const img = await fetchImageDedup(u, host)
              if (img.status !== 200) { sendJson(res, 502, { ok: false, error: 'image http ' + img.status }); return }
              await saveImageDisk(u, img)
              sendJson(res, 200, { ok: true, cached: false, bytes: img.body.length })
            } catch (err) {
              sendJson(res, 502, { ok: false, error: 'image fetch failed: ' + String((err && err.message) || err) })
            }
            return
          }
          if (p === '/bing-wallpaper/img') {
            const u = url.searchParams.get('u') || ''
            let host = ''
            try { host = new URL(u).hostname } catch { host = '' }
            if (!isImageHost(host)) {
              sendJson(res, 400, { ok: false, error: 'bad image url' })
              return
            }
            // 先读本地缓存：图片 URL 不变，离线/没梯子时直接回放上次抓到的图
            const cached = await loadImageDisk(u)
            if (cached) {
              res.writeHead(200, {
                'Content-Type': cached.ctype,
                'Content-Length': String(cached.body.length),
                'Cache-Control': 'public, max-age=86400',
              })
              res.end(cached.body)
              return
            }
            let img
            try {
              img = await fetchImageDedup(u, host)
            } catch (err) {
              sendJson(res, 502, { ok: false, error: 'image fetch failed: ' + String((err && err.message) || err) })
              return
            }
            if (img.status !== 200) { sendJson(res, 502, { ok: false, error: 'image http ' + img.status }); return }
            await saveImageDisk(u, img)
            res.writeHead(200, {
              'Content-Type': img.ctype,
              'Content-Length': String(img.body.length),
              'Cache-Control': 'public, max-age=86400',
            })
            res.end(img.body)
            return
          }
          // 屏蔽表：POST { link, artist } 追加一条（信息卡按钮用），GET 返回当前表
          if (p === '/bing-wallpaper/block' || p === '/bing-wallpaper/block/') {
            if (req.method === 'POST') {
              const body = await readJsonBody(req)
              const link = body && body.link ? String(body.link) : ''
              const artist = body && body.artist ? String(body.artist) : ''
              if (!link && !artist) { sendJson(res, 400, { ok: false, error: 'link or artist required' }); return }
              const b = loadBlock()
              if (link && b.links.indexOf(link) < 0) b.links.push(link)
              if (artist && !b.artists.some((a) => a.toLowerCase() === artist.toLowerCase())) b.artists.push(artist)
              await saveBlock(b)
              sendJson(res, 200, { ok: true, block: b })
              return
            }
            sendJson(res, 200, { ok: true, block: loadBlock() })
            return
          }
          if (p === '/bing-wallpaper/meta' || p === '/bing-wallpaper/meta/') {
            const src = url.searchParams.get('src') || DEFAULT_SRC
            sendJson(res, 200, await getMeta(src))
            return
          }
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('not found')
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String((err && err.message) || err) })
        }
      },
    }))
  })
}

async function getMeta(src) {
  const list = allSources()
  const s = list.find((x) => x.id === src) || list[0]
  const now = Date.now()
  const day = daySeed()
  const cacheKey = s.id + ':' + day
  const hit = cache.get(cacheKey)
  if (hit) {
    const ttl = hit.data && hit.data.stale ? STALE_RETRY_MS : CACHE_MS
    if (now - hit.at < ttl) return { ...hit.data, items: filterBlocked(hit.data.items, !!s.r18) }
  }

  // 刚失败过就先别重试，离线时直接回放上次缓存的列表（避免每次切源都等超时）
  const lastFail = failAt.get(s.id) || 0
  if (now - lastFail < STALE_RETRY_MS) {
    const saved = await loadMetaDisk(s.id)
    if (saved) {
      const data = { ok: true, src: s.id, items: filterBlocked(saved.items, !!s.r18), stale: true, savedAt: saved.at }
      cache.set(cacheKey, { at: now, data })
      return data
    }
  }

  try {
    let items = []
    if (s.kind === 'bing') items = await getBingItems(s)
    else if (s.kind === 'safebooru') items = await getSafebooruItems(s)
    else if (s.kind === 'pixiv') items = await getPixivItems(s)
    else if (s.kind === 'pixiv-rank') items = await getPixivRanking(s)
    else if (s.kind === 'dili360') items = await getDili360Items(s)
    else if (s.kind === 'natgeo') items = await getNatgeoItems(s)

    const data = { ok: true, src: s.id, items: filterBlocked(items, !!s.r18) }
    cache.set(cacheKey, { at: now, data })
    if (cache.size > 200) cache.clear()
    failAt.delete(s.id)
    await saveMetaDisk(s.id, items)
    return data
  } catch (err) {
    failAt.set(s.id, now)
    const saved = await loadMetaDisk(s.id)
    if (saved) {
      const data = { ok: true, src: s.id, items: filterBlocked(saved.items, !!s.r18), stale: true, savedAt: saved.at, warning: String((err && err.message) || err) }
      cache.set(cacheKey, { at: now, data })
      return data
    }
    throw err
  }
}

async function getBingItems(s) {
  const url = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=' + s.idx + '&n=' + s.n + '&mkt=zh-CN'
  const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!resp.ok) throw new Error('bing http ' + resp.status)
  const json = await resp.json()
  return (json.images || []).map((im) => {
    const urlbase = im.urlbase || ''
    const slug = (urlbase.match(/OHR\.([A-Za-z0-9]+)/) || [])[1] || ''
    return {
      title: im.title || '',
      copyright: im.copyright || '',
      link: im.copyrightlink || '',
      date: fmtYMD(im.startdate),
      // 走插件自己的 /img：和别的图源一样进磁盘缓存，预缓存、离线回放都能用
      url: '/bing-wallpaper/img?u=' + encodeURIComponent('https://www.bing.com' + urlbase + '_UHD.jpg'),
      w: 3840,
      h: 2160,
      intro: INTRO[slug] || '',
    }
  })
}

const META_TAGS = new Set(['1girl', '1boy', '2girls', '2boys', '3girls', '3boys', 'solo', 'multiple_girls', 'multiple_boys', 'no_humans', '1other'])
function tagsTitle(tags) {
  const words = (tags || []).filter((t) => t && !META_TAGS.has(t) && /^[a-z][a-z_]{2,}$/.test(t))
  const pick = words[0] || ''
  return pick.replace(/_/g, ' ')
}

const BORING_BG = new Set(['white_background', 'simple_background', 'transparent_background'])
function hasBoringBg(tags) {
  if (!tags) return false
  const arr = tags.split(' ')
  for (let i = 0; i < arr.length; i++) if (BORING_BG.has(arr[i])) return true
  return false
}

async function getSafebooruItems(s) {
  const url = 'https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=100&tags=' + encodeURIComponent(s.tags || '')
  const resp = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })
  if (!resp.ok) throw new Error('safebooru http ' + resp.status)
  const json = await resp.json()
  const all = Array.isArray(json) ? json : []

  const safe = all.filter((p) => p.rating === 'safe' && !artistMarked(p.owner))
  const rich = safe.filter((p) => !hasBoringBg(p.tags))
  const base = rich.length >= 4 ? rich : safe
  const land = base.filter((p) => p.width >= p.height * 1.1)
  const others = base.filter((p) => !(p.width >= p.height * 1.1))
  const seed = daySeed()
  const top = pickPool(land, others, seed)

  return top.map((w) => {
    const tags = (w.tags || '').split(' ').filter(Boolean)
    const meta = ['Safebooru']
    if (w.owner) meta.push(w.owner)
    meta.push(w.width + '×' + w.height)
    meta.push('score ' + w.score)
    return {
      title: tagsTitle(tags) || ('Safebooru #' + w.id),
      copyright: meta.join(' · '),
      link: 'https://safebooru.org/index.php?page=post&s=view&id=' + w.id,
      date: fmtUnix(w.change),
      url: w.file_url || '',
      w: w.width || 0,
      h: w.height || 0,
      intro: tags.length ? tags.slice(0, 6).map((t) => t.replace(/_/g, ' ')).join(' · ') : '',
    }
  })
}

// ---------- 中国国家地理（dili360）：抓栏目页卡片，缩略图去掉 .tub.jpg@!rwN 得原图 ----------
async function getDili360Items(s) {
  const cols = Array.isArray(s.columns) && s.columns.length ? s.columns : [6534]
  const seen = new Set()
  const cards = []
  for (const col of cols) {
    const page = 'https://www.dili360.com/photo/column/' + col + '.htm'
    let html = ''
    try {
      const r = await fetch(page, { headers: { 'User-Agent': UA_PAGE, 'Referer': 'https://www.dili360.com/' } })
      if (!r.ok) continue
      html = await r.text()
    } catch (e) { continue }
    const re = /<a href="(\/article\/[^"]+)"[^>]*>\s*<img[^>]+src="([^"]+?\.tub\.(?:jpg|png)@!rw\d+)"[^>]*alt="([^"]*)"/g
    let m
    while ((m = re.exec(html))) {
      const href = m[1]
      if (seen.has(href)) continue
      seen.add(href)
      const full = m[2].replace(/\.tub\.(jpg|png)@!rw\d+$/, '.$1')
      cards.push({ href, full, title: m[3] || '' })
    }
  }
  if (!cards.length) throw new Error('dili360 未取到卡片')
  const seed = daySeed()
  return seededShuffle(cards, seed).slice(0, 30).map((c) => ({
    title: c.title || '中国国家地理',
    copyright: '中国国家地理 · dili360.com',
    link: 'https://www.dili360.com' + c.href,
    date: '',
    url: '/bing-wallpaper/img?u=' + encodeURIComponent(c.full),
    w: 0,
    h: 0,
    intro: '',
  }))
}

// ---------- 国家地理：Photo of the Day(RSS) + 栏目页混排，免登录 ----------
const NATGEO_FEEDS = [
  'https://rsshub.ktachibana.party/natgeo/dailyphoto',
  'https://rsshub.app/natgeo/dailyphoto',
]
const NATGEO_SECTIONS = ['animals', 'environment', 'history', 'science', 'travel', 'photography']
const NATGEO_SECTION_LABELS = { animals: '动物', environment: '环境', history: '历史', science: '科学', travel: '旅行', photography: '摄影' }
const NATGEO_PER_SECTION = 4
const NATGEO_POTD = 6
// 选图质量：合集/榜单的「封面」常是拼贴网格、杂志跨页或带字的社交卡，铺成壁纸就是一团小图；
// 只要单张摄影作品。宁可池子小一点，也别把封面图当壁纸。
const NATGEO_BAD_ASSET = /(?:^|[_-])(social|cover|og|thumb|banner|promo|logo|placeholder|screenshot|collage|montage|grid)(?:[_-]|\.|$)/i
const NATGEO_SPREAD = /(?:^|[_-])p\d{2,4}[_-]p\d{2,4}(?:[_-]|\.)/i
const NATGEO_BAD_TITLE = [
  /^\d+\s+(striking|spooky|classic|best|most|photos|images|pictures|ways|places|things|of)\b/i,
  /most compelling|images our editors|photos our editors|pictures of the year|wildlife photographer of the year|photo contest|in pictures|photo story|photo essay/i,
  /gift a subscription|subscribe|newsletter|quiz/i,
]

// 栏目页把内容塞在一个 <script> 里的 window['__natgeo__'] JSON，递归找带 img.crps 的卡片
function parseNatgeoSection(html, section) {
  const m = String(html || '').match(/window\['__natgeo__'\]=([\s\S]*?)<\/script>/)
  if (!m) return []
  let root
  try { root = JSON.parse(m[1].trim().replace(/;+\s*$/, '')) } catch (e) { return [] }
  const out = []
  const seen = new Set()
  const visit = (o) => {
    if (!o || typeof o !== 'object') return
    if (Array.isArray(o)) { for (const v of o) visit(v); return }
    const crps = o.img && Array.isArray(o.img.crps) ? o.img.crps : null
    if (crps) {
      let pick = null
      for (const c of crps) if (c && c.nm === '16x9' && c.url) { pick = c; break }
      if (!pick) for (const c of crps) if (c && c.url) { pick = c; break }
      const title = String(o.title || o.headline || o.name || '').trim()
      const link = String((o.ctas && o.ctas[0] && o.ctas[0].url) || '')
      const idm = pick && String(pick.url).match(/\/n\/([0-9a-f-]{20,})\//i)
      // 只要本栏目自己的文章：栏目页顶部混着全站热读和广告卡片
      const ownLink = link.indexOf('nationalgeographic.com/' + section + '/') >= 0 && link.indexOf('/article/') >= 0
      const badTitle = /SAVE UP TO|GIFT OPTIONS|SUBSCRIBE|NEWSLETTER|SIGN UP|^Lesson |^Quiz|^Test /i.test(title)
      const base = pick ? String(pick.url).split('?')[0].split('/').pop() : ''
      const badAsset = !base || NATGEO_BAD_ASSET.test(base) || NATGEO_SPREAD.test(base) || /_lores/i.test(base)
      const badStory = NATGEO_BAD_TITLE.some((re) => re.test(title))
      if (pick && idm && title.length >= 4 && ownLink && !badTitle && !badAsset && !badStory && !seen.has(idm[1]) && !/NationalGeographic_|logo|placeholder|_white\./i.test(pick.url)) {
        seen.add(idm[1])
        out.push({ id: idm[1], title, link, raw: String(pick.url).split('?')[0], section })
      }
    }
    for (const k of Object.keys(o)) visit(o[k])
  }
  visit(root)
  return out
}

async function fetchNatgeoSection(section) {
  const r = await fetch('https://www.nationalgeographic.com/' + section, {
    headers: { 'User-Agent': UA_PAGE, 'Accept': 'text/html' },
    signal: AbortSignal.timeout(20000),
  })
  if (!r.ok) throw new Error('natgeo section http ' + r.status)
  return parseNatgeoSection(await r.text(), section)
}

async function getNatgeoPotd() {
  let xml = ''
  for (const feed of NATGEO_FEEDS) {
    try {
      const r = await fetch(feed, {
        headers: { 'User-Agent': UA_PAGE, 'Accept': 'application/rss+xml,application/xml,text/xml' },
        signal: AbortSignal.timeout(20000),
      })
      if (r.ok) {
        const t = await r.text()
        if (t.indexOf('<item>') >= 0) { xml = t; break }
      }
    } catch (e) {}
  }
  if (!xml) throw new Error('natgeo feed 不可用')
  const clean = (x) => (x || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim()
  const blocks = xml.match(/<item>[\s\S]*?<\/item>/gi) || []
  const items = []
  for (const b of blocks) {
    const title = clean((b.match(/<title>([\s\S]*?)<\/title>/) || [])[1])
    const desc = (b.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || ''
    const link = clean((b.match(/<link>([\s\S]*?)<\/link>/) || [])[1])
    const pub = clean((b.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1])
    const imgM = desc.match(/src=&quot;([^&]+)&quot;/) || desc.match(/src="([^"]+)"/)
    if (!imgM) continue
    items.push({
      title: title.replace(/\s*\|\s*Nat Geo Photo of the Day\s*/i, '').trim() || '国家地理',
      copyright: '国家地理 · 每日一图',
      link,
      date: pub ? fmtIso(pub) : '',
      raw: imgM[1],
      section: 'potd',
    })
  }
  if (!items.length) throw new Error('natgeo feed 无可解析条目')
  return items
}

async function getNatgeoItems(s) {
  const settled = await Promise.allSettled(NATGEO_SECTIONS.map(fetchNatgeoSection))
  const sections = []
  for (const r of settled) if (r.status === 'fulfilled') sections.push(r.value)
  let potd = []
  try { potd = await getNatgeoPotd() } catch (e) {}

  const chosen = []
  const used = new Set()
  const push = (raw, title, link, section) => {
    if (!raw) return false
    const base = String(raw).split('?')[0]
    const idm = base.match(/\/n\/([0-9a-f-]{20,})\//i)
    const key = idm ? idm[1] : base
    if (used.has(key)) return false
    used.add(key)
    chosen.push({
      title: title || '国家地理',
      copyright: '国家地理 · ' + (NATGEO_SECTION_LABELS[section] || (section === 'potd' ? '每日一图' : '精选')),
      link: link || '',
      date: '',
      url: '/bing-wallpaper/img?u=' + encodeURIComponent(base + '?w=2560'),
      w: 2560,
      h: 1440,
      intro: '',
    })
    return true
  }

  // 每个栏目平均取前 4 张
  for (let round = 0; round < NATGEO_PER_SECTION; round++) {
    for (const cards of sections) {
      const c = cards[round]
      if (c) push(c.raw, c.title, c.link, c.section)
    }
  }
  // 再混入每日一图，凑到 30
  for (const it of potd) {
    if (chosen.length >= 30) break
    push(it.raw, it.title, it.link, 'potd')
  }
  // 栏目还有剩就补满
  if (chosen.length < 30) {
    for (const cards of sections) {
      for (const c of cards) {
        if (chosen.length >= 30) break
        push(c.raw, c.title, c.link, c.section)
      }
    }
  }
  if (!chosen.length) throw new Error('natgeo 无可解析条目')
  return seededShuffle(chosen, daySeed()).slice(0, 30)
}

// ---------- pixiv ----------
function masterFromSquare(url) {
  const m = String(url || '').match(/^https?:\/\/i\.pximg\.net\/c\/[^/]+\/(.+)$/)
  if (!m) return ''
  return 'https://i.pximg.net/' + m[1].replace(/_square1200(\.[a-z]+)$/, '_master1200$1')
}

// 过滤明显露骨的标签（xRestrict=0 已挡掉 R-18，这里再挡一层）
const EXP_TAGS = new Set(['nude', 'nipples', 'pussy', 'sex', 'masturbation', 'cum', 'penis', 'completely_nude', 'spread_legs', 'anus', 'vagina'])
function hasExpTag(tags) {
  if (!Array.isArray(tags)) return false
  for (const t of tags) {
    const s = (typeof t === 'string' ? t : (t && t.tag) || '').toLowerCase()
    if (EXP_TAGS.has(s)) return true
  }
  return false
}

// 推广/广告图过滤：画师发在 pixiv 上的 BOOTH 促销、约稿招募、本子发售通知都算这一类，
// 当壁纸很难看，直接在选图阶段丢掉（标题和标签各查一遍，因为搜索接口给的标签不全）。
const PROMO_WORDS = [
  'booth', 'fanbox', 'fanza', 'dlsite', 'dl site', 'skeb', 'commission', 'patreon',
  '広告', '宣伝', '告知', '販売', '販売中', '受注', '再販', '頒布', 'お品書き',
  'セール', 'クーポン', '%off', '割引', 'キャンペーン', '新作配信', '配信中', '無料公開',
  '素材', 'ブラシ', 'テクスチャ',
]
function promoHit(text) {
  const s = String(text || '').toLowerCase()
  if (!s) return false
  for (const w of PROMO_WORDS) if (s.indexOf(w) >= 0) return true
  return false
}
function isPromoWork(it) {
  if (!it) return false
  if (promoHit(it.title)) return true
  const tags = Array.isArray(it.tags) ? it.tags : []
  for (const t of tags) {
    const s = typeof t === 'string' ? t : (t && (t.tag || t.translate_name)) || ''
    if (promoHit(s)) return true
  }
  return false
}

// 性转/性别转换类作品默认不要（女体化、性転換、rule63 等），中英日标签都收。
const TRANS_TAGS = [
  '性转', '性轉', '性転換', '性転', '性別反転', '女体化', '男体化', '女性化', '男性化',
  'genderbend', 'gender_bend', 'genderbent', 'gender-swap', 'genderswap', 'gender_swap',
  'rule63', 'rule_63', 'tsf',
]
function hasTransTag(text) {
  const s = String(text || '').toLowerCase()
  if (!s) return false
  for (const w of TRANS_TAGS) if (s.indexOf(w) >= 0) return true
  return false
}
function isTransWork(it) {
  if (!it) return false
  const tags = Array.isArray(it.tags) ? it.tags : []
  const blob = [it.title || ''].concat(tags.map((t) => (typeof t === 'string' ? t : (t && (t.tag || t.translate_name)) || ''))).join(' ')
  return hasTransTag(blob)
}

// 男同 / BL 类作品默认不要（百合 / yuri 不在此列）
const BL_TAGS = [
  'ボーイズラブ', 'boyslove', 'boys_love', 'boys love', "boy's love", "boy’s love",
  '腐向け', '腐女子', 'やおい', '耽美', '男同', '男同士', '男×男', 'ホモ', 'ゲイ',
  'yaoi', 'gay', 'bara', 'male/male', 'male_x_male', 'm/m',
  // 常见的男性角色配对标签（不写只能靠作者自己打 BL 标签）
  'pegoryu', 'ペゴリュウ', '竜主', 'サスナル', 'ナルサス', 'サスケ×ナルト', 'ナルト×サスケ', '明主', '主明',
]
const BL_STANDALONE = /(^|[^a-z])bl([^a-z]|$)/
function hasBLTag(text) {
  const s = String(text || '').toLowerCase()
  if (!s) return false
  if (BL_STANDALONE.test(s)) return true // 单独的 BL 标签；不会误伤 black/blood 这类词
  for (const w of BL_TAGS) if (s.indexOf(w) >= 0) return true
  return false
}
function isBLWork(it) {
  if (!it) return false
  const tags = Array.isArray(it.tags) ? it.tags : []
  const blob = [it.title || ''].concat(tags.map((t) => (typeof t === 'string' ? t : (t && (t.tag || t.translate_name)) || ''))).join(' ')
  return hasBLTag(blob)
}

async function getPixivItems(s) {
  const cfg = loadPixivConfig()
  const proxy = { host: cfg.proxyHost, port: cfg.proxyPort }
  const hdr = {
    'User-Agent': cfg.UA,
    'Referer': 'https://www.pixiv.net/',
    'Accept': 'application/json',
    'Cookie': 'PHPSESSID=' + cfg.PHPSESSID + (cfg.cf_clearance ? '; cf_clearance=' + cfg.cf_clearance : ''),
  }
  const kw = encodeURIComponent(s.q)
  // 每源可配页数（默认 3）：pixiv 每页 60 条，头部热门里 R18 占比很高，
  // 多翻几页才能捞到足够的漫画安全图，所以火影这类源单独给 6 页。
  const pages = Math.max(1, Math.min(10, Number(s.pages) || 3))
  const all = []
  const land = []
  for (let page = 1; page <= pages; page++) {
    const url = 'https://www.pixiv.net/ajax/search/artworks/' + kw + '?word=' + kw + '&p=' + page + '&s_mode=s_tag_full&type=all&lang=zh'
    const resp = await viaProxy(url, hdr, proxy)
    if (resp.status !== 200) { if (page === 1) throw new Error('pixiv http ' + resp.status + (resp.body ? ' ' + resp.body.toString('utf8').slice(0, 120) : '')); break }
    let json
    try { json = JSON.parse(resp.body.toString('utf8')) } catch (e) { throw new Error('pixiv 返回非 JSON') }
    if (!json || json.error) throw new Error('pixiv api error')
    const arr = ((json.body && json.body.illustManga && json.body.illustManga.data) || []).filter(Boolean)
    for (const it of arr) {
      if (s.r18) {
        if (it.xRestrict < 1) continue // R18 源只要 R-18（xRestrict>=1）
        if (it.xRestrict >= 2) continue // xRestrict=2 是 R-18G（猎奇/重口），直接不要
        if (hasR18GTag(it.tags)) continue // 再按标签兜一层 R18G
      } else {
        if (it.xRestrict !== 0 || hasExpTag(it.tags)) continue
      }
      if (isPromoWork(it)) continue // 广告 / 促销 / 约稿招募不参与壁纸轮换
      if (!s.r18 && artistMarked(it.userName)) continue // 画师名带 🔞 标记的非 R18 作品直接跳过
      if (isTransWork(it)) continue // 性转 / 女体化 / rule63 类作品不要
      if (isBLWork(it)) continue // 男同 / BL 类作品不要（百合保留）
      // 角色源互相串味（搜「エミリア」会带出レム/ラム 的多人图）：source.not 里的词出现在标题或标签就跳过
      const blob = [(it.title || '')].concat((Array.isArray(it.tags) ? it.tags : []).map((t) => (typeof t === 'string' ? t : (t && (t.tag || t.translate_name)) || ''))).join(' ').toLowerCase()
      if (s.not && s.not.length) {
        if (s.not.some((w) => blob.indexOf(String(w).toLowerCase()) >= 0)) continue
      }
      // source.must 是「至少命中一个」的保险：搜索偶尔会带进完全无关的作品（比如春物里混进鹦鹉漫画）
      if (s.must && s.must.length) {
        if (!s.must.some((w) => blob.indexOf(String(w).toLowerCase()) >= 0)) continue
      }
      all.push(it)
      if (it.width >= it.height * 1.05) land.push(it)
    }
  }
  const others = all.filter((x) => !(x.width >= x.height * 1.05))
  const seed = daySeed()
  const pool = pickPool(land, others, seed)
  return pool.slice(0, 30).map((it) => {
    const tags = Array.isArray(it.tags) ? it.tags.map((t) => (typeof t === 'string' ? t : (t && t.tag) || '')).filter(Boolean) : []
    const master = masterFromSquare(it.url)
    return {
      title: it.title || '',
      copyright: 'pixiv · ' + (it.userName || '') + ' · ' + (it.width || '?') + '×' + (it.height || '?'),
      link: 'https://www.pixiv.net/artworks/' + it.id,
      date: it.createDate ? fmtIso(it.createDate) : '',
      url: master ? '/bing-wallpaper/img?u=' + encodeURIComponent(master) : '',
      w: it.width || 0,
      h: it.height || 0,
      intro: tags.slice(0, 8).join(' · '),
    }
  })
}

async function getPixivRanking(s) {
  const cfg = loadPixivConfig()
  const proxy = { host: cfg.proxyHost, port: cfg.proxyPort }
  const hdr = {
    'User-Agent': cfg.UA,
    'Referer': 'https://www.pixiv.net/',
    'Accept': 'application/json',
    'Cookie': 'PHPSESSID=' + cfg.PHPSESSID + (cfg.cf_clearance ? '; cf_clearance=' + cfg.cf_clearance : ''),
  }
  const mode = s.rank === 'weekly' ? 'weekly' : 'daily'
  const url = 'https://www.pixiv.net/ranking.php?mode=' + mode + '&content=illust&format=json&p=1'
  const resp = await viaProxy(url, hdr, proxy)
  if (resp.status !== 200) throw new Error('pixiv rank http ' + resp.status)
  let json
  try { json = JSON.parse(resp.body.toString('utf8')) } catch (e) { throw new Error('pixiv rank 返回非 JSON') }
  const arr = (json.contents || []).filter(Boolean)
  const safe = arr.filter((it) => !(it.illust_content_type && it.illust_content_type.sexual) && !isPromoWork(it) && !artistMarked(it.user_name) && !isTransWork(it) && !isBLWork(it))
  const land = safe.filter((it) => it.width >= it.height * 1.05)
  const others = safe.filter((x) => !(x.width >= x.height * 1.05))
  const seed = daySeed()
  const pool = pickPool(land, others, seed)
  return pool.slice(0, 30).map((it) => {
    const tags = Array.isArray(it.tags) ? it.tags : []
    const master = masterFromSquare(it.url)
    return {
      title: it.title || '',
      copyright: 'pixiv · ' + (it.user_name || '') + ' · ' + (it.width || '?') + '×' + (it.height || '?'),
      link: 'https://www.pixiv.net/artworks/' + it.illust_id,
      date: fmtYMD(it.date),
      url: master ? '/bing-wallpaper/img?u=' + encodeURIComponent(master) : '',
      w: it.width || 0,
      h: it.height || 0,
      intro: tags.slice(0, 8).join(' · '),
    }
  })
}
