# dsh-multi-wallpaper · 多元壁纸

> Coding for DSH Flash

中文名「多元壁纸」。用 DSH 自己写的壁纸插件，主要功能是把聊天背景换成壁纸。自带多个壁纸源，一个下拉框就能换：

![壁纸源](docs/images/sources.png)

聊天话题旁边的按钮可以切换浅色 / 深色界面：

![浅色 / 深色切换](docs/images/header-toggle.jpg)

设置面板里能自行调整自动切换时间、预载图片张数、透光率等：

![设置面板](docs/images/settings.jpg)

《只看图》会隐藏整个界面只展示全图；《了解》给出大致简介和原图链接；《缩放》用来调整竖图比例。

> PS：无 IT 知识的学生自己用 DSH 搓出来的，如有问题请谅解。

---

## 功能

**壁纸**

- 17 个内置来源，一个下拉框切换，`‹` `›` 手动翻页
- 每天自动换一批：以「年月日」为随机种子洗牌，同一天稳定、跨天必变
- 横图优先，竖图最多补 8 张（默认最多 30 张候选）
- 滚轮缩放 0.4×–3×，比例记在本地
- 「只看图」模式：隐藏整个 DSH 界面只留壁纸（进出都是透明度渐变，跟随「渐变时长」），按 `Esc` 或右下角按钮回来；模式下按键盘 `←` / `→` 切上一张 / 下一张，动画与点 `‹` `›` 一样；底部中央用纯 CSS 伪元素显示带阴影的批注「按 ← / → 方向键切换图片」
- 「了解」看这张图的标题、简介、作者、日期、原图页
- 「删图」删掉当前这一张（写进 `~/.dsh/bing-wallpaper-block.json`，所有源以后都不再出现）；「屏蔽这张 / 屏蔽画师」在「了解」卡片里，效果相同且能按画师屏蔽
- 「删源」删掉整个源分类（会二次确认、切到相邻源）；删掉的源在下拉框底部「已删除（选中可恢复）」里随时找回，`恢复` 可一键全部找回

**界面设置（透光率）**

- 标题区一个胶囊开关：`界面变淡`（壁纸更清楚）/ 常态，按下开关的那一刻开始整屏亮度渐变，180ms 内与按钮同步到位，不再瞬变
- 三档滑条，两处入口同一份参数、互相同步：
  - 输入框那一行的 `设置` 浮层
  - `设置 → 壁纸（Bing）`
- 三个参数：`常态`（开关关闭时面板不透明度）、`变淡`（开关打开时）、`遮罩`（压暗壁纸的黑纱）
- 每档都显示「壁纸透出 xx%」，拖到哪心里有数；`恢复默认` 回到调好的值

**切换动画、预缓存与自动切换**

- 换壁纸不再"啪"地跳：新图先画在下面一层，再用 `fadeMs` 时长交叉淡入（默认 350ms，可调到 0 直接切）
- 预缓存：切到某个源后，空闲时提前把后面几张图抓下来存进本地磁盘，翻页时基本 0 等待（默认 3 张，0–8 可调）
- 自动切换：可选 `关闭 / 1 / 3 / 5 / 10 / 30 分 / 1 小时`，开着就按间隔自动换下一张，切到别的标签页也照常计时
- 三个参数和透光率放在同一块面板里（`设置` 浮层 / `设置 → 壁纸（Bing）`），点完立即生效
- 预缓存只预热同源图片代理 `/bing-wallpaper/img` 的图；Bing 现在也走本地代理，所以同样吃缓存、断网也能回放

**稳定性**

- 图片和元数据都落本地磁盘，重启、断网、没梯子时回放上次那张
- 弹窗、菜单、下拉强制实底，半透明不会把正文压在壁纸上

---

## 安装

### 插件市场

在 DSH 的 `插件市场` 里搜 `dsh-multi-wallpaper` 安装，装完按 `Ctrl+R` 刷新界面。

### 本地开发（直接挂目录）

```bash
git clone https://github.com/z908796-yazi/dsh-multi-wallpaper.git
cd dsh-multi-wallpaper
# 在 DSH 的 profile 目录里把它链进去（路径按你的实际位置改）
npm link            # 或者在 profile 的 package.json 里加 "dsh-multi-wallpaper": "link:E:/path/to/bing-wallpaper"
```

DSH 桌面端重启，或界面里 `Ctrl+R`。

