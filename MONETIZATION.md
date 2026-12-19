# 《深渊契约：破晓回响》双轨商业化架构与接入规范 (v1.4.0)

> **全局战略、竞品收入拆解、KPI 漏斗与 ROI 模型**：详见 [docs/COMMERCIAL_PLAYBOOK.md](./docs/COMMERCIAL_PLAYBOOK.md)  
> **Steam 商店页双语上架文案与定价矩阵**：详见 [docs/STEAM_STORE_KIT.md](./docs/STEAM_STORE_KIT.md)  
> **Steamworks 工程清单与 Steam Deck 自检**：详见 [docs/STEAM_RELEASE_CHECKLIST.md](./docs/STEAM_RELEASE_CHECKLIST.md)

---

## 一、核心商业化红线（所有渠道永久生效）

1. **100% 零数值付费（Zero Pay-to-Win）**：商城与季票尊享轨**绝不出售**金币、深渊结晶、装备、强化概率、祝福或天赋点；付费/支持者玩家与免费玩家的战斗数值、通关能力与难度体验完全一致。
2. **零抽卡、零体力、零逼氪**：无扭蛋概率池、无体力倒计时、无强制弹窗广告；所有 **7 款配色皮肤、6 款自定义武器光环、4 款闪避/击杀特效拖尾与 5 枚称号** 均面向**全部四大原创职业**（猩红断刃 / 流光剑客 / 虚咒术士 / 霜戟守望）通用，且全部可通过游玩「破晓战令」积攒 **星辉币 (`starlightTokens`)** 在外观工坊免费兑换。
3. **渠道自适应与零死价原则**：通过 `src/monetization/channel.ts` 自动识别分发渠道。未接入真实合规支付接口时（如桌面买断、Steam、试玩版、无支付网页版），系统**绝不展示不可购买的 RMB 价格标签或失效支付按钮**。

---

## 二、v1.4.0 五态分发渠道矩阵 (`src/monetization/channel.ts`)

同一套代码通过构建环境变量与运行环境自动切换策略（`detectDistributionChannel` & `getChannelPolicy`），完整支撑 **Track A（海外买断/DLC）** 与 **Track B（移动混合/国内持证 F2P）** 双轨并进：

| 渠道 ID (`DistributionChannel`) | 触发条件 / 适用形态 | 商业模式定位 | 展示价格 / 恢复购买 | 外部购码 | 尊享战令游玩里程碑 | 激励广告 |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **`steam_buyout`** | Steam 客户端运行（或 `VITE_DIST_CHANNEL=steam_buyout`） | **Track A**：Steam 买断本体（$11.99 / ¥42）+ 纯外观支持者 DLC（$4.99 / ¥18） | 否 / 否 | **禁止**（Steam 合规） | **开启**（1 通关或 3 领主） | **永久关闭** |
| **`desktop_buyout`** | 独立 Electron 桌面版（Windows/macOS/Linux、itch.io） | **Track A**：单机买断收藏版，全外观经战令与星辉币免费解锁 | 否 / 否 | 否 | **开启** | **永久关闭** |
| **`demo`** | `?demo=1` / `VITE_DEMO_BUILD=1` / `VITE_DIST_CHANNEL=demo` | **Track A 试玩漏斗**：开放 2 初始职业（猩红断刃 / 流光剑客）+ 完整第 1 幕，存档 100% 继承，通关弹出愿望单 CTA（`src/ui/demo-ui.ts`） | 否 / 否 | **禁止** | **开启** | **永久关闭** |
| **`web_free`** | 网页版或移动端未配置支付网关时的安全默认态 | 公开外观工坊版：零死价标签，所有外观由游玩与星辉币兑换 | 否 / 否 | 否 | **开启** | 默认关闭 |
| **`mobile_iap`** | 配置 `VITE_PAY_API` / `VITE_NATIVE_IAP=1` / `VITE_ENABLE_STORE_IAP=1` | **Track B**：海外 StoreKit / Google Play Billing 或国内持版号虚拟支付混合轨 | **是 / 是** | 仅非 iOS/Steam 渠道 | 关闭（走尊享通行证或星辉币工坊兑换） | 可按需配置 `VITE_ADS_PROVIDER` |

