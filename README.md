<p align="center">
  <img src="public/app-icon.png" width="128" alt="Kakko 图标">
</p>

<h1 align="center">Kakko（括弧）</h1>

<p align="center">
  <b>大整数不丢精度的原生 macOS JSON 工作台</b><br>
  格式化 · 校验 · 结构树检索 · 安全编辑 · 类型生成 —— 粘贴进来，原样看清每一个数字
</p>

<p align="center">
  <a href="https://github.com/gexiaowei/kakko/releases/latest"><img alt="最新版本" src="https://img.shields.io/github/v/release/gexiaowei/kakko?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&color=f97316"></a>
  <img alt="平台" src="https://img.shields.io/badge/macOS-11%2B-lightgrey">
  <img alt="架构" src="https://img.shields.io/badge/macOS-arm64%20%7C%20x86__64-lightgrey">
  <a href="LICENSE"><img alt="许可证" src="https://img.shields.io/badge/license-MIT-green"></a>
</p>

<p align="center">
  <a href="https://github.com/gexiaowei/kakko/releases/latest"><b>⬇️ 下载最新版</b></a> ·
  <a href="https://referenceerror.xyz/kakko/">官网</a> ·
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="docs/images/zh-hero.png" alt="Kakko 双栏：左侧源码编辑器，右侧虚拟化结构树与节点编辑" width="900">
</p>

---

## 为什么是 Kakko

后端返回的订单号、用户 ID 动辄 19 位，而浏览器和绝大多数基于 JavaScript 的 JSON 工具会**悄悄把它们四舍五入**：`9007199254740993` 显示成 `9007199254740992`，`1299.00` 变成 `1299`。排查线上问题时，这种“看起来对”的错误最致命。

Kakko 用自研的无损解析器读取 JSON，**数字写成什么样就保留什么样**，再配上一套顺手的原生桌面工作流：

- **大整数无损**：64 位 ID、BigInt、高精度小数原样保留；超出安全整数范围的节点带 `64b+` 标记。格式化、压缩、编辑、保存都不会损失精度。
- **原生、轻量、离线**：基于 Tauri（Rust + 系统 WebView），安装包约 5 MB；除可选的更新检查外不联网，不上传任何数据。
- **为排查而做**：大文档也能流畅滚动的虚拟化结构树、键/值/正则搜索、一键复制 JSONPath。
- **改得放心**：节点级编辑配合完整的撤销/重做，所有修改都实时回写源码。

> 名字来自日语「括弧（かっこ）」，也就是括号。

## 下载与安装

