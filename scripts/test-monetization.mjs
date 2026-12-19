import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

import {
  AURAS,
  HERO_SIGNATURE_SKINS,
  PRODUCTS,
  PRODUCT_MAP,
  SKINS,
  STARLIGHT_COSMETIC_COSTS,
  TITLES,
  TRAILS,
  UNIVERSAL_SKINS,
  getProductByCodeIndex,
  getSkinsForClass,
} from '../src/monetization/catalog.ts';
import {
  equipCosmetic,
  grantEntitlement,
  grantProduct,
  hasAdFreePerk,
  hasPremiumPassEntitlement,
  ownsProduct,
  resolveActiveCosmetics,
} from '../src/monetization/entitlements.ts';
import {
  detectDistributionChannel,
  getChannelPolicy,
  isClassAllowedInChannel,
  isDemoMode,
} from '../src/monetization/channel.ts';
import {
  BATTLEPASS_MAX_TIER,
  BATTLEPASS_STORAGE_KEY,
  BATTLEPASS_TIERS,
  addBattlePassXp,
  applyBattlePassRewardsToSave,
  claimAllBattlePassRewards,
  claimBattlePassReward,
  countClaimableBattlePassRewards,
  createDefaultBattlePassState,
  getBattlePassLevelInfo,
  hasBattlePassPremium,
  loadBattlePassState,
  saveBattlePassState,
  spendStarlightTokens,
} from '../src/systems/battlepass.ts';
import { renderBattlePassPanel } from '../src/ui/battlepass-ui.ts';
import { renderStoreTab } from '../src/ui/store-ui.ts';
import {
  REDEEM_CODE_VERSION,
  base32Decode,
  base32Encode,
  formatCode,
  signRedeemCode,
  verifyRedeemCode,
} from '../src/monetization/redeem-code.ts';
import { redeemCode } from '../src/monetization/redeem-service.ts';
import {
  SAVE_BACKUP_KEY,
  SAVE_CORRUPT_KEY,
  applyRunResultsToSaveDetailed,
  autoEquipUsableWeapon,
  clearRunSnapshot,
  createDefaultSave,
  exportSaveCode,
  getActiveEquippedItems,
  importSaveCode,
  loadRunSnapshot,
  loadSave,
  normalizeSave,
  saveGame,
  saveRunSnapshot,
} from '../src/systems/meta-save.ts';
import { SAVE_STORAGE_KEY, MAX_INVENTORY_SIZE, EXTRACT_CONFIG } from '../src/data/constants.ts';
import { createEquipmentFromTemplate, EQUIPMENT_TEMPLATES } from '../src/data/equipment.ts';
import { aggregateBoonMods } from '../src/systems/boon-engine.ts';
import { getPlayerMoveElement } from '../src/engine/combat.ts';
import { tintPixels } from '../src/render/skins.ts';
import { FpsSampler } from '../src/render/quality.ts';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(k, String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
}

// ---------------------------------------------------------------- catalog
{
  const indexes = PRODUCTS.map((p) => p.codeIndex);
  assert.equal(new Set(indexes).size, indexes.length, 'codeIndex must be unique');
  for (const p of PRODUCTS) {
    assert.ok(p.priceFen > 0 && Number.isInteger(p.priceFen));
    assert.equal(getProductByCodeIndex(p.codeIndex)?.id, p.id);
    for (const g of p.grants) {
      assert.ok(!/crystal|gold|soul|equip|boon/.test(g), `product ${p.id} must not sell power (${g})`);
    }
  }
}

// ---------------------------------------------------------------- base32
{
  const bytes = new Uint8Array([0, 1, 2, 250, 255, 128, 7]);
  const enc = base32Encode(bytes);
  assert.deepEqual([...base32Decode(enc)], [...bytes]);
  assert.deepEqual([...base32Decode(formatCode(enc).toLowerCase().replace(/0/g, 'o'))], [...bytes]);
}

// ---------------------------------------------------------------- redeem codes
const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pubB64 = Buffer.from(new Uint8Array(await webcrypto.subtle.exportKey('raw', pair.publicKey))).toString('base64');
const other = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const otherPubB64 = Buffer.from(new Uint8Array(await webcrypto.subtle.exportKey('raw', other.publicKey))).toString('base64');

