# 发布流程

发布由 [`.github/workflows/release.yml`](../.github/workflows/release.yml) 驱动：推送形如 `vX.Y.Z` 的 tag 后，CI 会分别构建 Apple Silicon（`arm64`）和 Intel（`x86_64`）两个版本，签名、公证后创建 GitHub Release。

## 一次性准备

### 1. 签名与公证 secrets

在仓库 **Settings → Environments → `release`** 中配置以下 secrets（与 Maki Duo 使用同一个 Apple Developer 账号，可以直接复用同样的值）：

| Secret | 说明 |
| :--- | :--- |
| `APPLE_CERTIFICATE_BASE64` | `Developer ID Application` 证书导出的 `.p12`，base64 编码 |
| `APPLE_CERTIFICATE_PASSWORD` | 导出 `.p12` 时设置的密码 |
| `ASC_KEY_BASE64` | App Store Connect API 私钥（`.p8`），base64 编码 |
| `ASC_KEY_ID` | API Key ID |
| `ASC_ISSUER_ID` | API Issuer ID |

生成 base64：

```bash
base64 -i certificate.p12 | pbcopy
base64 -i AuthKey_XXXXXXXXXX.p8 | pbcopy
```

> [!IMPORTANT]
> tag 触发的发布**必须**配置以上 secrets，否则构建会直接失败，避免把未公证的安装包发给用户。手动触发（`workflow_dispatch`）时，如果没有 secrets，会退回 ad-hoc 签名，只产出 Actions artifact，不会创建 Release。

> `release` 环境建议开启 **Required reviewers**，这样每次发布都需要人工确认后才会拿到签名密钥。

### 2. GitHub Pages

在 **Settings → Pages → Build and deployment** 中把 Source 设为 **GitHub Actions**。之后 `site/`、`docs/images/` 或图标在 `main` 上有改动时，[`pages.yml`](../.github/workflows/pages.yml) 会自动部署官网到 <https://referenceerror.xyz/kakko/>。官网的下载按钮会实时读取最新 Release，不需要随版本更新。

## 发布新版本

1. 确认 `main` 上的 CI 通过，本地 `pnpm lint && pnpm build` 也能通过。
2. 在干净的 `main` 上执行：

   ```bash
   pnpm release        # release-it：选择版本号，同步 Cargo.toml / tauri.conf.json，提交、打 tag 并推送
   ```

   也可以手动操作：先修改 `package.json` 的 `version`，再执行 `pnpm release:sync`，提交后 `git tag vX.Y.Z && git push origin main vX.Y.Z`。

3. 在 Actions 页面观察 `Release macOS app`：
   - `Build (arm64)` / `Build (x86_64)`：校验版本号、构建、签名、公证、打包；
   - `release`：生成 `SHA256SUMS.txt` 并创建 Release，Release notes 由 GitHub 自动生成。
4. 发布产物：
   - `Kakko-<version>-arm64.dmg` / `Kakko-<version>-arm64.zip`
   - `Kakko-<version>-x86_64.dmg` / `Kakko-<version>-x86_64.zip`
   - `SHA256SUMS.txt`

## 版本号

`package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json` 三处版本号必须一致（`pnpm release:sync` 会自动同步），并且必须与 tag 一致（`v1.2.3` ↔ `1.2.3`），否则 CI 会拒绝构建。

## 本地验证打包

没有证书时可以只验证到 ad-hoc 签名的安装包：

```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
ARCH=arm64  VERSION=$(node -p "require('./package.json').version") ./scripts/release-macos.sh
ARCH=x86_64 VERSION=$(node -p "require('./package.json').version") ./scripts/release-macos.sh
ls dist/release
```

## 关于更新检查

应用内的「检查更新」读取 `https://api.github.com/repos/gexiaowei/kakko/releases/latest`，只提示新版本并打开 Release 页面，不会自动下载。仓库从 `json-handle-mac` 改名为 `kakko` 后，GitHub 会把旧地址重定向到新仓库，所以旧版本（JSON Handle 0.1.x）的更新检查仍然可以发现新版本。
