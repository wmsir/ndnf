# 《深渊契约：破晓回响》 (Abyss Covenant: Echoes of Dawn) — 商业级 4 支柱融合设计架构

> **核心定位**：DNF 2.5D 横版动作连招手感 × Hades 元素祝福与双神协同 × DNF +12 强化炉与史诗套装构筑 × 深渊派对柱与“撤离/下潜”风险回报循环。

---

## 一、四大商业核心支柱（Four Commercial Pillars）

### 支柱 1：DNF 2.5D 街机动作手感（三职业全动作体系）
- **2.5D 伪纵深平面（Belt-Scroller）**：`1280×720` 逻辑视口、`1680px` 宽房间、`Y ∈ [468, 642]` 纵深通道、`Z` 轴浮空/跳跃重力（`1950 px/s²`）。
- **三大可玩职业**：
  1. **狂战士（Berserker · 狱血魔神）**：重剑横扫、霸体崩山、聚怪嗜魂封魔斩；被动「血气唤醒」低血量增伤并触发出血。
  2. **剑魂（Blademaster · 剑圣）**：极速流心斩、后跳斩、拔刀斩、幻影剑舞；被动「极鬼剑术」高暴击与连击加速。
  3. **暗影元素师（Elementalist · 湮灭大魔导）**：远程暗影/冰雷法球、瞬移闪避（Arcane Blink i-frames）、黑洞牵引、天雷降临、星陨觉醒奥义。
- **动作打击机制**：
  - 3 段普攻连招 + 冲刺攻击 + 浮空跳斩 + 后跳/闪避无敌帧（i-frames）。
  - **2.5D AABB + 纵深厚度判定**：命中顿帧（Hitstop）、相机震动、破招（Counter +25%）、背击（Back-Attack +20%）、霸体（Super Armor）、浮空衰减（Juggle Scaling）与 `F → SSS` 华丽度评分。
  - **四相步态驱动**：基于位移距离的 `idle / walk1 / walk2 / attack / skill` 精灵切换与地面脚步声/尘埃特效。

### 支柱 2：Hades 级元素祝福（18+ 祝福 + 元素羁绊 + 6 组双神协同）
- **四大元素标签**：
  - `blood`（猩红血气）：流血叠加、吸血续航、血爆新星、低血暴怒。
  - `thunder`（苍穹雷霆）：连锁闪电跳弹、破招增伤、感电暴击、攻速狂潮。
  - `frost`（极寒冰霜）：寒意减速、5 层叠满触发「冻结（Freeze）」与碎冰 AoE 爆炸（Shatter）。
  - `void`（深渊虚空）：黑洞牵引聚怪、冷却缩减、虚空裂隙、穿甲真伤。
- **元素羁绊（Elemental Bond）**：同元素祝福达到 `2 件 / 4 件` 激活全局羁绊加成（如 2 血气吸血、4 雷霆全屏落雷）。
- **6 组跨元素双神协同（Duo Synergies）**：
  1. **血雷狂潮（Blood + Thunder）**：暴击或处决敌人触发血雷连锁，同时施加流血与感电。
  2. **绝对零度裂隙（Frost + Void）**：碎冰爆炸生成持续 2.5 秒的虚空引力黑洞。
  3. **冻血爆裂（Blood + Frost）**：击碎冻结目标立即引爆高额血气新星并恢复生命。
  4. **雷霆虚空（Thunder + Void）**：每次施放技能额外释放追踪虚空雷球并返还 MP。
  5. **血影穿心（Blood + Void）**：背击与破招必定附加深渊穿甲流血。
  6. **极寒雷暴（Frost + Thunder）**：连锁闪电命中寒意目标可直接叠加冰霜层数并引爆超导震荡。
- **选秀系统（3-Card Boon Draft）**：每次战斗/祭坛结算弹出 3 选 1 祝福卡，支持重骰骰子（Reroll Dice）刷新卡池与动态权重（已有双元素前缀时提高 Duo 出现概率）。

### 支柱 3：DNF 铁匠强化炉（+0 → +12 安全保底）与 3 大史诗套装
- **装备槽位与品质**：武器（`weapon`）、防具（`armor`）、饰品（`accessory`）；品质分 `common / rare / unique / epic / mythic`，附带随机词条（`Affix`）。
- **+0 → +12 强化系统（零碎装商业护航）**：
  - `+1 ~ +4` 100% 成功；`+5 ~ +12` 阶梯成功率，失败**不碎装、不降级**，每次失败累计强化保底（Pity Bar），满值下次必成！
  - **武器光环可视化**：`+7` 苍蓝灵光、`+10` 耀金圣焰、`+12` 猩红深渊裂变光环，直接渲染于角色武器与立绘外框。
  - 支持多余装备分解为「深渊之魂（Abyss Souls）」，用于商店购买或高阶强化。
- **3 大经典史诗套装（2 件套 / 3 件套质变）**：
  1. **魔战无双（`mazhan`）**：技能冷却大幅缩减 + 普攻/技能连携充能冲击波。
  2. **幽魂魅影（`youhun`）**：暗影/虚空伤害与暴击伤害飙升 + 闪避留下爆炸暗影分身。
  3. **天御之灾（`tianyu`）**：攻击概率降下冰/雷/火自然陨石天劫，触发全元素连环打击。