> 装好后需要一次刷新（`Ctrl+R`）才会出现：标题区的胶囊开关、输入框那行的控制条、设置里的「壁纸（Bing）」页。

---

## 壁纸来源

### 内置来源一览

| id | 名称 | 说明 |
| --- | --- | --- |
| ⭐ `bing-recent` | Bing · 最近 | 最近 8 天的每日图 |
| ⭐ `bing-history` | Bing · 历史 | 往前 8 天的每日图 |
| ⭐ `safebooru-wide` | Safebooru · 横版 | 只取横图：`rating:safe width>=1600 height>=900 score>=10` |
| ⭐ `geo-cng` | 中国国家地理 | 抓 dili360 三个栏目页 |
| ⭐ `geo-natgeo` | 国家地理 | 每日一图 + 六个栏目的单张摄影作品（跳合集/榜单封面） |
| `pixiv-*` / `tag-*` | pixiv · 标签 | P5R、Re:Zero、春物、NGNL、蕾姆、拉姆、爱蜜莉雅、鸣潮、崩铁、火影 |
| `pixiv-rank-day` | pixiv · 每日最佳 | 排行榜 daily（过滤 R18 内容） |
| `pixiv-rank-week` | pixiv · 每周最佳 | 排行榜 weekly（过滤 R18 内容） |

⭐ 是推荐给第一次用的人的上手五个。内置源不含 R18。

### 每种来源怎么取图

- **Bing**：请求 `https://www.bing.com/HPImageArchive.aspx?format=js&idx=<起始偏移>&n=<张数>&mkt=zh-CN`，拿到 `copyright` / `title` / 4K 图地址。`idx=0` 是最近，`idx=7` 是再往前一批。部分图的几十字中文简介是插件里按 OHR slug 预置的，没有就自动隐藏简介行。
- **Safebooru**：走官方 DAPI（`safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=100`），一次取 100 条，只留 `rating === 'safe'`，并过滤掉 `white_background` / `simple_background` / `transparent_background` 这类「背景是纯色」的图（当壁纸会很丑），再挑横图。
- **中国国家地理（dili360）**：抓 `https://www.dili360.com/photo/column/<栏目号>.htm` 的卡片，把缩略图地址里的 `.tub.jpg@!rwN` 去掉换成原图。
- **国家地理**：抓栏目页 JSON 里的 `img.crps`，只要 16:9 单张摄影作品（`i.natgeofe.com/n/<id>/..._16x9.jpg?w=2560`），跳过合集/榜单的拼贴封面（`..._photo_grid_lores`、杂志跨页 `p080_p081`）和带社交卡/封面字样的图；每日一图（Photo of the Day）同样只收单张照片。
- **pixiv**：两种取法
  - 标签：`https://www.pixiv.net/ajax/search/artworks/<关键词>?s_mode=s_tag_full&type=all&lang=zh`，分页抓，然后把方图地址 `custom-thumb` / `square1200` 换成 `img-master` 原图
  - 排行：`https://www.pixiv.net/ranking.php?mode=daily|weekly&content=illust&format=json`，过滤掉 `sexual` 内容，横图优先

> ⚠️ **pixiv 源包含 AI 创作**：pixiv 上有大量 AI 生成的作品（接口里记为 `aiType = 2`），本插件默认**不过滤**。如果想去掉，改 `index.js`：
>
> ```js
> // getPixivItems() 里，和 hasExpTag / isPromoWork 那些过滤条件放一起
> if (it.aiType === 2) continue // 跳过 pixiv 标记为 AI 生成的作品
> ```
>
> 排行榜走的是另一个接口，字段叫 `illust_ai_type`，在 `getPixivRanking()` 的 `safe` 过滤里加 `it.illust_ai_type !== 2 &&` 即可。改完**完全退出 DSH 再重开**生效。

### 服务端接口

插件在宿主端注册了四个路由，图片和元数据都从本机走，绕开浏览器的跨域和 Referer 限制：

| 路由 | 作用 |
| --- | --- |
| `GET /bing-wallpaper/sources` | 返回全部来源（内置 + 自定义）和默认源 |
| `GET /bing-wallpaper/meta?src=<id>` | 返回该来源的壁纸列表（标题、作者、日期、原图页、图片代理地址） |
| `GET /bing-wallpaper/img?u=<url>` | 图片代理。只放行 `www.bing.com`、`i.pximg.net`、`i.natgeofe.com`、`*.dili360.com`，其它一律 400 |
| `GET /bing-wallpaper/warm?u=<url>` | 预缓存：把图抓下来写进磁盘缓存，返回 `{ok, cached, bytes}`；域名白名单同上 |

