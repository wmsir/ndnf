/**
 * Bilingual localization (zh-CN / en-US) for 《深渊契约：破晓回响》 (Abyss Covenant: Echoes of Dawn).
 *
 * Stored in its own persistent key (`LOCALE_STORAGE_KEY`) so it syncs cleanly across sessions
 * and Steam Auto-Cloud without mutating the locked `SaveData` schema in `src/types.ts`.
 */
import type { StorageLike } from '../systems/meta-save.ts';
import { SAVE_STORAGE_KEY } from '../data/constants.ts';

export type Locale = 'zh-CN' | 'en-US';

export const LOCALE_STORAGE_KEY = `${SAVE_STORAGE_KEY}:locale`;
export const DEFAULT_LOCALE: Locale = 'zh-CN';
export const SUPPORTED_LOCALES: readonly Locale[] = ['zh-CN', 'en-US'];

export type TranslationParams = Record<string, string | number>;

const ZH_CN: Record<string, string> = {
  // Brand & Title Screen
  'app.title': '深渊契约：破晓回响',
  'app.logo': '深渊契约',
  'app.eyebrow': '横版动作肉鸽 · 破晓回响',
  'app.subtitle': '裂隙重开，以元素契约与刃锋寻回破晓。',
  'title.stats': '已通关 {clears} 次 · 无尽最高 {depth} 层',
  'title.resume': '▶ 继续上次探索 · {label}',
  'title.enterHub': '⚔️ 进入破晓营地',
  'title.daily': '📅 每日深渊挑战',
  'title.dailyDone': '(今日已通关 ✓)',
  'title.audioFlow': '🎵 原声',
  'title.audioSynth': '🎹 合成',
  'title.settings': '⚙️ 设置',
  'title.exit': '退出游戏',
  'title.legal': '隐私与协议',
  'title.demoBadge': '免费试玩版 · DEMO',
  'title.kbHint': '快捷键：WASD 移动 · J/左键 4连击 · Space/K 跳跃 · Shift/右键 极限闪避 · 1~5 技能 · Q/E 药水 · Esc 暂停',
  'title.mobileHint': '📱 双轮盘触控：左轮盘疾跑 · 右轮盘 4 段连招 + 滑指瞄准/上划取消施法',

  // Hub Navigation & Key Headers
  'hub.nav.expedition': '⚔️ 出征',
  'hub.nav.forge': '🔨 铁匠整备',
  'hub.nav.camp': '🏕️ 营地成长',
  'hub.nav.chronicle': '📖 冒险纪事',
  'hub.nav.wardrobe': '👘 衣橱',
  'hub.nav.store': '🛍️ 商城',
  'hub.nav.battlepass': '🎖️ 破晓战令',
  'hub.sub.forge': '🔨 铁匠强化炉',
  'hub.sub.armory': '🎒 装备仓库',
  'hub.sub.camp': '🏕️ 营地设施',
  'hub.sub.talents': '✨ 深渊星盘',
  'hub.sub.codex': '📖 深渊图鉴',
  'hub.sub.achievements': '🏆 成就勋章',
  'hub.sub.covenant': '🔥 契约周榜',
  'hub.sub.wardrobe': '👘 外观收藏馆',
  'hub.sub.battlepass': '🎖️ 破晓战令',
  'hub.backToExpedition': '← 返回出征',
  'hub.backToTitle': '← 标题',
  'hub.startRun': '⚔️ 踏入深渊',
  'hub.demoLocked': '正式版解锁',
  'hub.demoNotice': '当前为免费试玩版（开放前 2 职业 + 完整第一幕），存档将 100% 继承至正式版',
  'hub.difficulty': '难度选择',
  'hub.classSelect': '职业选择',
  'hub.bounties': '悬赏委托',
  'hub.mastery': '专精等级',
  'hub.roster.all': '全部 10',
  'hub.roster.melee': '近战',
  'hub.roster.ranged': '远程',

  // Classes (10 Heroes)
  'class.berserker': '猩红断刃',
  'class.blademaster': '流光剑客',
  'class.elementalist': '虚咒术士',
  'class.warden': '霜戟守望',
  'class.gunner': '赤星游侠',
  'class.assassin': '影刃织夜',
  'class.paladin': '圣辉裁决',
  'class.brawler': '烈拳破军',
  'class.archer': '翠风游隼',
  'class.mecha': '机甲炮师',

  // 5 Campaign Acts
  'act.1': '幽影古林',
  'act.2': '荒漠遗迹',
  'act.3': '熔岩要塞',
  'act.4': '苍穹浮城',
  'act.5': '深渊王座',

  // Contra-Style Side-Scrolling Assault Mode
  'contra.modeTitle': '魂斗罗闯关',
  'contra.modeBadge': '横版闯关',
  'contra.modeDesc': '横版推进射击闯关，击毁空投胶囊切换 S/L/M/F 火力，正面攻破钢铁要塞！',
  'contra.startBtn': '🚀 开始闯关',
  'contra.selectStage': '选择关卡',
  'contra.stageLabel': '第 {stage} 关 · {name}',
  'contra.locked': '需先突破上一关',
  'contra.stage.1': '丛林突袭',
  'contra.stage.2': '荒漠基地',
  'contra.stage.3': '熔岩要塞',
  'contra.stage.4': '苍穹空堡',
  'contra.stage.5': '深渊核心要塞',
  'contra.powerup.spread': '[S] 散弹',
  'contra.powerup.laser': '[L] 激光',
  'contra.powerup.machine': '[M] 机枪',
  'contra.powerup.fire': '[F] 火球',
  'contra.powerup.barrier': '[B] 护盾',
  'contra.hud.lives': '生命',
  'contra.hud.score': '得分',
  'contra.hud.progress': '推进',
  'contra.hud.breach': '击破防线',
  'contra.hud.weapon': '火力',
  'contra.hud.barrier': '无敌护盾',
  'contra.hud.bossAlert': '⚠ 要塞首领来袭',
  'contra.clear.title': '突破成功',
  'contra.clear.allClearTitle': '全 5 关制霸！深渊核心要塞已摧毁',
  'contra.clear.score': '本关得分',
  'contra.clear.bestScore': '历史最高',
  'contra.clear.nextStage': '下一关',
  'contra.clear.replay': '重玩本关',
  'contra.clear.returnHub': '返回营地',

  // Battle Pass Headers
  'bp.title': '破晓战令',
  'bp.season': '第一赛季 · 破晓远征',
  'bp.level': '战令等级 Lv.{level} / {max}',
  'bp.freeTrack': '免费路线',
  'bp.premiumTrack': '尊享路线',
  'bp.claimAll': '一键领取全部',
  'bp.claim': '领取',
  'bp.claimed': '已领取',
  'bp.locked': '未解锁',
  'bp.starlight': '星辉徽章',
  'bp.unlockPremium': '解锁尊享战令',

  // Combat HUD Top Badges & Pause
  'hud.actRoom': '第 {act} 幕 · 第 {layer} 层',
  'hud.endlessDepth': '无尽深渊 · 第 {depth} 层',
  'hud.wave': '波次 {current}/{total}',
  'hud.enemiesLeft': '剩余敌兵 {count}',
  'hud.combo': '{count} 连击',
  'hud.awakeningReady': '觉醒就绪',
  'hud.awakeningCd': '冷却 {sec}s',
  'hud.pause': '暂停',
  'hud.fullscreen': '全屏',
  'hud.demoTag': '试玩版 · 第 1 幕',
  'pause.title': '⏸ 已暂停',
  'pause.boonsTitle': '本局祝福一览（{count}）',
  'pause.noBoons': '本局尚未获得祝福',
  'pause.resume': '继续战斗',
  'pause.settings': '⚙️ 设置',
  'pause.abandon': '放弃本局',
  'pause.abandonWarn': '放弃后按失败结算：保留 {gold} 金币、{crystals} 结晶，本局拾取的 {items} 件装备会丢失。',
  'pause.abandonConfirm': '确认放弃',
  'pause.abandonCancel': '再想想',

  // Settings Tabs & Labels
  'settings.title': '⚙️ 系统设置',
  'settings.close': '关闭',
  'settings.tab.av': '🖥️ 画面与声音',
  'settings.tab.a11y': '✨ 手感与无障碍',
  'settings.tab.controls': '🎮 键位与手柄',
  'settings.tab.saves': '💾 存档与数据',
  'settings.language.label': '语言 / Language',
  'settings.language.hint': '即时切换界面语言，设置自动保存并随云存档同步。',
  'settings.language.zh': '简体中文',
  'settings.language.en': 'English',
  'settings.quality.label': '画面质量',
  'settings.quality.auto': '自动',
  'settings.quality.high': '高画质',
  'settings.quality.low': '流畅（省电）',
  'settings.quality.effectiveHigh': '高画质',
  'settings.quality.effectiveLow': '流畅',
  'settings.quality.currentSuffix': '，当前为「{mode}」',
  'settings.quality.hintDesktop': '自动模式会在帧率持续偏低时切到流畅画质{current}。高刷桌面与 Steam Deck 推荐使用高画质或自动。',
  'settings.quality.hintMobile': '自动模式会在帧率持续偏低时切到流畅画质{current}。低配设备建议选流畅。',
  'settings.display.modeLabel': '显示模式（快捷键 F11 / Alt+Enter）',
  'settings.display.windowed': '🪟 窗口',
  'settings.display.borderless': '🖥️ 无边框全屏',
  'settings.display.fullscreen': '⛶ 独占全屏',
  'settings.display.simpleLabel': '显示',
  'settings.display.toggleFsOn': '🖥️ 当前：全屏（点此切换为窗口，快捷键 F11 / Alt+Enter）',
  'settings.display.toggleFsOff': '🪟 当前：窗口（点此切换为全屏，快捷键 F11 / Alt+Enter）',
  'settings.audio.label': '声音与震动',
  'settings.audio.bgm': '音乐',
  'settings.audio.sfx': '音效',
  'settings.audio.modeFlow': '🎵 录制原声（点此切合成）',
  'settings.audio.modeSynth': '🎹 合成音轨（点此切原声）',
  'settings.audio.hapticsOn': '📳 震动反馈：开',
  'settings.audio.hapticsOff': '📴 震动反馈：关',
  'settings.a11y.label': '战斗手感与无障碍',
  'settings.a11y.screenShake': '震屏强度',
  'settings.a11y.hitstop': '打击顿帧强度',
  'settings.a11y.rumble': '手柄震动强度',
  'settings.a11y.off': '关闭',
  'settings.a11y.mild': '柔和 50%',
  'settings.a11y.light': '轻度 50%',
  'settings.a11y.full': '标准 100%',
  'settings.a11y.hudScale': 'HUD 界面与文字缩放（掌机 / 手机推荐 115%~140%）',
  'settings.a11y.glyph': '手柄按键图示',
  'settings.a11y.glyphAuto': '自动识别',
  'settings.a11y.dmgOn': '🔢 伤害跳字：开',
  'settings.a11y.dmgOff': '🔢 伤害跳字：关',
  'settings.a11y.flashOn': '🌙 光敏减弱：开',
  'settings.a11y.flashOff': '☀️ 光敏减弱：关',
  'settings.a11y.cbOn': '👁️ 色盲高对比：开',
  'settings.a11y.cbOff': '👁️ 色盲高对比：关',
  'settings.a11y.assistOn': '🛡️ 辅助模式：开 (-30%伤)',
  'settings.a11y.assistOff': '🛡️ 辅助模式：关',
  'settings.a11y.assistTip': '开启后受到伤害降低 30%，闪避无敌帧延长 +0.10 秒',
  'settings.a11y.perfHudOn': '📈 显示性能监控 (FPS / 帧耗时)：开',
  'settings.a11y.perfHudOff': '📈 显示性能监控 (FPS / 帧耗时)：关',
  'settings.a11y.perfHudTip': '在战斗界面显示实时 FPS、帧耗时 (ms)、画质档位与活跃粒子数',
  'settings.a11y.fallback': '当前环境使用默认手感配置。',
  'settings.controls.label': '键位设置（键盘 / 手柄对照）',
  'settings.controls.reset': '恢复默认键位',
  'settings.controls.hint': '点击右侧键位按钮后按下新键即可改键（冲突键位自动互换，按 Esc 取消）。',
  'settings.controls.listening': '请按键…',
  'settings.controls.rebindTip': '点击后按下新按键改键',
  'settings.controls.reservedTip': '系统保留按键',
  'settings.controls.gamepadTip': '手柄按键',
  'settings.controls.fallback': '当前环境使用默认键位配置。',
  'settings.saves.slotsLabel': '存档位管理（3 槽位独立存档）',
  'settings.saves.openFolder': '📂 打开存档文件夹',
  'settings.saves.openLocalFolder': '📂 打开本地存档文件夹',
  'settings.saves.slotTitle': '存档位 {slot}',
  'settings.saves.activeBadge': '当前',
  'settings.saves.empty': '空存档',
  'settings.saves.emptyHint': '尚未创建冒险记录',
  'settings.saves.corrupted': '存档损坏（可清空重建）',
  'settings.saves.slotMetaLine1': '{cls} · 通关 {clears} 次',
  'settings.saves.slotMetaLine2': '金币 {gold} · 结晶 {crystals}',
  'settings.saves.inProgress': '探索中',
  'settings.saves.inUse': '使用中',
  'settings.saves.switch': '切换',
  'settings.saves.clear': '清空',
  'settings.saves.confirmClear': '确认清空?',
  'settings.saves.transferLabel': '存档转移 / 备份',
  'settings.saves.hintDesktop': '存档保存在本机游戏数据目录。如需跨设备迁移，可生成并复制存档码备份。',
  'settings.saves.hintWeb': '存档保存在本浏览器里。更换设备或清理缓存前，先复制存档码保存好，到新设备粘贴导入即可。',
  'settings.saves.persistWarn': '提示：本浏览器可能会在长期不玩时清理存档，建议定期备份存档码。',
  'settings.saves.exportBtn': '生成存档码',
  'settings.saves.copyBtn': '复制',
  'settings.saves.copiedBtn': '已复制 ✓',
  'settings.saves.exportPlaceholder': '点「生成存档码」后会出现在这里',
  'settings.saves.importPlaceholder': '在这里粘贴其他设备的存档码',
  'settings.saves.importBtn': '导入存档码（会覆盖当前进度）',
  'settings.saves.inRunLabel': '存档管理',
  'settings.saves.inRunHint': '当前正在深渊探索中，进度已自动保存。返回标题界面或破晓营地后，即可切换 3 个独立存档位或导入/导出存档码。',
  'settings.saves.legalBtn': '📜 隐私政策与用户协议',
  'settings.telemetry.title': '📊 工作室运行数据摘要',
  'settings.telemetry.hint': '纯本地保存（默认零网络外发），便于试玩调优与漏斗复盘。',
  'settings.telemetry.sessions': '会话数',
  'settings.telemetry.runs': '出征数',
  'settings.telemetry.clearRate': '通关率',
  'settings.telemetry.storeViews': '商城/战令浏览',
  'settings.telemetry.exportBtn': '导出运营数据 JSON',
  'settings.telemetry.exportedBtn': '已导出 JSON ✓',
  'settings.telemetry.copiedBtn': '已复制 JSON ✓',
  'settings.telemetry.clearBtn': '清空统计',
  'settings.telemetry.confirmClear': '确认清空?',

  // Demo Conversion Modal
  'demo.eyebrow': 'STEAM NEXT FEST · 免费试玩版第一幕通关',
  'demo.title': '⚔️ 第一幕试玩征服！破晓之旅才刚刚开始',
  'demo.recapClass': '出战职业',
  'demo.recapTime': '通关用时',
  'demo.recapCombo': '最高连击',
  'demo.recapLoot': '本局战利品',
  'demo.recapLootVal': '{gold} 金币 · {crystals} 结晶 · {items} 装备',
  'demo.fullHeader': '🌟 正式完整版全部解锁内容',
  'demo.feat.classes': '10 大职业全解锁（近战 / 远程全阵容参战）',
  'demo.feat.acts': '5 大篇章主线战役 + 无尽深渊无上限爬塔',
  'demo.feat.contra': '魂斗罗横版闯关模式（5 大钢铁要塞 + S/L/M/F 火力空投）',
  'demo.feat.boons': '40 枚元素祝福 + 8 组跨元素终极双重共鸣',
  'demo.feat.pass': '20 级破晓战令赛季轨道 + 外观拖尾工坊',
  'demo.feat.steam': 'Steam 成就系统 + 3 槽位独立云存档同步',
  'demo.saveCarryBadge': '🛡️ 你的试玩存档将 100% 无缝继承至正式版',
  'demo.saveCarrySub': '金币、装备、深渊星盘、破晓战令进度与成就记录都将完整保留！',
  'demo.ctaPrimary': '⭐ 加入 Steam 愿望单 / 获取完整版',
  'demo.ctaSecondary': '⚡ 继续重玩第一幕挑战更高评分',
  'demo.ctaRecorded': '✓ 已记录愿望单意向！正式版发售时你的试玩存档将自动无缝衔接。',

  // Legal & Compliance
  'legal.title': '📜 隐私政策、用户协议与适龄提示',
  'legal.ageTitle': '适龄提示（12+）与《健康游戏忠告》',
  'legal.ageBody': '本游戏适合 12 周岁及以上玩家体验。抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。',
  'legal.privacyTitle': '一、隐私保护声明（纯本地零隐私收集）',
  'legal.privacyBody1': '1. 本游戏不收集任何个人身份信息、手机号、地理位置、通讯录或设备广告标识符。',
  'legal.privacyBody2': '2. 默认纯离线本地运行，本地统计摘要仅存于您的设备中，未显式配置接口时绝不外发网络请求。',
  'legal.privacyBody3': '3. 您可随时在「设置 → 存档与数据」导出存档码、清除本地统计或重置存档；卸载或清理浏览器缓存即可彻底删除。',
  'legal.termsTitle': '二、用户协议与公平游玩声明',
  'legal.termsBody1': '1. 本游戏坚持零数值付费（Zero Pay-to-Win）：全部战斗成长与强度均由构筑与操作决定，外观亦可通过游玩与破晓战令免费解锁。',
  'legal.termsBody2': '2. 如未来版本上线联机、云存档或平台商店内购，将在启用前完成合规披露并严格遵循 Steam / Apple / Google Play 平台规则。',
  'confirm.cancel': '取消',
};

