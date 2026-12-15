<div align="center">
  <img src="../assets/logo.svg" alt="FileTree 图标" width="104"><br>
  <strong>FileTree</strong><br>
  <sub>轻量级、Git 感知的 Antigravity 文件浏览与即时编辑插件。</sub>
  <p>
    <img alt="Linux 与 macOS" src="https://img.shields.io/badge/platform-Linux_%7C_macOS-30343f?style=flat">
    <img alt="Node.js 18+" src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat&logo=node.js&logoColor=white">
    <img alt="Antigravity Sidecar + MCP App" src="https://img.shields.io/badge/Antigravity-Sidecar_%2B_MCP_App-2563eb?style=flat">
    <img alt="版本 v1.1.0" src="https://img.shields.io/badge/release-v1.1.0-1683c7?style=flat">
    <img alt="MIT 许可证" src="https://img.shields.io/badge/license-MIT-5b9d2f?style=flat">
  </p>
  <p><a href="../README.md">English</a> · 简体中文</p>
  <p><strong>右侧辅助栏常驻秒开</strong> · <strong>Git Ignore 虚化与斜体</strong> · <strong>10 套 VS Code 全界面主题 + Material 文件夹</strong> · <strong>本地下载</strong></p>
</div>

FileTree 是一个面向 Antigravity 的轻量级、零前端框架文件浏览与编辑插件（Sidecar UI + MCP App + Skill）。它在右侧辅助栏中常驻秒开，自动跟随当前对话工作区，完整支持基于真实 Git 规则的忽略文件虚化与斜体展示、VS Code 风格矢量图标、35+ 语言语法高亮、打开即编辑、Git Diff 查看、全局快速搜索与完整的文件管理功能。

## 核心亮点

- **右侧辅助栏秒开**：采用常驻回环 Sidecar 架构（服务端仅 ~66 KiB、前端经典 IIFE 仅 ~127 KiB，无重型前端框架或编辑器依赖），内置内存预热缓存与 `GET` 免预检读取（热缓存首屏 `< 5 ms`）；同时提供左侧全页 MCP App 视图（`global`）。
- **精准 Git Ignore 视觉处理**：按展开目录懒加载执行 `git check-ignore --stdin -z`，原生遵循多级 `.gitignore`、反向 `!pattern` 规则、`.git/info/exclude`、全局 `core.excludesFile` 以及已跟踪文件例外（同时兼容符号链接工作区与 macOS `/var` 路径）。
  - 可实时切换 **虚化显示**（自定义透明度、斜体开关、可选柔焦模糊且悬停恢复清晰）、**隐藏忽略** 或 **正常显示**。
  - 打开被忽略文件时，顶部信息栏自动显示命中的具体忽略规则（`来源文件:行号:模式`）。
- **VS Code 风格矢量图标、文件夹形态与全界面配色主题**：
  - 内置高清晰度彩色 SVG 文件图标（Python 双蛇、TS/JS、React、Rust、Go、C/C++、Java、Kotlin、Verilog/SystemVerilog/HDL 芯片、Shell、Git、Docker、SQL、Markdown、JSON、YAML、图片、锁文件、PDF 等）及 **3 种可切换文件夹形态**：**Material 徽章**（双层立体文件夹 + 12 种微缩矢量语义角标，覆盖 `src`、`tests`、`docs`、`ui`、`server`、`scripts`、`assets`、`config`、`.git`、`node_modules`、`dist`、`__pycache__`/`.venv`）、**极简线条**（Symbols / Catppuccin 线性轮廓风）与 **纯净双层**。
  - 内置 **10 套 VS Code 全界面亮/暗双模式主题**（`One Pro`、`Catppuccin`、`Tokyo Night`、`VS Code+`、`GitHub`、`Nord`、`Rosé Pine`、`Dracula`、`Gruvbox`、`Solarized`，侧栏、代码画布、行号槽、边框、选中态与语法高亮整套联动）与 **5 套文件夹色盘**（`Material 经典`、`Catppuccin 柔彩`、`Tokyo 鲜明`、`Nord 冷调`、`极简石墨`），画布预览卡片零闪烁实时切换，自动跟随宿主亮/暗模式。
