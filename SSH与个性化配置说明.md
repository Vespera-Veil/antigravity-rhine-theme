# Antigravity Rhine Theme 个性化设置与 SSH 窗口适配说明

本文记录本地 `antigravity-rhine-theme`（v1.2.1）当前的个性化配置改动，以及让 **Connect over SSH** 远端窗口同样显示壁纸与主题控件的修改方案。

- **项目目录**：`C:\Users\Max\.gemini\antigravity\scratch\antigravity-rhine-theme`
- **Antigravity 资源路径（Scoop 安装）**：`D:\Program\Scoop\apps\antigravity\current\resources\app.asar`

---

## 一、个性化设置与关闭项（`config.json`）

相对于仓库默认配置，当前共关闭了 **3 项动画/动效**：

| 配置项 | 默认值 | 当前值 | 说明 |
| --- | --- | --- | --- |
| `splashEnabled` | `true` | `false` | 关闭打开 Antigravity 时的启动开屏动画 |
| `cursorTrail` | `"ribbon"` | `"off"` | 关闭鼠标滑动拖尾动画 |
| `resumeEffect` | `"rhine"` | `"off"` | 关闭窗口从隐藏/最小化恢复时的切回动效 |

主要保持开启的外观与交互项：

- `uiTheme: true`：启用莱茵生命界面主题
- `chatBackground: "lone-trail"`：孤星轨道天穹背景（`bgOpacity: 0.85`、`bgBlur: 2`、`bgParticles: true`）
- `uiGlass: true`、`uiDetails: true`、`clickFx: true`：液态玻璃、细节线条与点击波纹反馈
- `effortSlider: true`、`miniGameEnabled: true`、`showBadge: true`：显示底部思考强度滑块、`GAMES` 入口与右下角控制台图标

如需恢复默认值，可将上面 3 项改回对应默认值，或通过右下角六边形控制台（快捷键 `Alt+Shift+R`）调整。

---

## 二、让 SSH 窗口也显示壁纸与主题

### 原因

Antigravity App 的 **Connect over SSH** 窗口依然运行在本地桌面端，但每个 SSH 主机使用独立的 Electron 会话分区 **`persist:ssh-<hostId>`**（见 `app.asar` 内 `dist/remote/remoteManager.js`），而不是本地窗口的 `electron.session.defaultSession`。

原版 `src/main-hook.js` 只放行 `defaultSession`：

```js
if (electron.session && contents.session !== electron.session.defaultSession) return;
```

导致所有 SSH 窗口被直接跳过，背景壁纸、左上角/右下角水印与底部 `GAMES` / 控制台按钮均不会注入。

> **注意**：`antigravity-rhine-theme` 是本地 Electron 主进程注入方案，**不需要**在远端 Linux 主机上安装任何主题文件。

### 修改内容（仅改 `src/main-hook.js`）

不需要重新修改 `app.asar`，只需在 `src/main-hook.js` 中做 3 处改动：

1. **追踪 SSH 会话分区**
   - 包装 `electron.session.fromPartition`，当 `partition` 以 `persist:ssh-` 开头时，将其 `Session` 对象加入 `sshHubSessions`（`WeakSet`）。
   - 新增 `isHubSession(electron, ses)`：当 `ses === electron.session.defaultSession || sshHubSessions.has(ses)` 时返回 `true`。
   - 仍会排除 `ssh-prompt` 弹窗、`<webview>`、devtools、`agy-rhine-splash` 等非主窗口会话。

2. **放行 SSH 窗口注入**
   - 在 `resolveHubContents` 中使用 `isHubSession(electron, wc.session)`。
   - 在 `app.on('web-contents-created', ...)` 前调用 `trackSshSessions(electron)`，并将过滤条件从 `contents.session !== electron.session.defaultSession` 改为 `!isHubSession(electron, contents.session)`。

3. **为 SSH 会话注册 `rhine-splash://` 协议**
   - 新增 `ensurePackProtocolForSession(ses)`（用 `packProtocolSessions` `WeakSet` 防重复）。
   - 在 `injectIntoHub` 中对 `contents.session` 调用 `ensurePackProtocolForSession(contents.session)`，避免素材包/自定义壁纸资源在 SSH 窗口内 404。

### 生效与后续维护

- **重启生效**：完全退出 Antigravity（系统托盘右键 → `Quit`）后再重新启动，打开 SSH 窗口即可自动应用壁纸、水印和右下角控件。
- **官方更新后恢复**：若 Antigravity 自动更新覆盖了 `app.asar`，只需先完全退出客户端，再重新执行挂载命令（`config.json` 与 `src/main-hook.js` 的改动会保留）：

```powershell
node "C:\Users\Max\.gemini\antigravity\scratch\antigravity-rhine-theme\scripts\install.mjs" --target "D:\Program\Scoop\apps\antigravity\current\resources\app.asar"
```

- **关于 `npm test`**：语法检查会全部通过；`test/smoke.mjs` 中针对 `config.json` 的断言会因为 `cursorTrail` 被改为 `"off"`（而非默认 `"ribbon"`）报错，属于预期现象，不影响实际运行。