const EN_US: Record<string, string> = {
  // Brand & Title Screen
  'app.title': 'Abyss Covenant: Echoes of Dawn',
  'app.logo': 'Abyss Covenant',
  'app.eyebrow': '2.5D Action Roguelite · Echoes of Dawn',
  'app.subtitle': 'The rift reopens. Reclaim the dawn with elemental boons and steel.',
  'title.stats': '{clears} Clears · Endless Depth {depth}',
  'title.resume': '▶ Resume Run · {label}',
  'title.enterHub': '⚔️ Enter Dawn Camp',
  'title.daily': '📅 Daily Abyss Run',
  'title.dailyDone': '(Cleared Today ✓)',
  'title.audioFlow': '🎵 OST',
  'title.audioSynth': '🎹 Synth',
  'title.settings': '⚙️ Settings',
  'title.exit': 'Quit',
  'title.legal': 'Privacy & Terms',
  'title.demoBadge': 'FREE DEMO',
  'title.kbHint': 'Controls: WASD Move · J/LMB Combo · Space/K Jump · Shift/RMB Dodge · 1-5 Skills · Q/E Potions · Esc Pause',
  'title.mobileHint': '📱 Dual Touch: Left Stick Sprint · Right Pad 4-Hit Combo + Drag Aim / Swipe Up Cancel',

  // Hub Navigation & Key Headers
  'hub.nav.expedition': '⚔️ Expedition',
  'hub.nav.forge': '🔨 Blacksmith',
  'hub.nav.camp': '🏕️ Camp',
  'hub.nav.chronicle': '📖 Chronicle',
  'hub.nav.wardrobe': '👘 Wardrobe',
  'hub.nav.store': '🛍️ Store',
  'hub.nav.battlepass': '🎖️ Dawn Pass',
  'hub.sub.forge': '🔨 Forge Anvil',
  'hub.sub.armory': '🎒 Armory',
  'hub.sub.camp': '🏕️ Camp Upgrades',
  'hub.sub.talents': '✨ Astral Talents',
  'hub.sub.codex': '📖 Abyss Codex',
  'hub.sub.achievements': '🏆 Achievements',
  'hub.sub.covenant': '🔥 Covenants & Weekly',
  'hub.sub.wardrobe': '👘 Wardrobe',
  'hub.sub.battlepass': '🎖️ Dawn Pass',
  'hub.backToExpedition': '← Back to Expedition',
  'hub.backToTitle': '← Title',
  'hub.startRun': '⚔️ Enter the Abyss',
  'hub.demoLocked': 'Full Game Only',
  'hub.demoNotice': 'Free Demo (2 Starter Classes + Full Act 1). Your save carries over 100% to the Full Version.',
  'hub.difficulty': 'Difficulty',
  'hub.classSelect': 'Class',
  'hub.bounties': 'Bounties',
  'hub.mastery': 'Mastery',
  'hub.roster.all': 'All (10)',
  'hub.roster.melee': 'Melee',
  'hub.roster.ranged': 'Ranged',

  // Classes (10 Heroes)
  'class.berserker': 'Crimson Blade',
  'class.blademaster': 'Gale Blademaster',
  'class.elementalist': 'Void Arcanist',
  'class.warden': 'Frost Warden',
  'class.gunner': 'Star Ranger',
  'class.assassin': 'Night Weaver',
  'class.paladin': 'Dawn Templar',
  'class.brawler': 'Iron Fist',
  'class.archer': 'Gale Hunter',
  'class.mecha': 'Mech Gunner',

  // 5 Campaign Acts
  'act.1': 'Shadow Forest',
  'act.2': 'Desert Ruins',
  'act.3': 'Molten Fortress',
  'act.4': 'Sky Citadel',
  'act.5': 'Abyss Throne',

  // Contra-Style Side-Scrolling Assault Mode
  'contra.modeTitle': 'Contra Assault',
  'contra.modeBadge': 'Arcade Run',
  'contra.modeDesc': 'Side-scrolling run-and-gun stages! Shoot flying capsules for S/L/M/F firepower and storm the fortress!',
  'contra.startBtn': '🚀 Start Stage',
  'contra.selectStage': 'Select Stage',
  'contra.stageLabel': 'Stage {stage} · {name}',
  'contra.locked': 'Clear previous stage to unlock',
  'contra.stage.1': 'Jungle Raid',
  'contra.stage.2': 'Desert Base',
  'contra.stage.3': 'Lava Fortress',
  'contra.stage.4': 'Sky Battleship',
  'contra.stage.5': 'Abyss Core Fortress',
  'contra.powerup.spread': '[S] Spread',
  'contra.powerup.laser': '[L] Laser',
  'contra.powerup.machine': '[M] Rapid',
  'contra.powerup.fire': '[F] Fireball',
  'contra.powerup.barrier': '[B] Barrier',
  'contra.hud.lives': 'Lives',
  'contra.hud.score': 'Score',
  'contra.hud.progress': 'Progress',
  'contra.hud.breach': 'Breach Line',
  'contra.hud.weapon': 'Weapon',
  'contra.hud.barrier': 'Barrier',
  'contra.hud.bossAlert': '⚠ FORTRESS BOSS',
  'contra.clear.title': 'Stage Cleared',
  'contra.clear.allClearTitle': 'All 5 Stages Conquered! Core Fortress Destroyed',
  'contra.clear.score': 'Stage Score',
  'contra.clear.bestScore': 'Best Score',
  'contra.clear.nextStage': 'Next Stage',
  'contra.clear.replay': 'Replay Stage',
  'contra.clear.returnHub': 'Return to Hub',

  // Battle Pass Headers
  'bp.title': 'Dawn Pass',
  'bp.season': 'Season 1 · Dawn Expedition',
  'bp.level': 'Pass Tier Lv.{level} / {max}',
  'bp.freeTrack': 'Free Track',
  'bp.premiumTrack': 'Premium Track',
  'bp.claimAll': 'Claim All',
  'bp.claim': 'Claim',
  'bp.claimed': 'Claimed',
  'bp.locked': 'Locked',
  'bp.starlight': 'Starlight Tokens',
  'bp.unlockPremium': 'Unlock Premium Pass',

  // Combat HUD Top Badges & Pause
  'hud.actRoom': 'Act {act} · Floor {layer}',
  'hud.endlessDepth': 'Endless Abyss · Depth {depth}',
  'hud.wave': 'Wave {current}/{total}',
  'hud.enemiesLeft': 'Enemies {count}',
  'hud.combo': '{count} HIT',
  'hud.awakeningReady': 'AWAKEN READY',
  'hud.awakeningCd': 'CD {sec}s',
  'hud.pause': 'Pause',
  'hud.fullscreen': 'Full',
  'hud.demoTag': 'DEMO · ACT 1',
  'pause.title': '⏸ Paused',
  'pause.boonsTitle': 'Active Boons ({count})',
  'pause.noBoons': 'No boons collected yet',
  'pause.resume': 'Resume Combat',
  'pause.settings': '⚙️ Settings',
  'pause.abandon': 'Abandon Run',
  'pause.abandonWarn': 'Abandoning settles as defeat: retain {gold} Gold and {crystals} Crystals; {items} looted items will be lost.',
  'pause.abandonConfirm': 'Confirm Abandon',
  'pause.abandonCancel': 'Keep Fighting',

  // Settings Tabs & Labels
  'settings.title': '⚙️ Settings',
  'settings.close': 'Close',
  'settings.tab.av': '🖥️ Video & Audio',
  'settings.tab.a11y': '✨ Feel & Assist',
  'settings.tab.controls': '🎮 Controls',
  'settings.tab.saves': '💾 Saves & Data',
  'settings.language.label': 'Language / 语言',
  'settings.language.hint': 'Switch UI language instantly. Saved locally and synced with cloud saves.',
  'settings.language.zh': '简体中文',
  'settings.language.en': 'English',
  'settings.quality.label': 'Graphics Quality',
  'settings.quality.auto': 'Auto',
  'settings.quality.high': 'High',
  'settings.quality.low': 'Performance',
  'settings.quality.effectiveHigh': 'High',
  'settings.quality.effectiveLow': 'Performance',
  'settings.quality.currentSuffix': ' (currently {mode})',
  'settings.quality.hintDesktop': 'Auto lowers visual effects if FPS stays low{current}. High or Auto is recommended for Desktop & Steam Deck.',
  'settings.quality.hintMobile': 'Auto lowers visual effects if FPS stays low{current}. Performance mode is recommended for older devices.',
  'settings.display.modeLabel': 'Display Mode (F11 / Alt+Enter)',
  'settings.display.windowed': '🪟 Windowed',
  'settings.display.borderless': '🖥️ Borderless',
  'settings.display.fullscreen': '⛶ Fullscreen',
  'settings.display.simpleLabel': 'Display',
  'settings.display.toggleFsOn': '🖥️ Fullscreen (click for Windowed · F11 / Alt+Enter)',
  'settings.display.toggleFsOff': '🪟 Windowed (click for Fullscreen · F11 / Alt+Enter)',
  'settings.audio.label': 'Audio & Haptics',
  'settings.audio.bgm': 'Music',
  'settings.audio.sfx': 'SFX',
  'settings.audio.modeFlow': '🎵 Recorded OST (Switch to Synth)',
  'settings.audio.modeSynth': '🎹 Synth Track (Switch to OST)',
  'settings.audio.hapticsOn': '📳 Haptics: ON',
  'settings.audio.hapticsOff': '📴 Haptics: OFF',
  'settings.a11y.label': 'Combat Feel & Accessibility',
  'settings.a11y.screenShake': 'Screen Shake',
  'settings.a11y.hitstop': 'Hitstop Intensity',
  'settings.a11y.rumble': 'Controller Rumble',
  'settings.a11y.off': 'Off',
  'settings.a11y.mild': 'Mild 50%',
  'settings.a11y.light': 'Light 50%',
  'settings.a11y.full': 'Full 100%',
  'settings.a11y.hudScale': 'HUD & Text Scale (115%–140% recommended on handhelds)',
  'settings.a11y.glyph': 'Controller Button Glyphs',
  'settings.a11y.glyphAuto': 'Auto',
  'settings.a11y.dmgOn': '🔢 Damage Numbers: ON',
  'settings.a11y.dmgOff': '🔢 Damage Numbers: OFF',
  'settings.a11y.flashOn': '🌙 Reduce Flash: ON',
  'settings.a11y.flashOff': '☀️ Reduce Flash: OFF',
  'settings.a11y.cbOn': '👁️ Colorblind Contrast: ON',
  'settings.a11y.cbOff': '👁️ Colorblind Contrast: OFF',
  'settings.a11y.assistOn': '🛡️ Assist Mode: ON (-30% Dmg)',
  'settings.a11y.assistOff': '🛡️ Assist Mode: OFF',
  'settings.a11y.assistTip': 'Reduces damage taken by 30% and extends dodge i-frames by +0.10s',
  'settings.a11y.perfHudOn': '📈 Performance Overlay (FPS / ms): ON',
  'settings.a11y.perfHudOff': '📈 Performance Overlay (FPS / ms): OFF',
  'settings.a11y.perfHudTip': 'Show live FPS, frame time (ms), quality tier, and active particles in combat',
  'settings.a11y.fallback': 'Using default combat feel settings in this environment.',
  'settings.controls.label': 'Key Bindings (Keyboard / Controller)',
  'settings.controls.reset': 'Reset Defaults',
  'settings.controls.hint': 'Click a binding and press a new key to rebind (conflicts swap automatically; Esc cancels).',
  'settings.controls.listening': 'Press key…',
  'settings.controls.rebindTip': 'Click then press a key to rebind',
  'settings.controls.reservedTip': 'System reserved key',
  'settings.controls.gamepadTip': 'Controller button',
  'settings.controls.fallback': 'Using default key bindings in this environment.',
  'settings.saves.slotsLabel': 'Save Slots (3 Independent Profiles)',
  'settings.saves.openFolder': '📂 Open Saves Folder',
  'settings.saves.openLocalFolder': '📂 Open Local Saves Folder',
  'settings.saves.slotTitle': 'Save Slot {slot}',
  'settings.saves.activeBadge': 'Active',
  'settings.saves.empty': 'Empty Slot',
  'settings.saves.emptyHint': 'No expedition saved yet',
  'settings.saves.corrupted': 'Corrupted (clear to reset)',
  'settings.saves.slotMetaLine1': '{cls} · {clears} Clears',
  'settings.saves.slotMetaLine2': 'Gold {gold} · Crystals {crystals}',
  'settings.saves.inProgress': 'In Run',
  'settings.saves.inUse': 'Active',
  'settings.saves.switch': 'Switch',
  'settings.saves.clear': 'Clear',
  'settings.saves.confirmClear': 'Confirm?',
  'settings.saves.transferLabel': 'Save Transfer & Backup',
  'settings.saves.hintDesktop': 'Saves are stored in your local game data directory. Generate a Save Code to back up or transfer devices.',
  'settings.saves.hintWeb': 'Saves are stored in this browser. Copy a Save Code before clearing browser data or switching devices.',
  'settings.saves.persistWarn': 'Note: This browser may clear storage after extended inactivity. Back up your Save Code regularly.',
  'settings.saves.exportBtn': 'Generate Save Code',
  'settings.saves.copyBtn': 'Copy',
  'settings.saves.copiedBtn': 'Copied ✓',
  'settings.saves.exportPlaceholder': 'Click "Generate Save Code" to export your save here',
  'settings.saves.importPlaceholder': 'Paste a Save Code from another device here',
  'settings.saves.importBtn': 'Import Save Code (Overwrites Current)',
  'settings.saves.inRunLabel': 'Save Management',
  'settings.saves.inRunHint': 'Your run auto-saves between rooms. Return to Title or Dawn Camp to switch save slots or transfer save codes.',
  'settings.saves.legalBtn': '📜 Privacy Policy & Terms',
  'settings.telemetry.title': '📊 Studio Telemetry Summary',
  'settings.telemetry.hint': 'Stored locally only (zero external upload by default) for playtest & funnel insights.',
  'settings.telemetry.sessions': 'Sessions',
  'settings.telemetry.runs': 'Runs',
  'settings.telemetry.clearRate': 'Clear Rate',
  'settings.telemetry.storeViews': 'Store / Pass Views',
  'settings.telemetry.exportBtn': 'Export Telemetry JSON',
  'settings.telemetry.exportedBtn': 'JSON Exported ✓',
  'settings.telemetry.copiedBtn': 'JSON Copied ✓',
  'settings.telemetry.clearBtn': 'Clear Stats',
  'settings.telemetry.confirmClear': 'Confirm?',

  // Demo Conversion Modal
  'demo.eyebrow': 'STEAM NEXT FEST · ACT 1 DEMO COMPLETE',
  'demo.title': '⚔️ Act 1 Conquered! Your Dawn Journey Begins',
  'demo.recapClass': 'Class',
  'demo.recapTime': 'Clear Time',
  'demo.recapCombo': 'Max Combo',
  'demo.recapLoot': 'Run Loot',
  'demo.recapLootVal': '{gold} Gold · {crystals} Crystals · {items} Gear',
  'demo.fullHeader': '🌟 Everything Waiting in the Full Version',
  'demo.feat.classes': 'All 10 Playable Classes (Full Melee & Ranged Roster)',
  'demo.feat.acts': '5 Full Campaign Acts + Endless Abyss Climbing',
  'demo.feat.contra': 'Contra Assault Side-Scrolling Mode (5 Fortress Stages + S/L/M/F Drops)',
  'demo.feat.boons': '40 Elemental Boons & 8 Cross-Element Duo Synergies',
  'demo.feat.pass': '20-Tier Dawn Pass + Cosmetic Trail Workshop',
  'demo.feat.steam': 'Steam Achievements + 3-Slot Cloud Save Sync',
  'demo.saveCarryBadge': '🛡️ Your Demo Save Carries Over 100% to the Full Version',
  'demo.saveCarrySub': 'All Gold, Gear, Astral Talents, Dawn Pass tiers, and Achievements carry over seamlessly!',
  'demo.ctaPrimary': '⭐ Wishlist / Get Full Version on Steam',
  'demo.ctaSecondary': '⚡ Replay Act 1 for a Higher Rank',
  'demo.ctaRecorded': '✓ Wishlist intent recorded! Your demo save will carry over seamlessly at launch.',

  // Legal & Compliance
  'legal.title': '📜 Privacy Policy, Terms & Age Advisory',
  'legal.ageTitle': 'Age Advisory (12+) & Healthy Gaming Notice',
  'legal.ageBody': 'Suitable for players aged 12+. Play responsibly, protect your privacy, avoid pirated software, and keep a healthy balance between gaming and rest.',
  'legal.privacyTitle': '1. Privacy Statement (Local-First · Zero PII)',
  'legal.privacyBody1': '1. This game collects zero personally identifiable information, phone numbers, location data, contacts, or advertising IDs.',
  'legal.privacyBody2': '2. Runs offline by default; gameplay telemetry stays strictly on your device with zero outbound requests unless an endpoint is explicitly configured.',
  'legal.privacyBody3': '3. You can export Save Codes, clear telemetry, or wipe saves anytime under Settings → Saves & Data.',
  'legal.termsTitle': '2. Terms of Use & Fair-Play Pledge',
  'legal.termsBody1': '1. Strictly Zero Pay-to-Win: combat power is earned purely through builds and skill; cosmetics are also earnable through gameplay and the Dawn Pass.',
  'legal.termsBody2': '2. Any future online, cloud, or store-billing features will follow full platform compliance (Steam / Apple App Store / Google Play).',
  'confirm.cancel': 'Cancel',
};