const payload = { version: REDEEM_CODE_VERSION, productIndex: PRODUCT_MAP.supporter_pack.codeIndex, codeId: 'a1b2c3d4e5f6', issuedDay: 340 };
const code = await signRedeemCode(payload, pair.privateKey);
{
  const ok = await verifyRedeemCode(formatCode(code), pubB64);
  assert.equal(ok.ok, true);
  assert.equal(ok.payload.codeId, 'a1b2c3d4e5f6');
  assert.equal(ok.payload.productIndex, PRODUCT_MAP.supporter_pack.codeIndex);

  const flipped = code.slice(0, 5) + (code[5] === 'A' ? 'B' : 'A') + code.slice(6);
  assert.equal((await verifyRedeemCode(flipped, pubB64)).ok, false, 'tampered code must fail');
  assert.equal((await verifyRedeemCode(code, otherPubB64)).ok, false, 'wrong key must fail');
  assert.equal((await verifyRedeemCode('HELLO', pubB64)).ok, false);
  assert.equal((await verifyRedeemCode(code, '')).ok, false, 'no key configured must fail');
}

// ---------------------------------------------------------------- redeem service
{
  const save0 = createDefaultSave();
  const r1 = await redeemCode(save0, code, { publicKey: pubB64, apiUrl: '' });
  assert.equal(r1.ok, true);
  assert.ok(ownsProduct(r1.save, PRODUCT_MAP.supporter_pack));
  assert.ok(hasAdFreePerk(r1.save));
  assert.ok(r1.save.redeemedCodeIds.includes('a1b2c3d4e5f6'));
  const r2 = await redeemCode(r1.save, code, { publicKey: pubB64, apiUrl: '' });
  assert.equal(r2.ok, false, 'same code twice on one device must fail');

  // online contract
  const fakeFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    const ok = body.code === 'GOOD';
    return { ok: true, json: async () => (ok ? { ok: true, productId: 'aura_pack', codeId: 'srv1' } : { ok: false, error: '兑换码已被使用' }) };
  };
  const r3 = await redeemCode(save0, 'GOOD', { apiUrl: 'https://example.invalid/redeem', fetchImpl: fakeFetch });
  assert.equal(r3.ok, true);
  assert.ok(ownsProduct(r3.save, PRODUCT_MAP.aura_pack));
  const r4 = await redeemCode(save0, 'BAD', { apiUrl: 'https://example.invalid/redeem', fetchImpl: fakeFetch });
  assert.equal(r4.ok, false);
  assert.equal(r4.error, '兑换码已被使用');
}

// ---------------------------------------------------------------- cosmetics
{
  let s = createDefaultSave();
  const locked = equipCosmetic(s, 'skin', 'frost', 'berserker');
  assert.equal(resolveActiveCosmetics(locked, 'berserker').skinId, 'default', 'locked skin cannot be used');
  s = grantProduct(s, 'skin_frost_pack');
  s = equipCosmetic(s, 'skin', 'frost', 'berserker');
  assert.equal(resolveActiveCosmetics(s, 'berserker').skinId, 'frost');
  assert.equal(resolveActiveCosmetics(s, 'blademaster').skinId, 'default', 'skins are per class');
  // entitlement removed (e.g. imported old save) -> falls back to default
  assert.equal(resolveActiveCosmetics({ ...s, entitlements: [] }, 'berserker').skinId, 'default');
}

// ---------------------------------------------------------------- save robustness
{
  const store = new MemoryStorage();
  const s = { ...createDefaultSave(), gold: 4321 };
  assert.equal(saveGame(s, store), true);
  assert.ok(store.getItem(SAVE_BACKUP_KEY));
  store.setItem(SAVE_STORAGE_KEY, '{"gold": 12, broken');
  const loaded = loadSave(store);
  assert.equal(loaded.gold, 4321, 'corrupt primary falls back to backup');
  assert.ok(store.getItem(SAVE_CORRUPT_KEY), 'corrupt data is kept for recovery');

  const normalized = normalizeSave({ gold: -5, abyssCrystals: 'x', inventory: 'nope', selectedClass: 'hacker' });
  assert.equal(normalized.gold, 0);
  assert.ok(Number.isFinite(normalized.abyssCrystals) && normalized.abyssCrystals >= 0);
  assert.ok(Array.isArray(normalized.inventory));
  assert.equal(normalized.selectedClass, 'berserker');

  const failing = { getItem: () => null, setItem: () => { throw new Error('QuotaExceeded'); } };
  assert.equal(saveGame(s, failing), false, 'saveGame reports failure instead of throwing');
}

