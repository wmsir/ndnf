import type { ClassId, SaveData } from '../types.ts';
import { CLASSES } from '../data/classes.ts';
import { AURAS, PRODUCTS, SKINS, TITLES, formatPrice, type EntitlementId } from '../monetization/catalog.ts';
import {
  isAuraUnlocked,
  isSkinUnlocked,
  isTitleUnlocked,
  ownsProduct,
  resolveActiveCosmetics,
} from '../monetization/entitlements.ts';
import { assets } from '../render/assets.ts';
import { composeClassSkin, getTintedSprite } from '../render/skins.ts';
import { ICON_CRYSTAL, ICON_GOLD } from './icons.ts';
import { ICON_SHARD } from './abyss-ui.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface CosmeticUnlockRule {
  entitlement: EntitlementId;
  shardCost: number;
  milestoneLabel: string;
  checkMilestone: (save: SaveData) => boolean;
}

/** Single-player progression unlock rules (desktop/Steam buyout mode: zero IAP, zero ads). */
export const COSMETIC_UNLOCK_RULES: Record<EntitlementId, CosmeticUnlockRule> = {
  perk_ad_free: {
    entitlement: 'perk_ad_free',
    shardCost: 0,
    milestoneLabel: '买断版默认解锁',
    checkMilestone: () => true,
  },
  skin_frost: {
    entitlement: 'skin_frost',
    shardCost: 6,
    milestoneLabel: '通关 1 次或 6 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 1,
  },
  skin_venom: {
    entitlement: 'skin_venom',
    shardCost: 6,
    milestoneLabel: '击杀 10 精英或 6 残片',
    checkMilestone: (s) => s.stats.elitesKilled >= 10,
  },
  skin_dawn: {
    entitlement: 'skin_dawn',
    shardCost: 10,
    milestoneLabel: '通关 2 次 / 热度🔥2 或 10 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 2 || s.covenant.bestHeatCleared >= 2,
  },
  aura_frost: {
    entitlement: 'aura_frost',
    shardCost: 6,
    milestoneLabel: '击败 3 首领或 6 残片',
    checkMilestone: (s) => s.stats.bossesKilled >= 3,
  },
  aura_jade: {
    entitlement: 'aura_jade',
    shardCost: 8,
    milestoneLabel: '击破 3 深渊柱或 8 残片',
    checkMilestone: (s) => s.stats.pillarsCleared >= 3,
  },
  aura_dawn: {
    entitlement: 'aura_dawn',
    shardCost: 10,
    milestoneLabel: '强化至 +7 或 10 残片',
    checkMilestone: (s) => s.stats.maxEnhanceReached >= 7,
  },
  aura_prism: {
    entitlement: 'aura_prism',
    shardCost: 14,
    milestoneLabel: '无尽深潜 / 热度🔥4 或 14 残片',
    checkMilestone: (s) => s.stats.endlessBestDepth >= 1 || s.covenant.bestHeatCleared >= 4,
  },
  title_pioneer: {
    entitlement: 'title_pioneer',
    shardCost: 8,
    milestoneLabel: '通关 1 次 / 5 成就或 8 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 1 || s.unlockedAchievements.length >= 5,
  },
};

export interface DailySupplyView {
  claimedToday: boolean;
  gold: number;
  crystals: number;
  /** Consecutive-day streak this claim counts as (1-7) */
  streak: number;
  /** Doubling exists only when an ad provider is live; supporters double without the ad. */
  doubleMode: 'none' | 'ad' | 'free';
}

export interface StoreView {
  save: SaveData;
  wardrobeClass: ClassId;
  redeemEnabled: boolean;
  redeemBusy: boolean;
  redeemMessage: { tone: 'ok' | 'err'; text: string } | null;
  storeUrl: string;
  onlineChannels: Array<{ channel: string; label: string }>;
  daily: DailySupplyView;
  /** Desktop / Steam single-player buyout presentation: hides IAP shop, daily login & redeem box. */
  isDesktopBuyout?: boolean;
}

export interface StoreHandlers {
  onRedeem: (code: string) => void;
  onBuyOnline: (productId: string, channel: string) => void;
  onEquipCosmetic: (kind: 'skin' | 'aura' | 'title', id: string | null) => void;
  onWardrobeClass: (classId: ClassId) => void;
  onClaimDaily: (double: boolean) => void;
  onUnlockCosmeticShard?: (entitlement: EntitlementId, cost: number, label: string) => void;
}