### 支柱 4：分支星图、深渊派对柱与“安全撤离 / 撕裂下潜”赌注循环
- **3 幕分支星图（3-Act Branching Star-Map）**：
  - 每幕 5 层（Layer 1~5），节点类型：`combat`（普通战斗）、`hell_pillar`（深渊派对柱）、`campfire`（篝火休整/强化）、`altar`（祝福祭坛）、`shop`（哥布林黑市）、`boss`（守关领主）。
  - 支持固定种子与「每日深渊挑战（Daily Challenge）」日期种子。
- **深渊派对柱（Abyss Hell Pillar）**：
  - 房间内可破坏的符文巨柱；击碎后瞬间触发深渊降临（屏幕裂变），召唤强化恶魔波次 + 逃跑撒金币的**黄金宝藏哥布林（Treasure Goblin）**，击杀必定掉落**闪光史诗/神器光柱**。
- **双 Boss 守护与无尽深渊撤离博弈**：
  - Act 1 Boss：**牛头械王·塔乌（Tau King）**（5 管血条，冲锋/震地波）。
  - Act 2/3 Boss：**深渊魔君（Abyss Lord）**（7 管血条，多阶段虚空裂隙、瞬移重劈、流星雨）。
  - 通关第 3 幕 Boss 后触发**终局抉择弹窗（Extract or Descend）**：
    - **安全撤离**：100% 带回本局累积的深渊结晶、史诗装备与强化材料，进入 4 张翻牌奖励结算。
    - **撕裂深渊（×2.2 倍继续下潜）**：进入无尽深渊层（Endless Abyss），所有掉落与结晶倍率乘以 `×2.2`（逐层叠加），但死亡将损失未受契约保护的深渊战利品（可用复活币挽救）。

---

## 二、目录与模块所有权架构

```
c:\meng\游戏\abyss-breaker\
├── DESIGN.md                     # 本文档（architect）
├── package.json                  # Vite 6.1 + TS 5.7.3（architect）
├── tsconfig.json                 # strict TS 配置（architect）
├── vite.config.ts                # base: './'（architect）
├── index.html                    # 入口 HTML（architect）
├── public/assets/                # 精灵、背景、立绘、Flow Music BGM（architect + art-audio）
└── src/
    ├── types.ts                  # 全局锁定 TypeScript 接口契约（architect）
    ├── data/
    │   ├── constants.ts          # 全局物理、稀有度、强化、羁绊常量（architect）
    │   ├── boons.ts              # 18+ 祝福、羁绊与 6 组双神协同（systems）
    │   ├── equipment.ts          # 装备池、词条库与 3 大史诗套装（systems）
    │   ├── talents.ts            # 8 节点深渊天赋星盘（systems）
    │   ├── classes.ts            # 3 职业招式与动画数据（combat）
    │   └── enemies.ts            # 普通/宝藏哥布林/双 Boss 数据（combat）
    ├── systems/
    │   ├── map.ts                # 3 幕分支星图与每日种子（systems）
    │   ├── boon-engine.ts        # 祝福聚合、羁绊计算与选秀抽卡（systems）
    │   ├── loot-forge.ts         # +0->+12 强化炉、保底、分解与商店（systems）
    │   ├── meta-save.ts          # localStorage 持久化存档（systems）
    │   └── achievements.ts       # 10 项成就与结晶奖励（systems）
    ├── engine/
    │   ├── combat.ts             # 2.5D AABB 判定与元素反应结算（combat）
    │   ├── ai.ts                 # 令牌预算 AI、宝藏哥布林与 Boss 多阶段 AI（combat）
    │   ├── world.ts              # CombatWorld 主模拟、深渊柱与掉落（combat）
    │   └── audio.ts              # 双层 Flow Music BGM + Web Audio SFX（combat）
    ├── render/
    │   ├── assets.ts             # Manifest 资源异步加载器（frontend）
    │   ├── vfx.ts                # 加法混合元素 VFX、闪电链与粒子池（frontend）
    │   └── renderer.ts           # 2.5D Canvas 主渲染器与 +7/+10/+12 光环（frontend）
    ├── ui/
    │   ├── hud.ts                # 液态血蓝球、多层 Boss 血条、技能栏、小地图（frontend）
    │   ├── hub-ui.ts             # 艾尔文营地 Hub（出征/强化/装备/天赋/成就）（frontend）
    │   ├── map-ui.ts             # 交互式分支星图与篝火/祭坛/商店弹窗（frontend）
    │   └── boon-ui.ts            # 3 选 1 祝福卡池、撤离博弈与 4 张翻牌（frontend）
    ├── styles.css                # 哥特黑铁 × 青铜街机商业级 UI 样式（frontend）
    └── main.ts                   # 场景状态机、循环驱动与 __ABYSS_DEBUG__（frontend）
```

---

## 三、关键数据流与状态契约

1. **Meta Save（局外持久化）** → 驱动 Town Hub 展示、天赋加成、已装备词条/套装与强化等级。
2. **Run Start（局内开局）** → 根据选中职业 + 难度 + 天赋 + 装备属性构建初始 `PlayerStats`，由 `map.ts` 生成 3 幕 `RunMap`。
3. **Node Encounter（节点交互）**：
   - `combat / hell_pillar / boss` → 实例化 `CombatWorld`，传入当前聚合 `BoonCombatMods` 与套装状态，通过 `CombatCallbacks` 回调房间/Boss 通关、战利品拾取、死亡复活事件。
   - `campfire / altar / shop` → 触发 UI 决策弹窗（回血/免费强化/祝福 3 选 1/金币购买）。
4. **Victory / Extract-or-Descend** → 通关第 3 幕 Boss 后在安全撤离与 `×2.2` 无尽深渊之间博弈，最终写回 `SaveData` 并解锁成就。
