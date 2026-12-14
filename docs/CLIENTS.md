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

**操作**：键盘操作和网页版一样，另外鼠标左键普攻、右键闪避；`F11` 或 `Alt+Enter` 全屏；`Esc` 暂停或关闭弹窗。窗口可以随意拉大缩小，画面按比例缩放，不会变形。

**存档位置**（卸载后重装存档还在）：

- Windows：`%APPDATA%\AbyssCovenant\saves\`
- macOS：`~/Library/Application Support/AbyssCovenant/saves/`
- Linux：`~/.config/AbyssCovenant/saves/`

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

### 正式版签名

1. 生成上传密钥（只做一次，密钥和密码务必备份，丢了就没法更新应用）：

   ```bash
   keytool -genkeypair -v -keystore ~/abyss-upload.jks -alias abyss -keyalg RSA -keysize 2048 -validity 10000
   ```

2. 新建 `android/keystore.properties`（已在 .gitignore 里，不会被提交）：

   ```properties
   storeFile=/Users/你/abyss-upload.jks
   storePassword=你的密码
   keyAlias=abyss
   keyPassword=你的密码
   ```

3. `npm run android:release`，得到 `android/app/build/outputs/bundle/release/app-release.aab`（Google Play 用）和 `apk/release/app-release.apk`（国内商店和直接分发用）。

每次上架新版本前，把 `android/app/build.gradle` 里的 `versionCode` 加大，`versionName` 改成新版本号。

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

## 七、以后做联网版

客户端相关的代码都在这两个目录，游戏逻辑不直接碰平台和网络：

- `src/platform/`：平台差异（返回键、前后台、全屏、震动、外链、退出、存档镜像）。
- `src/services/types.ts`：联网要用的接口 —— 账号 `AccountService`、排行榜 `LeaderboardService`、云存档 `SaveSyncService`、兑换 `RedeemGateway`。
- `src/services/local-services.ts`：现在的单机实现（本机游客账号、本机榜单、没有云存档、本机验签兑换）。

做联网版时新写一个 `online-services.ts` 实现同样的接口（登录、上传成绩、云存档、服务器核销兑换码），在 `src/main.ts` 里把 `createLocalServices` 换成它就行，界面和游戏逻辑不用动。安卓已经声明了网络权限，电脑版的安全策略只允许 https 请求。

## 八、持续集成

`.github/workflows/clients.yml` 在每次推送和 PR 时：跑测试并构建网页版；打安卓调试版 APK；打 iOS 模拟器版本（不签名）；在 Windows、macOS、Linux 上打安装包，并在 Windows 和 Linux 上自动试玩打好的包。产物在 Actions 运行页面底部下载。CI 不签名也不发布。

想让 CI 打出来的包能用兑换码，在仓库 Settings → Secrets and variables → Actions → Variables 里加 `VITE_REDEEM_PUBLIC_KEY`（和可选的 `VITE_STORE_URL`）。