---

## 三、20 阶「破晓战令」与星辉币外观工坊 (`src/systems/battlepass.ts`)

- **第一赛季 · 破晓远征 (`s1_dawn_expedition`)**：共 **20 阶（0 → 3,500 XP）**，持久化键 `abyss_covenant_v1:battlepass`（已接入 3 存档位独立隔离）。
- **自然游玩获取 XP**：清房 `+25 XP`、击杀领主 `+75 XP`、交付悬赏 `+60 XP`、全通结算 `+120 XP`、每日深渊首通 `+90 XP`。
- **双轨奖励构成**：
  - **免费轨 (Lv.1–20)**：金币、深渊结晶、深渊残片、**280 枚星辉币 (`starlightTokens`)**、称号「破晓行者」(Lv.5)、皮肤「炽炎余烬」(Lv.10)、光环「绯红蚀月」(Lv.15)。
  - **尊享轨 (Lv.1–20，零数值纯外观)**：3 款闪避/击杀特效拖尾（「冰晶碎影」Lv.2 / 「烈焰星陨」Lv.8 / 「虚空雷鸣」Lv.15）、限定皮肤「永夜星穹」(Lv.5) & 「破晓炽天使」(Lv.20)、光环「星穹圣辉」(Lv.14)、称号「苍穹征服者」(Lv.10) & 「破晓之主」(Lv.18) 以及 **815 枚星辉币**。
- **星辉币工坊兑换 (`STARLIGHT_COSMETIC_COSTS`)**：玩家可在衣橱直接消耗星辉币（单件 `60✦ ~ 220✦`）兑换任何尚未解锁的配色皮肤、光环、特效拖尾或称号；双轨满阶累计发放 `1,095✦`，可覆盖全部典藏外观循环。

---

## 四、商品与外观权益目录 (`src/monetization/catalog.ts`)

> **兼容性铁律**：`codeIndex` (`1..6`) 写入 ECDSA 离线兑换码载荷中，**凡已定义编号严禁修改或重排**。

| 商品 ID (`ProductDef.id`) | `codeIndex` | 商品名称 | 包含核心权益（全四职业通用，零数值） | Track B / 国区参考价 | Track A Steam 对应 |
| :--- | :---: | :--- | :--- | :---: | :--- |
| `supporter_pack` | `1` | **破晓典藏外观包** | 四职业「破晓金」皮肤 + 破晓金焰光环 + 称号「破晓先驱」+ **含第 1 赛季尊享战令 (`pass_premium`)** + `perk_ad_free` | ¥18 (`1800` 分) | Supporter DLC ($4.99 / ¥18) |
| `skin_frost_pack` | `2` | **霜月配色包** | 全四职业「霜月」冰蓝配色外观 (`skin_frost`) | ¥6 (`600` 分) | 工坊免费兑换 / 合集 |
| `skin_venom_pack` | `3` | **翠毒配色包** | 全四职业「翠毒」翠绿配色外观 (`skin_venom`) | ¥6 (`600` 分) | 工坊免费兑换 / 合集 |
| `aura_pack` | `4` | **星辉光环包** | 寒星 / 翡翠 / 虹彩 3 款全职业武器光环（未强化也可展示） | ¥12 (`1200` 分) | 工坊免费兑换 / 合集 |
| `collector_bundle` | `5` | **典藏全收集** | 上述 4 项全部内容 + **第 1 赛季尊享战令 (`pass_premium`)** + 限定称号「深渊典藏家 (`title_collector`)」 | ¥30 (`3000` 分) | 典藏捆绑包参考 |
| `battlepass_premium` | `6` | **破晓季票尊享通行证** | 立即解锁「第一赛季 · 破晓远征」20 阶尊享外观轨（含 2 皮肤 + 3 特效拖尾 + 1 光环 + 2 称号 + 815 星辉币） | ¥25 (`2500` 分) | 买断版游玩里程碑或 Supporter DLC 自带 |