export function renderStoreTab(view: StoreView): string {
  const { save } = view;
  const active = resolveActiveCosmetics(save, view.wardrobeClass);

  const classTabs = (Object.keys(CLASSES) as ClassId[])
    .map(
      (cid) =>
        `<button class="hub-tab-btn ${view.wardrobeClass === cid ? 'active' : ''}" data-wardrobe-class="${cid}" type="button" style="padding:5px 12px;font-size:12px">${esc(CLASSES[cid].name)}</button>`,
    )
    .join('');

  if (view.isDesktopBuyout) {
    const renderUnlockAction = (req: EntitlementId | null, label: string) => {
      if (!req) return '';
      const rule = COSMETIC_UNLOCK_RULES[req];
      const canBuy = rule && rule.shardCost > 0 && save.abyssShards >= rule.shardCost;
      return `
        <div class="wardrobe-lock-hint">${esc(rule?.milestoneLabel ?? '成就解锁')}</div>
        ${
          rule && rule.shardCost > 0
            ? `<button class="bronze-btn ${canBuy ? 'primary' : ''}" data-unlock-ent="${req}" data-unlock-cost="${rule.shardCost}" data-unlock-label="${esc(label)}" ${canBuy ? '' : 'disabled'} type="button" style="padding:3px 8px;font-size:10.5px;margin-top:2px">${ICON_SHARD} ${rule.shardCost} 提前解锁</button>`
            : ''
        }
      `;
    };

    const skinCards = SKINS.map((s) => {
      const unlocked = isSkinUnlocked(save, s.id);
      const isOn = active.skinId === s.id;
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="skin" data-cosmetic-id="${s.id}" ${unlocked ? '' : 'disabled'} type="button">
            <canvas class="skin-preview" width="76" height="92" data-skin-preview="${s.id}"></canvas>
            <span style="color:${s.swatch};font-weight:800">${esc(s.name)}</span>
            <small>${isOn ? '已穿戴 ✓' : unlocked ? '点击穿戴' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderUnlockAction(s.requires, `${s.name}配色`)}
        </div>`;
    }).join('');

    const auraCards = AURAS.map((a) => {
      const unlocked = isAuraUnlocked(save, a.id);
      const isOn = active.auraId === a.id;
      const swatch =
        a.color ??
        (a.id === 'prism'
          ? 'linear-gradient(90deg,#ff6b6b,#ffd35c,#6bffb8,#6bb8ff,#c86bff)'
          : '#5a4e6e');
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="aura" data-cosmetic-id="${a.id}" ${unlocked ? '' : 'disabled'} type="button">
            <span class="aura-swatch" style="background:${swatch}"></span>
            <span style="font-weight:800">${esc(a.name)}</span>
            <small>${isOn ? '使用中 ✓' : unlocked ? '点击使用' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderUnlockAction(a.requires, `${a.name}光环`)}
        </div>`;
    }).join('');

    const titleCards = [
      `<div class="wardrobe-card ${active.titleId === null ? 'is-on' : ''}">
         <button class="cosmetic-chip ${active.titleId === null ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="" type="button">
           <span>不显示称号</span>
           <small>${active.titleId === null ? '使用中 ✓' : '点击使用'}</small>
         </button>
       </div>`,
      ...TITLES.map((t) => {
        const unlocked = isTitleUnlocked(save, t.id);
        const isOn = active.titleId === t.id;
        return `
          <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
            <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="${t.id}" ${unlocked ? '' : 'disabled'} type="button">
              <span style="color:${t.color};font-weight:800">【${esc(t.name)}】</span>
              <small>${isOn ? '使用中 ✓' : unlocked ? '点击使用' : '未解锁'}</small>
            </button>
            ${unlocked ? '' : renderUnlockAction(t.requires, `称号【${t.name}】`)}
          </div>`;
      }),
    ].join('');

    const unlockedTotal =
      SKINS.filter((s) => isSkinUnlocked(save, s.id)).length +
      AURAS.filter((a) => isAuraUnlocked(save, a.id)).length +
      TITLES.filter((t) => isTitleUnlocked(save, t.id)).length;
    const totalCosmetics = SKINS.length + AURAS.length + TITLES.length;

    return `
      <div class="gothic-panel panel-scroll wardrobe-gallery" style="flex:1;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px;">
          <div>
            <div style="font-size:18px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">👘 破晓外观收藏馆 · 已收集 ${unlockedTotal}/${totalCosmetics}</div>
            <div class="settings-hint">所有职业配色、武器光环与称号均通过通关成就、高热度契约、无尽深渊或深渊残片免费解锁。</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="res-chip">${ICON_SHARD} 可用深渊残片：${save.abyssShards}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap">${classTabs}</div>
          </div>
        </div>

        <div class="wardrobe-sections-grid">
          <section class="wardrobe-section">
            <div class="settings-label">职业配色（${esc(CLASSES[view.wardrobeClass].name)}）</div>
            <div class="cosmetic-row">${skinCards}</div>
          </section>

          <section class="wardrobe-section">
            <div class="settings-label">武器光环（全职业通用）</div>
            <div class="cosmetic-row">${auraCards}</div>
          </section>

          <section class="wardrobe-section">
            <div class="settings-label">冒险者称号</div>
            <div class="cosmetic-row">${titleCards}</div>
          </section>
        </div>
      </div>
    `;
  }

  const productCards = PRODUCTS.map((p) => {
    const owned = ownsProduct(save, p);
    const buyBtns = owned
      ? '<span class="badge-pill" style="border-color:#8effb5;color:#8effb5">已拥有 ✓</span>'
      : view.onlineChannels
          .map(
            (c) =>
              `<button class="bronze-btn primary" data-buy-product="${p.id}" data-buy-channel="${c.channel}" type="button" style="padding:5px 10px;font-size:12px">${esc(c.label)}</button>`,
          )
          .join('');
    return `
      <div class="product-card ${p.highlight ? 'is-highlight' : ''} ${owned ? 'is-owned' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
          <span style="font-size:15px;font-weight:900;color:#ffe6ab">${esc(p.name)}</span>
          <span class="product-price">${formatPrice(p.priceFen)}</span>
        </div>
        <div style="font-size:12px;color:#ffcf7a">${esc(p.tagline)}</div>
        <ul class="product-contents">${p.contents.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${buyBtns}</div>
      </div>
    `;
  }).join('');

  const skinCards = SKINS.map((s) => {
    const unlocked = isSkinUnlocked(save, s.id);
    const isOn = active.skinId === s.id;
    return `
      <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="skin" data-cosmetic-id="${s.id}" ${unlocked ? '' : 'disabled'} type="button">
        <canvas class="skin-preview" width="72" height="88" data-skin-preview="${s.id}"></canvas>
        <span style="color:${s.swatch}">${esc(s.name)}</span>
        <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
      </button>`;
  }).join('');

  const auraCards = AURAS.map((a) => {
    const unlocked = isAuraUnlocked(save, a.id);
    const isOn = active.auraId === a.id;
    const swatch = a.color ?? (a.id === 'prism' ? 'linear-gradient(90deg,#ff6b6b,#ffd35c,#6bffb8,#6bb8ff,#c86bff)' : '#5a4e6e');
    return `
      <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="aura" data-cosmetic-id="${a.id}" ${unlocked ? '' : 'disabled'} type="button">
        <span class="aura-swatch" style="background:${swatch}"></span>
        <span>${esc(a.name)}</span>
        <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
      </button>`;
  }).join('');

  const titleCards = [
    `<button class="cosmetic-chip ${active.titleId === null ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="" type="button"><span>不显示称号</span><small>${active.titleId === null ? '使用中' : '点击使用'}</small></button>`,
    ...TITLES.map((t) => {
      const unlocked = isTitleUnlocked(save, t.id);
      const isOn = active.titleId === t.id;
      return `<button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="${t.id}" ${unlocked ? '' : 'disabled'} type="button"><span style="color:${t.color}">【${esc(t.name)}】</span><small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small></button>`;
    }),
  ].join('');

  const d = view.daily;
  const dailyBtns = d.claimedToday
    ? '<button class="iron-btn" disabled type="button">今日已领取 ✓</button>'
    : d.doubleMode === 'free'
      ? `<button class="bronze-btn primary" data-daily="double" type="button">领取双倍补给（支持者特权）</button>`
      : d.doubleMode === 'ad'
        ? `<button class="bronze-btn" data-daily="single" type="button">领取补给</button>
           <button class="bronze-btn primary" data-daily="double" type="button">看广告领双倍</button>`
        : `<button class="bronze-btn primary" data-daily="single" type="button">领取补给</button>`;

  const redeemSection = view.redeemEnabled
    ? `
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <input class="code-input" id="redeem-input" maxlength="160" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="粘贴兑换码，空格和横线可以保留" style="flex:1;min-width:220px" ${view.redeemBusy ? 'disabled' : ''} />
        <button class="bronze-btn primary" id="redeem-btn" type="button" ${view.redeemBusy ? 'disabled' : ''}>${view.redeemBusy ? '校验中…' : '兑换'}</button>
      </div>
      ${view.redeemMessage ? `<div class="redeem-msg ${view.redeemMessage.tone}">${esc(view.redeemMessage.text)}</div>` : ''}
      ${view.storeUrl ? `<a class="iron-btn" href="${esc(view.storeUrl)}" target="_blank" rel="noopener noreferrer" style="text-align:center;text-decoration:none">去购买兑换码 ↗</a>` : ''}
    `
    : '<div class="settings-hint">兑换功能暂未开放，敬请期待。</div>';

  return `
    <div class="store-grid">
      <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:12px">
        <div class="store-daily">
          <div>
            <div style="font-size:14px;font-weight:900;color:#ffe6ab">🎁 每日补给</div>
            <div class="settings-hint">连续第 ${d.streak} 天：${ICON_GOLD} ${d.gold} · ${ICON_CRYSTAL} ${d.crystals}${d.doubleMode !== 'none' ? '（可加倍）' : ''}</div>
            <div class="settings-hint">连续领取奖励逐日增加，第 7 天额外 +10 结晶；断签只会从第 1 天重新开始。</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${dailyBtns}</div>
        </div>

        <div style="font-size:16px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">🛍️ 外观商城</div>
        <div class="settings-hint">只卖外观和便利，不卖数值：所有装备、天赋和关卡都能靠游玩获得。</div>
        <div class="product-grid">${productCards}</div>

        <div class="redeem-box">
          <div style="font-size:14px;font-weight:900;color:#ffe6ab">🔑 兑换码</div>
          ${redeemSection}
        </div>
      </div>

      <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:12px">
        <div style="font-size:16px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">👘 衣橱</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${classTabs}</div>
        <div class="settings-label">配色（${esc(CLASSES[view.wardrobeClass].name)}）</div>
        <div class="cosmetic-row">${skinCards}</div>
        <div class="settings-label">武器光环（所有职业通用）</div>
        <div class="cosmetic-row">${auraCards}</div>
        <div class="settings-label">称号</div>
        <div class="cosmetic-row">${titleCards}</div>
      </div>
    </div>
  `;
}

