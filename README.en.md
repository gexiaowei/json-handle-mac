<p align="center">
  <img src="public/app-icon.png" width="128" alt="Kakko icon">
</p>

<h1 align="center">Kakko</h1>

<p align="center">
  <b>The lossless JSON workbench for macOS.</b><br>
  Format · validate · inspect · edit · generate types — and every number stays exactly as written.
</p>

<p align="center">
  <a href="https://github.com/gexiaowei/kakko/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/gexiaowei/kakko?color=f97316"></a>
  <img alt="Platform" src="https://img.shields.io/badge/macOS-11%2B-lightgrey">
  <img alt="Architecture" src="https://img.shields.io/badge/macOS-arm64%20%7C%20x86__64-lightgrey">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-green"></a>
</p>

<p align="center">
  <a href="https://github.com/gexiaowei/kakko/releases/latest"><b>⬇️ Download</b></a> ·
  <a href="https://referenceerror.xyz/kakko/">Website</a> ·
  <a href="README.md">简体中文</a>
</p>

<p align="center">
  <img src="docs/images/en-hero.png" alt="Source editor on the left, virtualized tree inspector with node editor on the right" width="900">
</p>

---

## Why Kakko

Backend IDs are often 19 digits long, and browsers and most JavaScript-based JSON tools **silently round them**: `9007199254740993` becomes `9007199254740992`, and `1299.00` becomes `1299`. When you are debugging production data, a value that only *looks* right is the worst kind of bug.

Kakko reads JSON with its own lossless parser, so **numbers stay exactly as written**. It wraps that in a fast native desktop workflow:

- **Lossless numbers** — 64-bit IDs, BigInts and high-precision decimals are preserved byte for byte. Values beyond the safe-integer range get a `64b+` badge. Formatting, minifying, editing and saving never lose precision.
- **Native, small, offline** — built with Tauri (Rust + the system WebView). The download is about 5 MB. Apart from the optional update check, Kakko never touches the network or uploads your data.
- **Built for debugging** — a virtualized tree that stays smooth on large documents, key / value / regex search, and one-click JSONPath copy.
- **Edit with confidence** — node-level editing with full undo / redo, written back to the source in real time.

> The name comes from the Japanese 括弧 (*kakko*), which means brackets.

## Install

1. Open [Releases](https://github.com/gexiaowei/kakko/releases/latest) and download the build for your Mac:
   - **Apple Silicon (M series)**: `Kakko-*-arm64.dmg`
   - **Intel**: `Kakko-*-x86_64.dmg`
2. Open the DMG and drag **Kakko** into Applications.
3. Launch it. Release builds are signed and notarized by Apple.

> **Requirements**: macOS 11 Big Sur or later.

To verify a download, use the `SHA256SUMS.txt` attached to each release:

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
```

<details>
<summary>An old 0.1.x build (named JSON Handle) says it is "damaged"?</summary>

Those builds were not signed or notarized. Either upgrade to Kakko, or run:

```bash
xattr -dr com.apple.quarantine "/Applications/JSON Handle.app"
```

</details>

## Features

### 🔢 Lossless big integers and decimals

- Numbers are stored as their original text, so `1876543210987654321`, `9007199254740993` and `1299.00` are displayed and saved exactly as written.
- Values outside JavaScript's safe-integer range get a `64b+` badge, and the status bar shows **Lossless BigInt**.
- Format (`⇧⌘F`), minify (`⇧⌘M`), node editing and type generation are all lossless.

### 🌲 Virtualized tree and search

<p align="center">
  <img src="docs/images/en-search.png" alt="Searching the tree for sku with highlighted matches" width="820">
</p>

- Source on the left, tree on the right. Drag the splitter to resize, or double-click it to reset.
- The tree only renders visible rows, so documents with tens of thousands of nodes stay smooth.
- Search (`⌘F`) across all fields, keys only or values only, with regex (`.*`) and match case (`Aa`). Use `Enter` / `⇧Enter` to jump between matches.
- On a syntax error, jump straight to the error position. The tree refreshes as soon as the JSON is valid again.

### ✏️ Safe node editing

- Edit the selected node as a JSON literal or as a plain string, then press `⌘Enter` to apply.
- Context menu: copy path (such as `$.data.items[0].skuId`), copy value, copy key, copy minified JSON, delete node.
- Full undo / redo (`⌘Z` / `⇧⌘Z`). Tree edits and deletions can be undone.

### 🧬 Type generation

<p align="center">
  <img src="docs/images/en-codegen.png" alt="Generate TypeScript, Java or Kotlin types from the selected node" width="820">
</p>

- Infers a schema from the selected node (or the root) and generates **TypeScript**, **Java** or **Kotlin** types.
- Nested types are named after their paths. Java and Kotlin pick `Integer`, `Long` or `BigInteger` based on the actual value range.

### 🎨 Native experience

<p align="center">
  <img src="docs/images/en-dark.png" alt="Dark mode" width="820">
</p>

- Light, dark or system appearance, with an English or Chinese interface.
- Native menus and file open / save, or just drop a `.json` file onto the window.
- Indent with 2 or 4 spaces.
- Built-in update check against GitHub Releases. It only notifies you and never downloads anything automatically.

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘N` / `⌘O` | New / Open |
| `⌘S` / `⇧⌘S` | Save / Save As |
| `⌘Z` / `⇧⌘Z` | Undo / Redo |
| `⇧⌘F` / `⇧⌘M` | Format / Minify |
| `⌘F` | Search the tree |
| `Enter` / `⇧Enter` | Next / previous match |
| `⇧⌘]` / `⇧⌘[` | Expand all / Collapse all |
| `⌘Enter` | Apply node edit |
| `⌘,` | Settings |

## Build from source

Requires Node.js 20+, pnpm 10, stable Rust and the Xcode Command Line Tools.

```bash
git clone https://github.com/gexiaowei/kakko.git
cd kakko

pnpm install
pnpm dev            # frontend only, in the browser
pnpm tauri dev      # desktop app in development mode
pnpm tauri:build    # build the .app into src-tauri/target/release/bundle/macos/
```

Local builds are unsigned and meant for personal use. Signing, notarization and releases are covered in [docs/RELEASING.md](docs/RELEASING.md).

The sample data used for the screenshots is [`docs/demo/order.json`](docs/demo/order.json).

## Feedback and contributing

Bug reports and ideas are welcome in [Issues](https://github.com/gexiaowei/kakko/issues). Before opening a PR, please make sure `pnpm lint` and `pnpm build` pass.

> Kakko was previously called JSON Handle. It is not related to the "JSON-handle" Chrome extension.

## License

[MIT](LICENSE) © gexiaowei