所有图源（含 Bing）都走 `/img`：pixiv 要带 `Referer` 和 cookie 才给图，国家地理、中国国家地理有防盗链，Bing 走代理后也进了本地缓存，断网能回放上次那张。

### 加一个壁纸源（最简单的办法）

写一个 JSON 数组放到：

```
~/.dsh/bing-wallpaper-sources.json
```

Windows 上就是 `C:\Users\<你>\.dsh\bing-wallpaper-sources.json`。**最简单的方法三步**：

1. 用记事本或 VS Code 打开这个文件（没有就新建一个），里面是一个方括号包起来的数组；
2. 把下面「一行模板」里对应的一行粘进去（多条之间用英文逗号隔开）；
3. 保存，然后刷新 DSH 页面（`Ctrl+R`），「源」下拉框里就多出来了。

插件会按文件修改时间自动重读，**改完不用重启 DSH**；真没刷出来的话，在插件列表里把它关掉再打开一次即可。

一行模板（挑一个抄，`id` 换成英文短横线即可）：

```json
[ { "id": "tag-miku", "label": "pixiv · 初音未来", "kind": "pixiv", "q": "初音ミク" } ]
```

| 你想要 | 抄这一行（放进数组里） |
| --- | --- |
| pixiv 标签（最常用） | `{ "id": "tag-xxx", "label": "pixiv · 名字", "kind": "pixiv", "q": "日文标签" }` |
| pixiv 排行榜 | `{ "id": "rank-day", "label": "pixiv · 每日", "kind": "pixiv-rank", "rank": "daily" }`（`weekly` 同理） |
| Safebooru | `{ "id": "safebooru-4k", "label": "Safebooru · 4K", "kind": "safebooru", "tags": "rating:safe width:>=3840" }` |
| Bing 每日 | `{ "id": "bing-zh", "label": "Bing · 中文区", "kind": "bing", "idx": 0, "n": 10 }` |
| 中国国家地理 | `{ "id": "geo-mine", "label": "中国国家地理 · 再来一组", "kind": "dili360", "columns": [6534] }` |
| 国家地理每日一图 | `{ "id": "natgeo-2", "label": "国家地理", "kind": "natgeo" }` |

不想自己动文件也行：直接把「想要 pixiv 的『初音ミク』标签」这种话说给 DSH 助手，让它帮你把这一行加进去。

字段：

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | 唯一标识，纯英文/数字/短横线 |
| `label` | 否 | 下拉框里显示的名字，缺省用 `id` |
| `kind` | 是 | 只能是 `bing` / `safebooru` / `dili360` / `natgeo` / `pixiv` / `pixiv-rank` |
| `q` | pixiv 必填 | 搜索关键词，日文标签效果最好 |
| `r18` | 否 | pixiv 用，`true` 时搜索 R-18 作品（内置源不含 R18，需要自己加） |
| `tags` | safebooru 用 | tag 串，例如 `rating:safe width:>=1920` |
| `idx` `n` | bing 用 | 起始偏移和数量，默认 `0` / `8` |
| `columns` | dili360 用 | 栏目号数组，例如 `[6534]` |
| `rank` | pixiv-rank 用 | `daily` 或 `weekly` |

例子：

```json
[
  { "id": "tag-bluearchive", "label": "pixiv · 蔚蓝档案", "kind": "pixiv", "q": "ブルーアーカイブ" },
  { "id": "tag-genshin", "label": "pixiv · 原神", "kind": "pixiv", "q": "原神" },
  { "id": "safebooru-4k", "label": "Safebooru · 4K", "kind": "safebooru", "tags": "rating:safe width:>=3840" },
  { "id": "bing-zh", "label": "Bing · 中文区", "kind": "bing", "idx": 0, "n": 10 }
]
```

`kind` 不认识的条目会被静默丢掉（防止写错一个字整个下拉框炸掉）。文件带 BOM 也没关系（记事本另存的那种）。

### pixiv 登录态

pixiv 的搜索和排行接口需要登录 cookie，没有 cookie 的源会直接返回「pixiv 未配置」而不是空白。

新建：

```
~/.dsh/bing-wallpaper-pixiv.json
```

