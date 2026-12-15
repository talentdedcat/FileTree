<div align="center">
  <img src="../assets/logo.svg" alt="FileTree 图标" width="104"><br>
  <strong>FileTree</strong><br>
  <sub>轻量级、Git 感知的 Antigravity 文件浏览与即时编辑插件。</sub>
  <p>
    <img alt="Linux 与 macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-30343f?style=flat">
    <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat&logo=node.js&logoColor=white">
    <img alt="Antigravity MCP App" src="https://img.shields.io/badge/Antigravity-MCP_App-2563eb?style=flat">
    <img alt="版本 v1.1.0" src="https://img.shields.io/badge/release-v1.1.0-1683c7?style=flat">
    <img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-5b9d2f?style=flat">
  </p>
  <p><a href="../README.md">English</a> · 简体中文</p>
  <p><strong>右侧辅助栏 MCP App 预热秒开</strong> · <strong>VS Code 多标签页</strong> · <strong>直接引用到对话输入框</strong> · <strong>10 套 VS Code 主题</strong></p>
</div>

FileTree 是一个面向 Antigravity 的轻量级、零前端框架文件浏览与编辑插件（MCP App + Skill），同时提供右侧辅助栏（`aux_pane`）与左侧全页（`global`）入口，支持预热缓存秒开、基于真实 Git 规则的忽略文件虚化斜体、VS Code 矢量图标与顶部多标签页、35+ 语言高亮、打开即编辑、选中代码右键直接引用到对话输入框、Git Diff 查看、全局搜索与完整的文件管理功能。

## 核心亮点

- **右侧辅助栏与全页双入口预热秒开**：单文件内联经典 IIFE 界面（无重型编辑器或前端框架依赖），配合启动即预热的本地 MCP 服务端（热缓存首屏 `< 5 ms`），同时注册 `aux_pane` 右侧栏与 `global` 左侧栏入口。
- **精准 Git Ignore 视觉处理**：按展开目录懒加载执行 `git check-ignore --stdin -z`，原生遵循多级 `.gitignore`、反向 `!pattern` 规则、`.git/info/exclude`、全局 `core.excludesFile` 以及已跟踪文件例外（同时兼容符号链接工作区与 macOS `/var` 路径）。
  - 可实时切换 **虚化显示**（自定义透明度、斜体开关、可选柔焦模糊且悬停恢复清晰）、**隐藏忽略** 或 **正常显示**。
  - 打开被忽略文件时，顶部信息栏自动显示命中的具体忽略规则（`来源文件:行号:模式`）。
- **VS Code 风格矢量图标、8 种文件夹形态与全界面配色主题**：
  - 内置高清晰度彩色 SVG 文件图标（Python 双蛇、TS/JS、React、Rust、Go、C/C++、Java、Kotlin、Verilog/SystemVerilog/HDL 芯片、Shell、Git、Docker、SQL、Markdown、JSON、YAML、图片、锁文件、PDF 等）及 **8 种 VS Code 风格可切换文件夹形态**（设置面板带实时矢量图标预览）：**Material 徽章**（双层立体文件夹 + 15 种微缩矢量语义角标，覆盖 `src`、`tests`、`docs`、`ui`、`server`、`scripts`、`assets`、`config`、`.git`、`node_modules`、`dist`、`runs`、`data`、`utils`、`__pycache__`/`.venv`）、**Catppuccin 柔润**、**Symbols 极简**、**Bearded 锐角**、**macOS 立体**（居中浮雕语义徽标）、**VSCode 经典**（内置白纸卡 + 语义角标）、**极简线条** 与 **纯净双层**。
  - 内置 **10 套 VS Code 全界面亮/暗双模式主题**（`One Pro`、`Catppuccin`、`Tokyo Night`、`VS Code+`、`GitHub`、`Nord`、`Rosé Pine`、`Dracula`、`Gruvbox`、`Solarized`，侧栏、代码画布、行号槽、边框、选中态与语法高亮整套联动）与 **6 套文件夹色盘**（`Material 经典`、`Catppuccin 柔彩`、`Tokyo 鲜明`、`Nord 冷调`、`暖金经典`、`极简石墨`），画布预览卡片零闪烁实时切换，自动跟随宿主亮/暗模式。
