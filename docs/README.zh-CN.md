<div align="center">
  <img src="../assets/logo.svg" alt="FileTree 图标" width="104"><br>
  <strong>FileTree</strong><br>
  <sub>轻量级、Git 感知的 Antigravity 文件浏览与即时编辑插件。</sub>
  <p>
    <img alt="Linux 与 macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-30343f?style=flat">
    <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat&logo=node.js&logoColor=white">
    <img alt="仅支持 Antigravity App" src="https://img.shields.io/badge/Antigravity-仅支持_Desktop_App-d97706?style=flat">
    <img alt="Antigravity MCP App" src="https://img.shields.io/badge/UI-MCP_App-2563eb?style=flat">
    <img alt="版本 v1.2.7" src="https://img.shields.io/badge/release-v1.2.7-1683c7?style=flat">
    <img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-5b9d2f?style=flat">
  </p>
  <p><a href="../README.md">English</a> · 简体中文</p>
  <p><strong>启动预热 MCP App 右侧栏</strong> · <strong>原生输入框引用胶囊</strong> · <strong>Git 分支切换</strong> · <strong>VS Code 多标签页</strong></p>
</div>

FileTree 是一个面向 Antigravity 的轻量级、零前端框架文件浏览与编辑插件（启动预热 MCP App + Skill）。专注于右侧辅助栏（`aux_pane` / Pin Tab，不占用左侧栏入口），运行在随 Antigravity 启动自动拉起的本地 stdio MCP 服务端上（`"command": "node"`，预热工作区与首帧 SSR HTML 内存缓存），并通过 Antigravity 官方 `app.updateModelContext()` 接口，支持点击文件、右键选区或点击代码选区右上角悬浮小标，**真正在 Gemini 对话输入框上方依次生成可见的引用胶囊**。内置基于真实 Git 规则的忽略文件虚化斜体、Git 分支切换（含非 Git 目录优雅展示）、双语悬浮提示、VS Code 矢量图标与顶部多标签页、35+ 语言高亮、打开即编辑、Git Diff 查看、全局搜索与完整的文件管理功能。

> [!IMPORTANT]
> **仅支持 Antigravity Desktop App 使用。** FileTree 的 MCP App 可视化界面**只能**在 **Antigravity 桌面端 App** 中打开和使用；纯终端 `agy` CLI **无法**显示图形界面，仅用于命令行安装、校验与卸载插件。

## 界面预览

> 以下均为 FileTree 真实运行界面直接截取（使用通用占位示例目录，不含任何实际项目代码）。

<p align="center">
  <img src="../assets/preview-explorer.png" alt="FileTree 右侧辅助栏主界面、gitignore 虚化与 VS Code 多标签页实机截图" width="880">
</p>
<p align="center"><sub>右侧辅助栏主界面：实时 <code>.gitignore</code> 虚化斜体、Material 文件夹徽章、VS Code 多标签页与打开即编辑。</sub></p>

<p align="center">
  <img src="../assets/preview-branch.png" alt="FileTree 实时 Git 分支切换弹窗实机截图" width="880">
</p>
<p align="center"><sub>Git 分支切换弹窗：支持本地/远程跟踪分支切换、新建分支及与外部终端 Git 操作实时同步。</sub></p>

<p align="center">
  <img src="../assets/preview-nongit.png" alt="FileTree 非 Git 本地目录模式实机截图" width="880">
</p>
<p align="center"><sub>非 Git 本地目录模式：顶栏虚线 <code>No Git / 非 Git</code> 标识、左下角 <code>Local folder · No Git</code>，自动隐藏变更页签与 Diff 按钮。</sub></p>

<p align="center">
  <img src="../assets/preview-settings.png" alt="FileTree 设置面板 10 套主题与 8 种文件夹形态实机截图" width="880">
</p>
<p align="center"><sub>设置面板：10 套全界面 VS Code 主题、8 种文件夹形态、6 套文件夹色盘与 Git Ignore 样式控制。</sub></p>

<p align="center">
  <img src="../assets/preview-update.png" alt="FileTree 右上角一键 Upgrade 自动更新实机截图" width="880">
</p>
<p align="center"><sub>右上角一键 <code>Upgrade</code> 按钮：点击后后台自动下载并校验最新 GitHub Release，完成前当前版本正常可用，完成后原子切换最新版并自动清理旧版本。</sub></p>