export const I18N_DICTIONARIES: Readonly<Record<Locale, Readonly<Record<string, string>>>> = {
  'zh-CN': ZH_CN,
  'en-US': EN_US,
};

let currentLocale: Locale = DEFAULT_LOCALE;
let initialized = false;
let customStorage: StorageLike | null | undefined = undefined;
const localeListeners = new Set<(locale: Locale) => void>();

export function isValidLocale(v: unknown): v is Locale {
  return v === 'zh-CN' || v === 'en-US';
}

function resolveStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (customStorage !== undefined) return customStorage;
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis.localStorage ?? null)
      : null;
  } catch {
    return null;
  }
}

function localeFromQuery(): Locale | null {
  try {
    if (typeof window === 'undefined' || !window.location?.search) return null;
    const raw = new URLSearchParams(window.location.search).get('lang')?.trim().toLowerCase();
    if (!raw) return null;
    if (raw === 'en' || raw === 'en-us' || raw === 'en_us') return 'en-US';
    if (raw === 'zh' || raw === 'zh-cn' || raw === 'zh_cn') return 'zh-CN';
    return null;
  } catch {
    return null;
  }
}

function syncDocumentLocale(locale: Locale): void {
  try {
    if (typeof document === 'undefined' || !document.documentElement) return;
    document.documentElement.lang = locale;
    document.documentElement.dataset.locale = locale;
  } catch {
    /* headless / non-DOM */
  }
}

