# 数独100 (Sudoku 100)

移动端数独：**100 个关卡、全部唯一解、难度递进**。操作简单、界面清晰、音乐音效克制。

- Web 单页应用 + Capacitor Android 壳
- 包名 `com.skat.sudoku100` · 应用名「数独100」
- 离线可玩，进度/设置存 localStorage

## 功能

- 100 关，难度随关卡递进（gaps 27→62），每关唯一解（生成器验证）
- 点选单元格 → 同行/列/宫高亮 → 点数字填入；再点同一数字擦除
- 冲突红显、笔记模式、撤销、擦除、确认重开
- 计时器（隐藏自动暂停，回来自动继续）
- 通关弹层：本局用时 / 最佳成绩 / 新纪录；下一关或返回列表
- 进度持久化：通关标记、当前关、中途棋盘、音乐/音效开关
- 背景音乐 + 音效（合成器生成，无音频文件；默认开、可一键关）

## 运行

```bash
npm test                # 32 个测试（引擎 + 静态哨兵）
npm run build:web       # 同步 index.html/css/js → www/ 与 Android assets
npm run cap:sync        # 同上 + cap sync android
cd android && JAVA_HOME=/opt/homebrew/opt/openjdk@21 ./gradlew assembleDebug
# 产物: android/app/build/outputs/apk/debug/app-debug.apk
```

本地预览：`cd www && python3 -m http.server 8641` → http://localhost:8641

## 构建环境（基准）

| 项 | 值 |
|---|---|
| JDK | OpenJDK 21（`/opt/homebrew/opt/openjdk@21`） |
| Gradle / AGP | 8.11.1 / 8.6.1（由 Capacitor 壳生成） |
| Android SDK | `/opt/homebrew/share/android-commandlinetools`（`android/local.properties` 指定，gitignore） |
| minSdk / target | 22 / 34 |
| Python（关卡/图标生成） | `/opt/miniconda3/bin/python3` |

## 目录结构

```
index.html  css/  js/          # 源（js/*.js 经 build:web 复制到 www/）
www/                          # web 产物（git 跟踪）
android/                      # Capacitor Android 壳
scripts/build-web.js          # 源 → www/ + assets/public
tools/gen_puzzles.py          # 100 关生成（--check 验证唯一解）
tools/gen_icons.py            # 26 个图标尺寸生成
test/*.test.mjs               # node --test；含静态哨兵（UMD root 闭包）
docs/ARCHITECTURE.md          # 模块边界与设计决策
docs/MILESTONES.md            # 里程碑与验收记录
```

## 已知限制

- APK 为 debug 签名（可用 apksigner 验证）；发布需 release 签名
- 视觉验收在 headless 浏览器以像素采样完成（vision 通道不可用时的替代）
- 中途存档的关卡在列表上用「当前」标出，无独立「存盘」标记