// ---------------------------------------------------------------- transfer code
{
  const src = grantProduct({ ...createDefaultSave(), gold: 999, abyssCrystals: 77 }, 'collector_bundle');
  const transfer = exportSaveCode(src);
  const target = grantProduct(createDefaultSave(), 'skin_venom_pack');
  const imp = importSaveCode(transfer, target);
  assert.equal(imp.ok, true);
  assert.equal(imp.save.gold, 999);
  assert.equal(imp.save.abyssCrystals, 77);
  assert.ok(ownsProduct(imp.save, PRODUCT_MAP.skin_venom_pack), 'device purchases are kept');
  assert.ok(!ownsProduct(imp.save, PRODUCT_MAP.collector_bundle), 'purchases do not travel in the save code');
  const broken = transfer.slice(0, -6) + 'AAAAAA';
  assert.equal(importSaveCode(broken, target).ok, false, 'damaged code rejected');
}

// ---------------------------------------------------------------- run snapshot
{
  const store = new MemoryStorage();
  const run = { map: { nodes: {}, currentAct: 2, acts: 3 }, classId: 'blademaster', endlessDepth: 0, gold: 50, boonIds: [], itemsLooted: [] };
  store.setItem('x', '');
  assert.equal(loadRunSnapshot(new MemoryStorage()), null);
  saveRunSnapshot(run, store);
  assert.equal(loadRunSnapshot(store)?.gold, 50);
  assert.equal(loadRunSnapshot(store)?.adReviveUsed, false, 'old snapshots get the new field');
  saveRunSnapshot({ ...run, classId: 'hacker' }, store);
  assert.equal(loadRunSnapshot(store), null, 'invalid snapshot is ignored');
  clearRunSnapshot(store);
  assert.equal(loadRunSnapshot(store), null);
}

// ---------------------------------------------------------------- inventory overflow + class weapons
{
  const tpl = EQUIPMENT_TEMPLATES.find((t) => t.slot === 'armor');
  const base = createDefaultSave();
  const filler = [];
  while (base.inventory.length + filler.length < MAX_INVENTORY_SIZE) filler.push(createEquipmentFromTemplate(tpl.templateId));
  const full = { ...base, inventory: [...base.inventory, ...filler] };
  const extra = [createEquipmentFromTemplate(tpl.templateId), createEquipmentFromTemplate(tpl.templateId)];
  const res = applyRunResultsToSaveDetailed(full, { goldGained: 0, crystalsGained: 0, soulsGained: 0, itemsLooted: extra });
  assert.equal(res.overflowCount, 2);
  assert.ok(res.overflowSouls > 0);
  assert.equal(res.save.abyssSouls, full.abyssSouls + res.overflowSouls, 'overflow loot becomes souls, not nothing');

  const locked = EQUIPMENT_TEMPLATES.find((t) => t.classRestriction === 'berserker');
  if (locked) {
    const w = createEquipmentFromTemplate(locked.templateId);
    const s = { ...base, inventory: [...base.inventory, w], equipped: { ...base.equipped, weapon: w.uid } };
    assert.ok(getActiveEquippedItems(s, 'berserker').some((i) => i.uid === w.uid));
    assert.ok(!getActiveEquippedItems(s, 'elementalist').some((i) => i.uid === w.uid), 'other class weapon grants nothing');
    const swapped = autoEquipUsableWeapon(s, 'elementalist');
    assert.notEqual(swapped.equipped.weapon, w.uid);
  }
}