## 核心亮点

- **随 Antigravity 启动自动预热（右侧辅助栏专属 MCP App `aux_pane`）**：
  - 通过 `"command": "node"` 直接启动（支持 Antigravity 内置 Node 运行时兜底，无额外 shell 启动开销）并配置 `open_file_explorer` 预注册（`"eager": true`），开启 Antigravity 即自动连接并后台常驻；不向左侧栏塞入多余入口。
  - MCP `initialize` 完成后立即探测工作区、预热 Git 状态并在内存中预烘焙首帧 SSR HTML（仅内联当前主题与语言，手动打开零重复传树、零二次闪刷，编辑器样式与 35+ 语言关键词词典在首帧画完后后台静默预热）；右键标签页选择 **Pin Tab** 固定一次后，配合 `Cmd/Ctrl+Shift+B` 即可 **0 ms** 瞬开收起。
- **实时 Git 同步、分支切换与非 Git 目录优雅兼容**：
  - 基于 `.git` 元数据指纹（`HEAD`、当前 ref、`index`、`refs`、`.gitignore`）与零闪烁前台静默同步，终端执行 `git checkout / add / commit / reset / init` 或 Agent 改文件后，分支、变更计数、树徽章（`M`/`MM`/`A`/`AM`/`D`/`R`/`?`/`U`）、「变更」页与 `Diff` 视图自动实时更新。
  - 点击顶栏或左下角状态栏的分支胶囊即可搜索、切换本地/远程跟踪分支，或直接基于 `HEAD` 新建分支，内置未保存编辑保护与已开标签页自动刷新。
  - 打开普通本地目录（非 Git 仓库）时清晰展示「非 Git」标识、自动隐藏「变更」页签，所有浏览、编辑、搜索与文件操作照常可用。
- **精准 Git Ignore 视觉处理**：按展开目录懒加载执行 `git check-ignore --stdin -z`，原生遵循多级 `.gitignore`、反向 `!pattern` 规则、`.git/info/exclude`、全局 `core.excludesFile` 以及已跟踪文件例外（同时兼容符号链接工作区与 macOS `/var` 路径）。
  - 可实时切换 **虚化显示**（自定义透明度、斜体开关、可选柔焦模糊且悬停恢复清晰）、**隐藏忽略** 或 **正常显示**。
  - 打开被忽略文件时，顶部信息栏自动显示命中的具体忽略规则（`来源文件:行号:模式`）。
- **VS Code 风格矢量图标、8 种文件夹形态与全界面配色主题**：
  - 内置高清晰度彩色 SVG 文件图标（Python 双蛇、TS/JS、React、Rust、Go、C/C++、Java、Kotlin、Verilog/SystemVerilog/HDL 芯片、Shell、Git、Docker、SQL、Markdown、JSON、YAML、图片、锁文件、PDF 等）及 **8 种 VS Code 风格可切换文件夹形态**（设置面板带实时矢量图标预览）：**Material 徽章**（双层立体文件夹 + 15 种微缩矢量语义角标，覆盖 `src`、`tests`、`docs`、`ui`、`server`、`scripts`、`assets`、`config`、`.git`、`node_modules`、`dist`、`runs`、`data`、`utils`、`__pycache__`/`.venv`）、**Catppuccin 柔润**、**Symbols 极简**、**Bearded 锐角**、**macOS 立体**（居中浮雕语义徽标）、**VSCode 经典**（内置白纸卡 + 语义角标）、**极简线条** 与 **纯净双层**。
  - 内置 **10 套 VS Code 全界面亮/暗双模式主题**（`One Pro`、`Catppuccin`、`Tokyo Night`、`VS Code+`、`GitHub`、`Nord`、`Rosé Pine`、`Dracula`、`Gruvbox`、`Solarized`，侧栏、代码画布、行号槽、边框、选中态与语法高亮整套联动）与 **6 套文件夹色盘**（`Material 经典`、`Catppuccin 柔彩`、`Tokyo 鲜明`、`Nord 冷调`、`暖金经典`、`极简石墨`），画布预览卡片零闪烁实时切换，自动跟随宿主亮/暗模式。
