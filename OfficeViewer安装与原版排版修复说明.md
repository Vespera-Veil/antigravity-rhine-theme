# Office Viewer 第三方插件安装与原版排版修复说明

本文记录在 Antigravity 桌面端预览 Word / Excel / PowerPoint 文档时，安装第三方插件 **Office Viewer** 的步骤，以及修复 Word **「原版排版」** 模式无法正常显示的补丁说明。

- **插件仓库**：https://github.com/cyth01/antigravity-office-viewer-plugin（v2.1.0，MIT，官方 MCP App SEP-1865 协议）
- **本地安装路径**：`%USERPROFILE%\.gemini\config\plugins\office-viewer`
- **环境要求**：Antigravity 桌面端 2.0+、Node.js 22+（预览旧版 `.doc` / `.ppt` 时可选本机 WPS / Microsoft Office / LibreOffice）

---

## 一、安装 Office Viewer 第三方插件

Antigravity 桌面端自带预览器原生不支持 `.docx` 等 Office 格式，且官方插件市场暂无现成的 Office 预览插件，需要手动安装第三方开源插件 **Office Viewer**。

### Windows（PowerShell）

```powershell
git clone --depth 1 https://github.com/cyth01/antigravity-office-viewer-plugin.git "$env:TEMP\office-viewer"
cd "$env:TEMP\office-viewer"
.\install.ps1
Remove-Item -Recurse -Force "$env:TEMP\office-viewer"
```

安装脚本会自动完成以下操作：
1. 将插件文件复制到 `%USERPROFILE%\.gemini\config\plugins\office-viewer`；
2. 执行 `npm install --no-audit --no-fund` 安装依赖；
3. 执行 `npm run build` 构建单文件 MCP App UI（`dist/app.html`）。

### 使用方式

- **点击直开**：在聊天或文件树中直接左键点击 `.docx` / `.doc` / `.xlsx` / `.xls` / `.csv` / `.pptx` / `.ppt` 文件即可在右侧边栏预览；
- **侧边栏入口**：点击右侧边栏 `+` 菜单选择 **Office Viewer**；
- **自动预览**：插件自带 `rules/AGENTS.md`，生成或修改 Office 文档时会自动调用 `open_office_file` 在右侧边栏打开。

> 若安装后点击 `.docx` 仍显示「此文件类型不支持预览」，完全退出并重启一次 Antigravity 桌面端即可生效。

---

## 二、修复 Word「原版排版」无法正常显示的问题

### 原因

在插件依赖的 `docx-preview@0.4.1` 中，`renderDocument` 的真实签名（见 `node_modules/docx-preview/dist/docx-preview.d.ts`）只接收 **2 个参数**并返回 `Promise<Node[]>`：

```ts
export declare function renderDocument(
  document: WordDocument,
  userOptions?: Partial<Options>
): Promise<Node[]>;
```

但上游 `antigravity-office-viewer-plugin` v2.1.0 的 `src/app.js` 误按 `renderAsync` 的 4 参数签名调用：

```js
await docxPreview.renderDocument(wordDoc, els.wordLayoutHost, els.wordLayoutHost, renderOpts);
```

导致 `els.wordLayoutHost` 被错误当成 `userOptions` 传入，且返回的 `Node[]` 未被挂载到 DOM 容器中，最终使 Word 文档的**原版排版**视图无法正常渲染。

### 修复步骤

1. 打开 `%USERPROFILE%\.gemini\config\plugins\office-viewer\src\app.js`（约第 1078 行，`renderWord` 函数内），将原调用替换为：

```js
const renderedNodes = await docxPreview.renderDocument(wordDoc, renderOpts);
els.wordLayoutHost.innerHTML = '';
for (const node of renderedNodes || []) {
  els.wordLayoutHost.appendChild(node);
}
```

2. 在插件目录重新构建 `dist/app.html`：

```powershell
cd "$env:USERPROFILE\.gemini\config\plugins\office-viewer"
npm run build
```

3. 确认生成新的 `dist/app.html` 后，重启 Antigravity 或重新打开文档预览窗口即可正常使用原版排版。

---

## 三、修复 PPT 预览页面出现嵌套滚动条的问题

### 原因

在 `office-viewer` 的 `src/app.js`（`renderPpt` 函数）中，无论当前处于**列表浏览（`list`）**还是**单页翻页（`slide`）**模式，都会向 `pptx-preview` 的 `initPptxPreview` 传入固定单页高度 `height: slideHeight`：

```js
const previewer = initPptxPreview(els.pptStageHost, {
  width: slideWidth,
  height: slideHeight,
  mode: state.pptMode,
});
```

而 `pptx-preview` 的 `_renderWrapper()` 在检测到 `options.height` 时，会强制给 `.pptx-preview-wrapper` 设置 `height: ${slideHeight}px; overflow-y: auto;`：
- 在**列表浏览**模式下，多页幻灯片被塞进只有一页高的内层容器中，导致幻灯片右侧出现内层**竖向滚动条**；竖向滚动条占用了约 15–17px 宽度后，幻灯片宽度又超出容器内宽，进而触发底部**横向滚动条**遮挡幻灯片下边缘；
- 在**单页翻页**模式下，`Math.round(slideWidth * aspect)` 的亚像素取整及 `.pptx-preview-slide-wrapper` 的 `margin-bottom: 14px` 也可能导致容器内部出现多余滚动条。

### 修复步骤

1. 打开 `%USERPROFILE%\.gemini\config\plugins\office-viewer\src\app.js`（`renderPpt` 函数内），按模式切换类名并仅在 `slide` 模式下传入向上取整的 `height`：

```js
els.pptStageHost.classList.toggle('ppt-mode-list', state.pptMode === 'list');
els.pptStageHost.classList.toggle('ppt-mode-slide', state.pptMode === 'slide');
state.pptZoom = 1;

const aspect = await extractPptSlideAspect(file.buffer);
const availWidth = Math.max(300, els.pptStageHost.clientWidth - 36);
const slideWidth = Math.min(1280, availWidth);
const slideHeight = Math.ceil(slideWidth * aspect);

const previewOptions = {
  width: slideWidth,
  mode: state.pptMode,
};
if (state.pptMode === 'slide') {
  previewOptions.height = slideHeight;
}

const previewer = initPptxPreview(els.pptStageHost, previewOptions);
```

2. 打开 `%USERPROFILE%\.gemini\config\plugins\office-viewer\src\styles.css`，补充列表/单页模式的滚动与边距规则：

```css
.ppt-stage-host.ppt-mode-list .pptx-preview-wrapper {
  height: auto !important;
  overflow: visible !important;
}

.ppt-stage-host.ppt-mode-slide .pptx-preview-wrapper {
  overflow: hidden !important;
}

.ppt-stage-host .pptx-preview-slide-wrapper {
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
  border-radius: 4px;
  margin-bottom: 14px;
  background: #ffffff;
  overflow: hidden;
}

.ppt-stage-host .pptx-preview-slide-wrapper:last-child,
.ppt-stage-host.ppt-mode-slide .pptx-preview-slide-wrapper {
  margin-bottom: 0 !important;
}
```

3. 在插件目录重新构建 `dist/app.html`：

```powershell
cd "$env:USERPROFILE\.gemini\config\plugins\office-viewer"
npm run build
```

> **注意**：日后若重新运行 `install.ps1` 或升级该插件，需确认上游是否已修复上述 Word/PPT 问题；若未修复，按对应步骤重新修改并执行 `npm run build` 即可。
