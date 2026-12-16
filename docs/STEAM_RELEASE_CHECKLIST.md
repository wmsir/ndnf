# Steam 商业发行与 Steam Deck 验收清单

本文档对应《深渊契约：破晓回响 (Abyss Covenant)》Steam 单机买断版发行的完整工程、合规与 Steamworks 配置清单。

---

## 1. Steamworks App / Depot 打包配置

1. **纯净 Depot 目录**：Steam 发行版使用 `electron-builder` 产出的未封装目录（`release/win-unpacked/`、`release/linux-unpacked/`、`release/mac-universal/`），**不要**上传 NSIS/DMG 安装包或内置自动更新器（更新交由 Steam 客户端管理）。
2. **开发调试 `steam_appid.txt`**：本地联调时在项目根目录放置 `steam_appid.txt`（填入真实 Steamworks AppID，发布 Depot 时切勿随包上传）。
3. **可选 Steamworks SDK (`steamworks.js`)**：
   - `electron/steam.cjs` 零强依赖动态加载 `steamworks.js`；未安装 SDK 或脱离 Steam 启动时自动降级为离线 stub，绝不崩溃。
   - 准备提交 Steam 构建前执行 `npm install steamworks.js` 并重新打包对应平台原生二进制即可激活真实成就、Rich Presence、DLC 与 Cloud 状态。
   - 检测到 Steam 运行时，主进程会自动启用 `--in-process-gpu` 提升 Steam Overlay 挂钩稳定性。

---

## 2. Steam Auto-Cloud 路径映射（跨平台零配置同步）

存档已通过 `electron/main.cjs` 原子写入（含 Windows 占锁重试与 `.bak` 滚动备份）到固定目录，直接在 Steamworks 后台配置 **Steam Auto-Cloud** Root Overrides 即可同步 3 个存档位、键位与无障碍设置：

| 平台 | Steamworks Root | Subdirectory | Pattern |
| --- | --- | --- | --- |
| Windows | `WinAppDataRoaming` | `AbyssCovenant/saves` | `*.json` |
| macOS | `MacAppSupport` | `AbyssCovenant/saves` | `*.json` |
| Linux / SteamOS (Steam Deck) | `LinuxXdgConfigHome` | `AbyssCovenant/saves` | `*.json` |

> 说明：`.bak` 与 `.tmp` 文件刻意不加入 Auto-Cloud Pattern，避免冲突和多余上传。关窗前主进程通过 `abyss:before-close` 等待渲染层 `flushActiveMirroredStorage()` 落盘完毕（最长 1.5s）再退出，确保 Steam Cloud 抓到最新进度。

---

## 3. Steam 成就 API ID 映射表（23 项）

`electron/steam.cjs` 使用 `toSteamAchievementId(id)` 将 `src/systems/achievements.ts` 中的内部 ID 映射为大写 API 名称。在 Steamworks Partner → 统计与成就 中按以下 API Name 建项即可一一对应：