- **35+ 语言高亮、VS Code 风格多标签页与纯编辑体验**：
  - **VS Code 风格预览与常驻多标签页**：单击文件树、变更或搜索结果时以**斜体预览标签页**打开，继续单击其他文件会在原位替换而不堆积历史标签；双击文件或标签页、开始编辑内容、新建文件或右键选择「保持打开」即转为常驻标签页（带文件图标、同名目录区分、未保存圆点悬停切换 `×`、鼠标中键关闭、右键「关闭 / 关闭其他 / 关闭右侧 / 关闭全部 / 保持打开」、关闭后按最近访问顺序回切，并完整保留各自未保存草稿与滚动位置）。
  - 跨行有状态词法高亮器，准确识别多行块注释与三引号文档字符串；代码默认始终自动换行。
  - 所有可写文本文件打开即直接编辑（无多余「只读/编辑」切换），支持按本机操作系统自动区分的文件内**查找与替换**（macOS 使用 `⌘F` / `⌥⌘F`，Windows &amp; Linux 使用 `Ctrl+F` / `Ctrl+H`，支持选区自动带入、区分大小写 `Aa` / 全词 `\b` / 正则 `.*`、实时全部高亮与当前项定位，同时兼容 Diff、Markdown 预览与 CSV 表格）、`Tab`/`Shift+Tab` 缩进、`⌘S`/`Ctrl+S` 防冲突原子保存；关闭未保存标签或切换工作区时弹出 **保存 / 不保存 / 取消** 提示。
  - 内置 **Markdown** 实时预览（含代码块语言标题条）、**CSV / TSV** 粘性表头表格视图、**图片画廊**（实时 `W × H px` 分辨率 + 棋盘格/浅底/深底切换）、二进制文件卡片、Git **变更** 标签页、行内 **Diff** 视图及可点击路径面包屑。
- **完整文件管理与零指令上下文粘贴**：
  - 支持新建文件/文件夹、原地重命名（`F2`）、移动、副本、复制 `@相对路径` / 绝对路径、在 Antigravity 原生标签页打开（`↗`）、安全删除及 `Ctrl/Cmd+P` 全局文件名与内容搜索。
  - **按次引用胶囊、选区悬浮小标与原生拖拽**：基于 Antigravity 官方 `app.updateModelContext()` 接口，点击文件/文件夹引用按钮、右键选中代码，或点击代码选区右上角浮出的 **`📎 引用 L起–止`** 小标，即可**真正在 Gemini 对话输入框上方依次添加独立引用胶囊**（绝不发指令，并同步复制 `@相对路径`）；也支持直接将文件、标签页或面包屑拖入对话框。

## 环境要求

- **仅支持 Antigravity Desktop App**——FileTree 图形界面**只能在 Antigravity 桌面客户端（App）中使用**；纯终端 `agy` CLI 无法渲染图形界面，仅用于执行 `agy plugin install / validate / uninstall` 等安装管理命令。
- Node.js 18+（`node`，或 Antigravity 内置 Node 运行时）与 `git`

仓库已内置预构建产物，安装后开箱即用，无需执行 `npm install` 或手动编译。

## 安装

### 从 GitHub 安装（推荐）

```bash
agy plugin install https://github.com/talentdedcat/FileTree
```

### 从本地源码安装

```bash
git clone https://github.com/talentdedcat/FileTree.git
agy plugin validate --strict ./FileTree
agy plugin install ./FileTree
```

## 使用方式

1. 在 **Customizations > Installed** 中启用 **FileTree**（热生效，无需重启）。
2. 在右侧辅助栏点击 **`+`** 菜单或 **Overview > Plugins** 选择 **FileTree** 打开。
   - **推荐技巧（0 ms 切换）**：首次打开后右键 **FileTree** 标签页选 **Pin Tab（固定标签页）**，平时用 `Cmd+Shift+B`（macOS）或 `Ctrl+Shift+B`（Linux / Windows）折叠/展开右侧栏，无需每次关闭重开。
3. 点击文件夹懒加载展开，点击任意文本文件立即查看与编辑；点击文件顶部路径面包屑中的任意上级目录名即可直接返回并定位到该目录。
4. 点击右上角设置图标可随时切换 **10 套代码主题**、**8 种 VS Code 文件夹形态**、**6 套文件夹色盘**、**Git Ignore 显示模式 / 斜体 / 柔焦模糊 / 透明度**、排序规则、隐藏文件显示及 **中文 / EN** 界面语言。

