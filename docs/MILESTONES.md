# MILESTONES — 数独100

阶段：调研/原型 → 可演示 MVP → 可测试 Beta → 可发布 Release。全部完成。

## M1 原型（2026-12-04 前段）

- 交付：engine + 生成器 + 单页棋盘可玩
- 验收：100 关生成（`tools/gen_puzzles.py --check` 全部唯一解）✓；引擎测试绿 ✓

## M2 MVP（2026-12-04 中段）

- 交付：完整 UI（选关/棋盘/数字盘/工具条/计时/通关弹层）、笔记/撤销/擦除/重开、音频、持久化
- 验收：29 测试绿 ✓；手机逻辑宽无横向滚动 ✓

## M3 Beta（2026-12-04 后段）

- 交付：Android Capacitor 壳（包名 `com.skat.sudoku100`、应用名「数独100」）、26 尺寸图标、APK 构建
- 验收：
  - `./gradlew assembleDebug` 成功（JDK21 + SDK local.properties）✓
  - aapt badging：包名/标签/入口/图标/minSdk22/targetSdk34 ✓
  - apksigner --print-certs 验签通过（debug 证书）✓

## M4 Release（本次）

- 交付：真浏览器验收闭环、回归测试、文档、父仓库登记
- 验收（全部实测，2026-12-04）：
  - 测试 32/32 绿（新增 static-guards 2 + cellDigit 1）✓
  - 真浏览器全流程：选关→进关→选格→填数→冲突→笔记→撤销→擦除→重开→全解→通关→下一关→返回→进度/存盘恢复 ✓
  - 三表面像素抽样：背景 #f5f2ea、数字/高亮/按钮色带符合预期 ✓
  - 390px 视口无横向溢出 ✓
  - APK 内容级验证：包内 ui.js 含 SUDOKU_NS、css 含 min-width:0、engine 含 cellDigit ✓
  - README / ARCHITECTURE / MILESTONES + PROJECT_TAXONOMY / games KNOWLEDGE 登记 ✓

## 基准配置（变更需显式记录）

| 项 | 值 |
|---|---|
| 包名 / 应用名 | `com.skat.sudoku100` / 数独100 |
| minSdk / targetSdk | 22 / 34 |
| JDK | `/opt/homebrew/opt/openjdk@21`（勿用默认 JDK 24） |
| SDK 路径 | `android/local.properties` → `/opt/homebrew/share/android-commandlinetools` |
| 关卡规模 | 100 关，gaps 27→62，全部唯一解 |
| 验收视口 | 390px 逻辑宽 |

## 变更记录

| 变更 | 原因 |
|---|---|
| 包名 sum15 → `com.skat.sudoku100` | 项目身份（壳从 sum-to-fifteen 脚手架复制） |
| ui.js 工厂体三处 `root.SUDOKU.*` → `SUDOKU_NS()` | UMD 工厂在 IIFE 外层作用域，`root` 未定义 → 棋盘空白 |
| engine 新增 `cellDigit`，UI 全部改用它 | given/filled 组合的唯一权威；UI 只读 filled 导致题面不渲染 |
| `.lv-cell { min-width: 0 }` | 按钮 min-content 撑破 1fr 网格，390px 下溢出 77px |
| `test/static-guards.test.mjs` | 静态哨兵：工厂体内禁止 `root.` 引用（运行测试抓不到的 bug 类） |
| 图标小尺寸自动切「大字号三数字」变体 | 48/72px 下完整棋盘缩略图不可读 |

## 遗留 / backlog

- release 签名 + Play 上传（需用户密钥，未纳入本次范围）
- 「存盘」独立视觉标记（当前仅「当前」高亮指向存盘关）
- 手表/小屏（≤280px）适配已有 media query 雏形，未真机验收