```json
{
  "PHPSESSID": "你的 PHPSESSID",
  "cf_clearance": "可选的 cf_clearance",
  "proxy": "http://127.0.0.1:7897",
  "UA": "可选的 User-Agent"
}
```

- `PHPSESSID`：浏览器登录 pixiv 后，从 Cookie 里复制
- `cf_clearance`：Cloudflare 校验用的，pixiv 偶尔要
- `proxy`：本机代理，pixiv 在国内直连不通，默认按 `http://127.0.0.1:7897` 试（Clash 常用端口）

也支持环境变量 `BING_WALLPAPER_PIXIV_COOKIE=<文件路径>`，或插件配置里给 `pixivCookie` / `proxy`。三者优先级：环境变量 > 插件配置 > 默认路径。

---

## 透光率、切换动画与自动切换怎么调

两处入口：

1. 输入框那一行的 `设置` 按钮
2. `设置 → 壁纸（Bing）`

| 滑条 | 管什么 | 默认 |
| --- | --- | --- |
| 常态 | 标题区开关**关闭**时，面板的不透明度 | 0.52（深色主题） |
| 变淡（开关打开） | 开关**打开**时的不透明度 | 0.33 |
| 遮罩 | 盖在壁纸上的黑色蒙层浓度 | 0.14 |
| 渐变时长 | 换壁纸时两张图交叉淡入的时长，0 = 直接切换 | 350ms |
| 预缓存 | 空闲时提前下载后面几张图，0 = 不预缓存 | 3 张 |
| 自动切换 | 每隔多久自动换下一张，关闭 = 只能手动翻页 | 关闭 |

数值越接近 1 面板越实、字越清楚；越接近 0 壁纸越清楚。浅色主题跟随「常态 / 变淡」各自 +0.14 / +0.11 自动换算，不单独设滑条。

「变淡」被限制为不会比「常态」更实，拖过头会自动夹回来。

预缓存只对走 `/bing-wallpaper/img` 的图有效（现在所有来源包括 Bing 都走）；先把图抓进 `~/.dsh/bing-wallpaper-cache/img/`，翻页时就是本地读盘。

### 控制台（可选）

F12 / `Ctrl+Shift+I` 打开开发者工具，Console 里：

```js
bwTune({ dark: 0.4 })     // 常态面板不透明度改成 0.4
bwTune({ veil: 0.05 })    // 遮罩降到 5%
bwTune()                  // 看当前值
bwTune({ reset: 1 })      // 恢复默认

bwAnim({ fadeMs: 1200 })  // 切换渐变拉长到 1.2 秒（0 = 关闭动画）
bwAnim({ preload: 6 })    // 每次预缓存 6 张
bwAnim({ reset: 1 })      // 动画/预缓存恢复默认

bwAuto({ minutes: 5 })    // 每 5 分钟自动换下一张（0 = 关闭）
bwAuto({ minutes: 60 })   // 每小时换一张
bwAuto({ reset: 1 })      // 恢复成关闭
```

### 本地存储键

| 键 | 内容 |
| --- | --- |
| `bing-wallpaper-src` | 当前来源 id |
| `bing-wallpaper-idx` | 当前看到第几张 |
| `bing-wallpaper-zoom` | 缩放比例 |
| `bing-wallpaper-fish` | 是否在只看图模式 |
| `bing-wallpaper-ui-fade-on` | 界面变淡开关 |
| `bing-wallpaper-ui-fade-value` | 旧的变淡倍数（兼容保留） |
| `bing-wallpaper-tune` | 三档透光率参数 |
| `bing-wallpaper-anim-v2` | 渐变时长与预缓存张数 |
| `bing-wallpaper-auto` | 自动切换间隔（分钟，0 = 关闭） |
| `bing-wallpaper-last-bg` | 上次显示的图，用于离线恢复 |

---

## 缓存

```
~/.dsh/bing-wallpaper-cache/
├── meta/<来源id>.json   # 列表结果，1 小时过期
└── img/<sha1>.bin       # 图片本体 + 同名 .json 存 content-type
```

- 抓取失败后 5 分钟内不再重试，直接回放上次结果（老列表会标 `stale: true`）
- 图片缓存无上限地长，超过 800MB 自动按最近使用时间清到 85%
- 想彻底清空：删掉整个 `bing-wallpaper-cache` 目录即可，下次会重新抓

---

## 目录结构