// ---------------------------------------------------------------- element damage affixes
{
  const tpl = EQUIPMENT_TEMPLATES.find((t) => t.slot === 'accessory');
  const item = createEquipmentFromTemplate(tpl.templateId);
  item.affixes = [{ stat: 'thunderDmgPct', label: '雷电伤害', value: 0.2, isPercent: true }];
  const mods = aggregateBoonMods({ boonIds: [], duoIds: [], equippedItems: [item] });
  assert.ok(Math.abs(mods.elementDmgPct.thunder - 0.2) < 1e-9, 'element affix reaches combat mods');
  assert.equal(getPlayerMoveElement('bm_skill1'), 'thunder');
  assert.equal(getPlayerMoveElement('bsk_combo1'), 'blood');
  assert.ok(EXTRACT_CONFIG.maxMultiplier >= EXTRACT_CONFIG.descendMultiplier);
}

// ---------------------------------------------------------------- render helpers
{
  const px = new Uint8ClampedArray([200, 40, 40, 255, 0, 0, 0, 0]);
  tintPixels(px, { hueDeg: 0, saturation: 1, brightness: 1 });
  assert.ok(Math.abs(px[0] - 200) <= 1 && Math.abs(px[1] - 40) <= 1, 'identity tint keeps colours');
  const px2 = new Uint8ClampedArray([200, 40, 40, 255]);
  tintPixels(px2, { hueDeg: 185, saturation: 1, brightness: 1 });
  assert.ok(px2[2] > px2[0], 'hue rotate turns red into blue-ish');

  const fps = new FpsSampler(30, 45);
  for (let i = 0; i < 30; i++) fps.push(1 / 60);
  assert.equal(fps.shouldDowngrade(), false);
  fps.reset();
  for (let i = 0; i < 30; i++) fps.push(1 / 25);
  assert.equal(fps.shouldDowngrade(), true);
}

