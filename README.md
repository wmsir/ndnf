# NDNF · 深渊契约：破晓回响

一款基于 **HTML5 Canvas + TypeScript + Vite** 打造的 2.5D 横版动作 × Roguelike 网页游戏，融合 DNF 式街机连招、Hades 式元素祝福共鸣、铁匠安全强化、深渊派对柱与无尽深渊撤离抉择。

- 在线试玩：https://fwpt.cn/ndnf/

## 核心特性

- **三大可玩职业**：狱血魔神（狂战）、剑圣、暗影元素师，各自拥有独立 3 段普攻连招、空中技、冲刺技、受身闪避技、4 个主动技能与满蓄力觉醒奥义。
- **2.5D DNF × Roguelike 流程**：3 幕 × 每幕 6 层分支星图（常规战斗、3 波次遭遇战、深渊派对柱、篝火休整、血色祭坛、哥布林黑市与 3 阶段多管血条领主战）。
- **元素祝福与双神协同**：20 枚元素祝福（猩红血气 / 苍穹雷霆 / 极寒冰霜 / 深渊虚空）及 2 阶/4 阶元素共鸣与 6 个跨系双神协同。
- **装备库与 +12 保底强化**：包含 24 种装备模板、4 套专属套装与保底强化炉（+7 蓝光 / +10 金光 / +12 红芒角色武器光环）。
- **双轨音效系统**：支持 Google Flow Music 实录配乐与 Web Audio 合成音轨实时切换。
- **桌面与手机端全适配**：支持手机竖屏 16:9 战局 + 底部独立虚拟手柄底座、横屏全屏半透明触控轮盘、多指并发操作，且可战地面按摄像机 1:1 锁帧。

## 操作说明

### 桌面端键盘
- `W / A / S / D` 或方向键：四向移动（双击左右快速冲刺）
- `J` 或 `Z`：普通攻击 / 连招（支持长按连续出招）
- `K` 或 `X`：跳跃
- `Shift` / `L` / `C`：闪避 / 后撤无敌帧
- `1` ~ `5`（或 `Space` 触发觉醒）：释放主动技能与觉醒奥义
- `Q` / `E`：使用 HP / MP 药水

### 手机端触控
- 左侧虚拟摇杆控制八向走位
- 右侧动作轮盘支持 **普攻**（点击或长按连招）、**闪避**、**跳跃**、**1~4 主动技能** 与 **觉醒奥义**，竖屏模式下自带快捷横屏全屏与药水栏

## 本地开发与验证

```bash
npm install
npm run dev        # 启动本地开发服务 (127.0.0.1:4174)
npm run typecheck  # TypeScript 类型检查
npm run build      # 类型检查并构建生产产物到 dist/
```

自动化测试（需 Node.js 22+ 支持 `--experimental-strip-types`）：

```bash
node --experimental-strip-types scripts/test-systems.mjs
node --experimental-strip-types scripts/test-combat.mjs
```

## 目录结构

```text
abyss-breaker/
├── index.html
├── package.json
├── DESIGN.md
├── public/assets/        # 角色/怪物/背景/特效图素、raw 原图及 Flow Music 音频
├── scripts/              # 图素批处理脚本与系统/战斗测试套件
└── src/
    ├── data/             # 常量、职业与技能、怪物、装备、祝福与天赋配置
    ├── engine/           # 战斗世界、打击判定、AI 与双轨音频引擎
    ├── render/           # 2.5D Canvas 渲染器与特效粒子系统
    ├── systems/          # 星图、祝福词条、强化与本地存档系统
    └── ui/               # 城镇大厅、星图、HUD、弹窗与手机端虚拟手柄
```

---

## 开源协议与商业授权 / License

> Required Notice: Copyright (c) 2026 FWPT.CN (wmsir) (https://fwpt.cn)

本项目采用 **「源码可见 · 禁止商用 + 商业授权 / 收益分成」** 双协议模式：

- **非商业使用**：源码基于 [PolyForm Noncommercial License 1.0.0](./LICENSE) 开放，允许个人学习、研究与非商业自用，**严禁任何未经授权的商业使用、商用分发、SaaS 托管或广告/内购/订阅变现**。
- **商业授权与分成合作**：如需商用部署、二次开发变现或游戏/产品联运，请先查阅 [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md) 并联系版权方 **FWPT.CN (wmsir)** 取得书面商业授权或签署收益分成合作协议（邮箱：`admin@fwpt.cn` ｜ 官网：https://fwpt.cn）。