### 外观资产总览（均支持 4 职业无缝生效）
- **7 款角色皮肤 (`SKINS`)**：原初 (`default`)、破晓金 (`dawn`)、霜月 (`frost`)、翠毒 (`venom`)、炽炎余烬 (`ember`)、永夜星穹 (`eclipse`)、破晓炽天使 (`seraph`)。
- **6 款自定义武器光环 + 1 默认强化光效 (`AURAS`)**：强化光效 (`default`)、破晓金焰 (`dawn`)、寒星 (`frost`)、翡翠 (`jade`)、虹彩 (`prism`)、绯红蚀月 (`crimson_eclipse`)、星穹圣辉 (`celestial`)。
- **4 款闪避/击杀 VFX 拖尾 (`TRAILS`)**：默认 (`default`)、烈焰星陨 (`trail_meteor`)、冰晶碎影 (`trail_frost`)、虚空雷鸣 (`trail_void`)（由 `renderer.ts` 与 `world.ts` 实时粒子渲染，兼容低画质与光敏保护开关）。
- **5 枚专属称号 (`TITLES`)**：破晓先驱 (`pioneer`)、破晓行者 (`title_walker`)、苍穹征服者 (`title_conqueror`)、破晓之主 (`title_sovereign`)、深渊典藏家 (`title_collector`)。

---

## 五、环境变量配置与接入说明

所有商业化与运营能力均通过构建期环境变量注入，**默认全部静默关闭**，零硬编码密钥：

| 环境变量 | 用途 | 适用渠道 |
| :--- | :--- | :--- |
| `VITE_DIST_CHANNEL` | 显式指定分发渠道（`steam_buyout` / `desktop_buyout` / `demo` / `web_free` / `mobile_iap`） | 全渠道 |
| `VITE_DEMO_BUILD` | 设为 `1` 构建 Steam Next Fest / 网页试玩版（等效 URL 参数 `?demo=1`） | `demo` |
| `VITE_STORE_URL` | Steam 商店页 / 正式版落地链接（供 Demo 通关弹窗与支持者入口跳转；iOS/Steam 外部购码自动受控） | `demo` / `web_free` |
| `VITE_NATIVE_IAP` / `VITE_ENABLE_STORE_IAP` | 设为 `1` 启用原生 StoreKit / Google Play Billing 价格展示与「恢复购买」入口 | `mobile_iap` |
| `VITE_PAY_API` | 合规自有下单网关地址（支持微信/支付宝 H5 支付，商户密钥仅存服务端，前端每 2 秒轮询订单状态） | `mobile_iap`（国内持证） |
| `VITE_ADS_PROVIDER` | 激励视频广告提供方（默认空；仅开发环境支持 `?ads=mock` 演示；**Track A 买断版严禁启用**） | `mobile_iap` / 微信 IAA |
| `VITE_REDEEM_PUBLIC_KEY` / `VITE_REDEEM_API` | ECDSA P-256 离线兑换码公钥 / 在线一码一次核销接口（非 Steam/iOS 渠道可用） | 持证渠道 / 活动发码 |
| `VITE_TELEMETRY_ENDPOINT` | 可选隐私合规漏斗上报地址（不配置时仅写入本地 250 条环形缓冲，零外联请求） | 工作室运营分析 |

### 1. Steam DLC 映射 (`src/services/steam-services.ts`)
在 Steamworks Partner 创建对应 DLC 后，将真实 DLC AppID 填入 `STEAM_DLC_MAP`（默认 `0` 为未配置跳过），客户端启动时通过 `electron/steam.cjs` 的 `isDlcInstalled()` 自动同步权益并合并至本地与 Steam Cloud 存档。