// ---------------------------------------------------------------- expanded catalog, trails & channel policy
{
  assert.equal(SKINS.length, 13, 'catalog has 13 total skins (7 universal + 6 hero signature)');
  assert.equal(UNIVERSAL_SKINS.length, 7, 'catalog has 7 universal skins');
  assert.equal(HERO_SIGNATURE_SKINS.length, 6, 'catalog has 6 v2.0 hero signature skins');
  for (const id of ['default', 'dawn', 'frost', 'venom', 'ember', 'eclipse', 'seraph']) {
    assert.ok(UNIVERSAL_SKINS.some((s) => s.id === id), `universal skin ${id} exists`);
  }
  for (const cid of ['gunner', 'assassin', 'paladin', 'brawler', 'archer', 'mecha']) {
    assert.equal(getSkinsForClass(cid).length, 8, `${cid} sees 7 universal + 1 signature skin`);
  }
  for (const cid of ['berserker', 'blademaster', 'elementalist', 'warden']) {
    assert.equal(getSkinsForClass(cid).length, 7, `legacy ${cid} sees 7 universal skins`);
  }
  for (const sk of SKINS) {
    assert.equal(sk.priceCny ?? 0, 0, `skin ${sk.id} has zero unpurchasable RMB price`);
  }
  assert.equal(AURAS.length, 7, 'catalog has default + 6 custom auras');
  for (const id of ['default', 'dawn', 'frost', 'jade', 'prism', 'crimson_eclipse', 'celestial']) {
    assert.ok(AURAS.some((a) => a.id === id), `aura ${id} exists`);
  }
  assert.equal(TRAILS.length, 4, 'catalog has 4 VFX trails');
  for (const id of ['default', 'trail_meteor', 'trail_frost', 'trail_void']) {
    const t = TRAILS.find((x) => x.id === id);
    assert.ok(t && t.primaryColor && t.secondaryColor && t.desc, `trail ${id} has colors & desc`);
  }
  assert.equal(TITLES.length, 5, 'catalog has 5 titles');
  for (const id of ['pioneer', 'title_walker', 'title_conqueror', 'title_sovereign', 'title_collector']) {
    assert.ok(TITLES.some((t) => t.id === id), `title ${id} exists`);
  }

  // Backward-compatible codeIndex 1..5 + new battlepass_premium (6)
  assert.equal(getProductByCodeIndex(1)?.id, 'supporter_pack');
  assert.equal(getProductByCodeIndex(2)?.id, 'skin_frost_pack');
  assert.equal(getProductByCodeIndex(3)?.id, 'skin_venom_pack');
  assert.equal(getProductByCodeIndex(4)?.id, 'aura_pack');
  assert.equal(getProductByCodeIndex(5)?.id, 'collector_bundle');
  assert.equal(getProductByCodeIndex(6)?.id, 'battlepass_premium');
  assert.equal(PRODUCT_MAP.battlepass_premium.priceFen, 2500);
  assert.ok(PRODUCT_MAP.supporter_pack.grants.includes('pass_premium'));
  assert.ok(PRODUCT_MAP.collector_bundle.grants.includes('pass_premium'));
  assert.ok(Object.values(STARLIGHT_COSMETIC_COSTS).every((c) => Number.isInteger(c) && c > 0));

  // Trail equip + resolveActiveCosmetics + entitlement fallback
  let s = createDefaultSave();
  assert.equal(resolveActiveCosmetics(s, 'berserker').trailId, 'default');
  assert.equal(resolveActiveCosmetics(s, 'berserker').trail, null);
  s = equipCosmetic(s, 'trail', 'trail_meteor', 'berserker');
  assert.equal(resolveActiveCosmetics(s, 'berserker').trail, null, 'locked trail cannot be equipped');
  s = grantEntitlement(s, 'trail_meteor');
  s = equipCosmetic(s, 'trail', 'trail_meteor', 'berserker');
  assert.equal(resolveActiveCosmetics(s, 'berserker').trailId, 'trail_meteor');
  assert.equal(resolveActiveCosmetics(s, 'berserker').trail?.primaryColor, '#ff7a29');
  assert.equal(resolveActiveCosmetics({ ...s, entitlements: [] }, 'berserker').trail, null);
  s = equipCosmetic(s, 'trail', 'default', 'berserker');
  assert.equal(resolveActiveCosmetics(s, 'berserker').trail, null);

  // Premium battle pass eligibility (direct, supporter, legacy supporter, buyout milestone)
  const fresh = createDefaultSave();
  assert.equal(hasPremiumPassEntitlement(fresh, false), false);
  assert.equal(hasPremiumPassEntitlement(grantProduct(fresh, 'battlepass_premium'), false), true);
  assert.equal(hasPremiumPassEntitlement(grantProduct(fresh, 'supporter_pack'), false), true);
  assert.equal(hasPremiumPassEntitlement(grantProduct(fresh, 'collector_bundle'), false), true);
  const legacySupporter = { ...fresh, entitlements: ['perk_ad_free', 'skin_dawn', 'aura_dawn', 'title_pioneer'] };
  assert.equal(hasPremiumPassEntitlement(legacySupporter, false), true, 'legacy supporter keeps premium pass');
  const clearedSave = { ...fresh, stats: { ...fresh.stats, runsCleared: 1 } };
  assert.equal(hasPremiumPassEntitlement(clearedSave, true), true, 'buyout milestone unlocks premium pass');
  assert.equal(hasPremiumPassEntitlement(clearedSave, false), false);
}

