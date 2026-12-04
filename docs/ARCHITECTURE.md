# ARCHITECTURE — 数独100

## 模块边界（依赖方向自上而下）

| 模块 | 职责 | 依赖 |
|---|---|---|
| `js/data.js` | 100 关题面/解（由 `tools/gen_puzzles.py` 生成嵌入） | 无 |
| `js/engine.js` | 纯逻辑：状态模型、填数/擦除/笔记/撤销、冲突与完成判定 | data |
| `js/audio.js` | WebAudio 合成器：背景音乐循环 + 音效（无音频文件） | 无 |
| `js/ui.js` | 渲染与 DOM 事件路由；不碰业务规则 | engine（只读）、data |
| `js/main.js` | 装配层：路由、状态持有、计时、持久化、回调绑定 | 全部 |
| `scripts/build-web.js` | 源 → `www/` + `android/.../assets/public` | 文件系统 |
| `tools/gen_puzzles.py` | 关卡生成（确定性、唯一解验证） | 无 |
| `test/*.test.mjs` | node:test；引擎行为 + 静态哨兵 | engine/data |

## 事件流

```
pointerdown（document 单一委托，passive）
  → 按 data-level / data-cell / data-digit / data-tool / data-win 路由
  → main.js 回调 → engine 变换状态 → UI.render* 全量重绘（无增量 DOM 手术）
  → persist()（localStorage）
```

- 合成测试必须用 `PointerEvent('pointerdown')`；UI 上音乐/音效 chip 用 `click` 事件（真实点击两者都触发）。
- 移动端用 pointerdown 避免 300ms 延迟；passive 保证滚动性能。

## 状态模型（engine）

- `given`：81 字符串，`.` 或数字（题面，不可改）
- `filled`：81 字符串，`.` 或数字（用户填入，可改/撤销）
- `notes`：81×9 位集
- **`cellDigit(state, cell)` 是「格上可见数字」的唯一权威**：given 优先，否则 filled。UI/计数一律走它，禁止调用方自行组合 given+filled（曾因 UI 只读 filled 导致题面数字不渲染）。

## UMD 约定与已知陷阱

所有 `js/*.js` 采用同一模式：

```js
(function (root, factory) { ... })(globalThis 表达式, function () { ... });
```

- 工厂函数是 IIFE 的**参数表达式**，创建于 IIFE 外层作用域 → **工厂体内不存在 `root`**。
- 工厂内需要命名空间时，在工厂顶部做晚绑定解析（`SUDOKU_NS()`：浏览器 `globalThis.SUDOKU`，Node 测试 `require` 回退），禁止在工厂体内写 `root.`。
- 引擎 `cellDigit` 同型错误：Node 测试跑不出的浏览器渲染 bug，靠 `test/static-guards.test.mjs` 静态抓（工厂体内 `root.` 引用计数 + 逐文件哨兵）。

## 界面与 CSS 约束

- 390px（iPhone 12/13/14 逻辑宽）为验收宽度；所有表面必须无横向滚动（`document.documentElement.scrollWidth === innerWidth`）。
- 网格 `1fr` 列中的按钮必须 `min-width: 0`，否则按钮 min-content 撑破列（lv-cell 曾溢出到 467px）。
- 布局敏感区（数字盘、工具条）不破坏宿主结构；高亮只加 class（`.selected/.peer/.same/.conflict`），不改布局。

## 持久化（localStorage，key 见 main.js SAVE_KEY）

```json
{ "v": 1,
  "settings": { "music": true, "sfx": true },
  "progress": { "<level>": { "won": true, "bestMs": 42000 } },
  "active": { "level": 3, "state": {...} } }
```

- `visibilitychange`：隐藏 → 停表 + 存盘 + 挂起音频；可见 → 续表 + 恢复。
- `beforeunload`：停表 + 存盘。
- 恢复：路由 `#/play/<n>` 且 `active.level === n` 时读 active.state。

## 音频策略（克制）

- 背景音乐：合成器循环，音量 -18dB 起步，仅乐段无鼓点；可一键关。
- 音效：tap/擦除/冲突/通关各一短 cue，节流防连击刺耳。
- 不引入任何音频文件；iOS 需用户手势后 `ensure()` 启动 AudioContext。

## 扩展点（如何加新东西）

- **新关卡规则**（如斜线数独）：`tools/gen_puzzles.py` 加约束 + data.js 加标记；engine 冲突/完成判定按标记分支；核心循环不动。
- **新工具**（如提示）：main.js `onToolTap` 加 case + UI.renderPad 加按钮（data-tool 路由自动生效）。
- **新表面**（如成就页）：UI 加 screen + main.js 加路由分支；`showScreen` 切换。
- **新目标设备**（手表/小屏）：css 已有窄屏 media query 先例；尺寸阈值与字号做变量化默认值。
