# 手机版和电脑版客户端

同一套游戏代码（`src/`）打包成三种形态：

| 形态 | 打包方式 | 产物 |
| --- | --- | --- |
| 网页版 | Vite | `dist/`，部署到网站 |
| 安卓 / iOS | [Capacitor 9](https://capacitorjs.com/) | `android/`（Android Studio 工程）、`ios/`（Xcode 工程） |
| Windows / macOS / Linux | [Electron 45](https://www.electronjs.org/) + electron-builder | `release/` 下的安装包 |

目前是单机版：游戏资源全部打进安装包，断网也能玩；兑换码在本机验签，也不需要联网。

## 一、准备环境

| 要做的事 | 需要 |
| --- | --- |
| 网页版、测试 | Node.js 22 或更高 |
| 手机版同步（`cap sync`） | **Node.js 24 或更高**（Capacitor 9 的要求） |
| 安卓 | Android Studio（自带 Android SDK）、JDK 21 |
| iOS | 一台 Mac、较新版本的 Xcode（CI 用 GitHub 的 macos-latest 验证） |
| 电脑版 | Node.js 22+；Windows 安装包在 Windows 上打，macOS 安装包在 Mac 上打 |

```bash
npm install
npm test          # 全部测试，包括客户端的存档、返回键、桌面安全规则
npm run build     # 生成 dist/
```

兑换码要在客户端里能用，构建前在 `.env` 里填好 `VITE_REDEEM_PUBLIC_KEY`（公钥，见 [MONETIZATION.md](../MONETIZATION.md)）。私钥只留在你自己的电脑上，不要放进仓库或 CI。

## 二、电脑版（Windows / macOS / Linux）

```bash
npm run desktop:dev      # 构建后直接打开游戏窗口
npm run desktop:win      # Windows：release/AbyssCovenant-<版本>-win-setup.exe（安装版）和 -win-portable.exe（免安装）
npm run desktop:mac      # macOS：release/ 下的 .dmg 和 .zip（Intel 和 Apple 芯片通用）
npm run desktop:linux    # Linux：release/ 下的 .AppImage 和 .deb
npm run smoke:desktop    # 自动试玩：键鼠打一局、手机触屏布局、清空数据后存档恢复
```

自动试玩也能对打好的包跑：`node scripts/run-desktop-smoke.mjs --app release/linux-unpacked/AbyssCovenant`。截图和报告在 `smoke-output/`。Linux 没有显示器时会自动用 xvfb。

**操作**：支持键鼠（可自定义改键，默认 `WASD` 移动、`J`/左键普攻、`Space`/`K` 跳跃、`Shift`/右键无敌闪避、`1~5` 技能与觉醒、`Q/E` 药水）与完整游戏手柄（Xbox / DualSense / Steam Deck 自动识别图示、60Hz 摇杆+全菜单空间焦点导航+双马达震动）；`F11` 或 `Alt+Enter` 切换全屏（设置内支持窗口 / 无边框全屏 / 全屏三态）；`Esc` 或手柄 `B` 暂停/返回。窗口可自由缩放，`1280×800`（Steam Deck 16:10）与 `16:9` 均保持无拉伸比例。

**存档位置**（支持 3 存档位，原子写入 + `.bak` 滚动备份，关窗自动刷盘，卸载后重装存档还在；设置里可一键打开存档目录）：

- Windows：`%APPDATA%\AbyssCovenant\saves\`
- macOS：`~/Library/Application Support/AbyssCovenant/saves/`
- Linux / Steam Deck：`~/.config/AbyssCovenant/saves/`

> Steam 商业发行（Steamworks 集成、Auto-Cloud 路径映射、23 项成就 ID 表、Steam Deck Verified 自检）详见 [STEAM_RELEASE_CHECKLIST.md](./STEAM_RELEASE_CHECKLIST.md)。

### 签名

没签名的安装包也能用，但 Windows 会弹 SmartScreen 提示（点「更多信息 → 仍要运行」），macOS 会提示「无法验证开发者」（右键「打开」）。要去掉提示：

- **Windows**：购买代码签名证书（OV 或 EV），打包前设置环境变量 `CSC_LINK`（.pfx 文件路径）和 `CSC_KEY_PASSWORD`，再运行 `npm run desktop:win`。
- **macOS**：加入 Apple Developer Program，在钥匙串里装好「Developer ID Application」证书，设置 `APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD`、`APPLE_TEAM_ID` 后运行 `npm run desktop:mac`，electron-builder 会签名并提交公证。
- 证书和密码只放在本机或 CI 的 Secrets 里，不要提交到仓库。

## 三、安卓

```bash
npm run android:apk      # 构建网页、同步到 android/、打调试版 APK
# 产物：android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/debug/app-debug.apk   # 装到手机（或把 APK 发到手机上点开安装）
npm run android:open     # 用 Android Studio 打开工程，可以直接在模拟器或真机上运行
```

支持 Android 8.0 及以上。游戏固定横屏、全屏沉浸（隐藏状态栏和导航栏），刘海和挖孔会自动让开；玩的时候屏幕常亮。返回键：战斗中暂停，弹窗里关闭弹窗，营地回到标题，标题和星图会问要不要退出。切到后台自动暂停并存档。

### 正式版签名与非 Debug 安卓包

仓库内置了一键生成正式签名密钥与统一打包脚本：

1. 一键生成 PKCS#12 上传密钥并写入 `android/keystore.properties`（已在 `.gitignore` 中，绝不会提交到仓库，密钥请自行备份）：

   ```bash
   npm run android:keystore
   # 生成 keys/abyss-release.p12（alias: abyss）与 android/keystore.properties
   ```

2. 本地打包（产物自动归档到 `release/v<版本>/android/`）：

   ```bash
   npm run android:release   # 仅构建非 debug 正式包（APK + AAB）
   npm run android:all       # 同时构建 debug APK + release APK/AAB
   ```

   - 已配置签名时生成 `AbyssCovenant-<版本>-android-release.apk` 与 `AbyssCovenant-<版本>-android-release.aab`。
   - 未配置签名时构建未签名的 `*-release-unsigned.apk/.aab`。

3. GitHub Actions CI 自动出包：

   在仓库 `Settings → Secrets and variables → Actions → Secrets` 中配置以下 4 项后，每次推送或运行 `clients` 工作流都会自动产出经过 `apksigner verify` 校验的正式非 debug APK 和 AAB：

   - `ANDROID_KEYSTORE_BASE64`（`keys/abyss-release.p12` 的 Base64 编码）
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEY_ALIAS`（默认为 `abyss`）
   - `ANDROID_KEY_PASSWORD`

版本号与 `package.json` 中的 `version` 自动保持一致（例如 `1.1.1` → `versionCode 10101`）。

## 四、iOS

```bash
npm run cap:sync         # 需要 Node 24
npm run ios:open         # 用 Xcode 打开
```

在 Xcode 里选中 App 项目 → Signing & Capabilities → Team 选你的开发者账号，然后选真机或模拟器运行。免费的 Apple ID 也能装到自己手机上测试（7 天有效）。

上架 App Store：需要 Apple Developer Program 会员。Xcode 里 Product → Archive，再在 Organizer 里上传。提交时会问加密相关的出口合规问题：游戏只用 ECDSA 验证兑换码签名、不加密任何数据，请你按实际情况在 App Store Connect 里回答（或在 Info.plist 里自行加 `ITSAppUsesNonExemptEncryption`）。

iOS 版本不显示「去购买兑换码」的外部链接，因为 App Store 不允许在应用里引导到外部购买虚拟物品；兑换码输入框照常可用。如果以后要在 iOS 里卖东西，需要接 Apple 的应用内购买。

支持 iOS 16 及以上，固定横屏。

## 五、上架前要你自己准备的

- 各商店的开发者账号、签名证书和密钥（Google Play、Apple、国内安卓商店）。
- 在中国大陆的应用商店（包括 App Store 中国区）上架游戏，一般需要游戏版号和软件著作权；国内安卓商店还会要求隐私政策链接。
- 应用 ID 现在是 `cn.fwpt.abyss`，**上架后不能改**。要换的话在第一次上架前改 `capacitor.config.ts`、`android/app/build.gradle`（`applicationId`、`namespace` 和 Java 包路径）、Xcode 的 Bundle Identifier，以及 `package.json` 里 `build.appId`。
- 图标和启动图由 `npm run icons` 根据游戏标志自动画出；有正式美术后直接替换 `electron/icon.png`、`android/app/src/main/res/mipmap-*`、`ios/App/App/Assets.xcassets` 里的图片即可。

## 六、存档怎么保证不丢

游戏原来的存档写在浏览器存储里（localStorage）。客户端里系统可能会清掉 WebView 数据（iOS 空间不足、安卓清理工具），所以每次存档同时写一份到系统认为是「应用数据」的地方：

- 安卓 / iOS：Capacitor Preferences（SharedPreferences / UserDefaults），安卓还会随系统备份和换机迁移。
- 电脑：上面列出的 `saves` 文件夹，原子写入，不会因为断电写坏。

启动时比较两边的版本号，用新的那份（`src/platform/durable-storage.ts`）。原来的存档码（设置里导出/导入）在网页版、手机版、电脑版之间通用。

## 七、Steam 发行与以后做联网版

客户端与服务架构已按分层彻底解耦，详见 [STEAM_RELEASE_CHECKLIST.md](./STEAM_RELEASE_CHECKLIST.md) 与 [ONLINE_ARCHITECTURE.md](./ONLINE_ARCHITECTURE.md)：

- `electron/steam.cjs`：可选 Steamworks 桥接（Steam Deck 检测、成就同步、Rich Presence、DLC 检测、外部买码合规屏蔽，无 SDK 时零报错降级）。
- `src/platform/`：平台能力（返回键、前后台、窗口三态、触屏+手柄震动、关窗刷盘、`input-bindings.ts` 改键、`accessibility.ts` 无障碍/手感开关、`save-slots.ts` 3 存档位）。
- `src/ui/gamepad.ts`：Xbox / DualSense / Steam Deck 完整手柄与全菜单 2D 空间导航引擎。
- `src/services/`：`types.ts`（统一契约）、`local-services.ts`（单机实现 + 无损冲突合并）、`steam-services.ts`（Steam 实现与 `createGameServices` 工厂）、`online-protocol.ts`（未来联网/合作房 DTO、`wss:` 传输抽象与断网重试队列）。

做联网版时只需新增 `online-services.ts` 实现相同接口并接入 `createGameServices`，游戏逻辑与 UI 无需重写；安卓已声明网络权限，Electron CSP 已支持 `https:` 与 `wss:`。

## 八、持续集成

`.github/workflows/clients.yml` 在每次推送和 PR 时：跑测试并构建网页版；打安卓调试版 APK；打 iOS 模拟器版本（不签名）；在 Windows、macOS、Linux 上打安装包，并在 Windows 和 Linux 上自动试玩打好的包。产物在 Actions 运行页面底部下载。CI 不签名也不发布。

想让 CI 打出来的包能用兑换码，在仓库 Settings → Secrets and variables → Actions → Variables 里加 `VITE_REDEEM_PUBLIC_KEY`（和可选的 `VITE_STORE_URL`）。