| 游戏内部 ID | Steam API Name | 成就名称 | 达成条件 |
| --- | --- | --- | --- |
| `ach_first_blood` | `ACH_FIRST_BLOOD` | 初入深渊 | 累计击杀 25 名深渊魔物 |
| `ach_slayer_200` | `ACH_SLAYER_200` | 深渊清道夫 | 累计击杀 200 名深渊魔物 |
| `ach_elite_hunter` | `ACH_ELITE_HUNTER` | 精英猎手 | 累计击杀 10 名精英敌人 |
| `ach_boss_slayer` | `ACH_BOSS_SLAYER` | 领主终结者 | 累计击败 3 次关底 Boss |
| `ach_pillar_breaker` | `ACH_PILLAR_BREAKER` | 狂宴征服者 | 累计击碎并通关 3 座深渊狂宴柱 |
| `ach_goblin_snatcher` | `ACH_GOBLIN_SNATCHER` | 财宝截击 | 累计击杀 2 只黄金宝藏哥布林 |
| `ach_forge_7` | `ACH_FORGE_7` | 灵光初现 | 任意装备强化至 +7 以上 |
| `ach_boon_collector` | `ACH_BOON_COLLECTOR` | 众神眷顾 | 累计获得 20 次元素祝福 |
| `ach_duo_master` | `ACH_DUO_MASTER` | 双神共鸣 | 累计激活 3 次双神协同祝福 |
| `ach_combo_sss` | `ACH_COMBO_SSS` | 极致连斩 | 单次连击数达到 60 以上 |
| `ach_first_clear` | `ACH_FIRST_CLEAR` | 破晓之光 | 首次通关一整张深渊星图 |
| `ach_clear_10` | `ACH_CLEAR_10` | 深渊常客 | 累计通关 10 张深渊星图 |
| `ach_endless_10` | `ACH_ENDLESS_10` | 无尽回廊 | 无尽深渊抵达第 10 层 |
| `ach_daily_5` | `ACH_DAILY_5` | 日日精进 | 累计 5 天通关每日深渊挑战 |
| `ach_boss_rush_1` | `ACH_BOSS_RUSH_1` | 王座踏破 | 通关一次首领连战 |
| `ach_boss_rush_5` | `ACH_BOSS_RUSH_5` | 弑王者 | 累计通关 5 次首领连战 |
| `ach_trial_3` | `ACH_TRIAL_3` | 疾风竞速 | 累计完成 3 次深渊竞速 |
| `ach_streak_7` | `ACH_STREAK_7` | 风雨无阻 | 连续 7 天领取每日补给 |
| `ach_covenant_4` | `ACH_COVENANT_4` | 立契者 | 深渊契约热度 4 以上打通三幕 |
| `ach_covenant_10` | `ACH_COVENANT_10` | 深渊之主 | 深渊契约热度 10 以上打通三幕 |
| `ach_events_10` | `ACH_EVENTS_10` | 见多识广 | 处理 10 次未知事件 |
| `ach_affix_30` | `ACH_AFFIX_30` | 词缀克星 | 击败 30 只带词缀的精英 |
| `ach_weekly_1` | `ACH_WEEKLY_1` | 周赛选手 | 完成一次每周种子挑战 |

---

## 4. 控制器与 Steam Deck Verified 自检表

- [x] **完整控制器支持（`src/ui/gamepad.ts`）**：
  - 战斗：`左摇杆` 360° 移动（外圈 ≥0.88 自动疾跑）、`X/□` 普攻4连、`A/✕` 跳跃、`B/○` 无敌闪避/极限闪避、`Y/LB/RB/LT` 技能 1~4、`RT` 深渊觉醒、`十字键 ↑/↓` 生命/魔力药水、`Start/Menu` 暂停。
  - 全菜单零鼠标闭环：`左摇杆/十字键` 2D 空间焦点导航（含范围滑块左右微调）、`A/✕` 确认、`B/○` 返回、`LB/RB` 切换营地页签、`Y/△` 祝福界面命运重骰。
  - 按键图示自动匹配 **Xbox / PlayStation DualSense / Steam Deck**，并支持设置内手动覆盖。
  - 双马达震动（`dual-rumble`）通过 `src/platform/platform.ts` 接入受击、极限闪避、破防与 Boss 击杀。
- [x] **键鼠自定义与无假键位（`src/platform/input-bindings.ts`）**：
  - 默认 `Space` / `K` 跳跃、`1~5` 技能与觉醒、`Shift` / 右键闪避、`Q/E` 药水；支持冲突自动交换重绑与一键还原默认。
- [x] **可访问性与手感开关（`src/platform/accessibility.ts`）**：
  - 震屏强度（关/柔和/标准）、顿帧缩放（关/轻度/标准）、伤害跳字开关、光敏保护（减弱红屏闪光）、手柄震动强度、HUD 缩放（Steam Deck 默认 `1.15×`）。
- [x] **16:9 与 16:10 (`1280×800`) 适配**：
  - Steam Deck 首次启动默认全屏 `1280×800`；桌面/Steam Deck 不误触手机触屏布局；`electron/smoke.cjs` 支持 `ABYSS_SMOKE_MODE=steamdeck` 自动回归验证。
- [x] **显示模式与多存档位**：
  - 支持窗口 / 无边框全屏 / 全屏三态切换；支持 3 存档位（Slot 1 零迁移兼容旧单槽）与一键打开本地存档目录。
- [x] **Steam 商店合规**：
  - `platform.suppressExternalStore` 在 Steam 运行时为 `true`，屏蔽外部虚拟商品购买外链；Steam 买断版关闭激励视频广告，DLC 权益通过 `src/services/steam-services.ts` 的 `STEAM_DLC_MAP` 与 `isDlcInstalled` 统一裁决。