- **35+ 语言高亮、VS Code 风格多标签页与纯编辑体验**：
  - **VS Code 风格顶部标签栏**：每打开一个文件即在顶部保留独立标签（带文件图标、同名目录区分、未保存圆点悬停切换 `×`、鼠标中键关闭、右键「关闭 / 关闭其他 / 关闭右侧 / 关闭全部」），切换标签零耗时并完整保留各自未保存草稿与滚动位置。
  - 跨行有状态词法高亮器，准确识别多行块注释与三引号文档字符串；代码默认始终自动换行。
  - 所有可写文本文件打开即直接编辑（无多余「只读/编辑」切换），支持 `Tab`/`Shift+Tab` 缩进、`Ctrl/Cmd+S` 防冲突原子保存；关闭未保存标签或切换工作区时弹出 **保存 / 不保存 / 取消** 提示。
  - 内置 **Markdown** 实时预览（含代码块语言标题条）、**CSV / TSV** 粘性表头表格视图、**图片画廊**（实时 `W × H px` 分辨率 + 棋盘格/浅底/深底切换）、二进制文件卡片、Git **变更** 标签页、行内 **Diff** 视图及可点击路径面包屑。
- **完整文件管理、远程直下本机与零指令上下文粘贴**：
  - 支持新建文件/文件夹、原地重命名（`F2`）、移动、副本、复制 `@相对路径` / 绝对路径、安全删除及 `Ctrl/Cmd+P` 全局文件名与内容搜索。
  - **零配置本机下载（原生兼容远程 SSH）**：点击文件的下载图标（`↓`）会通过官方 `toggle-aux-pane` 直接打开该文件的 Antigravity 原生标签页，点一下原生页右上角下载即可零配置保存到本机（2 步完成、无需任何 SSH 端口转发）。插件已预置 MCP Apps 标准 `ui/download-file`（`app.downloadFile`）为第 1 优先级，宿主未来开放后将自动升级为面板内 1 步直下。
  - **按次引用到对话输入框 & 选区右上角悬浮小标**：通过 Antigravity 官方 `updateModelContext` 接口，点击文件/文件夹引用按钮、右键选中代码，或直接点击代码选区右上角浮出的 **`📎 引用 L起–止`** 小标，即可把路径/代码片段按次加入 Gemini 输入框上方，不自动发指令、不常亮残留、不重复添加。

## 环境要求

- Linux 或 macOS 上的 Antigravity App / Antigravity CLI（`agy`）
- Node.js 18+（`node`）与 `git`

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
2. 在右侧辅助栏点击 **`+`** 菜单或 **Overview > Plugins** 选择 **FileTree** 立即打开（也可从左侧栏打开全页视图）。
3. 点击文件夹懒加载展开，点击任意文本文件立即查看与编辑；点击文件顶部路径面包屑中的任意上级目录名即可直接返回并定位到该目录。
4. 点击右上角设置图标可随时切换 **10 套代码主题**、**8 种 VS Code 文件夹形态**、**6 套文件夹色盘**、**Git Ignore 显示模式 / 斜体 / 柔焦模糊 / 透明度**、排序规则、隐藏文件显示及 **中文 / EN** 界面语言。

### 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl/Cmd + P` | 打开全局文件名 / 文本内容搜索 |
| `Ctrl/Cmd + S` | 原子保存当前编辑中的文件 |
| `F2` | 树内原地重命名选中项 |
| `Delete` / `Backspace` | 删除选中项（带安全确认弹窗） |
| `↑` / `↓` / `←` / `→` / `Enter` | 键盘浏览、展开/折叠与打开文件 |
| `Tab` / `Shift + Tab` | 编辑器缩进 / 反向缩进 |
| `Escape` | 关闭弹窗、右键菜单或设置面板 |

## 隐私与安全

- 完全通过本地 stdio MCP 运行，不监听任何网络端口，无任何遥测、统计或外部网络请求。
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

- [ ] **面板内 1 步直接下载文件与 `.zip` 文件夹到本机（不跳转原生标签页）**：
  当前 Antigravity Desktop 的 MCP App iframe 沙箱未放行 `allow-downloads` 且宿主尚未实现 MCP Apps 标准的 `ui/download-file`（`app.downloadFile`）能力，因此目前采用跨本地与远程 SSH 唯一免配置的最短路径（FileTree 点 `↓` → 打开原生标签页 → 点一下原生下载，共 2 步）。FileTree 已将 `app.downloadFile()` 接在第 1 优先级，待 Antigravity Desktop 宿主后续开放 `ui/download-file` 支持后，将自动升级为面板内 1 步直出系统保存框（并同步启用文件夹 `.zip` 一键下载）。

## 卸载

在 **Customizations > Installed** 中禁用或卸载 **FileTree**，或执行：

```bash
agy plugin uninstall filetree
```

## 许可证

FileTree 基于 [MIT License](../LICENSE) 开源。
