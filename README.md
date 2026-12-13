# 深渊契约：破晓回响

一款基于 **HTML5 Canvas + TypeScript + Vite** 打造的 2.5D 横版动作 × Roguelike 网页游戏：街机式连招、元素祝福共鸣、铁匠安全强化、深渊狂宴柱与无尽深渊撤离抉择。

- 在线试玩：https://fwpt.cn/ndnf/

## 核心特性

- **三大可玩职业**：狂战士（赤渊血君）、流光剑客（断空剑豪）、虚咒术士（星渊大法师），各自拥有 3 段普攻连招、空中技、冲刺技、闪避、4 个主动技能与满蓄力觉醒奥义。
- **Roguelike 星图流程**：3 幕 × 每幕 6 层分支星图（常规战斗、3 波次遭遇战、深渊狂宴柱、营火、血色祭坛、哥布林黑市与 3 阶段领主战），通关后可撤离或继续下潜无尽深渊（收益倍率封顶 ×12）。
- **元素祝福与双生协同**：20 枚元素祝福（血气 / 雷霆 / 冰霜 / 虚空）及 2 阶/4 阶元素共鸣与 6 个跨系协同。
- **装备库与 +12 保底强化**：24 种装备模板、3 套套装、职业专属武器、元素伤害词条与保底强化炉（+7 / +10 / +12 武器光环）。
- **全设备可玩**：键盘与触屏双操作；图片使用 WebP（旧设备自动回退 PNG），首屏加载约 2MB；低端机自动切换流畅画质；切到后台自动暂停；支持 iOS 12+/Android 7+ 主流浏览器与微信内置浏览器。
- **存档可靠**：自动备份与损坏恢复、刷新后可继续上一局、存档码跨设备转移。
- **外观商城**：只卖配色、光环、称号和免广告特权，不卖任何数值；支持兑换码，并预留微信支付 / 支付宝与激励广告接口。详见 [MONETIZATION.md](./MONETIZATION.md)。

## 操作说明

### 桌面端键盘
- `W / A / S / D` 或方向键：四向移动（双击左右快速冲刺）
- `J` 或 `Z`：普通攻击 / 连招（支持长按连续出招）
- `K` 或 `X`：跳跃
- `Shift` / `L` / `C`：闪避 / 后撤无敌帧
- `1` ~ `5`（或 `Space` 触发觉醒）：释放主动技能与觉醒奥义
- `Q` / `E`：使用 HP / MP 药水
- `Esc` / `P`：暂停

### 手机端触控
- 左侧虚拟摇杆控制八向走位
- 右侧动作轮盘支持 **普攻**、**闪避**、**跳跃**、**1~4 主动技能** 与 **觉醒奥义**，竖屏模式下自带快捷横屏全屏与药水栏；右上角 ⏸ 暂停

## 本地开发与验证

```bash
npm install
npm run dev        # 启动本地开发服务 (127.0.0.1:4174)
npm run typecheck  # TypeScript 类型检查
npm run build      # 类型检查并构建生产产物到 dist/
npm test           # 系统 / 战斗 / 商业化测试（需 Node.js 22+）
```

素材流程：原始 JPG 放在 `art-src/raw/`（不会被打包），`node scripts/process-assets.mjs` 抠图生成 PNG，`npm run assets:optimize` 再生成 WebP 并压缩音频（需要 ffmpeg）。

兑换码：`npm run redeem:keygen` 生成密钥，`npm run redeem:issue -- supporter_pack 20` 发码，详见 [MONETIZATION.md](./MONETIZATION.md)。

## 目录结构

```text
├── index.html            # 启动画面、旧浏览器提示
├── art-src/raw/          # 原始美术素材（不打包）
├── public/assets/        # 打包用图素（WebP + PNG 回退）与音频
├── scripts/              # 素材处理、兑换码工具与测试
└── src/
    ├── data/             # 常量、职业与技能、怪物、装备、祝福与天赋配置
    ├── engine/           # 战斗世界、打击判定、AI 与音频引擎
    ├── monetization/     # 商品目录、权益、兑换码、支付与广告适配层
    ├── render/           # Canvas 渲染、特效、画质与外观染色
    ├── systems/          # 星图、祝福、强化、成就与存档
    └── ui/               # 营地、商城、设置、星图、HUD 与虚拟手柄
```

---

## 开源协议与商业授权 / License

> Required Notice: Copyright (c) 2026 FWPT.CN (wmsir) (https://fwpt.cn)

本项目采用 **「源码可见 · 禁止商用 + 商业授权 / 收益分成」** 双协议模式：

- **非商业使用**：源码基于 [PolyForm Noncommercial License 1.0.0](./LICENSE) 开放，允许个人学习、研究与非商业自用，**严禁任何未经授权的商业使用、商用分发、SaaS 托管或广告/内购/订阅变现**。
- **商业授权与分成合作**：如需商用部署、二次开发变现或游戏/产品联运，请先查阅 [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md) 并联系版权方 **FWPT.CN (wmsir)** 取得书面商业授权或签署收益分成合作协议（邮箱：`admin@fwpt.cn` ｜ 官网：https://fwpt.cn）。