```
bing-wallpaper/
├── index.js                  # 宿主端：四个路由、六种来源的抓取、磁盘缓存
├── client.js                 # 客户端：背景层、控制条、变淡开关、设置面板、自动切换
├── cordis.patch.yml          # 插件声明
├── icon.svg                  # 市场图标
├── locale/                   # 文案
├── scripts/smoke-test.mjs    # 冒烟测试（33 项，不需要 DSH 运行时）
└── package.json
```

跑测试：

```bash
node scripts/smoke-test.mjs
```

`client.js` 里没有构建步骤，改完刷新页面就生效（DSH 会把 `client.js` 当客户端模块加载）。

---

## 发布到 GitHub 与插件市场

插件市场（dsh-market / 官方「发现」索引）没有「上传安装包」的入口，它的目录来自社区仓库
[awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)：**上架 = 给那个仓库提一个 PR**，
在 `data/plugins/<owner>__<repo>.yml` 加一条（不要手改它生成的 README）。本插件已经收录：

- 条目文件：`data/plugins/z908796-yazi__dsh-multi-wallpaper.yml`（PR #20909，2026-12-07 合并）
- 市场分类：`theme`（主题与外观）
- 目录页：https://awesome-dsh-plugin.com/p/z908796-yazi/dsh-multi-wallpaper/

收录条件（当前都已满足）：`package.json` 里有 `dsh.bundle`、GitHub 仓库加上 `dsh-plugin` topic、
仓库创建满 1 天、有真实可用的代码、保持维护。收录后不必每次发版都提 PR。

### 后续版本怎么让市场拿到

市场里的安装命令是 `dsh plugin --profile web add github:z908796-yazi/dsh-multi-wallpaper`，
直接从 GitHub 源码装。**改完代码把版本号往上抬一位、推到 `main` 即可**：

- 新用户装到的就是 `main` 上最新代码；
- 已安装用户到 **插件市场 → 已安装** 检查更新（GitHub 来源按提交对比 HEAD）。

### 可选：发 npm

发不发 npm 不影响收录；发了之后市场才显示下载量，安装也会更快（不用拉仓库）。
发 npm 前确认 `package.json` 的 `repository` 指回本仓库，市场会自动把两者关联，不需要改目录条目。
注意新版本发布后 pnpm 有约 24 小时的发布等待期（安装时写明版本号可立即试）。

### 可选：改条目 / 图标 / 截图

- **改条目**（描述、分类、tarball 等）：给 awesome-dsh-plugin 提 PR，只改自己那个 yml；描述要准确、不带营销词。
- **截图**：在仓库根放 `screenshots.json`，列出 1–8 张图片路径（本仓库已放好）。
  这个不用提 PR，下次目录夜间构建就会自动读取；不写则市场会从 README 抽图。
- **卡片图标**：条目里的 `icon:` 必须是 GitHub 图床上的位图（png/jpg/webp），
  仓库根现在只有 `icon.svg`，所以市场卡片目前用的是 GitHub 头像；要换图标得先生成一张 PNG，
  传到仓库里，再给 awesome-dsh-plugin 提 PR 加 `icon:` 字段。

改包名的话记得同步 `package.json` 的 `name`、`cordis.patch.yml` 里的 `name` 和 `client.js` 里的 `id`。

---

## 常见问题

**装完什么都没变**
刷新一次界面（`Ctrl+R`）；还不行就在插件列表里把 dsh-multi-wallpaper 关掉再打开。标题区开关和输入框控制条是挂在会话页的槽位上的，空白首页可能看不到。

**设置里没有「壁纸（Bing）」这一页**
同上，先刷新；确认插件是启用状态。改名成 `dsh-multi-wallpaper` 之后需要重启 DSH 桌面端才会按新包名加载。

**图片一片空白 / 一直是上次那张**
pixiv 的图需要 cookie 和代理，见上文「pixiv 登录态」；Bing、国家地理、Safebooru 不需要。也可能是缓存里回放的是老图，删掉 `bing-wallpaper-cache` 再刷新。

**字看不清**
把「常态」滑条往右拖（数值变大 = 面板更实）。

**弹窗太透**
弹窗、菜单、下拉是强制实底的，不受滑条影响；如果发现某处透了，把截图提个 issue。

---

## 说明与版权

- 壁纸版权归 Bing、pixiv 作者、Safebooru 上传者、国家地理 / 中国国家地理所有，插件只做本地展示，不存储、不再分发
- 请自行遵守各站的服务条款，尤其 pixiv 的转载与 R-18 内容规定
- 插件本身是 MIT

## License

MIT