// ---------------------------------------------------------------- distribution channel resolver
{
  assert.equal(detectDistributionChannel('web', {}, '?demo=1'), 'demo');
  assert.equal(detectDistributionChannel('desktop', { VITE_DEMO_BUILD: '1' }, ''), 'demo');
  assert.equal(isDemoMode({}, '?demo=1'), true);
  assert.equal(isDemoMode({ VITE_DEMO_BUILD: '1' }, ''), true);
  assert.equal(isDemoMode({}, ''), false);

  assert.equal(detectDistributionChannel('desktop', {}, '', { isSteam: false }), 'desktop_buyout');
  assert.equal(detectDistributionChannel('desktop', {}, '', { isSteam: true }), 'steam_buyout');
  assert.equal(detectDistributionChannel('steam', {}, ''), 'steam_buyout');
  assert.equal(detectDistributionChannel('web', { VITE_DIST_CHANNEL: 'steam_buyout' }, ''), 'steam_buyout');
  assert.equal(detectDistributionChannel('web', {}, ''), 'web_free', 'web without payment defaults to web_free');
  assert.equal(detectDistributionChannel('ios', {}, ''), 'web_free', 'ios without live IAP has no dead prices');
  assert.equal(detectDistributionChannel('android', { VITE_NATIVE_IAP: '1' }, ''), 'mobile_iap');
  assert.equal(detectDistributionChannel('web', { VITE_PAY_API: 'https://pay.example.com' }, ''), 'mobile_iap');

  const demoPol = getChannelPolicy('demo');
  assert.equal(demoPol.showPrices, false);
  assert.equal(demoPol.demoMaxAct, 1);
  assert.deepEqual([...demoPol.demoAllowedClasses], ['berserker', 'blademaster']);
  assert.equal(isClassAllowedInChannel('demo', 'berserker'), true);
  assert.equal(isClassAllowedInChannel('demo', 'blademaster'), true);
  assert.equal(isClassAllowedInChannel('demo', 'elementalist'), false);
  assert.equal(isClassAllowedInChannel('steam_buyout', 'warden'), true);

  const iapPol = getChannelPolicy('mobile_iap');
  assert.equal(iapPol.showPrices, true);
  assert.equal(iapPol.showRestorePurchases, true);
  const steamPol = getChannelPolicy('steam_buyout');
  assert.equal(steamPol.showPrices, false);
  assert.equal(steamPol.allowExternalRedeem, false);
  assert.equal(steamPol.allowSupporterDlcCta, true);
}

