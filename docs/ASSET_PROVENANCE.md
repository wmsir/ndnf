# 《深渊契约：破晓回响》美术与音频素材来源及 AI 生成披露清单

本文件用于内部版权合规追踪、Steamworks 商店后台「AI 生成内容披露（Pre-Generated AI Content）」申报，以及后续各应用商店/出版审核的素材溯源备查。

---

## 一、AI 生成内容总览（Steamworks 申报参考）

- **是否包含预生成（Pre-Generated）AI 素材**：**是**（部分静态立绘、角色/敌人 2D 精灵底图、场景背景图及 3 首背景音乐 BGM 由生成式工具辅助产出，随后经人工筛选、去背抠图、尺寸裁剪、WebP 压缩与程序化动效合成）。
- **是否包含运行时实时生成（Live-Generated）AI 内容**：**否**（客户端 100% 离线运行，无运行时 AI 模型调用）。

---

## 二、图像素材清单

| 类别 | 资源文件范围 | 制作工具 / 来源 | 制作 / 更新日期 | 加工方式与说明 |
| :--- | :--- | :--- | :--- | :--- |
| **场景背景（7 张）** | `public/assets/backgrounds/title-bg.*`, `bg-hub.*`, `bg-forest.*`, `bg-ruins.*`, `bg-volcano.*`, `bg-citadel.*`, `bg-abyss.*` | Google Nano Banana 图像生成 | 2026-12-12 ~ 2026-12-19 | 人工筛选后裁切为 `1280×720` 并转码 WebP（v2.0.0 新增熔岩要塞与苍穹浮城 2 张） |
| **猩红断刃（原重剑角色原创重绘 · 6 张）** | `portrait-berserker.*`, `hero-berserker-{idle,walk1,walk2,attack,skill}.*` | Google Nano Banana 图像生成（完全原创黑曜石重甲 + 黑发熔岩断刃设定） | 2026-12-16 | 替换早期风格雷同素材；统一立绘与战斗角色黑发金纹造型，绿幕算法抠图裁边 |
| **霜戟守望（专属长戟原创图 · 6 张）** | `portrait-warden.*`, `hero-warden-{idle,walk1,walk2,attack,skill}.*` | Google Nano Banana 图像生成（原创寒铁战戟卫戍骑士） | 2026-12-16 | 替换早期占位借用图，绿幕抠图裁边并转码 WebP |
| **流光剑客 & 虚咒术士（12 张）** | `portrait-{blademaster,elementalist}.*`, `hero-{blademaster,elementalist}-*` | Google Nano Banana 图像生成 | 2026-12-12 | 绿幕/品红幕抠图、边缘溢色抑制、紧凑包围盒裁切 |
| **v2.0.0 新增 6 大原创英雄（36 张）** | `portrait-{gunner,assassin,paladin,brawler,archer,mecha}.*`, `hero-{gunner,assassin,paladin,brawler,archer,mecha}-{idle,walk1,walk2,attack,skill}.*` | Google Nano Banana 3 图像生成（100% 原创设定：赤星游侠/影刃织夜/圣辉裁决/烈拳破军/翠风游隼/机甲炮师） | 2026-12-19 | 边缘泛洪 BFS 绿幕抠图、翠绿护色与圣光溢色还原、统一锚点与 `256×256` 立绘裁剪，全量转码 WebP |
| **怪物、领主与道具（27 张）** | `enemy-*`, `boss-*`, `prop-*`, `loot-*`, `vfx-*`（含 v2.0.0 新增 `enemy-turret-bunker`, `enemy-assault-trooper`, `boss-iron-fortress` 及 v3.0.0 新增 6 大领主：`boss-astral-phantom`, `boss-frost-archon`, `boss-wall-gate`, `boss-sky-gunship`, `boss-magma-scorpion`, `boss-orbital-dreadnought`） | Google Nano Banana / Nano Banana 3 图像生成 | 2026-12-12 ~ 2026-12-20 | 边缘泛洪 BFS 绿幕抠图、发光边缘溢色还原、左朝向 `flipDefault` 校准与 WebP 压缩（战役 Act 2/4 独立领主 + 铁壁突袭机械首领全套原创） |
| **UI 图标、技能徽章与矢量特效** | `src/ui/icons.ts`, `src/ui/skill-icons.ts`, `src/render/vfx.ts`, `electron/icon.png` | 开发者原创代码编写（SVG / Canvas 2D） | 2026-12-12 ~ 2026-12-16 | 100% 代码原创矢量图形，无第三方素材引用 |

---

## 三、音频素材清单

| 类别 | 资源文件范围 | 制作工具 / 来源 | 时长 | 制作日期 | 说明 |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **背景音乐（3 首）** | `public/assets/audio/bgm-title.mp3`（标题/营地） | Google Flow Music | 60.1s | 2026-12-12 | 128kbps MP3，已剥离多余封面元数据 |
| **背景音乐** | `public/assets/audio/bgm-dungeon.mp3`（关卡探索） | Google Flow Music | 77.5s | 2026-12-12 | 同上 |
| **背景音乐** | `public/assets/audio/bgm-boss.mp3`（领主战） | Google Flow Music | 77.6s | 2026-12-12 | 同上 |
| **战斗与 UI 音效** | `src/engine/audio.ts` | 开发者原创 Web Audio API 实时程序合成 | — | 2026-12-12 ~ 2026-12-16 | 100% 代码合成，无第三方采样版权风险 |

---

## 四、商用发行前自查提示

1. **商用条款核对**：正式商业收费发行前，请结合您生成账号对应的 Google Nano Banana / Google Flow Music 当期服务条款，确认商业发行授权范围；如对部分音乐或角色美术计划升级为人工定制，可按上表逐项替换并更新日期。
2. **Steam 后台填写**：在 Steamworks「内容调查 → 人工智能生成内容」中如实勾选“预生成内容”，并简述：静态 2D 角色/场景图及部分循环 BGM 经 AI 辅助生成并经人工后处理，游戏运行时不调用任何 AI 接口。
