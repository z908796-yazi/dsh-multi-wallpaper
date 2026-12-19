// dsh-multi-wallpaper — 客户端：全屏背景层 + 对话框附近「源切换 / 上一张 / 下一张 / 了解」按钮 + 信息卡
window.__ModuleLoader__.load({
  id: 'dsh-multi-wallpaper',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    // ---------- 样式（挂载一次；背景层常驻，不随组件卸载删除） ----------
    const CSS_HEAD = [
      // 背景是两层叠着的：新图画在「上面那层」淡入，旧图保持完全不透明垫在下面，淡完再卸掉。
      // 每层的 background-size 用自己那张图的 naturalWidth/Height 现算（见 sizeFor），
      // 切图时旧图层保持原来的尺寸，不会被新图的横竖比例拉扯；--bw-fade-ms 是渐变时长。
      '#bing-wallpaper-bg{position:fixed;top:0;left:0;width:100%;height:100%;z-index:-1;overflow:hidden;pointer-events:none;background-color:#07090f;background-position:center center;background-size:cover;background-repeat:no-repeat;--bw-fade-ms:350ms;}',
      '#bing-wallpaper-bg .bw-layer{position:absolute;left:0;top:0;width:100%;height:100%;z-index:1;background-position:center center;background-size:cover;background-repeat:no-repeat;opacity:0;transition:opacity var(--bw-fade-ms,350ms) cubic-bezier(0.4,0,0.2,1);will-change:opacity;}',
      '#bing-wallpaper-bg .bw-layer.bw-on{opacity:1;}',
      // 边缘填充（实验）：同一张图铺满 + 模糊压暗垫在最底下，缩放/竖图留下的两侧不再是死黑
      '#bing-wallpaper-bg .bw-edge{position:absolute;left:0;top:0;width:100%;height:100%;z-index:0;background-position:center center;background-size:cover;background-repeat:no-repeat;filter:blur(28px) brightness(0.42) saturate(1.25);transform:scale(1.18);opacity:0;transition:opacity var(--bw-fade-ms,350ms) cubic-bezier(0.4,0,0.2,1);pointer-events:none;}',
      '#bing-wallpaper-bg .bw-edge.bw-on{opacity:1;}',
      // 遮罩浓度改成变量：默认态只压一点点（壁纸仍是照片的样子），「界面变淡」时几乎不压
      '#bing-wallpaper-scrim{position:fixed;top:0;left:0;width:100%;height:100%;z-index:-1;pointer-events:none;background:rgba(0,0,0,var(--bw-veil,0.14));transition:opacity var(--bw-fade-ms,350ms) cubic-bezier(0.4,0,0.2,1);}',
      // 「界面变淡」开关切换时，整屏亮度跟着渐变，而不是啪一下换掉：
      // 这几个自定义属性先注册成 <color>/<number> 才能插值；只有点开关的那 600ms 才给 body 挂
      // transition（html.bw-ui-anim），设置面板里拖滑条不经过这个 class，仍然是实时跟手的。
      '@property --bw-veil{syntax:"<number>";inherits:true;initial-value:0.14;}',
      '@property --bw-s-base{syntax:"<color>";inherits:true;initial-value:rgba(255,255,255,0.66);}',
      '@property --bw-s-1{syntax:"<color>";inherits:true;initial-value:rgba(255,255,255,0.64);}',
      '@property --bw-s-2{syntax:"<color>";inherits:true;initial-value:rgba(255,255,255,0.72);}',
      '@property --bw-s-side{syntax:"<color>";inherits:true;initial-value:rgba(255,255,255,0.64);}',
      'html{--bw-ui-fade-ms:180ms;}',
      'html.bw-ui-anim body{transition:--bw-veil var(--bw-ui-fade-ms) cubic-bezier(0.4,0,0.2,1),--bw-s-base var(--bw-ui-fade-ms) cubic-bezier(0.4,0,0.2,1),--bw-s-1 var(--bw-ui-fade-ms) cubic-bezier(0.4,0,0.2,1),--bw-s-2 var(--bw-ui-fade-ms) cubic-bezier(0.4,0,0.2,1),--bw-s-side var(--bw-ui-fade-ms) cubic-bezier(0.4,0,0.2,1);}',
      '#bw-fish-restore{position:fixed;right:16px;bottom:16px;z-index:2147483647;height:30px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(10,12,18,0.42);color:#fff;font-size:12px;line-height:28px;cursor:pointer;opacity:0.18;transition:opacity .2s;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);}',
      '#bw-fish-restore:hover{opacity:1;}',
      // 只看图底部中间的批注：纯 CSS 伪元素，只加带阴影的文字；不建 DOM、不改 JS、不挡点击，进只看图时淡入
      'html.bw-fish body::after{content:"按 ← / → 方向键切换图片";display:block;position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;pointer-events:none;white-space:nowrap;color:rgba(255,255,255,0.88);font-size:13px;font-weight:500;line-height:20px;letter-spacing:0.06em;text-shadow:0 1px 2px rgba(0,0,0,0.95),0 0 10px rgba(0,0,0,0.85),0 2px 16px rgba(0,0,0,0.7);animation:bw-fish-note-in .8s ease both;}',
      '@keyframes bw-fish-note-in{from{opacity:0;transform:translate(-50%,6px);}to{opacity:0.82;transform:translate(-50%,0);}}',
      'html.bw-fish,html.bw-fish body{background:#05070c!important;}',
      // 只看图：主界面（#root）用透明度渐变进出，不再 display:none 硬切；其余浮层直接隐藏
      '#root{transition:opacity var(--bw-fade-ms,350ms) cubic-bezier(0.4,0,0.2,1);}',
      'html.bw-fish #root{opacity:0!important;pointer-events:none!important;}',
      'html.bw-fish body > *:not(#root):not(#bing-wallpaper-bg):not(#bing-wallpaper-scrim):not(#bw-fish-restore){display:none!important;}',
      'html.bw-fish #bing-wallpaper-scrim{opacity:0!important;}',
      'html.bw-fish #bing-wallpaper-bg{z-index:0!important;}',
      '#bw-zoom-hint{position:fixed;left:50%;bottom:56px;transform:translateX(-50%);z-index:2147483647;padding:6px 12px;border-radius:999px;background:rgba(16,20,30,0.86);color:#e8eaf0;font-size:12px;line-height:18px;pointer-events:none;display:none;box-shadow:0 2px 10px rgba(0,0,0,0.35);}',
      '#bw-ui-fade{position:fixed;top:50%;right:14px;transform:translateY(-50%);z-index:2147483646;}',
      '.bw-toggle{position:relative;display:inline-flex;align-items:center;width:44px;height:24px;flex:none;padding:0;border:0;transition:background .3s ease,opacity .3s ease;border-radius:999px;background:var(--dsw-alias-state-idle-primary,rgba(120,128,148,0.55));cursor:pointer;vertical-align:middle;transition:background .18s ease,filter .18s ease;}',
      '.bw-toggle:hover{filter:brightness(1.06);}',
      '.bw-toggle[aria-checked="true"]{background:var(--wbg-ramp-90,linear-gradient(90deg,#2f5ce0 0%,#6b4bdd 40%,#b82585 100%));}',
      '.bw-toggle:focus-visible{outline:2px solid #6ea8ff;outline-offset:3px;}',
      '.bw-toggle-thumb{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,0.25);transition:transform .18s ease,background .18s ease;}',
      '.bw-toggle[aria-checked="true"] .bw-toggle-thumb{transform:translateX(20px);}',
      // 壁纸常驻可见：外壳底色透明，DSH 各层表面改成半透明。
      // 以前靠 #root{opacity} 让壁纸透出来，关掉开关（opacity:1）时整窗被实色盖住 → 全黑。
      'html,body{background:transparent!important;}',
      // Windows 桌面端的标题栏（DSH 0.3 起）：主面板 centerCol 的左上角是 16px 圆角，
      // 圆角外面露出来的是 frame 自己的底色（--dsw-specific-sidebar-fill）。主题里 frame 只有一层底色，
      // 标题栏（frame + ::before）和侧栏（frame + sidebarCol）各有两层；壁纸透出后，圆角处就会
      // 比周围亮一截，看着像一条漏光的缝。这里在标题栏以下给 frame 再垫一层同色，补成和标题栏一样深。
      // 各列本身有底色盖在 frame 上，所以只有这个圆角会用到这层；标题栏高度以上的部分留空，不叠加。
      'html[data-windows-titlebar] div:has(> [data-shell-bottom]){background-image:linear-gradient(to bottom,transparent 0,transparent var(--dsh-windows-titlebar-height,0px),var(--bw-s-side,rgba(8,11,17,0.5)) var(--dsh-windows-titlebar-height,0px));}',
    ]

    // ---------- 透光率参数（面板里点「透光」出滑条；也可以直接改这几个数） ----------
    //   veil      : 遮罩浓度。0 = 完全不压暗，越大壁纸越暗（默认 0.14）
    //   dark      : 深色主题「常态」面板不透明度，越小壁纸越透（默认 0.52）
    //   darkFade  : 深色主题「变淡」档面板不透明度（默认 0.33）
    //   light / lightFade : 浅色主题的对应值
    const TUNE_DEFAULT = { veil: 0.14, dark: 0.52, darkFade: 0.33, light: 0.66, lightFade: 0.44 }
    const KEY_TUNE = 'bing-wallpaper-tune'
    function clamp01(v, dflt) {
      const n = Number(v)
      return isFinite(n) ? Math.min(1, Math.max(0, n)) : dflt
    }
    function readTune() {
      let raw = {}
      try { raw = JSON.parse(localStorage.getItem(KEY_TUNE) || '{}') || {} } catch {}
      const t = {
        veil: clamp01(raw.veil, TUNE_DEFAULT.veil),
        dark: clamp01(raw.dark, TUNE_DEFAULT.dark),
        darkFade: clamp01(raw.darkFade, TUNE_DEFAULT.darkFade),
        light: clamp01(raw.light, TUNE_DEFAULT.light),
        lightFade: clamp01(raw.lightFade, TUNE_DEFAULT.lightFade),
      }
      // 兼容旧值：以前存的是「变淡倍数」fade
      if (raw.fade != null && raw.darkFade == null) {
        t.darkFade = clamp01(t.dark * Number(raw.fade), TUNE_DEFAULT.darkFade)
        t.lightFade = clamp01(t.light * Number(raw.fade), TUNE_DEFAULT.lightFade)
      }
      // 「变淡」档不能比常态更闷
      t.darkFade = Math.min(t.darkFade, t.dark)
      t.lightFade = Math.min(t.lightFade, t.light)
      return t
    }
    function writeTune(patch) {
      const next = Object.assign(readTune(), patch)
      try { localStorage.setItem(KEY_TUNE, JSON.stringify(next)) } catch {}
      ensureStyle()
      notifyTune()
      return readTune()
    }
    function resetTune() {
      try { localStorage.removeItem(KEY_TUNE) } catch {}
      ensureStyle()
      notifyTune()
      return readTune()
    }
    // 输入框上的浮层和「设置 → 壁纸」是同一个参数的两种入口：改一处要通知另一处重绘
    let tuneSubs = []
    function subscribeTune(fn) {
      tuneSubs.push(fn)
      return function () { tuneSubs = tuneSubs.filter((f) => f !== fn) }
    }
    function notifyTune() {
      tuneSubs.slice().forEach((fn) => { try { fn() } catch {} })
    }
    function a2(v) {
      return Math.min(1, Math.max(0, v)).toFixed(2)
    }
    function surfaceCSS(t) {
      // 面板分四层，各自在基准值上下浮动一点，避免整屏一个灰度
      const d = t.dark
      const l = t.light
      const df = t.darkFade
      const lf = t.lightFade
      const vf = t.veil * 0.35
      return [
        'body{--bw-veil:' + a2(t.veil) + '!important;'
          + '--bw-s-base:rgba(255,255,255,' + a2(l) + ')!important;'
          + '--bw-s-1:rgba(255,255,255,' + a2(l - 0.02) + ')!important;'
          + '--bw-s-2:rgba(255,255,255,' + a2(l + 0.06) + ')!important;'
          + '--bw-s-side:rgba(255,255,255,' + a2(l - 0.02) + ')!important;'
          + '--dsw-alias-bg-base:var(--bw-s-base)!important;--dsw-alias-bg-layer-1:var(--bw-s-1)!important;'
          + '--dsw-alias-bg-layer-2:var(--bw-s-2)!important;--dsw-specific-sidebar-fill:var(--bw-s-side)!important;}',
        'body[data-ds-dark-theme]{'
          + '--bw-s-base:rgba(9,12,18,' + a2(d) + ')!important;'
          + '--bw-s-1:rgba(16,20,28,' + a2(d - 0.02) + ')!important;'
          + '--bw-s-2:rgba(22,27,36,' + a2(d + 0.05) + ')!important;'
          + '--bw-s-side:rgba(8,11,17,' + a2(d - 0.02) + ')!important;}',
        'html.bw-ui-fade body{--bw-veil:' + a2(vf) + '!important;'
          + '--bw-s-base:rgba(255,255,255,' + a2(lf) + ')!important;'
          + '--bw-s-1:rgba(255,255,255,' + a2(lf - 0.02) + ')!important;'
          + '--bw-s-2:rgba(255,255,255,' + a2(lf + 0.06) + ')!important;'
          + '--bw-s-side:rgba(255,255,255,' + a2(lf - 0.02) + ')!important;}',
        'html.bw-ui-fade body[data-ds-dark-theme]{'
          + '--bw-s-base:rgba(9,12,18,' + a2(df) + ')!important;'
          + '--bw-s-1:rgba(16,20,28,' + a2(df - 0.02) + ')!important;'
          + '--bw-s-2:rgba(22,27,36,' + a2(df + 0.05) + ')!important;'
          + '--bw-s-side:rgba(8,11,17,' + a2(df - 0.02) + ')!important;}',
      ]
    }
    const CSS_TAIL = [
      // 弹窗/菜单保持实底，避免半透明后字压在壁纸上
      'body [role="dialog"],body [role="alertdialog"],body [role="menu"]{--dsw-alias-bg-base:var(--dsw-static-neutral-bluish-00,rgba(255,255,255,.94))!important;}',
      'body[data-ds-dark-theme] [role="dialog"],body[data-ds-dark-theme] [role="alertdialog"],body[data-ds-dark-theme] [role="menu"]{--dsw-alias-bg-base:var(--dsw-static-neutral-bluish-950,rgba(12,15,22,.94))!important;}',
    ]
    function buildCSS(t) {
      return CSS_HEAD.concat(surfaceCSS(t), CSS_TAIL).join('\n')
    }

    function ensureStyle() {
      const css = buildCSS(readTune())
      const old = document.getElementById('bing-wallpaper-style')
      if (old) { old.textContent = css; return }
      const s = document.createElement('style')
      s.id = 'bing-wallpaper-style'
      s.textContent = css
      document.head.appendChild(s)
    }

    // 控制台也能调（面板滑条是同一套参数）：
    //   bwTune({ dark: 0.4 }) / bwTune({ veil: 0.05 }) / bwTune() / bwTune({ reset: 1 })
    window.bwTune = function (patch) {
      if (patch && patch.reset) { const out = resetTune(); console.log('[bing-wallpaper] 透光参数', out); return out }
      if (patch) { const out = writeTune(patch); console.log('[bing-wallpaper] 透光参数', out); return out }
      ensureStyle()
      const out = readTune()
      console.log('[bing-wallpaper] 当前透光参数', out)
      return out
    }

    // ---------- 背景层：插到 body 最前面，z-index:-1 落在一切 UI 之下（不依赖 #root 结构） ----------
    let bgEl = null
    let scrimEl = null
    function mountBackground() {
      if (!document.body) {
        document.addEventListener('DOMContentLoaded', mountBackground, { once: true })
        return
      }
      const bgs = document.querySelectorAll('#bing-wallpaper-bg')
      if (bgs.length) {
        bgEl = bgs[0]
        for (let i = 1; i < bgs.length; i++) bgs[i].remove()
      } else {
        bgEl = document.createElement('div')
        bgEl.id = 'bing-wallpaper-bg'
        // 不依赖 #root 是 body 的直接子节点（DSH 改版后可能嵌套），插到 body 最前面即可
        document.body.insertBefore(bgEl, document.body.firstChild)
      }
      const scrims = document.querySelectorAll('#bing-wallpaper-scrim')
      if (scrims.length) {
        scrimEl = scrims[0]
        for (let i = 1; i < scrims.length; i++) scrims[i].remove()
      } else {
        scrimEl = document.createElement('div')
        scrimEl.id = 'bing-wallpaper-scrim'
      }
      // 遮罩排在背景层后面，保证盖在背景上
      if (bgEl.parentNode !== document.body) document.body.insertBefore(bgEl, document.body.firstChild)
      document.body.insertBefore(scrimEl, bgEl.nextSibling)
      // 建好两层图（旧图垫底、新图淡入共用这两层），并把渐变时长写进 CSS
      ensureLayers()
      applyAnimCss()
      // 刷新页面后先用上一次那张顶上（本地有缓存，基本立刻出来），
      // 否则刚打开的前几秒没有壁纸，点「只看图」会撞到「还没加载好」。
      const last = readLastBg()
      if (last && last.u && bgLayers.length) {
        const el = bgLayers[0]
        el.style.backgroundImage = 'url("' + last.u + '")'
        bgActive = 0
        lastBgUrl = last.u
        lastBgPortrait = last.w && last.h ? last.w < last.h : null
        bgNatW = last.w || 0
        bgNatH = last.h || 0
        // 恢复出来的这张也按自己的比例先算好尺寸再显示，避免拿错比例闪一下
        setLayerSize(el, { url: last.u, w: bgNatW, h: bgNatH, zoom: readZoom(last.u) })
        el.classList.add('bw-on')
        paintEdge(last.u)
      }
    }
    let lastBgUrl = ''
    let lastBgPortrait = null
    let bgNatW = 0
    let bgNatH = 0
    const KEY_LAST_BG = 'bing-wallpaper-last-bg'
    const KEY_FISH = 'bing-wallpaper-fish'

    // ---------- 切换动画 + 预缓存参数 ----------
    //   fadeMs ：两张壁纸交叉淡化用多久，0 = 直接切换
    //   preload：切到某个源后，后台提前把后面几张图下载到本地缓存（0 = 不预缓存）
    //   edge   ：实验性边缘填充 —— 缩放后两侧空白用同一张图的模糊版本补色，默认开
    const KEY_ANIM = 'bing-wallpaper-anim-v2'
    // 350ms 是「点一下按钮就能换完」的速度：再慢就开始像卡住。
    const ANIM_DEFAULT = { fadeMs: 350, preload: 3, edge: true }
    function clampInt(v, min, max, dflt) {
      const n = Math.round(Number(v))
      if (!isFinite(n)) return dflt
      return Math.min(max, Math.max(min, n))
    }
    function readAnim() {
      let raw = {}
      try { raw = JSON.parse(localStorage.getItem(KEY_ANIM) || '{}') || {} } catch {}
      return {
        fadeMs: clampInt(raw.fadeMs, 0, 3000, ANIM_DEFAULT.fadeMs),
        preload: clampInt(raw.preload, 0, 8, ANIM_DEFAULT.preload),
        edge: !(raw.edge === 0 || raw.edge === false),
      }
    }
    function writeAnim(patch) {
      const next = Object.assign(readAnim(), patch)
      try { localStorage.setItem(KEY_ANIM, JSON.stringify(next)) } catch {}
      applyAnimCss()
      notifyTune()
      return readAnim()
    }
    function resetAnim() {
      try { localStorage.removeItem(KEY_ANIM) } catch {}
      applyAnimCss()
      notifyTune()
      return readAnim()
    }
    function applyAnimCss() {
      if (!bgEl || !bgEl.style) return
      const a = readAnim()
      const ms = a.fadeMs + 'ms'
      if (typeof bgEl.style.setProperty === 'function') bgEl.style.setProperty('--bw-fade-ms', ms)
      // 同时把时长钉在两层图的内联样式上：万一页面里的旧样式表把 transition 写死了，
      // 内联的 transition-duration 仍然会覆盖它，滑条改完立刻生效。
      for (let i = 0; i < bgLayers.length; i++) {
        if (bgLayers[i] && bgLayers[i].style) bgLayers[i].style.transitionDuration = ms
      }
      applyEdge()
    }
    // 控制台：bwAnim({ fadeMs: 0 }) / bwAnim({ preload: 6 }) / bwAnim({ reset: 1 }) / bwAnim()
    window.bwAnim = function (patch) {
      if (patch && patch.reset) { const out = resetAnim(); console.log('[bing-wallpaper] 动画参数', out); return out }
      if (patch) { const out = writeAnim(patch); console.log('[bing-wallpaper] 动画参数', out); return out }
      const out = readAnim()
      console.log('[bing-wallpaper] 当前动画参数', out)
      return out
    }
    function readLastBg() {
      try {
        const j = JSON.parse(localStorage.getItem(KEY_LAST_BG) || 'null')
        return j && j.u ? j : null
      } catch { return null }
    }

    // ---------- 自动切换壁纸：每隔 N 分钟自动换下一张 ----------
    //   minutes：0 = 关闭；面板里给 1/3/5/10/30/60 分钟几档，控制台可以填任意 0–1440
    const KEY_AUTO = 'bing-wallpaper-auto'
    const AUTO_CHOICES = [0, 1, 3, 5, 10, 30, 60]
    const AUTO_DEFAULT = { minutes: 0 }
    function autoHint(m) {
      if (!m) return '关闭，手动点 ‹ › 换'
      if (m >= 60) return '每 ' + Math.round(m / 60 * 10) / 10 + ' 小时自动换一张'
      return '每 ' + m + ' 分钟自动换一张'
    }
    function readAuto() {
      let raw = {}
      try { raw = JSON.parse(localStorage.getItem(KEY_AUTO) || '{}') || {} } catch {}
      return { minutes: clampInt(raw.minutes, 0, 1440, AUTO_DEFAULT.minutes) }
    }
    function writeAuto(patch) {
      const next = Object.assign(readAuto(), patch)
      try { localStorage.setItem(KEY_AUTO, JSON.stringify(next)) } catch {}
      notifyTune()
      return readAuto()
    }
    function resetAuto() {
      try { localStorage.removeItem(KEY_AUTO) } catch {}
      notifyTune()
      return readAuto()
    }
    // 控制台：bwAuto({ minutes: 5 }) / bwAuto({ reset: 1 }) / bwAuto()
    window.bwAuto = function (patch) {
      if (patch && patch.reset) { const out = resetAuto(); console.log('[bing-wallpaper] 自动切换', out); return out }
      if (patch) { const out = writeAuto(patch); console.log('[bing-wallpaper] 自动切换', out); return out }
      const out = readAuto()
      console.log('[bing-wallpaper] 当前自动切换', out)
      return out
    }
    // ---------- 背景双层：交叉渐变用 ----------
    //   bgLayers[0] / bgLayers[1] 轮换：新图先画到"背面"那层，下一帧再加 .bw-on 让它淡入，
    //   旧图同时去掉 .bw-on 淡出。时长由 CSS 变量 --bw-fade-ms 控制，0 就是硬切。
    let bgLayers = []
    let bgActive = 0
    let bgToken = 0
    let bgLoadToken = 0
    let edgeLayers = []
    let edgeActive = 0

    // 实验性边缘填充：两层 .bw-edge 用同一张图 cover + 模糊，垫在最下面给空白处补色。
    // 和主图一样交叉淡化 —— 直接换 background-image 没有过渡，切图时会突然一亮。
    function edgeHasImg(el) {
      const img = el && el.style && el.style.backgroundImage
      return !!img && img !== 'none'
    }
    function applyEdge() {
      if (!edgeLayers.length) return
      const on = readAnim().edge
      for (let i = 0; i < edgeLayers.length; i++) {
        const el = edgeLayers[i]
        if (!el) continue
        if (on && i === edgeActive && edgeHasImg(el)) el.classList.add('bw-on')
        else el.classList.remove('bw-on')
      }
    }
    function paintEdge(url) {
      if (!edgeLayers.length) return
      if (!url) {
        for (let i = 0; i < edgeLayers.length; i++) {
          edgeLayers[i].style.backgroundImage = 'none'
          edgeLayers[i].classList.remove('bw-on')
        }
        return
      }
      const next = edgeActive === 0 ? 1 : 0
      const el = edgeLayers[next]
      if (!el || !el.style) return
      el.style.backgroundImage = 'url("' + url + '")'
      // 先让这一层把新图画出来，下一帧再加透明度，才有东西可过渡
      if (typeof el.offsetWidth === 'number') void el.offsetWidth
      edgeActive = next
      const reveal = () => {
        for (let i = 0; i < edgeLayers.length; i++) {
          if (edgeLayers[i] !== el) edgeLayers[i].classList.remove('bw-on')
        }
        if (readAnim().edge) el.classList.add('bw-on')
      }
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(reveal))
      } else reveal()
    }
    function ensureEdge() {
      if (!bgEl) return
      if (edgeLayers.length && edgeLayers.every((n) => n && n.parentNode === bgEl)) return
      const kids = bgEl.children || []
      const found = []
      for (let i = 0; i < kids.length; i++) {
        if (kids[i] && /(^|\s)bw-edge(\s|$)/.test(String(kids[i].className || ''))) found.push(kids[i])
      }
      while (found.length < 2) {
        const d = document.createElement('div')
        d.className = 'bw-edge'
        bgEl.appendChild(d)
        found.push(d)
      }
      edgeLayers = found.slice(0, 2)
      for (let i = 0; i < edgeLayers.length; i++) {
        if (/(^|\s)bw-on(\s|$)/.test(String(edgeLayers[i].className || ''))) edgeActive = i
      }
    }
    function ensureLayers() {
      if (!bgEl) return
      ensureEdge()
      const kids = bgEl.children || []
      const found = []
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i]
        if (k && /(^|\s)bw-layer(\s|$)/.test(String(k.className || ''))) found.push(k)
      }
      while (found.length < 2) {
        const d = document.createElement('div')
        d.className = 'bw-layer'
        bgEl.appendChild(d)
        found.push(d)
      }
      bgLayers = found.slice(0, 2)
      // 刷新页面 / 热重载后接着用上一次可见的那层，避免闪一下
      const isOn = (n) => /(^|\s)bw-on(\s|$)/.test(String(n.className || ''))
      let sawOn = false
      for (let i = 0; i < bgLayers.length; i++) {
        if (isOn(bgLayers[i])) { bgActive = i; sawOn = true }
      }
      if (!sawOn) {
        for (let i = 0; i < bgLayers.length; i++) {
          const img = bgLayers[i].style && bgLayers[i].style.backgroundImage
          if (img && img !== 'none') bgActive = i
        }
      }
    }
    // 每层各记各的图/尺寸：切图只给新图层重算 background-size，
    // 旧图层保持它自己的像素尺寸，横图换竖图时不会在渐变那几十帧里被拉扯变形。
    const layerInfo = new WeakMap()
    function sizeFor(info) {
      if (!info || !(info.w > 0) || !(info.h > 0)) return 'cover'
      const vw = window.innerWidth || 1
      const vh = window.innerHeight || 1
      // 基准和以前一样：横图 cover 铺满、竖图 contain 完整显示；缩放系数再乘上去
      const fit = info.w < info.h ? Math.min(vw / info.w, vh / info.h) : Math.max(vw / info.w, vh / info.h)
      const s = fit * (info.zoom || 1)
      return Math.max(1, Math.ceil(info.w * s)) + 'px ' + Math.max(1, Math.ceil(info.h * s)) + 'px'
    }
    function setLayerSize(el, info) {
      if (!el || !el.style) return
      layerInfo.set(el, info)
      el.style.backgroundSize = sizeFor(info)
    }
    function swapTo(url, w, h) {
      if (!bgEl) return
      if (!bgLayers.length) { bgEl.style.backgroundImage = 'url("' + url + '")'; paintEdge(url); return }
      const token = ++bgToken
      const next = bgActive === 0 ? 1 : 0
      bgActive = next // 先认领，连续快速切换时两层轮流用，不会撞到同一层
      const nextEl = bgLayers[next]
      const prevEl = bgLayers[next === 0 ? 1 : 0]
      // 这层可能正在淡入/淡出（快速连点时上一轮还没收尾）：先把它瞬间归零。
      // 否则下面 add('bw-on') 是从 0.9x 往 1 拉，看起来就是「啪」地换了、完全没有渐变。
      // 旧图那层则瞬间钉回不透明，给新图垫底，稳定交叉淡化。
      const snapTo = (el, on) => {
        if (!el || !el.style || !el.classList) return
        const keep = el.style.transitionDuration
        el.style.transitionDuration = '0ms'
        el.classList.remove('bw-on')
        if (typeof el.offsetWidth === 'number') void el.offsetWidth
        if (on) {
          el.classList.add('bw-on')
          if (typeof el.offsetWidth === 'number') void el.offsetWidth
        }
        el.style.transitionDuration = keep
      }
      if (prevEl) snapTo(prevEl, true)
      snapTo(nextEl, false)
      // 竖图是 contain（两侧/上下留出模糊边），盖不满整屏：这种时候旧图不能在后面一直垫着，
      // 否则切过去以后两侧还一直显示上一张横图，等淡完才突然换成模糊边，看起来就像没切成功。
      const contained = !!(w > 0 && h > 0 && w < h)
      nextEl.style.backgroundImage = 'url("' + url + '")'
      setLayerSize(nextEl, { url, w: w || bgNatW, h: h || bgNatH, zoom: readZoom(url) })
      nextEl.style.zIndex = '2'
      if (prevEl) prevEl.style.zIndex = '1'
      paintEdge(url)
      // 让浏览器先按新图把这一层画出来，再改透明度，渐变才有东西可以过渡
      if (typeof nextEl.offsetWidth === 'number') void nextEl.offsetWidth
      const fadeMs = readAnim().fadeMs
      const reveal = () => {
        if (token !== bgToken) return // 已经有更新的图在路上，交给它收尾
        // 时长直接写内联，页面里就算有旧样式表把 transition 钉成固定值也不影响
        for (let i = 0; i < bgLayers.length; i++) {
          if (bgLayers[i] && bgLayers[i].style) bgLayers[i].style.transitionDuration = fadeMs + 'ms'
        }
        nextEl.classList.add('bw-on') // 新图在上面淡入
        if (prevEl) {
          if (contained) {
            // 竖图：旧图和新图一起淡，fadeMs 内整屏就切换完，两侧不会残留旧横图
            prevEl.classList.remove('bw-on')
          } else {
            // 横图铺满整屏：旧图先保持不透明垫底，淡完再撤，中间不会发黑
            setTimeout(() => {
              if (token === bgToken) prevEl.classList.remove('bw-on')
            }, fadeMs + 80)
          }
        }
      }
      if (typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(reveal))
      } else reveal()
    }
    function applyBackground(url, w, h) {
      if (!bgEl) return
      if (!url) {
        for (let i = 0; i < bgLayers.length; i++) {
          bgLayers[i].style.backgroundImage = 'none'
          bgLayers[i].classList.remove('bw-on')
        }
        bgEl.style.backgroundImage = 'none'
        lastBgUrl = ''
        paintEdge('')
        return
      }
      if (url === lastBgUrl) {
        if (lastBgPortrait === null) lastBgPortrait = !!(w && h && w < h)
        zoomValue = readZoom(url)
        applyZoom()
        return
      }
      // 先预加载：离线且本地没有缓存时保留上一张，不要把背景清空成黑的
      const im = new Image()
      const myLoad = ++bgLoadToken
      im.onload = () => {
        if (myLoad !== bgLoadToken) return // 连续翻页时更早的请求晚到，别把新图顶掉
        // 用图片真实比例判断横竖，不依赖源站元数据（有的源会给 0 或漏填）
        const pw = im.naturalWidth || w || 0
        const ph = im.naturalHeight || h || 0
        lastBgPortrait = pw > 0 && ph > 0 && pw < ph
        bgNatW = pw
        bgNatH = ph
        lastBgUrl = url
        zoomValue = readZoom(url)
        swapTo(url, pw, ph)
        applyZoom()
        try { localStorage.setItem(KEY_LAST_BG, JSON.stringify({ u: url, w: pw, h: ph })) } catch {}
      }
      im.onerror = () => {}
      im.src = url
    }
    // 尺寸不再共用同一个 --bw-size：见上面的 sizeFor / setLayerSize

    // ---------- 手动缩放：点「缩放」后用滚轮调，点「固定」存到当前图 ----------
    let zoomMode = false
    let zoomValue = 1
    const KEY_ZOOM = 'bing-wallpaper-zoom'
    function readZoomMap() {
      try {
        const j = JSON.parse(localStorage.getItem(KEY_ZOOM) || '{}')
        return j && typeof j === 'object' && !Array.isArray(j) ? j : {}
      } catch { return {} }
    }
    function readZoom(url) {
      if (!url) return 1
      const v = readZoomMap()[url]
      return typeof v === 'number' && isFinite(v) && v >= 0.4 && v <= 3 ? v : 1
    }
    function saveZoom(url, v) {
      if (!url) return
      try {
        const m = readZoomMap()
        m[url] = Math.round(v * 1000) / 1000
        const keys = Object.keys(m)
        if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete m[k]
        localStorage.setItem(KEY_ZOOM, JSON.stringify(m))
      } catch {}
    }
    function applyZoom() {
      if (!bgEl || !bgLayers.length) return
      // 只改「当前这张图」所在的图层；下面垫着淡出的旧图保持原尺寸，不会跟着一起缩放变形
      for (let i = 0; i < bgLayers.length; i++) {
        const el = bgLayers[i]
        const info = layerInfo.get(el)
        if (!info || info.url !== lastBgUrl) continue
        info.zoom = zoomValue
        el.style.backgroundSize = sizeFor(info)
      }
    }
    let zoomHintEl = null
    function setZoomHint(on) {
      if (!document.body) return
      if (!zoomHintEl) {
        document.querySelectorAll('#bw-zoom-hint').forEach((el) => el.remove())
        zoomHintEl = document.createElement('div')
        zoomHintEl.id = 'bw-zoom-hint'
        zoomHintEl.textContent = '滚轮缩放 · 点「固定」保存'
        document.body.appendChild(zoomHintEl)
      }
      zoomHintEl.style.display = on ? 'block' : 'none'
    }
    window.addEventListener('wheel', (e) => {
      if (!zoomMode) return
      e.preventDefault()
      zoomValue = Math.min(3, Math.max(0.4, zoomValue * (e.deltaY > 0 ? 0.94 : 1.064)))
      applyZoom()
      saveZoom(lastBgUrl, zoomValue)
    }, { passive: false })
    window.addEventListener('resize', () => { if (bgNatW && bgNatH) applyZoom() })

    // ---------- 只看图模式：隐藏 DSH 界面，只留壁纸 ----------
    let fishBtn = null
    // 控制条挂载时登记：只看图模式下按键盘 ← / → 就调它（和点 ‹ › 走同一个 go()）
    let fishStep = null
    function ensureFishBtn() {
      if (fishBtn || !document.body) return
      document.querySelectorAll('#bw-fish-restore').forEach((el) => el.remove())
      fishBtn = document.createElement('button')
      fishBtn.id = 'bw-fish-restore'
      fishBtn.type = 'button'
      fishBtn.textContent = '显示界面'
      fishBtn.title = '恢复 DSH 界面（Esc）'
      fishBtn.addEventListener('click', exitFish)
      document.body.appendChild(fishBtn)
      fishBtn.style.display = 'none'
    }
    function enterFish() {
      if (!document.body) return
      // 壁纸还没加载好时不要切黑屏。图片现在画在两层 .bw-layer 里，
      // 不能再看 bgEl 自己的 backgroundImage（那一直是空的），否则永远判定「没加载好」。
      const layerOn = bgLayers.some((el) => /(^|\s)bw-on(\s|$)/.test(String((el && el.className) || '')))
      const hasImg = layerOn || (bgEl && bgEl.style.backgroundImage && bgEl.style.backgroundImage !== 'none')
      if (!hasImg) {
        try { window.alert('壁纸还没加载好，稍等一下再点「只看图」') } catch {}
        return
      }
      ensureFishBtn()
      document.documentElement.classList.add('bw-fish')
      if (fishBtn) fishBtn.style.display = 'inline-block'
      try { localStorage.setItem(KEY_FISH, '1') } catch {}
    }
    function exitFish() {
      document.documentElement.classList.remove('bw-fish')
      if (fishBtn) fishBtn.style.display = 'none'
      try { localStorage.removeItem(KEY_FISH) } catch {}
    }
    function initFish() {
      if (!document.body) {
        document.addEventListener('DOMContentLoaded', initFish, { once: true })
        return
      }
      ensureFishBtn()
      try {
        if (localStorage.getItem(KEY_FISH) === '1') enterFish()
      } catch {}
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.documentElement.classList.contains('bw-fish')) exitFish()
    })
    // 只看图模式下用键盘方向键 ← / → 翻上一张 / 下一张：
    // 走的是和点 ‹ › 完全相同的 go() → applyBackground() → swapTo()，所以淡入/交叉渐变和外面一模一样。
    // 用捕获阶段：这时焦点多半还留在被隐藏的输入框里，别让方向键去挪那个光标，也别让页面滚动。
    window.addEventListener('keydown', (e) => {
      if (!e || !document.documentElement.classList.contains('bw-fish')) return
      const k = e.key
      const isLeft = k === 'ArrowLeft' || k === 'Left'
      const isRight = k === 'ArrowRight' || k === 'Right'
      if (!isLeft && !isRight) return
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
      if (typeof e.preventDefault === 'function') e.preventDefault()
      if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation()
      if (typeof fishStep === 'function') fishStep(isLeft ? -1 : 1)
    }, true)

    // ---------- 界面变淡：对话标题旁的小胶囊开关（conversation.header.leading） ----------
    const KEY_FADE = 'bing-wallpaper-ui-fade-value'
    const KEY_FADE_ON = 'bing-wallpaper-ui-fade-on'
    // 开关切换时整屏亮度渐变的时长：和开关拇指滑到另一边的 0.18s 对齐——
    // 按住的那一下就开跑，拇指到位时整屏也刚好淡完，不会按完了还拖一段。
    const UI_FADE_MS = 180
    let uiFadeAnimTimer = 0
    let fadeOn = true
    function clampFade(v) {
      const n = Number(v)
      return isFinite(n) ? Math.min(1, Math.max(0.3, n)) : 0.78
    }
    function readFade() {
      try { return clampFade(localStorage.getItem(KEY_FADE) || 0.78) } catch { return 0.78 }
    }
    function readFadeOn() {
      try { return localStorage.getItem(KEY_FADE_ON) !== '0' } catch { return true }
    }
    function applyFadeState(on, v, animate) {
      const val = clampFade(v)
      fadeOn = !!on
      const root = document.documentElement
      // 「淡」= 表面更透（壁纸更清楚），不再动 #root 的 opacity：
      // 关闭时表面仍是半透明，壁纸不会消失成黑屏。
      if (animate) {
        // 先挂过渡并强制算一次样式，再切 bw-ui-fade —— 同一帧里新加的 transition 不一定参与这次过渡
        root.classList.add('bw-ui-anim')
        try {
          if (document.body) void window.getComputedStyle(document.body).getPropertyValue('--bw-s-base')
        } catch {}
        if (uiFadeAnimTimer) clearTimeout(uiFadeAnimTimer)
        uiFadeAnimTimer = setTimeout(function () {
          uiFadeAnimTimer = 0
          try { root.classList.remove('bw-ui-anim') } catch {}
        }, UI_FADE_MS + 80)
      }
      root.classList.toggle('bw-ui-fade', fadeOn)
      try { localStorage.setItem(KEY_FADE, String(val)) } catch {}
      try { localStorage.setItem(KEY_FADE_ON, fadeOn ? '1' : '0') } catch {}
    }
    // 标题区开关：和对话标题同排，DSH 原生胶囊样式
    function FadeSwitch() {
      const [on, setOn] = React.useState(() => readFadeOn())
      React.useEffect(() => { applyFadeState(on, readFade()) }, [on])
      // 按下就切：不等 click（click 要等松开），整屏渐变和拇指滑动同一刻开始
      const toggle = () => {
        const next = !on
        setOn(next)
        applyFadeState(next, readFade(), true)
      }
      return h('button', {
        type: 'button',
        className: 'bw-toggle',
        role: 'switch',
        'aria-checked': String(on),
        'aria-label': '界面变淡',
        title: on ? '界面更淡（壁纸更清楚），点一下恢复常态' : '点一下让界面更淡、壁纸更清楚',
        onPointerDown: (e) => { if (!e || e.button) return; toggle() },
        onKeyDown: (e) => {
          if (!e) return
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggle() }
        },
      }, h('span', { className: 'bw-toggle-thumb' }))
    }
    // 兜底：标题区 slot 不可用时，退回右侧固定小开关
    function mountFadeFallback() {
      if (!document.body) return
      if (document.getElementById('bw-ui-fade')) return
      const box = document.createElement('button')
      box.id = 'bw-ui-fade'
      box.type = 'button'
      box.className = 'bw-toggle'
      box.setAttribute('role', 'switch')
      box.setAttribute('aria-label', '界面变淡')
      const thumb = document.createElement('span')
      thumb.className = 'bw-toggle-thumb'
      box.appendChild(thumb)
      function paint() {
        fadeOn = readFadeOn()
        box.setAttribute('aria-checked', String(fadeOn))
        box.title = fadeOn ? '界面更淡（壁纸更清楚），点一下恢复常态' : '点一下让界面更淡、壁纸更清楚'
      }
      box.addEventListener('pointerdown', (e) => {
        if (e && e.button) return
        fadeOn = !fadeOn
        applyFadeState(fadeOn, readFade(), true)
        paint()
      })
      document.body.appendChild(box)
      applyFadeState(readFadeOn(), readFade())
      paint()
    }

    // ---------- 工具 ----------
    const FALLBACK_SOURCES = [
      { id: 'bing-recent', label: 'Bing · 最近' },
      { id: 'bing-history', label: 'Bing · 历史' },
      { id: 'safebooru-wide', label: 'Safebooru · 横版' },
      { id: 'geo-cng', label: '中国国家地理' },
      { id: 'geo-natgeo', label: '国家地理' },
      { id: 'tag-p5r', label: 'pixiv · P5R' },
      { id: 'tag-re0', label: 'pixiv · Re:Zero' },
      { id: 'tag-oregairu', label: 'pixiv · 春物' },
      { id: 'tag-ngnl', label: 'pixiv · No Game No Life' },
      { id: 'pixiv-rem', label: 'pixiv · 蕾姆' },
      { id: 'pixiv-ram', label: 'pixiv · 拉姆' },
      { id: 'pixiv-emilia', label: 'pixiv · 爱蜜莉雅' },
      { id: 'pixiv-rank-day', label: 'pixiv · 每日最佳' },
      { id: 'pixiv-rank-week', label: 'pixiv · 每周最佳' },
      { id: 'pixiv-cwu', label: 'pixiv · 鸣潮' },
      { id: 'pixiv-starrail', label: 'pixiv · 崩铁' },
      { id: 'pixiv-naruto', label: 'pixiv · 火影' },
    ]
    function readIdx() {
      try { return parseInt(localStorage.getItem('bing-wallpaper-idx') || '0', 10) || 0 } catch { return 0 }
    }
    function writeIdx(i) {
      try { localStorage.setItem('bing-wallpaper-idx', String(i)) } catch {}
    }
    function readSrc() {
      try { return localStorage.getItem('bing-wallpaper-src') || 'bing-recent' } catch { return 'bing-recent' }
    }
    function writeSrc(s) {
      try { localStorage.setItem('bing-wallpaper-src', s) } catch {}
    }
    // 切源“秒跳”：每个源的候选列表在本地留一份快照（图片走 /bing-wallpaper/img，服务端有磁盘缓存），
    // 切源时先立刻渲染快照、再到后台刷新；刷新失败也不清空，没网也能换来换去。
    const META_CACHE_PREFIX = 'bing-wallpaper-meta:'
    const META_CACHE_TTL = 7 * 24 * 3600 * 1000
    const META_CACHE_MAX = 40
    function readMetaCache(id) {
      try {
        const j = JSON.parse(localStorage.getItem(META_CACHE_PREFIX + id) || 'null')
        if (!j || !Array.isArray(j.items) || !j.items.length) return null
        if (Date.now() - (j.ts || 0) > META_CACHE_TTL) return null
        return j.items.slice(0, META_CACHE_MAX)
      } catch { return null }
    }
    function writeMetaCache(id, items) {
      try {
        if (!id || !Array.isArray(items) || !items.length) return
        localStorage.setItem(META_CACHE_PREFIX + id, JSON.stringify({ ts: Date.now(), items: items.slice(0, META_CACHE_MAX) }))
      } catch {}
    }
    // 用户手动"删除"掉的源 id（客户端隐藏，持久化到 localStorage；可一键恢复）
    function readHidden() {
      try { const v = JSON.parse(localStorage.getItem('bing-wallpaper-hidden') || '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
    }
    function writeHidden(arr) {
      try { localStorage.setItem('bing-wallpaper-hidden', JSON.stringify(arr)) } catch {}
    }

    // ---------- 预缓存：提前把后面几张图存进本地磁盘，切下一张时几乎不用等外网 ----------
    //   本插件自己的图（/bing-wallpaper/img?u=…）交给服务端 /bing-wallpaper/warm 抓取并写盘，
    //   真正显示时 /img 直接读盘命中；别家外链图（Bing 直连之类）只能靠浏览器缓存，就用 new Image() 热一下。
    const WARM_CONCURRENCY = 2
    const WARM_DONE_MAX = 600
    let warmQueue = []
    let warmBusy = 0
    const warmDone = new Set()
    function enqueueWarm(u) {
      if (!u || warmDone.has(u)) return
      warmDone.add(u)
      // 记过的 url 别无限涨，超出上限就把最早的丢掉（丢掉只是可能重复下载一次，不影响正确性）
      while (warmDone.size > WARM_DONE_MAX) {
        const first = warmDone.values().next().value
        warmDone.delete(first)
      }
      warmQueue.push(u)
      pumpWarm()
    }
    function pumpWarm() {
      while (warmBusy < WARM_CONCURRENCY && warmQueue.length) {
        const u = warmQueue.shift()
        warmBusy++
        const done = () => { warmBusy--; pumpWarm() }
        let p
        if (u.indexOf('/bing-wallpaper/img') === 0) {
          p = fetch('/bing-wallpaper/warm' + u.slice('/bing-wallpaper/img'.length), { credentials: 'same-origin' })
            .then((r) => r.json())
            .catch(() => null)
        } else {
          p = new Promise((resolve) => {
            const im = new Image()
            im.onload = () => resolve(true)
            im.onerror = () => resolve(false)
            im.src = u
          })
        }
        Promise.resolve(p).then(done, done)
      }
    }
    // 当前看完第 idx 张后，把后面 count 张 + 前一张排进预热队列
    function scheduleWarm(list, idx, count) {
      if (!list || !list.length || !count) return
      const n = list.length
      const at = Math.min(Math.max(0, idx), n - 1)
      for (let k = 1; k <= count; k++) {
        const it = list[(at + k) % n]
        if (it && it.url) enqueueWarm(it.url)
      }
      if (count > 1 && n > 1) {
        const prev = list[(at - 1 + n) % n]
        if (prev && prev.url) enqueueWarm(prev.url)
      }
    }

    // ---------- 组件：透光滑条面板 ----------
    function SliderRow(props) {
      return h('div', { style: { marginBottom: '12px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '4px' } },
          h('span', null, props.label),
          h('span', { style: { color: '#9aa1ad', fontSize: '11px' } }, props.hint)),
        h('input', {
          type: 'range',
          min: props.min, max: props.max, step: props.step,
          value: props.value,
          onChange: (e) => props.onChange(Number(e.target.value)),
          style: { width: '100%', accentColor: '#6ea8ff', cursor: 'pointer', margin: 0 },
        })
      )
    }

    // 自动切换的「自定义」档：输入 1–1440 分钟，回车或点「应用」生效
    function AutoCustom(props) {
      const cur = props.value
      const [v, setV] = React.useState(String(cur || 5))
      React.useEffect(() => { setV(String(cur || 5)) }, [cur])
      const custom = cur > 0 && AUTO_CHOICES.indexOf(cur) === -1
      const apply = () => {
        const n = Math.round(Number(v))
        if (!Number.isFinite(n) || n <= 0) return
        props.onApply(clampInt(n, 1, 1440, 5))
      }
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' } },
        h('span', { style: { color: custom ? '#cfe1ff' : '#9aa1ad' } }, '自定义'),
        h('input', {
          type: 'number', min: 1, max: 1440, step: 1, value: v,
          onChange: (e) => setV(e.target.value),
          onKeyDown: (e) => { if (e.key === 'Enter') apply() },
          title: '1–1440 分钟，回车或点「应用」生效',
          style: {
            width: '62px', boxSizing: 'border-box', padding: '2px 6px',
            border: '1px solid ' + (custom ? '#6ea8ff' : 'rgba(255,255,255,0.16)'),
            background: custom ? 'rgba(110,168,255,0.12)' : 'transparent',
            color: '#e6e8ec', borderRadius: '6px', fontFamily: 'inherit', fontSize: '12px',
          },
        }),
        h('span', { style: { color: '#9aa1ad' } }, '分钟'),
        h('button', {
          type: 'button', onClick: apply,
          style: {
            border: '1px solid rgba(255,255,255,0.16)', background: 'transparent',
            color: '#c8ccd4', borderRadius: '999px', padding: '2px 10px', cursor: 'pointer',
            fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px',
          },
        }, '应用'),
        custom ? h('span', { style: { color: '#6ea8ff', fontSize: '11px' } }, '当前生效') : null)
    }

    // 输入框浮层和设置页共用：读参数，并跟随另一处的改动自动刷新
    function useTune() {
      const [t, setT] = React.useState(readTune)
      React.useEffect(() => subscribeTune(() => setT(readTune())), [])
      return t
    }
    function useAnim() {
      const [a, setA] = React.useState(readAnim)
      React.useEffect(() => subscribeTune(() => setA(readAnim())), [])
      return a
    }
    function useAuto() {
      const [z, setZ] = React.useState(readAuto)
      React.useEffect(() => subscribeTune(() => setZ(readAuto())), [])
      return z
    }

    function TuneSliders({ t, onChange, a, onAnim, z, onAuto }) {
      const seeThrough = (a) => Math.round((1 - a) * 100) + '%'
      const anim = a || readAnim()
      const setAnim = onAnim || writeAnim
      const au = z || readAuto()
      const setAuto = onAuto || writeAuto
      return h('div', null,
        h(SliderRow, {
          label: '常态', hint: '壁纸透出 ' + seeThrough(t.dark),
          value: t.dark, min: 0.12, max: 0.95, step: 0.01,
          onChange: (v) => onChange({ dark: v, light: Math.min(1, v + 0.14) }),
        }),
        h(SliderRow, {
          label: '变淡（开关打开）', hint: '壁纸透出 ' + seeThrough(t.darkFade),
          value: t.darkFade, min: 0.12, max: 0.95, step: 0.01,
          onChange: (v) => onChange({ darkFade: v, lightFade: Math.min(1, v + 0.11) }),
        }),
        h(SliderRow, {
          label: '遮罩', hint: '压暗 ' + Math.round(t.veil * 100) + '%',
          value: t.veil, min: 0, max: 0.6, step: 0.01,
          onChange: (v) => onChange({ veil: v }),
        }),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9aa1ad', marginTop: '2px' } },
          h('span', null, '往左 = 壁纸更清楚'),
          h('button', {
            type: 'button', onClick: () => onChange({ reset: true }),
            style: { border: 0, background: 'transparent', color: '#6ea8ff', cursor: 'pointer', padding: 0, fontFamily: 'inherit', fontSize: '12px' },
          }, '恢复默认')),

        h('div', { style: { borderTop: '1px solid rgba(255,255,255,0.1)', margin: '14px 0 12px' } }),
        h('div', { style: { fontSize: '13px', fontWeight: 600, marginBottom: '10px' } }, '切换动画'),
        h(SliderRow, {
          label: '渐变时长', hint: anim.fadeMs ? anim.fadeMs + ' ms' : '关闭（直接切换）',
          value: anim.fadeMs, min: 0, max: 3000, step: 50,
          onChange: (v) => setAnim({ fadeMs: v }),
        }),
        h(SliderRow, {
          label: '预缓存', hint: anim.preload ? '提前下载后面 ' + anim.preload + ' 张' : '不预缓存',
          value: anim.preload, min: 0, max: 8, step: 1,
          onChange: (v) => setAnim({ preload: v }),
        }),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginTop: '6px' } },
          h('span', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
            h('span', null, '边缘填充（实验）'),
            h('span', { style: { color: '#9aa1ad' } }, anim.edge ? '缩放后两侧用模糊边缘补色' : '两侧保持黑色')),
          h('div', { style: { display: 'flex', gap: '6px', flexShrink: 0 } },
            [1, 0].map((on) => {
              const active = anim.edge === !!on
              return h('button', {
                key: 'bw-edge-' + on,
                type: 'button',
                onClick: () => setAnim({ edge: !!on }),
                style: {
                  border: '1px solid ' + (active ? '#6ea8ff' : 'rgba(255,255,255,0.16)'),
                  background: active ? 'rgba(110,168,255,0.18)' : 'transparent',
                  color: active ? '#cfe1ff' : '#c8ccd4',
                  borderRadius: '999px', padding: '3px 12px', cursor: 'pointer',
                  fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px',
                  transition: 'background .32s ease, border-color .32s ease, color .32s ease',
                },
              }, on ? '开' : '关')
            })
          )
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#9aa1ad' } },
          h('span', null, '预缓存=空闲时先抓图存本地'),
          h('button', {
            type: 'button', onClick: () => setAnim({ reset: true }),
            style: { border: 0, background: 'transparent', color: '#6ea8ff', cursor: 'pointer', padding: 0, fontFamily: 'inherit', fontSize: '12px' },
          }, '动画默认')),

        h('div', { style: { borderTop: '1px solid rgba(255,255,255,0.1)', margin: '14px 0 12px' } }),
        h('div', { style: { fontSize: '13px', fontWeight: 600, marginBottom: '8px' } }, '自动切换'),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '6px' } },
          AUTO_CHOICES.map((m) => {
            const on = au.minutes === m
            return h('button', {
              key: 'bw-auto-' + m,
              type: 'button',
              onClick: () => setAuto({ minutes: m }),
              title: m ? (m >= 60 ? '每 1 小时换一张' : '每 ' + m + ' 分钟换一张') : '关闭定时切换',
              style: {
                border: '1px solid ' + (on ? '#6ea8ff' : 'rgba(255,255,255,0.16)'),
                background: on ? 'rgba(110,168,255,0.18)' : 'transparent',
                color: on ? '#cfe1ff' : '#c8ccd4',
                borderRadius: '999px', padding: '3px 9px', cursor: 'pointer',
                fontFamily: 'inherit', fontSize: '11px', lineHeight: '16px',
                transition: 'background .32s ease, border-color .32s ease, color .32s ease',
              },
            }, m ? (m >= 60 ? '1 小时' : m + ' 分') : '关闭')
          })
        ),
        h(AutoCustom, { value: au.minutes, onApply: (m) => setAuto({ minutes: m }) }),
        h('div', { style: { color: '#9aa1ad' } }, autoHint(au.minutes))
      )
    }

    function TunePanel({ t, onChange, a, onAnim, z, onAuto, onClose }) {
      return h('div', {
        style: {
          position: 'fixed', right: '18px', bottom: '84px', zIndex: 10002, width: '272px',
          background: 'rgba(16,20,30,0.97)', color: '#e8eaf0',
          border: '1px solid rgba(255,255,255,0.12)', borderRadius: '12px',
          padding: '14px 16px', boxShadow: '0 10px 34px rgba(0,0,0,0.5)',
          fontSize: '12px', lineHeight: '18px',
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' } },
          h('span', { style: { fontSize: '13px', fontWeight: 600 } }, '壁纸设置'),
          h('button', {
            type: 'button', onClick: onClose, title: '关闭',
            style: { border: 0, background: 'transparent', color: '#9aa1ad', cursor: 'pointer', fontSize: '15px', lineHeight: '15px', padding: 0 },
          }, '×')),
        h(TuneSliders, { t, onChange, a, onAnim, z, onAuto })
      )
    }

    // ---------- 组件：设置 →「壁纸（Bing）」页 ----------
    function SettingsPanel() {
      const tune = useTune()
      const anim = useAnim()
      const auto = useAuto()
      const onChange = (patch) => {
        if (patch && patch.reset) { resetTune(); return }
        writeTune(patch)
      }
      const onAnim = (patch) => {
        if (patch && patch.reset) { resetAnim(); return }
        writeAnim(patch)
      }
      const onAuto = (patch) => {
        if (patch && patch.reset) { resetAuto(); return }
        writeAuto(patch)
      }
      return h('div', { style: { padding: '2px 0 10px' } },
        h('div', { style: { fontSize: '13px', fontWeight: 600, marginBottom: '6px' } }, '壁纸透光率、切换动画与自动切换'),
        h('div', { style: { fontSize: '12px', lineHeight: '20px', color: '#9aa1ad', marginBottom: '14px' } },
          '数字越接近 1 面板越实、字越清楚；越接近 0 壁纸露出越多。「常态」对应标题区开关关闭，「变淡」对应开关打开，两档各调各的。下半部分管换壁纸时怎么换：渐变时长、预缓存，以及每隔多久自动换下一张。'),
        h(TuneSliders, { t: tune, onChange, a: anim, onAnim, z: auto, onAuto })
      )
    }

    // ---------- 组件：源切换 + 上/下一张 + 了解 + 信息卡 ----------
    function BingWallpaperControls() {
      const [sources, setSources] = React.useState(null)
      const [items, setItems] = React.useState(null)
      const [src, setSrc] = React.useState(readSrc)
      const [idx, setIdx] = React.useState(readIdx)
      const [open, setOpen] = React.useState(false)
      const [switching, setSwitching] = React.useState(false)
      const [hidden, setHidden] = React.useState(readHidden)
      const [zoom, setZoom] = React.useState(false)
      const [viewer, setViewer] = React.useState(null)
      const [tuneOpen, setTuneOpen] = React.useState(false)
      const tune = useTune()
      const anim = useAnim()
      const auto = useAuto()

      // 滑条改一次就写一次：立刻重算 CSS，不用刷新
      const onTune = (patch) => {
        if (patch && patch.reset) resetTune()
        else writeTune(patch)
      }
      const onAnim = (patch) => {
        if (patch && patch.reset) resetAnim()
        else writeAnim(patch)
        const next = readAnim()
        if (next.preload) scheduleWarm(items || [], idx, next.preload)
      }
      const onAuto = (patch) => {
        if (patch && patch.reset) resetAuto()
        else writeAuto(patch)
      }

      // 离线/没梯子时先把上次显示的那张恢复出来（服务端图片有磁盘缓存）
      React.useEffect(() => {
        const saved = readLastBg()
        if (saved && saved.u) applyBackground(saved.u, saved.w, saved.h)
      }, [])

      React.useEffect(() => {
        let alive = true
        fetch('/bing-wallpaper/sources')
          .then((r) => r.json())
          .then((d) => { if (alive && d && d.ok) setSources(d.sources || []) })
          .catch(() => {})
        return () => { alive = false }
      }, [])

      React.useEffect(() => {
        let alive = true
        const cached = readMetaCache(src)
        // 有快照就先秒切过去，网络请求只在后台补新鲜数据
        if (cached) {
          setItems(cached)
          setIdx(0)
          writeIdx(0)
          setSwitching(false)
        } else {
          setSwitching(true)
        }
        fetch('/bing-wallpaper/meta?src=' + encodeURIComponent(src))
          .then((r) => r.json())
          .then((d) => {
            if (!alive || !d || !d.ok) return
            setItems(d.items || [])
            setIdx(0)
            writeIdx(0)
            writeMetaCache(src, d.items || [])
            setSwitching(false)
          })
          .catch(() => { if (alive) setSwitching(false) })
        return () => { alive = false }
      }, [src])

      const list = items || []
      const cur = list.length ? list[Math.min(idx, list.length - 1)] : null

      React.useEffect(() => {
        if (cur) applyBackground(cur.url, cur.w, cur.h)
      }, [cur && cur.url])

      // 换源/翻页后空闲时预热后面几张（预缓存张数可在浮层或设置页里调，0 = 关）
      React.useEffect(() => {
        if (!list.length || !anim.preload) return
        const at = Math.min(idx, list.length - 1)
        // 让当前这张先开始加载，预缓存排在它后面
        const t = setTimeout(() => scheduleWarm(list, at, anim.preload), 400)
        return () => clearTimeout(t)
      }, [list, idx, anim.preload])

      React.useEffect(() => {
        zoomMode = zoom
        document.documentElement.classList.toggle('bw-zoom', zoom)
        setZoomHint(zoom)
        if (zoom) {
          zoomValue = readZoom(lastBgUrl)
          applyZoom()
        } else {
          saveZoom(lastBgUrl, zoomValue)
        }
        return () => {
          zoomMode = false
          document.documentElement.classList.remove('bw-zoom')
          setZoomHint(false)
        }
      }, [zoom])

      React.useEffect(() => {
        if (!viewer) return
        const onKey = (e) => { if (e.key === 'Escape') setViewer(null) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [viewer])

      React.useEffect(() => {
        if (!open) return
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open])

      React.useEffect(() => {
        if (!tuneOpen) return
        const onKey = (e) => { if (e.key === 'Escape') setTuneOpen(false) }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [tuneOpen])

      const go = (delta) => {
        if (!list.length) return
        const i = ((idx + delta) % list.length + list.length) % list.length
        setIdx(i)
        writeIdx(i)
      }
      const goRef = React.useRef(null)
      goRef.current = go
      // 只看图模式下键盘 ← / → 的落点：始终调用最新一次渲染里的 go()，和点 ‹ › 共用同一套换图与动画
      React.useEffect(() => {
        const step = (delta) => { if (goRef.current) goRef.current(delta) }
        fishStep = step
        return () => { if (fishStep === step) fishStep = null }
      }, [])

      // 从候选列表里删掉匹配项，并尽量停在当前位置（删的是当前这张就自然落到下一张）
      const dropFromList = (pred) => {
        const next = list.filter((it) => !pred(it))
        if (next.length === list.length) return
        setItems(next)
        writeMetaCache(src, next) // 顺手更新快照，切走再切回来不会又冒出删掉的图
        const ni = Math.min(idx, Math.max(0, next.length - 1))
        setIdx(ni)
        writeIdx(ni)
      }

      const postBlock = (body) => {
        try {
          fetch('/bing-wallpaper/block', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
          }).catch(() => {})
        } catch (e) { try { console.error('[bing-wallpaper] block failed', e) } catch {} }
      }

      // 删除源里的这张图：写进服务端屏蔽表，所有源以后都不再出现它
      const onDeleteImage = () => {
        if (!cur || !cur.link) return
        const link = cur.link
        setOpen(false)
        dropFromList((it) => it.link === link)
        postBlock({ link })
      }

      // 屏蔽这张 / 屏蔽画师：写入服务端屏蔽表，立刻从当前列表移除
      const onBlock = (payload) => {
        const link = payload && payload.link ? payload.link : ''
        const artist = payload && payload.artist ? payload.artist : ''
        setOpen(false)
        dropFromList((it) => (link && it.link === link) || (artist && String(it.copyright || '').indexOf(artist) >= 0))
        postBlock({ link, artist })
      }

      // 自动切换：开启后每 N 分钟自动换下一张；面板里改了立刻生效
      React.useEffect(() => {
        if (!(auto.minutes > 0) || list.length < 2) return undefined
        const id = setInterval(() => { if (goRef.current) goRef.current(1) }, auto.minutes * 60000)
        return () => clearInterval(id)
      }, [auto.minutes, list.length])

      const onChangeSrc = (e) => {
        const v = e.target.value
        // 选中「已删除」的源 = 顺手恢复它
        if (hidden.includes(v)) {
          const nh = hidden.filter((x) => x !== v)
          writeHidden(nh)
          setHidden(nh)
        }
        setSrc(v)
        writeSrc(v)
      }

      const allSrc = sources && sources.length ? sources : FALLBACK_SOURCES
      const srcList = allSrc.filter((s) => !hidden.includes(s.id))
      const goneList = allSrc.filter((s) => hidden.includes(s.id))

      // 空闲时预取前后各一个源（外加再后一个），下次切过去直接命中本地快照，做到“秒跳”
      React.useEffect(() => {
        if (!srcList.length) return undefined
        const at = srcList.findIndex((s) => s.id === src)
        if (at < 0) return undefined
        const targets = [srcList[at + 1], srcList[at - 1], srcList[at + 2]].filter(Boolean)
        const timer = setTimeout(() => {
          for (const s of targets) {
            if (readMetaCache(s.id)) continue
            fetch('/bing-wallpaper/meta?src=' + encodeURIComponent(s.id))
              .then((r) => r.json())
              .then((d) => { if (d && d.ok) writeMetaCache(s.id, d.items || []) })
              .catch(() => {})
          }
        }, 1500)
        return () => clearTimeout(timer)
      }, [src, srcList.length])

      // 若当前选中的源被删掉了（或隐藏列表来自上次会话），自动落到第一个可用源
      React.useEffect(() => {
        if (!srcList.length) return
        if (!srcList.some((s) => s.id === src)) {
          const first = srcList[0].id
          setSrc(first)
          writeSrc(first)
        }
      }, [src, srcList.length])

      const onDelete = () => {
        if (srcList.length <= 1) return
        const curSrc = srcList.find((s) => s.id === src) || srcList[0]
        if (!window.confirm('删除整个「' + curSrc.label + '」源？\n之后可在下拉框最底部选中它恢复，或点「恢复」全部找回。')) return
        // 删掉当前源后，切到它后面最近的一个，而不是跳回第一个源
        const at = srcList.findIndex((s) => s.id === curSrc.id)
        const nextSrc = srcList[at + 1] || srcList[at - 1] || null
        const nh = Array.from(new Set([...hidden, curSrc.id]))
        writeHidden(nh)
        setHidden(nh)
        if (nextSrc) {
          setSrc(nextSrc.id)
          writeSrc(nextSrc.id)
        }
      }
      const onRestore = () => {
        writeHidden([])
        setHidden([])
      }

      const base = {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '12px',
        lineHeight: '18px',
        borderRadius: '999px',
        border: '1px solid rgba(128,128,128,0.35)',
        background: 'rgba(128,128,128,0.12)',
        color: 'inherit',
        cursor: 'pointer',
      }
      const selStyle = { ...base, padding: '4px 6px 4px 10px', appearance: 'none', outline: 'none', color: '#f2f4f8', background: 'rgba(24,26,32,0.94)' }
      const arrowStyle = { ...base, width: '26px', padding: '4px 0', fontWeight: 600 }
      const btnStyle = { ...base, padding: '4px 10px' }

      return h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
        h('select', { style: selStyle, value: src, onChange: onChangeSrc, title: '切换壁纸源（已删除的在最下面，选中即恢复）' },
          srcList.map((s) => h('option', { key: s.id, value: s.id, style: { color: '#f2f4f8', background: '#181a20' } }, s.label)),
          goneList.length ? h('optgroup', { label: '已删除（选中可恢复）' },
            goneList.map((s) => h('option', { key: s.id, value: s.id, style: { color: '#8a8f99', background: '#181a20' } }, s.label))
          ) : null),
        switching ? h('span', { style: { ...base, cursor: 'default', padding: '4px 8px', color: '#ffd479', borderColor: 'rgba(255,212,121,0.5)' }, title: '正在从图源取图，取到会立刻替换' }, '取图中…') : null,
        h('button', { type: 'button', style: arrowStyle, onClick: () => go(-1), title: '上一张' }, '‹'),
        h('button', { type: 'button', style: arrowStyle, onClick: () => go(1), title: '下一张' }, '›'),
        h('button', {
          type: 'button',
          style: tuneOpen ? { ...btnStyle, boxShadow: '0 0 0 2px #6ea8ff', background: 'rgba(110,168,255,0.22)' } : btnStyle,
          onClick: () => setTuneOpen((v) => !v),
          title: '壁纸设置：透光率、渐变、预缓存、自动切换',
        }, '设置'),
        h('button', { type: 'button', style: btnStyle, onClick: enterFish, title: '只看壁纸（隐藏 DSH 界面，Esc 恢复）' }, '只看图'),
        h('button', { type: 'button', style: zoom ? { ...btnStyle, boxShadow: '0 0 0 2px #6ea8ff', background: 'rgba(110,168,255,0.22)' } : btnStyle, onClick: () => setZoom((v) => !v), title: zoom ? '固定当前缩放比例' : '开启滚轮缩放（滚轮调整，再点固定）' }, zoom ? '固定' : '缩放'),
        h('button', { type: 'button', style: btnStyle, onClick: () => setOpen(true), title: '了解这张壁纸' }, '了解'),
        h('button', { type: 'button', style: btnStyle, onClick: onDeleteImage, title: '删除当前这张图（所有源都不再出现，可在屏蔽文件里找回）' }, '删图'),
        h('button', { type: 'button', style: btnStyle, onClick: onDelete, title: '删除整个当前壁纸源（可在下拉框底部或「恢复」找回）' }, '删源'),
        hidden.length > 0 ? h('button', { type: 'button', style: btnStyle, onClick: onRestore, title: '恢复所有已删除的源' }, '恢复') : null,
        open && cur && h(InfoCard, { item: cur, onClose: () => setOpen(false), onView: setViewer, onBlock }),
        tuneOpen && h(TunePanel, { t: tune, onChange: onTune, a: anim, onAnim, z: auto, onAuto, onClose: () => setTuneOpen(false) }),
        viewer ? h('div', {
          style: { position: 'fixed', inset: 0, zIndex: 10001, background: 'rgba(0,0,0,0.94)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' },
          onClick: () => setViewer(null),
        },
          h('img', {
            src: viewer.url,
            alt: viewer.title || '',
            style: { maxWidth: '100vw', maxHeight: '100vh', objectFit: 'contain', boxShadow: '0 8px 40px rgba(0,0,0,0.6)' },
            onClick: (e) => e.stopPropagation(),
          }),
          h('div', { style: { position: 'absolute', top: '14px', right: '18px', color: '#cfd6e4', fontSize: '13px' } }, '点击空白关闭（Esc）')
        ) : null
      )
    }

    function InfoCard({ item, onClose, onView, onBlock }) {
      const overlayStyle = {
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(0,0,0,0.35)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        padding: '24px',
      }
      const cardStyle = {
        maxWidth: '420px', width: '100%',
        background: 'rgba(20,24,36,0.96)',
        color: '#e8eaf0',
        borderRadius: '14px',
        padding: '18px 20px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      }
      const linkStyle = {
        display: 'inline-block', marginTop: '14px',
        color: '#6ea8ff', textDecoration: 'none', fontSize: '13px',
        cursor: 'pointer',
      }
      const actStyle = { ...linkStyle, marginTop: 0, border: 'none', background: 'transparent', padding: 0, fontFamily: 'inherit', color: '#ff9b9b' }
      const artist = ((item.copyright || '').split(' · ')[1] || '').trim()

      return h('div', { style: overlayStyle, onClick: onClose },
        h('div', { style: cardStyle, onClick: (e) => e.stopPropagation() },
          h('div', { style: { fontSize: '16px', fontWeight: 600, marginBottom: '6px' } }, item.title),
          item.intro ? h('div', { style: { fontSize: '13px', lineHeight: '20px', color: '#c7ccd6', marginBottom: '10px' } }, item.intro) : null,
          h('div', { style: { fontSize: '12px', lineHeight: '18px', color: '#9aa1ad' } }, item.copyright),
          item.date ? h('div', { style: { fontSize: '12px', color: '#9aa1ad', marginTop: '2px' } }, item.date) : null,
          item.link ? h('a', {
            style: { ...linkStyle, marginRight: '16px' },
            href: item.link,
            target: '_blank',
            rel: 'noopener noreferrer',
            onClick: (e) => e.stopPropagation(),
          }, '去原图页 →') : null,
          item.url ? h('button', {
            type: 'button',
            style: { ...linkStyle, border: 'none', background: 'transparent', padding: 0, fontFamily: 'inherit' },
            onClick: (e) => { e.stopPropagation(); if (onView) onView(item) },
          }, '看大图（原图）') : null,
          h('div', { style: { marginTop: '16px', display: 'flex', gap: '18px', alignItems: 'center' } },
            item.link ? h('button', {
              type: 'button',
              style: actStyle,
              title: '以后不再选到这张',
              onClick: (e) => { e.stopPropagation(); if (onBlock) onBlock({ link: item.link }) },
            }, '屏蔽这张') : null,
            artist ? h('button', {
              type: 'button',
              style: actStyle,
              title: '以后不再选到这位画师的作品',
              onClick: (e) => { e.stopPropagation(); if (onBlock) onBlock({ artist }) },
            }, '屏蔽画师') : null
          )
        )
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ensureStyle()
        try { mountBackground() } catch (e) { try { console.error('[bing-wallpaper] mountBackground failed', e) } catch {} }
        try { initFish() } catch (e) { try { console.error('[bing-wallpaper] initFish failed', e) } catch {} }
        try { applyFadeState(readFadeOn(), readFade()) } catch (e) { try { console.error('[bing-wallpaper] applyFade failed', e) } catch {} }
        try {
          ctx.effect(() =>
            ctx.slots.inject('conversation.header.leading', () =>
              ctx.slots.register(
                { name: 'conversation.header.leading', priority: -1 },
                FadeSwitch
              )
            )
          )
        } catch (e) { try { mountFadeFallback() } catch {} }
        ctx.effect(() => {
          ctx.slots.inject('conversation.composer.dock', () =>
            ctx.slots.register(
              { name: 'conversation.composer.dock', id: 'bing-wallpaper', order: 5 },
              BingWallpaperControls
            )
          )
        })

        // 设置 →「壁纸（Bing）」：浮层之外的第二个入口，没有输入框的页面（设置页、空白页）也能调
        try {
          ctx.effect(() => {
            ctx.slots.inject('settings.section', () =>
              ctx.slots.register(
                { name: 'settings.section', id: 'bing-wallpaper-tune', order: 31, label: '壁纸（Bing）' },
                SettingsPanel
              )
            )
          })
        } catch (e) { try { console.error('[bing-wallpaper] settings.section 注册失败', e) } catch {} }
      },
    }
  },
})