export function wireStoreTab(container: HTMLElement, view: StoreView, handlers: StoreHandlers): void {
  const input = container.querySelector<HTMLInputElement>('#redeem-input');
  const submit = () => {
    const code = input?.value ?? '';
    if (code.trim()) handlers.onRedeem(code);
  };
  container.querySelector('#redeem-btn')?.addEventListener('click', submit);
  input?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') submit();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-buy-product]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.buyProduct;
      const ch = btn.dataset.buyChannel;
      if (pid && ch) handlers.onBuyOnline(pid, ch);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-cosmetic-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.cosmeticKind as 'skin' | 'aura' | 'title';
      const id = btn.dataset.cosmeticId ?? '';
      handlers.onEquipCosmetic(kind, id || null);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-wardrobe-class]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.wardrobeClass as ClassId;
      if (cid) handlers.onWardrobeClass(cid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-daily]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.disabled = true;
      handlers.onClaimDaily(btn.dataset.daily === 'double');
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-unlock-ent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ent = btn.dataset.unlockEnt as EntitlementId;
      const cost = Number(btn.dataset.unlockCost ?? 0);
      const label = btn.dataset.unlockLabel ?? '外观';
      if (ent && cost > 0) handlers.onUnlockCosmeticShard?.(ent, cost, label);
    });
  });

  // Skin previews: draw the class idle sprite with each tint.
  const spriteKey = CLASSES[view.wardrobeClass].sprites.idle;
  const asset = assets.get(spriteKey);
  container.querySelectorAll<HTMLCanvasElement>('[data-skin-preview]').forEach((cv) => {
    const skin = SKINS.find((s) => s.id === cv.dataset.skinPreview) ?? null;
    const c = cv.getContext('2d');
    if (!c || !asset || !asset.img.naturalWidth) return;
    const src = getTintedSprite(asset.img, composeClassSkin(CLASSES[view.wardrobeClass], skin));
    const scale = Math.min(cv.width / asset.img.naturalWidth, cv.height / asset.img.naturalHeight);
    const w = asset.img.naturalWidth * scale;
    const h = asset.img.naturalHeight * scale;
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(src, (cv.width - w) / 2, cv.height - h, w, h);
  });
}