### 2. 离线/在线兑换码工具（仅供持证/活动赠礼渠道）
```bash
npm run redeem:keygen                           # 生成 ECDSA P-256 密钥对（私钥 keys/redeem-private.jwk 切勿提交）
npm run redeem:products                         # 查看当前 6 项商品与 codeIndex 映射
npm run redeem:issue -- supporter_pack 20       # 批量签发 20 枚支持者包兑换码至 keys/issued-codes.csv
npm run redeem:verify -- <兑换码>                # 校验单枚兑换码签名与商品归属
```
需要严格“一码一次”与跨设备补发时，配置 `VITE_REDEEM_API`（`POST` `{ "code": "..." }` → `{ "ok": true, "productId": "...", "codeId": "..." }`）。

### 3. 服务端订单接口约定 (`src/monetization/payment.ts`)
```text
POST {VITE_PAY_API}/orders        { productId, channel: "wechat_pay" | "alipay" }
  → { orderId, payUrl }           payUrl 必须为 https 协议
GET  {VITE_PAY_API}/orders/{id}
  → { status: "pending" | "paid" | "closed", productId }
```
仅在状态变为 `paid` 后才发放对应外观或战令尊享权益。

### 4. 可选激励广告位 (`src/monetization/ads.ts`，仅 Track B 移动/小游戏轨可启用)
- **再战一次 (`second_wind`)**：每局限 1 次，阵亡后自愿观看半血复活（不替代局内复活币）。
- **每日补给加倍 (`daily_supply`)**：每日免费补给自愿观看双倍领取。
- 拥有 `perk_ad_free`（如 `supporter_pack` / `collector_bundle`）的用户免看广告直接生效；**Steam 与桌面买断版永不接入此入口**。

---

## 六、商业发行前合规与 IP 自净状态确认

- **IP 与美术原创自净（✅ 已完成）**：早期重剑职业立绘与行走图已于 **2026-12-16** 完成全面原创重绘——「猩红断刃」现为原创黑曜石重甲、黑发金纹与熔岩断刃设定，「霜戟守望」同步升级为专属寒铁战戟卫戍骑士原创资产；UI 图标、矢量特效与战斗音效 100% 代码原创。完整素材来源与 Steamworks 预生成 AI 内容披露说明详见 [docs/ASSET_PROVENANCE.md](./docs/ASSET_PROVENANCE.md) 与 [docs/STEAM_STORE_KIT.md](./docs/STEAM_STORE_KIT.md)。
- **海外最快合法变现（Track A · 零国内版号阻塞）**：优先通过 **Steam（$11.99 / ¥42 买断 + $4.99 / ¥18 Supporter DLC）**、itch.io 与海外 App Store / Google Play 买断发行。Steam 与 iOS 端已自动屏蔽外部购码引导，严格遵守 Valve 分发协议与 Apple 3.1.1 条款。
- **中国大陆运营合规（Track B 门槛）**：
  - 微信小游戏 **纯激励广告（IAA，无任何内购）** 模式须先取得主体一致的**计算机软件著作权**并完成小游戏备案与自审自查；
  - 面向中国大陆公开提供**付费下载、内购（IAP）、付费战令或有偿发码**，必须先行取得国家新闻出版署核发的**网络游戏版号（ISBN）**并接入实名认证与未成年人防沉迷系统。取得版号前，国内公开渠道应严格保持 `web_free` 零收费形态。
- **跨端存档防丢失与权益安全**：桌面端采用原子写入 + `.bak` 滚动备份并支持 Steam Auto-Cloud；移动端通过 Capacitor Preferences 双写防 WebView 清理；支持 3 存档位与通用存档码导入导出。如未来上线高客单价联机/国内内购版，请配合 [docs/ONLINE_ARCHITECTURE.md](./docs/ONLINE_ARCHITECTURE.md) 引入服务端账号与权益验签。
