# Antigravity Rhine Theme (`antigravity-rhine-theme` v1.2.1)

为 **Antigravity Desktop** 打造的莱茵生命（Rhine Lab）× 终末地（Endfield）美术风格启动动画、原生光学液态玻璃界面、粒子交互反馈与三合一战术小游戏扩展。

核心设计原则：**零外部 npm 依赖、极低侵入（仅 1 行容错挂钩）、纯设计变量（Token-only）主题、0fps 闲置零功耗、完全不影响 Antigravity 正常使用与官方自动更新**。

---

## 致谢与灵感来源

- **[dsh-startup-screen](https://github.com/6shenhonghong9/dsh-startup-screen)** by **沈宏宏**（MIT License）—— 交互式六幕访问授权启动动画、液态玻璃底板与音频框架。
- **[dsh-rhine-splash](https://github.com/Respawn-ID/dsh-rhine-splash)** by **ArtemisFowl (Respawn-ID)**（MIT License）—— 莱茵生命暖白/暖炭黑配色体系、4.5 秒莱茵终端开屏动画、四种退场动效、档案网格背景与窗口切回动效。
- **[@Map1e-Suk1](https://github.com/Map1e-Suk1)**（PR [#1](https://github.com/soulunamoonyue/antigravity-rhine-theme/pull/1) / [#2](https://github.com/soulunamoonyue/antigravity-rhine-theme/pull/2)）—— CSS GPU `contain` 性能优化、独立透明窗口（`BrowserWindow`）开屏承载、`rhine-splash://` 协议直读与资源按需懒加载架构。
- **[Aceship/Arknight-Images](https://github.com/Aceship/Arknight-Images)** —— 提供按需下载的公开社区莱茵徽标、莱茵干员立绘头像、源石虫与干员养成材料图标（仅下载到本地 `.gitignore` 忽略目录，不随源码仓库分发）。

---

## v1.2.1 特性亮点

### 1. 原生级光学液态玻璃 × 点击波纹 × 鼠标拖尾
- **原生透明液态玻璃（`uiGlass`）**：自动识别并包裹原生聊天输入框、侧栏、弹层菜单与独立工作台，赋予高透折光磨砂（`blur(22px) saturate(185%)`）与顶部 1px 高光镶边，让孤星轨道与黑曜石棱镜背景透出立体景深（兼容模式或关闭开关后完全复原）。
- **点击战术准星波纹（`clickFx`）**：点击任意处展开六边形莱茵战术准星波纹与源石微粒飞溅。
- **鼠标拖尾光轨（`cursorTrail`）**：提供 **流光丝带（`ribbon`）** 与 **源石星尘（`stardust`）** 两种光轨模式（也可关闭）；停止移动或窗口切后台时自动取消渲染循环（严格 **0fps 零耗电**）。
- **冷启动贴图瞬时就绪**：主进程启动 `whenReady` 即注册 `rhine-splash://` 协议并内建无感 base64 自愈兜底，解决首次冷启动偶发缺图问题。

### 2. 嵌入式莱茵粒子思考滑块（`Alt + Shift + E`）
把发光粒子能量条融入莱茵橙 → 终末地金视觉语言：
- **优先原地替换原生控件**：打开模型/推理等级浮窗时，自动将原版推理档位按钮原地替换为**发光粒子莱茵滑块**，并通过 DOM 代理直接驱动原生按钮点击（不拆解 React 节点）；
- **右下角备用触发**：也可按 `Alt + Shift + E` 打开独立浮窗（支持 `⚡ 即答` 与一键写入输入框指令）。

### 3. 一键导入开源图标/精灵包 + 可选自定义壁纸目录
为了兼顾极致的方舟视觉浓度与 GitHub 开源版权合规，仓库内置了无依赖下载器：
- 双击 **`下载明日方舟素材包.cmd`**（或运行 `npm run fetch-pack`），即可自动从 `Aceship/Arknight-Images` 拉取 **24 项高可用图标与精灵** 到 `assets/packs/arknights/`（含莱茵徽标、塞雷娅/星源/伊芙利特/白面鸮头像、职业图标、源石虫与 2048 养成材料图标）。
- 如想用个人壁纸作底图，也可将任意 `.png/.jpg/.webp` 放入 `assets/packs/custom/`，在控制台切到「自定义壁纸」并可配合柔化滑块调节。

### 2. 高定建筑制图 & 光学棱镜背景（告别刺眼原画直铺）
- **孤星轨道天穹 (`lone-trail` · 推荐)**：天体轨道圆弧、天穹穿刺轨迹线、右下角羽化建筑光栅与 `ALTITUDE 6000M // FIRMAMENT` 遥测文字，兼顾极高美感与聊天文字清晰度。
- **黑曜石棱镜极光 (`prism`)**：灵感源自 Obsidian Prism，轻薄丝滑的双色折射极光晕与细锐玻璃光束。
- **莱茵建筑光栅 (`diagonal`) / 档案图纸 (`grid`) / 终末地工业协议 (`endfield`) / 地平线测绘 (`horizon`) / 素净网格 (`plain`)**，支持滑动条一键控制 **背景氛围强度**，并搭配悬浮源石尘埃微光粒子层（窗口切后台自动 0fps 休眠）。

### 3. 三大美学底色 × 五套强调色 × 六套档案背景
- **底色质感**：莱茵暖白/暖炭黑 (`warm`)、黑曜石深邃冷调 (`obsidian`)、终末地工业深炭 (`endfield`)、中性灰 (`neutral`)、保留原版 (`official`)。
- **强调色**：莱茵橙 / **终末地金 (`#ffe100`)** / 生命绿 / 深海蓝 / 绯红（支持自定义 HEX）。

### 4. 三合一等待摸鱼小游戏（`Alt + Shift + G`）
按需懒加载，关闭游戏窗或应用切后台时严格 **0fps 零耗电**，内置合成音效与静音开关：
- **源石防线（2.5D 塔防）**：2.5D 立体高台、旋转红门与蓝色护盾基地、塞雷娅/星源/伊芙利特/白面鸮头像与源石虫精灵、攻击飘字与爆裂粒子；干员蓄满 **SP 技力条** 后可点击释放急救回费、超载连射、炎爆灼烧或全域共鸣减速大招！
- **一排源石虫 / 祀最帅气的龙（双皮肤彩蛋）**：
  - **一排源石虫皮肤**：一整队大带小的源石虫排成纵队蠕动前行（每隔 4 只还会跟一只酸液源石虫！），吞食源石结晶与限时高分酸液源石！
  - **终末地·祀最帅气的龙皮肤**：对照《明日方舟：终末地》「祀」的宣纸水墨画卷、朱红「祀」字印章与灵魂简笔画龙——毛笔飞白墨身、划水小短腿、会追着灯笼转动的圆溜溜眼睛，吞食暖黄**纸灯笼**与限时青绿**油纸伞**！
- **材料 2048**：把方舟干员养成材料（源岩 → 固源岩 → 异铁 → 酮阵列 → D32钢 → 双极纳米片 → 聚合剂 → 至纯源石）做成阶梯合成矩阵。

### 5. 双模式启动动画 + 直播级 AI 任务遥测 + 兼容工作台（`Alt + Shift + R`）
- 独立窗口 `rhine` 开屏 + 交互授权 `access` 开屏，支持托盘恢复自动重播。
- 通过只读 IPC 监听 `agent:update-active-count`，AI 运行时顶部能量光束流动，完成瞬间右上角浮窗通知 + 提示音。
- 本扩展专注视觉主题、启动交互与轻量化辅助反馈，不内置提示词压缩、模型代理或 API 计费逻辑，兼容性问题自行排查；可与 [context-mode](https://github.com/Domush/antigravity-plugin-context-mode)、[usage-monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor)、[obsidian-memory](https://github.com/nailulgh/antigravity-obsidian-memory) 共用，与其他 UI 插件并用时可在「兼容插件」分页一键开启 **纯开屏兼容模式**。

---

## 快速使用（Windows）

### 1. 获取素材并打开预览（不修改 Antigravity）
1. （可选，强烈推荐）双击 **`下载明日方舟素材包.cmd`** 下载开源素材包。
2. 双击 **`打开效果预览.cmd`**（或 `npm run preview`）直接在浏览器体验全部背景、主题与三款小游戏。

### 2. 安装到 Antigravity
1. **完全退出** Antigravity（托盘图标右键选择 `Quit`）。
2. 双击 **`安装主题与启动动画.cmd`**（或运行 `npm run install-agy`）。
3. 重新启动 Antigravity 即可；官方自动更新覆盖 `app.asar` 后重跑一次安装脚本即可恢复（`config.json` 配置永久保留）。

---

## 免责声明（非商用）

1. **仅供学习交流**：本项目为个人学习与娱乐性质的开源作品，**严禁用于任何商业用途**（包括但不限于售卖、付费分发、商业产品集成、商业宣传或演示）。
2. **第三方素材权利**：《明日方舟》与《明日方舟：终末地》相关的美术、角色设定、界面元素、CG 与图标素材归上海鹰角网络科技有限公司（Hypergryph）等相关权利人所有；语音与音效素材转引自上游开源项目，下载脚本拉取的素材亦归原权利人所有，仅限个人本地非商用欣赏。
3. **许可范围**：本项目的 [MIT License](LICENSE) **仅覆盖原创代码与文案**，不覆盖任何第三方美术风格、图像或音频素材。
4. **权利主张**：如原权利人认为本项目存在侵权内容，请通过 Issue 联系，核实后将立即移除。
