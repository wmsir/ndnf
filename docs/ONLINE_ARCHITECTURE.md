# 单机版 → Steam 发行版 → 联机/网游版演进架构

《深渊契约：破晓回响 (Abyss Covenant)》采用**接口分层 + 零侵入替换**架构，确保当前单机/Steam 发行版零服务器成本，同时为后续升级联网榜、跨端云存档与 2~4 人合作联机保留完整演进通道。

---

## 1. 服务抽象层（`src/services/`）

游戏业务代码只依赖 `GameServices`（`src/services/types.ts`），不直接接触底层平台或网络实现：

| 服务接口 | Web / 手机单机 (`local-services.ts`) | Steam 单机 (`steam-services.ts`) | 未来联网/合作版（新增 `online-services.ts`） |
| --- | --- | --- | --- |
| `AccountService` | 本机随机 `guest` ID | 读取 Steam 昵称与 SteamID64 | Steam Session Ticket / OAuth 换取后端 JWT |
| `SaveSyncService` | 离线提示（走存档码） | Steam Auto-Cloud + `mergeSaveConflict` | `CloudSavePushRequest/PullResponse` 乐观锁 + 冲突合并 |
| `LeaderboardService` | 本机周榜 / 挑战最佳 | 本机榜（可切换接入 Steam Leaderboards） | 全服周赛/无尽榜 + `RunVerificationDigest` 摘要校验 |
| `AchievementSyncService` | 仅写本地存档 | 实时同步 Steamworks 23 成就 | 服务端成就流水 + Steam 双写 |
| `PresenceService` | 空实现 | Steam 好友 Rich Presence | 好友在线状态 + 邀请加入合作房 |
| `EntitlementService` | 本地存档 + 兑换码 | 本地 + Steam DLC (`isDlcInstalled`) | 服务端背包/订单权威下发 |
| `RedeemGateway` | 离线 ECDSA 验签 | 同左（Steam 隐藏外部买码链接） | 服务端核销防一码多用 |

在 `src/main.ts` 中使用 `createGameServices(storage, () => this.save)` 即可自动按运行时切换 Local / Steam，将来接入联机后端时仅需在工厂中增加在线分支。

---

## 2. 联机协议与离线队列（`src/services/online-protocol.ts`）

`online-protocol.ts` 已锁定未来联网版的纯 TypeScript 契约（`ONLINE_PROTOCOL_VERSION = 1`）：

1. **Steam 票据免密登录 (`AuthHandshakeRequest`)**：客户端向 Steamworks 申请 Session Ticket 后发送至游戏鉴权服，由服务端调用 Valve `ISteamUserAuth/AuthenticateUserTicket` 校验并下发短期 `accessToken`，同时支持把老单机 `localGuestId` 绑定升级为正式账号。
2. **无损云存档冲突合并 (`mergeSaveConflict`)**：
   - 每个云端快照封装为 `CloudSaveEnvelope`（含 `revision`、`updatedAt`、`deviceId`、`checksum`）。
   - 若多设备离线游玩产生分叉（例如台式机 + Steam Deck 断网各打一局），支持三种策略：`keep_local`、`keep_remote`、`merge_progress`（自动对成就、图鉴、权益取并集，对最高统计与最优纪录取极值，避免玩家进度回档）。
3. **防篡改周赛/挑战榜 (`RunVerificationDigest`)**：提交成绩时携带固定 `seed`、职业、契约集合、清房数、Boss 击杀数、耗时与确定性校验摘要，服务端可按需重放或筛查异常耗时。
4. **2~4 人合作联机帧协议 (`ClientNetMessage` / `ServerNetMessage` + `OnlineTransport`)**：
   - `electron/policy.cjs` 的 CSP 已预先放行 `connect-src 'self' https: wss:`，客户端无需改安全策略即可直连 `wss://` 房间服。
   - 协议采用 **同种子星图 + 轻量状态增量 (`CoopPlayerFrameDelta`) + 技能事件广播 (`skill_cast`)** 模式，契合 2.5D 动作清图与 Boss 合作体验。
5. **Steam Deck 离线重试队列 (`OfflineActionQueue`)**：断网时达成的成就上报、周赛成绩或云存档推送自动持久化到本地队列，重连后按 FIFO 顺序安全冲刷（带最大重试上限防死循环）。

---

## 3. 多存档位与底层存储镜像（`src/platform/`）

- `SlotAwareStorage`（`src/platform/save-slots.ts`）在 `StorageLike` 边界上对 `SAVE_STORAGE_KEY` / `:backup` / `:run` 做透明槽位路由：
  - **Slot 1** 复用原始 key，100% 兼容老玩家存档与全部自动化测试；
  - **Slot 2 / Slot 3** 落盘至 `:slot2` / `:slot3`，并通过 `getAllCommercialPersistentKeys()` 一并纳入 `MirroredStorage` 镜像与 Steam Auto-Cloud 同步。
- Electron 桌面端采用 `tmp -> fsync -> .bak 滚动备份 -> Windows 占锁退避重试 rename`，并在窗口关闭事件 `abyss:before-close` 等待渲染层 `flushActiveMirroredStorage()` 完成后再真正退出。