/** Overrides the storage backend used for locale persistence (MirroredStorage / MemoryStorage in tests). */
export function setI18nStorage(storage: StorageLike | null): void {
  customStorage = storage;
  initialized = false;
}

/** Loads persisted locale (or `?lang=` override) without falling back to browser OS locale unexpectedly. */
export function initLocale(storage?: StorageLike | null): Locale {
  if (storage !== undefined) customStorage = storage;
  const store = resolveStorage(storage);
  let resolved: Locale = DEFAULT_LOCALE;
  try {
    const stored = store?.getItem(LOCALE_STORAGE_KEY);
    if (isValidLocale(stored)) {
      resolved = stored;
    } else {
      const q = localeFromQuery();
      if (q) resolved = q;
    }
  } catch {
    resolved = DEFAULT_LOCALE;
  }
  currentLocale = resolved;
  initialized = true;
  syncDocumentLocale(currentLocale);
  return currentLocale;
}

export function getLocale(): Locale {
  if (!initialized) initLocale();
  return currentLocale;
}

export function setLocale(locale: Locale, storage?: StorageLike | null): Locale {
  if (!isValidLocale(locale)) return getLocale();
  const prev = getLocale();
  currentLocale = locale;
  initialized = true;
  const store = resolveStorage(storage);
  try {
    store?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore storage quota errors */
  }
  syncDocumentLocale(locale);
  if (prev !== locale) {
    for (const fn of localeListeners) {
      try {
        fn(locale);
      } catch {
        /* isolate subscriber errors */
      }
    }
  }
  return currentLocale;
}

export function onLocaleChange(fn: (locale: Locale) => void): () => void {
  localeListeners.add(fn);
  return () => {
    localeListeners.delete(fn);
  };
}

export function t(key: string, params?: TranslationParams, locale?: Locale): string {
  const active = locale && isValidLocale(locale) ? locale : getLocale();
  const dict = I18N_DICTIONARIES[active];
  const template = dict[key] ?? ZH_CN[key] ?? key;
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) => {
    const val = params[name];
    return val === undefined || val === null ? match : String(val);
  });
}

export function getI18nDictionary(locale?: Locale): Readonly<Record<string, string>> {
  const active = locale && isValidLocale(locale) ? locale : getLocale();
  return I18N_DICTIONARIES[active];
}

export function getI18nKeys(): string[] {
  return Object.keys(ZH_CN);
}