- **35+ 语言高亮、丰富文件展示与打开即编辑**：
  - 跨行有状态词法高亮器，准确识别多行块注释（`/* ... */`、`<!-- ... -->`、`--[[ ... ]]`、`<# ... #>`、`{- ... -}`、`=begin ... =end`）与 Python/Julia/Elixir 三引号文档字符串；代码默认始终自动换行，阅读排版舒展清晰。
  - **文件元信息条**实时展示语言色彩圆点、当前行数、文件体积、编码与换行符及明确的编辑状态提示，配合顶栏 `[编辑 | 只读 | 预览 | 表格 | Diff]` 分段切换器，随时一键切换。
  - 所有可写文本文件打开即进入实时语法高亮可编辑模式，支持 `Tab`/`Shift+Tab` 缩进、`Ctrl/Cmd+S` 防冲突原子保存；修改后无论点击面包屑上一级、返回键、切换文件还是切换工作区，都会弹出 **保存 / 不保存 / 取消** 提示。
  - 内置 **Markdown** 实时预览（含代码块语言标题条）、**CSV / TSV** 粘性表头表格视图、**图片画廊**（实时 `W × H px` 分辨率 + 棋盘格/浅底/深底切换）、二进制文件操作卡片、Git **变更** 标签页、行内 **Diff** 视图，以及可点击直达任意上级目录的路径面包屑。
- **完整文件管理、自定义本地下载与 Gemini 对话联动**：
  - 支持新建文件/文件夹（支持 `sub/a.ts` 嵌套路径）、树内原地重命名（`F2`）、移动路径、创建副本、复制绝对/相对路径、安全删除（非空目录二次确认子项数量），以及 `Ctrl/Cmd+P` 文件名模糊搜索（`git ls-files`）与文本内容搜索（`git grep -z`，完整支持中文路径）。
  - **可自定义路径的本地下载**（支持单文件原样下载与文件夹自动打包 `.zip`）：点击下载弹出保存对话框，可自由选择保存到本机任意目录（内置常用目录快捷芯片 + 可点选文件夹浏览器 + 记住默认路径 + 跳过弹窗开关），或使用浏览器 / 系统「另存为」下载，重名自动编号不覆盖原文件。
  - **直接发送到 Gemini 对话**：支持将当前文件（可附带选中代码行与提问说明）直接发送至当前活跃的 Gemini 对话并立即可见，同时也支持附加待发备注、一键复制 `@路径` 或在右侧原生标签页打开，内置 **中文 / EN** 双语切换。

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
2. 在右侧辅助栏点击 **`+`** 菜单选择 **FileTree**，或在对话中点击 `[FileTree](sidecar://filetree/explorer/)` 胶囊入口立即打开（也可从左侧栏打开全页视图）。
3. 点击文件夹懒加载展开，点击任意文本文件立即查看与编辑；点击文件顶部路径面包屑中的任意上级目录名即可直接返回并定位到该目录。
4. 点击右上角设置图标可随时切换 **10 套代码主题**、**5 套文件夹配色**、**Git Ignore 显示模式 / 斜体 / 柔焦模糊 / 透明度**、排序规则、隐藏文件显示及 **中文 / EN** 界面语言。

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

- 完全本地运行，无任何遥测、统计或外部网络请求。
- Sidecar HTTP 服务严格仅监听回环地址 `127.0.0.1`，所有写操作接口均强制校验 `X-Sidecar-Token`。
- 所有文件操作均校验工作区路径边界，拦截 NUL 字符与 `..` 路径穿越，禁止删除 `/` 或 `$HOME`，写入时保护符号链接不破坏原链接，采用原子写入与 `mtime` 磁盘冲突检测，并对二进制与大文件做安全截断保护。
- 用户偏好以 `0600` 权限原子持久化在 Antigravity 分配的数据目录（`${PLUGIN_DATA}` / `${ANTIGRAVITY_EXECUTABLE_DATA_DIR}`）中。

## 本地开发

```bash
# 安装构建与测试依赖
npm install

# 重新编译 Sidecar 后端、Sidecar IIFE 前端、MCP 服务端与 MCP App HTML
npm run build

# 运行端到端 MCP、Sidecar HTTP、Git Ignore 与语法高亮测试
npm test

# 严格校验插件规范
agy plugin validate --strict .
```

## 卸载

在 **Customizations > Installed** 中禁用或卸载 **FileTree**，或执行：

```bash
agy plugin uninstall filetree
```

## 许可证

FileTree 基于 [MIT License](../LICENSE) 开源。