// ---------------------------------------------------------------- battle pass (20-tier season 1)
{
  assert.equal(BATTLEPASS_STORAGE_KEY, 'abyss_covenant_v1:battlepass');
  assert.equal(BATTLEPASS_TIERS.length, BATTLEPASS_MAX_TIER);
  assert.equal(BATTLEPASS_MAX_TIER, 20);

  // Strictly monotonic XP & 100% Zero Pay-to-Win on Premium track
  for (let i = 0; i < BATTLEPASS_TIERS.length; i++) {
    const t = BATTLEPASS_TIERS[i];
    assert.equal(t.tier, i + 1);
    if (i > 0) assert.ok(t.requiredXp > BATTLEPASS_TIERS[i - 1].requiredXp, 'tier XP strictly increases');
    assert.ok(
      t.premium.kind === 'cosmetic' || t.premium.kind === 'starlight',
      `tier ${t.tier} premium reward must never sell power (${t.premium.kind})`,
    );
  }

  // Persistence roundtrip & corrupt fallback
  const bpStore = new MemoryStorage();
  let bp = loadBattlePassState(bpStore);
  assert.equal(getBattlePassLevelInfo(bp).tier, 1);
  assert.equal(countClaimableBattlePassRewards(bp, false), 1);
  assert.equal(countClaimableBattlePassRewards(bp, true), 2);

  // Claim Lv.1 free once; second claim is a no-op; locked premium claim rejected
  const c1 = claimBattlePassReward(bp, 1, 'free', false);
  assert.equal(c1.claimed.length, 1);
  assert.ok(c1.goldGained > 0);
  bp = c1.state;
  assert.equal(claimBattlePassReward(bp, 1, 'free', false).claimed.length, 0, 'no double claim');
  assert.equal(claimBattlePassReward(bp, 1, 'premium', false).claimed.length, 0, 'premium requires unlock');
  assert.equal(claimBattlePassReward(bp, 5, 'free', false).claimed.length, 0, 'future tier locked');

  // Add XP to reach Lv.20 and claim all with premium
  const xpRes = addBattlePassXp(bp, 4000);
  assert.equal(xpRes.after.tier, 20);
  assert.equal(xpRes.after.isMax, true);
  assert.equal(xpRes.tiersGained, 19);
  bp = xpRes.state;

  const allRes = claimAllBattlePassRewards(bp, true);
  assert.equal(allRes.claimed.length, 39, 'remaining 19 free + 20 premium claimed');
  assert.ok(allRes.starlightGained >= 1000, 'substantial starlight tokens earned');
  bp = allRes.state;
  assert.equal(countClaimableBattlePassRewards(bp, true), 0);

  let save = applyBattlePassRewardsToSave(createDefaultSave(), allRes);
  for (const ent of [
    'title_walker',
    'skin_ember',
    'aura_crimson_eclipse',
    'skin_eclipse',
    'skin_seraph',
    'aura_celestial',
    'trail_frost',
    'trail_meteor',
    'trail_void',
    'title_conqueror',
    'title_sovereign',
  ]) {
    assert.ok(save.entitlements.includes(ent), `battle pass grants ${ent}`);
  }
  assert.equal(hasBattlePassPremium(grantProduct(createDefaultSave(), 'battlepass_premium')), true);

  // Starlight Token workshop spend
  const beforeTokens = bp.starlightTokens;
  const spent = spendStarlightTokens(bp, 120);
  assert.equal(spent.ok, true);
  assert.equal(spent.state.starlightTokens, beforeTokens - 120);
  assert.equal(spendStarlightTokens(spent.state, 999999).ok, false, 'cannot overspend starlight tokens');
  assert.equal(spendStarlightTokens(spent.state, -10).ok, false, 'negative cost rejected');

  assert.equal(saveBattlePassState(spent.state, bpStore), true);
  const reloaded = loadBattlePassState(bpStore);
  assert.equal(reloaded.xp, spent.state.xp);
  assert.equal(reloaded.starlightTokens, spent.state.starlightTokens);
  assert.equal(reloaded.claimedFree.length, 20);
  bpStore.setItem(BATTLEPASS_STORAGE_KEY, '{broken');
  assert.equal(loadBattlePassState(bpStore).xp, createDefaultBattlePassState().xp);

  // UI render smoke checks (zero dead RMB prices in buyout/web_free, prices + restore in mobile_iap)
  const bpHtml = renderBattlePassPanel({
    save,
    battlePass: createDefaultBattlePassState(),
    hasPremium: false,
    channel: 'web_free',
  });
  assert.ok(bpHtml.includes('data-bp-tier="1"') && bpHtml.includes('data-bp-tier="20"'));
  assert.ok(bpHtml.includes('一键领取全部'));
  assert.ok(!bpHtml.includes('¥'), 'web_free battle pass shows zero RMB price tags');
  assert.ok(bpHtml.includes('<svg class="ui-ico"'), 'battle pass uses crisp inline SVG currency icons');
  assert.ok(!/🪙|🪨|🏷|👼/.test(bpHtml), 'battle pass contains zero Windows-tofu emoji glyphs');

  const storeBaseView = {
    save: createDefaultSave(),
    wardrobeClass: 'berserker',
    redeemEnabled: false,
    redeemBusy: false,
    redeemMessage: null,
    storeUrl: '',
    onlineChannels: [],
    daily: { claimedToday: false, gold: 100, crystals: 10, streak: 1, doubleMode: 'none' },
    starlightTokens: 150,
  };
  const webFreeHtml = renderStoreTab({ ...storeBaseView, channel: 'web_free', isDesktopBuyout: true });
  assert.ok(!webFreeHtml.includes('¥'), 'web_free wardrobe contains zero RMB price tags');
  assert.ok(webFreeHtml.includes('data-cosmetic-kind="trail"'));
  assert.ok(webFreeHtml.includes('data-unlock-starlight='));

  const mobileIapHtml = renderStoreTab({ ...storeBaseView, channel: 'mobile_iap', isDesktopBuyout: false });
  assert.ok(mobileIapHtml.includes('¥25'), 'mobile_iap displays battle pass price');
  assert.ok(mobileIapHtml.includes('data-restore-purchases="1"'), 'mobile_iap renders restore purchases button');
  assert.ok(mobileIapHtml.includes('data-cosmetic-kind="trail"'));
}

console.log(
  `[test-monetization] ALL PASS: ${PRODUCTS.length} products, ${SKINS.length} skins, ${AURAS.length - 1} custom auras, ${TRAILS.length} trails, ${TITLES.length} titles, ${BATTLEPASS_MAX_TIER}-tier Battle Pass, Channel policy, ECDSA redeem codes, cosmetics, save backup/recovery, transfer code, run snapshot, overflow salvage, class weapons, element affixes, tint & fps helpers verified.`,
);