### 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Cmd + F`（macOS）/ `Ctrl + F`（Win/Linux） | 在当前打开的文件中查找（自动带入选中文本，支持 `Aa` / `\b` / `.*`） |
| `Option + Cmd + F`（macOS）/ `Ctrl + H`（Win/Linux） | 在当前可编辑文件中查找并替换 |
| `Enter` / `Shift + Enter`（`Cmd+G` / `F3`） | 跳转到下一个 / 上一个文件内匹配项 |
| `Cmd + P`（macOS）/ `Ctrl + P`（Win/Linux） | 打开全局文件名 / 文本内容搜索 |
| `Cmd + S`（macOS）/ `Ctrl + S`（Win/Linux） | 原子保存当前编辑中的文件 |
| `F2` | 树内原地重命名选中项 |
| `Delete` / `Backspace` | 删除选中项（带安全确认弹窗） |
| `↑` / `↓` / `←` / `→` / `Enter` | 键盘浏览、展开/折叠与打开文件 |
| `Tab` / `Shift + Tab` | 编辑器缩进 / 反向缩进 |
| `Escape` | 关闭弹窗、右键菜单、设置面板或文件内查找栏 |

## 隐私与安全

- 全部在本地私有 stdio MCP 进程内运行（无开放网络端口），无任何遥测或统计。可选的 GitHub Release 更新检测仅查询公开 `/releases/latest` 接口（6 小时本地缓存，不发送任何用户或本机信息），且可在设置面板随时关闭；点击右上角 **Upgrade** 后会在隔离暂存目录后台下载并校验安装包（完成前当前版本正常可用），校验通过后原子切换最新版并立即清除旧版本。
- 所有文件操作均校验工作区路径边界，拦截 NUL 字符与 `..` 路径穿越，禁止删除 `/` 或 `$HOME`，写入时保护符号链接不破坏原链接，采用原子写入与 `mtime` 磁盘冲突检测，并对二进制与大文件做安全截断保护。
- 用户偏好以 `0600` 权限原子持久化在 Antigravity 分配的插件数据目录（`${PLUGIN_DATA}`）中。

## 本地开发

```bash
# 安装构建与测试依赖
npm install

# 重新编译 MCP 服务端与单文件 MCP App HTML
npm run build

# 运行端到端 MCP、Git Ignore 与语法高亮测试
npm test

# 严格校验插件规范
agy plugin validate --strict .
```

## 后续计划 / TODO

- [ ] **Sidecar 极限秒开与直接插入对话引用兼得**：
  目前 Antigravity Desktop 的原生 Sidecar（`aux_pane`）可实现完全脱离 MCP、零等待的立即显示，但 Sidecar SDK 尚未开放 `updateModelContext` 接口，且实测 `addArtifactComment` 在右侧栏中无法将工作区文件作为待发引用插入聊天输入框；因此当前版本采用随 Antigravity 启动预热的 MCP App，以保证点击引用可直接将文件与代码胶囊插入当前对话（日常可右键 **Pin Tab** 固定标签页并配合 `Cmd/Ctrl+Shift+B` 折叠实现 0 ms 切换）。如果未来 Antigravity 官方在 Sidecar SDK 开放了真正的 `updateModelContext` 或对工作区文件生效的待发批注接口（或为 MCP App 开放客户端资源缓存与默认固定能力），将第一时间跟进支持。
- [ ] **面板内 1 步直接下载文件与 `.zip` 文件夹到本机（不跳转原生标签页）**：
  当前 Antigravity Desktop 的 MCP App iframe 沙箱未放行 `allow-downloads` 且宿主尚未实现 MCP Apps 标准的 `ui/download-file`（`app.downloadFile`）能力。待宿主后续开放 `ui/download-file` 后再接入面板内 1 步直下与 `.zip` 文件夹下载；目前如需在远程 SSH 下保存单文件到本地，可点击文件右上角 **在原生标签页打开（`↗`）** 后使用原生下载。

## 卸载

在 **Customizations > Installed** 中禁用或卸载 **FileTree**，或执行：

```bash
agy plugin uninstall filetree
```

## 感谢

感谢 [LINUX DO](https://linux.do) 社区对 FileTree 设计的支持和帮助。

## 许可证

FileTree 基于 [MIT License](../LICENSE) 开源。
