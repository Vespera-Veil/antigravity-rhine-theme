# Antigravity Rhine Theme (`antigravity-rhine-theme` v1.0.0)

为 **Antigravity Desktop** 打造的莱茵生命（Rhine Lab）× 黑曜石（Obsidian）× 终末地（Endfield）美术风格启动动画、视觉工作台与战术小游戏扩展。

核心设计原则：**零外部 npm 依赖、极低侵入（仅 1 行容错挂钩）、纯设计变量（Token-only）主题、0fps 闲置零功耗、完全不影响 Antigravity 正常使用与官方自动更新**。

---

## 致谢与灵感来源

- **[dsh-startup-screen](https://github.com/6shenhonghong9/dsh-startup-screen)** by **沈宏宏**（MIT License）—— 交互式六幕访问授权启动动画、液态玻璃底板与音频框架。
- **[dsh-rhine-splash](https://github.com/Respawn-ID/dsh-rhine-splash)** by **ArtemisFowl (Respawn-ID)**（MIT License）—— 莱茵生命暖白/暖炭黑配色体系、4.5 秒莱茵终端开屏动画、四种退场动效、档案网格背景与窗口切回动效。
- **[@Map1e-Suk1](https://github.com/Map1e-Suk1)**（PR [#1](https://github.com/soulunamoonyue/antigravity-rhine-theme/pull/1) / [#2](https://github.com/soulunamoonyue/antigravity-rhine-theme/pull/2)）—— CSS GPU `contain` 性能优化、独立透明窗口（`BrowserWindow`）开屏承载、`rhine-splash://` 协议直读与资源/剧本按需懒加载架构。

---

## v1.0.0 正式版特性

### 1. 双模式启动动画 + 独立窗口零抢占渲染
- **模式一：`access`（交互访问授权 · 默认）**
  - 六幕完整开机序列：黑幕 Antigravity 标识 → 过曝洗白 → 暖白 / 暗色液态玻璃档案底板 → 五步授权验证（含身份卡片与语音/音效）→ 环形准星 → `WELCOME TO [ANTIGRAVITY]` + 色散故障揭幕。
  - 默认身份为 `RHINE LAB` / `0001` / 权限等级 `3`，可在应用内随时自定义；终幕语音支持 `原声 Welcome to Antigravity` / `静音（仅和声钟）` / `系统语音` 三档可选。
- **模式二：`rhine`（莱茵终端开屏 · 4.5 秒）**
  - 基于独立透明顶层窗口与 `rhine-splash://` 自定义协议渲染，冷启动直接呈现，退场后平滑交还主界面；支持四种退场动画（`doors` 舱门 / `decode` 代码消散 / `glitch` 故障撕裂 / `iris` 六边形光圈）。
- **托盘恢复 / 窗口切回动效**：从系统托盘或最小化恢复时可触发莱茵终端开屏或轻量切回动效（链路扫描 / 六边形光圈 / 故障闪切 / 关闭）。

### 2. 三大美学底色 × 五套强调色 × 五张档案背景图
- **底色质感**：
  - `warm`（莱茵暖白 / 暖炭黑）
  - `obsidian`（黑曜石深邃冷调，高对比蓝黑与温润米白字色）
  - `endfield`（终末地工业深炭，搭 **终末地金 `#ffe100`** 与危险斜纹警示栏）
  - `neutral`（中性灰） / `official`（保留原版底色）
- **强调色**：莱茵橙 / 终末地金 / 生命绿 / 深海蓝 / 绯红（支持自定义 HEX）。
- **聊天窗口档案背景**：档案图纸 (`grid`)、对角板条 (`diagonal`)、地平线测绘 (`horizon`)、终末地协议图腾 (`endfield`)、素净网格 (`plain`)，支持每次随机或关闭。

### 3. AI 任务执行遥测与交互提示
- 主进程通过只读 IPC 监听 `agent:update-active-count`，完全无需轮询或 DOM 抓取。
- AI 执行任务期间：顶部 2px 能量扫光束流动（窗口失焦/隐藏自动暂停至 0fps），左下角遥测水印实时显示 `AGENT EXECUTING // MM:SS`。
- 任务完成时：自动弹出右上角半透明 **Rhine Telemetry Toast** 通知并播放轻柔两音阶提示音（均可在控制台独立开关）。

### 4. 等待摸鱼战术小游戏（`Alt + Shift + G` 或点击右下角 `GAMES`）
按需懒加载，关闭游戏面板或最小化窗口时严格保持 **0fps 零耗电**：
- **源石防线（Originium Defense）**：7×5 格子轻量塔防，高台/地面部署先锋（回费阻挡）、狙击（高攻对远）、术师（法伤减速）、辅助（范围内减速支援），支持 Lv.1~3 升级、撤退返费、`1x / 2x` 倍速与暂停。
- **源石 2048（Originium 2048）**：工业数字矩阵滑动合成，支持方向键/WASD、悔棋与最高分本地存档。
- 游戏顶部横幅与当前 AI 任务状态实时联动，任务完成后立即提示返回对话。

### 5. 四分页「Rhine Dock」实时控制台（`Alt + Shift + R`）
点击右下角六边形徽标或按 `Alt + Shift + R` 打开右侧 Dock 工作台：
- **外观**：切换主题、强调色、底色、档案底图、细节装饰与切回动效。
- **开屏**：配置启动动画风格、频率、明暗、身份与语音，并支持一键重播预览。
- **互动游戏**：开关任务光束与完成音效，快速启动两款小游戏或演示任务状态。
- **兼容插件**：一键开启「**纯开屏兼容模式**（`compatMode`）」或「**恢复默认设置**」，并内置零冲突协同插件导航。

---

## 与上下文管理 / Token 监控 / 模型调用插件共存指南

本扩展专注**视觉主题、启动交互与轻量化辅助反馈**，刻意不内置提示词压缩、模型代理或 API 计费逻辑，因此可与下列常见社区扩展长期稳定共存：

| 插件类型 | 代表项目 | 共存方式与建议 |
| --- | --- | --- |
| 上下文管理 | [antigravity-plugin-context-mode](https://github.com/Domush/antigravity-plugin-context-mode) (MIT) | 以独立 MCP Server / Skill 运行，与本扩展挂钩路径完全无交集，可直接并用。 |
| 用量与 Token 统计 | [antigravity-usage-monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor) | 读取本地遥测/配额数据，不改写 `app.asar`，完全无冲突。 |
| 知识库与长期记忆 | [antigravity-obsidian-memory](https://github.com/nailulgh/antigravity-obsidian-memory) | 通过外部工作区/MCP 同步 Obsidian 笔记，完全无冲突。 |
| 其他 UI 美化工具 | [agy-beautify](https://github.com/hongyanmo/agy-beautify) (MIT) | 两者都会注入界面样式；如需并用其它美化插件，请在 **兼容插件** 页开启 **纯开屏兼容模式**，或仅保留其中一侧的皮肤模块。 |

---

## 快速使用（Windows）

### 环境要求
- Windows 10 / 11 + Antigravity Desktop
- Node.js >= 20（零外部依赖，无需 `npm install`）

### 1. 先看效果预览（不修改 Antigravity）
双击 **`打开效果预览.cmd`**（或运行 `npm run preview`），在浏览器中预览全部启动动画、Endfield/Obsidian 风格、AI 任务遥测与两款战术小游戏。

### 2. 安装到 Antigravity
1. **完全退出** Antigravity（Windows 请右键系统托盘图标选择 `Quit`）。
2. 双击 **`安装主题与启动动画.cmd`**（或运行 `npm run install-agy`）。
   - 脚本会自动备份原版 `app.asar` 为 `app.asar.orig`，并在 `dist/main.js` 首行写入仅 1 行带 `try/catch` 兜底的外部加载语句。
3. 重新打开 Antigravity 即可生效。

> 也可在退出 Antigravity 后双击 **`无侵入临时启动.cmd`**，零修改体验一次。

### 3. Antigravity 官方更新后
- Antigravity 更新时会自动覆盖 `app.asar`，**不会影响官方更新**。
- 更新完成后退出应用，再双击一次 **`安装主题与启动动画.cmd`** 即可（你的 `config.json` 配置会完整保留）。

### 4. 卸载与恢复原版
退出 Antigravity 后双击 **`卸载并恢复原版.cmd`**（或运行 `npm run uninstall-agy`），即可从 `app.asar.orig` 逐字节恢复原版。

---

## 免责声明（非商用）

1. **仅供学习交流**：本项目为个人学习与娱乐性质的开源作品，**严禁用于任何商业用途**（包括但不限于售卖、付费分发、商业产品集成、商业宣传或演示）。
2. **第三方素材权利**：本项目的视觉风格参考自《明日方舟》特别映像「莱茵生命：访问」及终末地视觉意象，`assets/audio/` 中的语音与音效素材转引自上游开源项目，相关知识产权均归原权利人所有。本项目不对上述风格与素材主张任何权利。
3. **许可范围**：本项目的 [MIT License](LICENSE) **仅覆盖原创代码与文案**，不覆盖第三方美术风格与音频素材。二次创作或再分发产生的任何责任由行为人自行承担。
4. **权利主张**：如原权利人认为本项目存在侵权内容，请通过 Issue 联系，核实后将立即移除。
