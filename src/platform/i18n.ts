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
  'hub.assaultUnlocked': '已解锁 {unlocked}/{total} · S/L/M/F/B',
  'hub.masteryBadge': '🎖️ 精通 Lv.{level} · {title}',
  'hub.masteryMax': '已达巅峰',
  'hub.masteryXp': '{cur}/{next} 经验',
  'hub.stat.power': '爆发',
  'hub.stat.speed': '机动',
  'hub.stat.range': '范围',
  'hub.stat.surv': '生存',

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

  // Iron Assault (99-Stage Side-Scrolling Blitz)
  'contra.modeTitle': '铁壁突袭',
  'contra.modeBadge': '99 关突袭',
  'contra.modeDesc': '99 关横版推进射击，高低钢架与陷阱突围，击毁空投胶囊切换 S/L/M/F 火力，正面攻破五大机械要塞！',
  'contra.startBtn': '🚀 开始突袭',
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
  'contra.clear.allClearTitle': '全 99 关制霸！终焉轨道炮舰已摧毁',
  'contra.clear.score': '本关得分',
  'contra.clear.bestScore': '历史最高',
  'contra.clear.nextStage': '下一关',
  'contra.clear.replay': '重玩本关',
  'contra.clear.returnHub': '返回营地',

  // Iron Assault v3.0.0 Expanded Keys (10 Sectors, Sub-Modes, Mechanics, 5 Mech Bosses)
  'assault.modeTitle': '铁壁突袭',
  'assault.modeSubtitle': '99 关横版推进 · 10 大战区 · 5 大机械要塞首领',
  'assault.sectorLabel': '第 {sector} 战区 · {name}',
  'assault.sector.1': '幽影林海',
  'assault.sector.2': '荒漠哨线',
  'assault.sector.3': '熔铁外堡',
  'assault.sector.4': '苍穹防线',
  'assault.sector.5': '深渊前哨',
  'assault.sector.6': '裂隙矿脉',
  'assault.sector.7': '极寒轨道',
  'assault.sector.8': '炽核炉心',
  'assault.sector.9': '终焉要塞',
  'assault.sector.10': '破晓决战',
  'assault.submode.standard': '标准突击 3命',
  'assault.submode.hardcore_1life': '极限一命 1.5×',
  'assault.submode.arcade_5stage': '5关街机连打',
  'assault.hud.reserveWeapon': '备用枪 [R]',
  'assault.hud.novaBomb': '清屏轰炸 [B]',
  'assault.hud.crouch': '蹲伏',
  'assault.hud.aim8': '8向瞄准',
  'assault.hud.rescue': '营救补给',
  'assault.hud.armorCore': '装甲核心',
  'assault.hud.armorBroken': '核心暴露 (+30%伤)',
  'assault.hud.stageOf': '第 {stage}/99 关',
  'assault.boss.boss_iron_fortress': '熔铁堡垒核心',
  'assault.boss.boss_wall_gate': '双炮装甲城墙门',
  'assault.boss.boss_sky_gunship': '武装空艇 · 绯红鹰隼',
  'assault.boss.boss_magma_scorpion': '熔岩机械巨蝎',
  'assault.boss.boss_orbital_dreadnought': '苍穹轨道炮舰 · 终焉核心',

  // 5-Act Independent Bosses
  'boss.boss_tau': '铁角督军 · 莫格罗斯',
  'boss.boss_astral_phantom': '星陨秘影 · 裂隙领主',
  'boss.boss_iron_fortress': '熔铁堡垒核心',
  'boss.boss_frost_archon': '苍穹执政官 · 霜星圣影',
  'boss.boss_abyss_lord': '深渊魔君 · 终焉',

  // 12 Cursed & Epic Relics
  'relics.title': '深渊圣遗物',
  'relics.subtitle': '高风险高回报契约圣物，构筑极限流派',
  'relics.draftTitle': '选择 1 枚契约圣遗物',
  'relics.benefitLabel': '增益',
  'relics.curseLabel': '代价',
  'relics.skip': '放弃圣遗物',
  'relics.activeCount': '已携圣遗物 ({count})',

  // 7 Epic Equipment Sets
  'set.mazhan': '战魂不灭',
  'set.youhun': '夜魇幽影',
  'set.tianyu': '天穹灾厄',
  'set.xinghe': '星火枪骑',
  'set.shenghui': '圣辉壁垒',
  'set.yingsha': '影煞绝命',
  'set.ronghe': '熔核破军',

  // Equipment Affix Reforge
  'forge.reforge.title': '词条重铸',
  'forge.reforge.btn': '重铸词条',
  'forge.reforge.cores': '重铸核心',
  'forge.reforge.coreBonus': '消耗重铸核心必出更高词条下限 (+10%)',
  'forge.reforge.success': '词条重铸完成！',
  'forge.reforge.noAffix': '凡铁装备无附加词条，无法重铸',

  // 10-Hero Trial Tower (50 Floors)
  'trials.title': '英雄试炼塔',
  'trials.subtitle': '10 大职业专属 5 层试炼（共 50 层），赢取重铸核心与宗师勋章',
  'trials.floor': '第 {floor}/5 层',
  'trials.startBtn': '⚔️ 挑战第 {floor} 层',
  'trials.cleared': '已首通',
  'trials.locked': '通关上一层解锁',
  'trials.mastered': '🏆 职业试炼宗师',

  // Endless Depth Mutators
  'endless.mutator.title': '无尽词缀',
  'endless.mutator.active': '当前层词缀',
  'endless.mutator.milestone': '⚡ 每 5 层双首领狂暴里程碑（掉落重铸核心）',
  'endless.mutator.rewardBonus': '词缀战利品加成 +{pct}%',

  // Challenge Master Difficulty & Medals
  'challenge.diff.standard': '标准难度',
  'challenge.diff.master': '大师难度 (1.6×结晶)',
  'medal.platinum': '白金奖牌',
  'medal.gold': '金牌',
  'medal.silver': '银牌',
  'medal.bronze': '铜牌',

  // 2P Co-op
  'coop.title': '双人合作',
  'coop.toggleOn': '双人合作：开',
  'coop.toggleOff': '双人合作：关',
  'coop.mode.ai_buddy': '智能搭档 AI',
  'coop.mode.local_2p': '同屏双打 2P',
  'coop.partnerClass': '搭档职业',
  'coop.roomCode': '联机房间码',
  'coop.createRoom': '创建房间',
  'coop.joinRoom': '加入房间',
  'coop.leaveRoom': '离开房间',
  'coop.status.idle': '未联机',
  'coop.status.hosting': '房主等待中',
  'coop.status.joined': '已加入房间',
  'coop.status.offline_local': '本地合作就绪',
  'coop.p2Controls': '2P 键位：方向键移动 · 小键盘 1/2/3 攻击/跳跃/闪避',
  'coop.reviving': '搭档救援复活中 ({sec}s)',

  // Online Leaderboards & Cloud Sync
  'online.title': '全服排行榜与云端同步',
  'online.tab.daily': '每日挑战',
  'online.tab.weekly': '每周竞速',
  'online.tab.iron_assault': '铁壁突袭',
  'online.tab.boss_rush': '首领连战',
  'online.tab.time_trial': '深渊竞速',
  'online.tab.endless': '无尽深渊',
  'online.rank': '排名',
  'online.player': '冒险者',
  'online.hero': '职业',
  'online.score': '成绩',
  'online.mode.live': '在线榜单',
  'online.mode.seasonLocal': '赛季混合榜',
  'online.cloudSync': '☁️ 云端存档同步',
  'online.cloudExport': '生成云同步码',
  'online.cloudImport': '恢复云同步码',
  'online.cloudSynced': '云端同步完成 ✓',
  'online.cloudLocalSaved': '已生成本地云快照 ✓',
  'online.profileName': '榜单昵称',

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
  'hud.bossPhase': 'P{phase} 狂暴',
  'hud.bossBars': '×{bars} 条 ({hp}/{maxHp})',
  'hud.bossToughness': '韧性 {cur}/{max}',
  'hud.bossBroken': '⚡ 破防虚弱 伤害+50%! ({sec}s)',
  'hud.bossIntro': '强敌降临',
  'hud.dodgeReady': '⚡ 闪避就绪',
  'hud.dodgeCd': '闪避 {sec}s',
  'hud.pdodge': '✦ 极限反击 +45%',
  'hud.roomBossRush': '首领连战',
  'hud.roomBossRushProgress': '首领连战 {cur}/{total}',
  'hud.roomTimeTrial': '深渊竞速',
  'hud.roomTraining': '演武场',
  'hud.roomTrialTower': '试炼塔 · 第 {floor} 层',
  'hud.cutinEyebrow': '深渊觉醒奥义',
  'hud.cutinFallback': '觉醒奥义',
  'hud.cutinDismiss': '收起奥义播报',
  'hud.kbHint': 'WASD移动 · J/左键普攻 · Space/K跳 · Shift/右键闪避 · 1-5技能',
  'hud.tutorialStep': '新手引导 {step}/{total}',
  'hud.tutorialToggle': '🧭 引导',
  'hud.tutorialSkip': '跳过',
  'pause.title': '⏸ 已暂停',
  'pause.boonsTitle': '本局祝福一览（{count}）',
  'pause.noBoons': '本局尚未获得祝福',
  'pause.stats': '当前角色属性',
  'pause.statHp': '生命',
  'pause.statAtk': '攻击',
  'pause.statCrit': '暴击',
  'pause.statSpd': '移速',
  'pause.statDr': '减伤',
  'pause.duosTitle': '双元素联动（{count}）',
  'pause.relics': '契约圣遗物（{count}）',
  'pause.noRelics': '尚未携带圣遗物',
  'pause.sets': '激活套装效果',
  'pause.gear': '当前穿戴装备',
  'pause.noGear': '未穿戴装备',
  'pause.mutators': '契约热度与无尽词缀',
  'pause.covenantHeat': '契约热度 +{heat}',
  'pause.controlsKb': '🎮 WASD移动 · J/左键普攻 · Space跳 · Shift闪避 · 1~5技能 · Q/E药水',
  'pause.controlsTouch': '📱 左摇杆疾跑 · 右键位4连击/跳跃/闪避 · 技能滑指瞄准/上划取消',
  'pause.exitTraining': '🏕️ 离开演武场',
  'pause.resume': '继续战斗',
  'pause.settings': '⚙️ 设置',
  'pause.abandon': '放弃本局',
  'pause.abandonWarn': '放弃后按失败结算：保留 {gold} 金币、{crystals} 结晶，本局拾取的 {items} 件装备会丢失。',
  'pause.abandonConfirm': '确认放弃',
  'pause.abandonCancel': '再想想',

  // Training Arena
  'training.btn': '🥋 演武场',
  'training.title': '破晓演武场',
  'training.dps': '秒伤 DPS',
  'training.lastHit': '单发',
  'training.peakHit': '峰值',
  'training.maxCombo': '最高连击',
  'training.totalDmg': '累计',
  'training.fillUlt': '⚡ 满觉醒',
  'training.resetCd': '🔄 清冷却',
  'training.moveDummyOn': '🏃 移动木桩：开',
  'training.moveDummyOff': '🎯 移动木桩：关',
  'training.resetStats': '📊 重置统计',
  'training.exit': '🏕️ 返回营地',

  // Hub Career Records
  'career.title': '📊 冒险生涯总览',
  'career.runs': '出征次数',
  'career.clears': '通关次数',
  'career.winRate': '通关胜率',
  'career.fastestClear': '最快通关',
  'career.maxCombo': '最高连击',
  'career.bossesSlain': '击破首领',
  'career.assaultPeak': '铁壁突袭进度',
  'career.trialClears': '英雄试炼层数',
  'career.none': '—',

  // Touch Controls
  'touch.joystick': '虚拟摇杆',
  'touch.fullscreen': '⛶ 横屏全屏',
  'touch.cancelCast': '取消施法',
  'touch.aimLeft': '朝左施放',
  'touch.aimRight': '朝右施放',
  'touch.awakening': '觉醒',
  'touch.swap': '换枪',
  'touch.dash': '闪避',
  'touch.jump': '跳跃',
  'touch.attack': '普攻',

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
  'settings.a11y.ultBanner': '奥义播报样式（手机端永不遮挡主战场）',
  'settings.a11y.ultAuto': '自动（手机精简）',
  'settings.a11y.ultCompact': '顶部精简条',
  'settings.a11y.ultOff': '关闭播报',
  'settings.a11y.minimalPromptsOn': '战斗提示精简：开启',
  'settings.a11y.minimalPromptsOff': '战斗提示精简：关闭',
  'settings.a11y.minimalPromptsTip': '默认折叠战斗引导与低优先级战术提示，保持主战场最清透',
  'settings.a11y.touchLabel': '触控按键自定义（移动端）',
  'settings.a11y.touchScale': '触控按键尺寸（始终保持 ≥44px 易点区）',
  'settings.a11y.touchScaleCompact': '紧凑 90%',
  'settings.a11y.touchScaleStandard': '标准 100%',
  'settings.a11y.touchScaleLarge': '大号 112%',
  'settings.a11y.touchOpacity': '触控轮盘透明度',
  'settings.a11y.touchOpacity55': '轻透 55%',
  'settings.a11y.touchOpacity75': '适中 75%',
  'settings.a11y.touchOpacity100': '清晰 100%',
  'settings.a11y.leftHandedOn': '✋ 左手镜像布局：开启',
  'settings.a11y.leftHandedOff': '✋ 左手镜像布局：关闭',
  'settings.a11y.leftHandedTip': '将移动摇杆换到右侧、技能轮盘换到左侧（适配左手习惯）',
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
  'demo.feat.classes': '10 大职业全解锁 + 50 层英雄试炼塔与双人合作',
  'demo.feat.acts': '5 大篇章独立首领战役 + 无尽词缀爬塔',
  'demo.feat.assault': '铁壁突袭 · 99关横版推进（10大战区 + 5大机械首领 + 双武器切换）',
  'demo.feat.boons': '40 枚元素祝福 + 12 枚契约圣遗物 + 7 套史诗套装重铸',
  'demo.feat.pass': '20 级破晓战令赛季轨道 + 外观拖尾工坊',
  'demo.feat.steam': '全服排行榜 + Steam 成就系统 + 3 槽位云存档同步',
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
  'hub.assaultUnlocked': 'Unlocked {unlocked}/{total} · S/L/M/F/B',
  'hub.masteryBadge': '🎖️ Mastery Lv.{level} · {title}',
  'hub.masteryMax': 'MAX',
  'hub.masteryXp': '{cur}/{next} XP',
  'hub.stat.power': 'Burst',
  'hub.stat.speed': 'Speed',
  'hub.stat.range': 'Range',
  'hub.stat.surv': 'Surv',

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

  // Iron Assault (99-Stage Side-Scrolling Blitz)
  'contra.modeTitle': 'Iron Assault',
  'contra.modeBadge': '99-Stage Blitz',
  'contra.modeDesc': '99-stage side-scrolling blitz! Vault steel catwalks, shoot weapon pods for S/L/M/F firepower, and crush 5 mechanical bosses!',
  'contra.startBtn': '🚀 Start Assault',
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
  'contra.clear.allClearTitle': 'All 99 Stages Conquered! Orbital Dreadnought Destroyed',
  'contra.clear.score': 'Stage Score',
  'contra.clear.bestScore': 'Best Score',
  'contra.clear.nextStage': 'Next Stage',
  'contra.clear.replay': 'Replay Stage',
  'contra.clear.returnHub': 'Return to Hub',

  // Iron Assault v3.0.0 Expanded Keys (10 Sectors, Sub-Modes, Mechanics, 5 Mech Bosses)
  'assault.modeTitle': 'Iron Assault',
  'assault.modeSubtitle': '99-Stage Side-Scrolling Blitz · 10 Sectors · 5 Mechanical Bosses',
  'assault.sectorLabel': 'Sector {sector} · {name}',
  'assault.sector.1': 'Shadow Timberline',
  'assault.sector.2': 'Desert Outpost',
  'assault.sector.3': 'Molten Outer Fort',
  'assault.sector.4': 'Skyline Bastion',
  'assault.sector.5': 'Abyss Vanguard',
  'assault.sector.6': 'Rift Quarry',
  'assault.sector.7': 'Cryo Orbital',
  'assault.sector.8': 'Magma Reactor',
  'assault.sector.9': 'Terminus Citadel',
  'assault.sector.10': 'Dawn Reckoning',
  'assault.submode.standard': 'Standard Blitz (3 Lives)',
  'assault.submode.hardcore_1life': '1-Life Hardcore (1.5×)',
  'assault.submode.arcade_5stage': '5-Stage Arcade',
  'assault.hud.reserveWeapon': 'Reserve [R]',
  'assault.hud.novaBomb': 'Nova Bomb [B]',
  'assault.hud.crouch': 'Crouch',
  'assault.hud.aim8': '8-Way Aim',
  'assault.hud.rescue': 'Rescue Pod',
  'assault.hud.armorCore': 'Armor Core',
  'assault.hud.armorBroken': 'CORE EXPOSED (+30% DMG)',
  'assault.hud.stageOf': 'Stage {stage}/99',
  'assault.boss.boss_iron_fortress': 'Iron Fortress Core',
  'assault.boss.boss_wall_gate': 'Twin-Cannon Armored Gate',
  'assault.boss.boss_sky_gunship': 'Crimson Falcon Gunship',
  'assault.boss.boss_magma_scorpion': 'Magma Mech Scorpion',
  'assault.boss.boss_orbital_dreadnought': 'Orbital Dreadnought Core',

  // 5-Act Independent Bosses
  'boss.boss_tau': 'Ironhorn Warlord Mogros',
  'boss.boss_astral_phantom': 'Astral Phantom, Rift Lord',
  'boss.boss_iron_fortress': 'Iron Fortress Core',
  'boss.boss_frost_archon': 'Frost Archon of the Citadel',
  'boss.boss_abyss_lord': 'Abyss Lord Finale',

  // 12 Cursed & Epic Relics
  'relics.title': 'Abyssal Relics',
  'relics.subtitle': 'High-risk, high-reward relics that transform your build',
  'relics.draftTitle': 'Choose 1 Cursed Relic',
  'relics.benefitLabel': 'Boon',
  'relics.curseLabel': 'Curse',
  'relics.skip': 'Skip Relic',
  'relics.activeCount': 'Relics ({count})',

  // 7 Epic Equipment Sets
  'set.mazhan': 'Undying Warlord',
  'set.youhun': 'Nightmare Wraith',
  'set.tianyu': 'Skyfall Tempest',
  'set.xinghe': 'Starfire Lancer',
  'set.shenghui': 'Dawn Bastion',
  'set.yingsha': 'Shadow Reaver',
  'set.ronghe': 'Magma Breaker',

  // Equipment Affix Reforge
  'forge.reforge.title': 'Affix Reforge',
  'forge.reforge.btn': 'Reforge Affixes',
  'forge.reforge.cores': 'Reforge Cores',
  'forge.reforge.coreBonus': 'Using a Reforge Core guarantees +10% minimum affix floor',
  'forge.reforge.success': 'Affixes reforged!',
  'forge.reforge.noAffix': 'Common gear has no affixes to reforge',

  // 10-Hero Trial Tower (50 Floors)
  'trials.title': 'Hero Trial Tower',
  'trials.subtitle': '5 bespoke trial floors per hero (50 total) for Reforge Cores & Mastery',
  'trials.floor': 'Floor {floor}/5',
  'trials.startBtn': '⚔️ Challenge Floor {floor}',
  'trials.cleared': 'Cleared',
  'trials.locked': 'Clear previous floor',
  'trials.mastered': '🏆 Trial Master',

  // Endless Depth Mutators
  'endless.mutator.title': 'Endless Mutators',
  'endless.mutator.active': 'Active Floor Mutators',
  'endless.mutator.milestone': '⚡ Every 5th Floor: Twin-Boss Milestone (Drops Reforge Cores)',
  'endless.mutator.rewardBonus': 'Mutator Loot Bonus +{pct}%',

  // Challenge Master Difficulty & Medals
  'challenge.diff.standard': 'Standard',
  'challenge.diff.master': 'Master (1.6× Crystals)',
  'medal.platinum': 'Platinum Medal',
  'medal.gold': 'Gold Medal',
  'medal.silver': 'Silver Medal',
  'medal.bronze': 'Bronze Medal',

  // 2P Co-op
  'coop.title': '2P Co-op',
  'coop.toggleOn': '2P Co-op: ON',
  'coop.toggleOff': '2P Co-op: OFF',
  'coop.mode.ai_buddy': 'AI Buddy',
  'coop.mode.local_2p': 'Local 2P Co-op',
  'coop.partnerClass': 'Partner Hero',
  'coop.roomCode': 'Room Code',
  'coop.createRoom': 'Create Room',
  'coop.joinRoom': 'Join Room',
  'coop.leaveRoom': 'Leave Room',
  'coop.status.idle': 'Not Connected',
  'coop.status.hosting': 'Hosting Room',
  'coop.status.joined': 'Joined Room',
  'coop.status.offline_local': 'Local Co-op Ready',
  'coop.p2Controls': 'P2 Keys: Arrow Keys Move · Numpad 1/2/3 Attack/Jump/Dodge',
  'coop.reviving': 'Partner Reviving ({sec}s)',

  // Online Leaderboards & Cloud Sync
  'online.title': 'Global Leaderboards & Cloud Sync',
  'online.tab.daily': 'Daily Run',
  'online.tab.weekly': 'Weekly Race',
  'online.tab.iron_assault': 'Iron Assault',
  'online.tab.boss_rush': 'Boss Rush',
  'online.tab.time_trial': 'Time Trial',
  'online.tab.endless': 'Endless Abyss',
  'online.rank': 'Rank',
  'online.player': 'Player',
  'online.hero': 'Hero',
  'online.score': 'Score',
  'online.mode.live': 'Live Online',
  'online.mode.seasonLocal': 'Seasonal Hybrid',
  'online.cloudSync': '☁️ Cloud Save Sync',
  'online.cloudExport': 'Export Cloud Snapshot',
  'online.cloudImport': 'Restore Cloud Snapshot',
  'online.cloudSynced': 'Cloud Synced ✓',
  'online.cloudLocalSaved': 'Local Cloud Snapshot Saved ✓',
  'online.profileName': 'Leaderboard Name',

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
  'hud.bossPhase': 'P{phase} ENRAGE',
  'hud.bossBars': '×{bars} ({hp}/{maxHp})',
  'hud.bossToughness': 'Toughness {cur}/{max}',
  'hud.bossBroken': '⚡ BROKEN +50% DMG! ({sec}s)',
  'hud.bossIntro': 'BOSS ENCOUNTER',
  'hud.dodgeReady': '⚡ Dodge Ready',
  'hud.dodgeCd': 'Dodge {sec}s',
  'hud.pdodge': '✦ Counter +45%',
  'hud.roomBossRush': 'Boss Rush',
  'hud.roomBossRushProgress': 'Boss Rush {cur}/{total}',
  'hud.roomTimeTrial': 'Time Trial',
  'hud.roomTraining': 'Training Arena',
  'hud.roomTrialTower': 'Trial Floor {floor}',
  'hud.cutinEyebrow': 'ABYSS AWAKENING',
  'hud.cutinFallback': 'Awakening',
  'hud.cutinDismiss': 'Dismiss awakening banner',
  'hud.kbHint': 'WASD Move · J/LMB Attack · Space/K Jump · Shift/RMB Dodge · 1-5 Skills',
  'hud.tutorialStep': 'Guide {step}/{total}',
  'hud.tutorialToggle': '🧭 Guide',
  'hud.tutorialSkip': 'Skip',
  'pause.title': '⏸ Paused',
  'pause.boonsTitle': 'Active Boons ({count})',
  'pause.noBoons': 'No boons collected yet',
  'pause.stats': 'Hero Stats',
  'pause.statHp': 'HP',
  'pause.statAtk': 'ATK',
  'pause.statCrit': 'CRIT',
  'pause.statSpd': 'SPD',
  'pause.statDr': 'DR',
  'pause.duosTitle': 'Duo Synergies ({count})',
  'pause.relics': 'Cursed Relics ({count})',
  'pause.noRelics': 'No relics equipped',
  'pause.sets': 'Active Set Bonuses',
  'pause.gear': 'Equipped Gear',
  'pause.noGear': 'No gear equipped',
  'pause.mutators': 'Covenants & Mutators',
  'pause.covenantHeat': 'Covenant Heat +{heat}',
  'pause.controlsKb': '🎮 WASD Move · J/LMB Attack · Space Jump · Shift Dodge · 1-5 Skills · Q/E Potions',
  'pause.controlsTouch': '📱 Left Stick Sprint · Right Pad Combo/Jump/Dodge · Drag Skill to Aim / Swipe Up Cancel',
  'pause.exitTraining': '🏕️ Exit Training',
  'pause.resume': 'Resume Combat',
  'pause.settings': '⚙️ Settings',
  'pause.abandon': 'Abandon Run',
  'pause.abandonWarn': 'Abandoning settles as defeat: retain {gold} Gold and {crystals} Crystals; {items} looted items will be lost.',
  'pause.abandonConfirm': 'Confirm Abandon',
  'pause.abandonCancel': 'Keep Fighting',

  // Training Arena
  'training.btn': '🥋 Training',
  'training.title': 'Dawn Training Arena',
  'training.dps': 'DPS',
  'training.lastHit': 'Last',
  'training.peakHit': 'Peak',
  'training.maxCombo': 'Max Combo',
  'training.totalDmg': 'Total',
  'training.fillUlt': '⚡ Fill Ult',
  'training.resetCd': '🔄 Reset CD',
  'training.moveDummyOn': '🏃 Moving: ON',
  'training.moveDummyOff': '🎯 Moving: OFF',
  'training.resetStats': '📊 Reset',
  'training.exit': '🏕️ Hub',

  // Hub Career Records
  'career.title': '📊 Career Records',
  'career.runs': 'Runs',
  'career.clears': 'Clears',
  'career.winRate': 'Win Rate',
  'career.fastestClear': 'Fastest Clear',
  'career.maxCombo': 'Max Combo',
  'career.bossesSlain': 'Bosses Slain',
  'career.assaultPeak': 'Iron Assault',
  'career.trialClears': 'Trial Tower',
  'career.none': '—',

  // Touch Controls
  'touch.joystick': 'Virtual Joystick',
  'touch.fullscreen': '⛶ Fullscreen',
  'touch.cancelCast': 'Cancel',
  'touch.aimLeft': 'Aim Left',
  'touch.aimRight': 'Aim Right',
  'touch.awakening': 'Ult',
  'touch.swap': 'Swap',
  'touch.dash': 'Dash',
  'touch.jump': 'Jump',
  'touch.attack': 'Atk',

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
  'settings.a11y.ultBanner': 'Awakening Cut-In Banner (Never blocks playfield on mobile)',
  'settings.a11y.ultAuto': 'Auto (Slim Mobile)',
  'settings.a11y.ultCompact': 'Top Ribbon',
  'settings.a11y.ultOff': 'Off',
  'settings.a11y.minimalPromptsOn': 'Minimal Prompts: ON',
  'settings.a11y.minimalPromptsOff': 'Minimal Prompts: OFF',
  'settings.a11y.minimalPromptsTip': 'Start tutorial/coach collapsed and hide low-priority tips',
  'settings.a11y.touchLabel': 'Touch Controls Customizer (Mobile)',
  'settings.a11y.touchScale': 'Touch Button Size (Always >=44px hit target)',
  'settings.a11y.touchScaleCompact': 'Compact 90%',
  'settings.a11y.touchScaleStandard': 'Standard 100%',
  'settings.a11y.touchScaleLarge': 'Large 112%',
  'settings.a11y.touchOpacity': 'Touch Controls Opacity',
  'settings.a11y.touchOpacity55': 'Light 55%',
  'settings.a11y.touchOpacity75': 'Medium 75%',
  'settings.a11y.touchOpacity100': 'Solid 100%',
  'settings.a11y.leftHandedOn': '✋ Left-Handed Mirror: ON',
  'settings.a11y.leftHandedOff': '✋ Left-Handed Mirror: OFF',
  'settings.a11y.leftHandedTip': 'Swap joystick to right and skill cluster to left',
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
  'demo.feat.classes': 'All 10 Playable Classes + 50-Floor Hero Trial Tower & 2P Co-op',
  'demo.feat.acts': '5 Full Campaign Acts with Unique Bosses + Endless Mutators',
  'demo.feat.assault': 'Iron Assault · 99-Stage Blitz (10 Sectors + 5 Mech Bosses + Weapon Swap)',
  'demo.feat.boons': '40 Elemental Boons + 12 Cursed Relics + 7 Epic Sets & Reforge',
  'demo.feat.pass': '20-Tier Dawn Pass + Cosmetic Trail Workshop',
  'demo.feat.steam': 'Global Leaderboards + Steam Achievements + 3-Slot Cloud Saves',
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