1. 打开 [Releases](https://github.com/gexiaowei/kakko/releases/latest)，按 Mac 芯片下载对应安装包：
   - **Apple Silicon（M 系列）**：`Kakko-*-arm64.dmg`
   - **Intel**：`Kakko-*-x86_64.dmg`
2. 双击打开，把 **Kakko** 拖进「应用程序」。
3. 启动即可使用。正式版经过 Apple 公证，不会弹出「无法验证开发者」。

> **系统要求**：macOS 11 Big Sur 及以上。

想校验下载文件？Releases 里附带 `SHA256SUMS.txt`：

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
```

<details>
<summary>旧版本（0.1.x，名为 JSON Handle）提示“已损坏，无法打开”？</summary>

旧版本没有经过签名和公证，可以在终端执行下面的命令后再打开，或者直接升级到新版 Kakko：

```bash
xattr -dr com.apple.quarantine "/Applications/JSON Handle.app"
```

</details>

## 核心特性

### 🔢 无损解析大整数与小数

- 自研解析器把数字按原始文本保存，`1876543210987654321`、`9007199254740993`、`1299.00` 全部原样显示、原样保存。
- 超出 JavaScript 安全整数范围的值带 `64b+` 徽标，状态栏显示「大整数无损保护」。
- 格式化（`⇧⌘F`）、压缩（`⇧⌘M`）、节点编辑、类型生成全链路无损。

### 🌲 虚拟化结构树与搜索

<p align="center">
  <img src="docs/images/zh-search.png" alt="在结构树中搜索 sku，高亮命中并逐个跳转" width="820">
</p>

- 左侧源码、右侧结构树，分栏可拖拽，双击分隔条恢复默认比例。
- 结构树按需渲染，几万个节点的大文档也能流畅展开和滚动。
- 搜索（`⌘F`）支持「全部 / 键名 / 值」三种范围，以及正则（`.*`）和区分大小写（`Aa`）；`Enter` / `⇧Enter` 在命中项之间跳转。
- 语法错误时一键跳到出错位置，修好后结构树自动刷新。

### ✏️ 安全的节点编辑

- 选中节点后，可以按「JSON 字面量」或「纯文本字符串」两种方式修改，`⌘Enter` 应用。
- 右键菜单：复制路径（如 `$.data.items[0].skuId`）、复制值、复制键名、复制压缩 JSON、删除节点。
- 完整的撤销 / 重做（`⌘Z` / `⇧⌘Z`），在结构树里改错、删错的节点都能撤回。

### 🧬 一键生成类型

<p align="center">
  <img src="docs/images/zh-codegen.png" alt="根据选中节点生成 TypeScript / Java / Kotlin 类型" width="820">
</p>

- 根据选中节点（未选中时默认根节点）推断结构，生成 **TypeScript**、**Java**、**Kotlin** 类型定义。
- 嵌套对象按路径自动命名；Java / Kotlin 会按数值范围自动区分 `Integer`、`Long` 与 `BigInteger`。

### 🎨 原生体验

<p align="center">
  <img src="docs/images/zh-dark.png" alt="深色模式" width="820">
</p>

- 亮色 / 深色 / 跟随系统三种外观，中文 / English 界面。
- 原生菜单、打开与保存文件，或者直接把 `.json` 文件拖进窗口。
- 缩进可选 2 或 4 个空格。
- 内置更新检查：对比 GitHub 最新 Release，只提示、不自动下载。

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘N` / `⌘O` | 新建 / 打开 |
| `⌘S` / `⇧⌘S` | 保存 / 另存为 |
| `⌘Z` / `⇧⌘Z` | 撤销 / 重做 |
| `⇧⌘F` / `⇧⌘M` | 格式化 / 压缩 |
| `⌘F` | 搜索结构树 |
| `Enter` / `⇧Enter` | 下一个 / 上一个命中 |
| `⇧⌘]` / `⇧⌘[` | 全部展开 / 全部折叠 |
| `⌘Enter` | 应用节点修改 |
| `⌘,` | 设置 |

## 从源码构建

需要 Node.js 20+、pnpm 10、Rust stable，以及 Xcode Command Line Tools。

```bash
git clone https://github.com/gexiaowei/kakko.git
cd kakko

pnpm install
pnpm dev            # 仅前端，在浏览器里调试界面
pnpm tauri dev      # 启动桌面应用（开发模式）
pnpm tauri:build    # 打包 .app，产物在 src-tauri/target/release/bundle/macos/
```

本地构建没有经过签名，仅供自己使用。对外分发的签名、公证与发布流程见 [docs/RELEASING.md](docs/RELEASING.md)。

### 项目结构

```
.
├── src/                    # 前端（React 19 + Vite + Tailwind）
│   ├── components/         # Toolbar、EditorPane、TreePane、Dialogs 等界面组件
│   ├── hooks/              # 文档状态、主题、更新检查
│   └── lib/                # 无损 JSON 解析、JSONPath、结构树模型、搜索、类型生成、i18n
├── src-tauri/              # Tauri（Rust）：原生菜单、窗口、文件读写
├── site/                   # 官网（GitHub Pages）
└── docs/                   # 截图、演示数据、发布文档
```

截图使用的演示数据在 [`docs/demo/order.json`](docs/demo/order.json)。

## 反馈与贡献

遇到问题或有想法，欢迎到 [Issues](https://github.com/gexiaowei/kakko/issues) 反馈。提交 PR 前请先运行 `pnpm lint` 和 `pnpm build`，确认可以通过。

> Kakko 的前身叫 JSON Handle，和 Chrome 插件「JSON-handle」没有任何关系。

## 许可证

[MIT](LICENSE) © gexiaowei
