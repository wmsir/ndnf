import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

import { PRODUCTS, PRODUCT_MAP, getProductByCodeIndex } from '../src/monetization/catalog.ts';
import {
  equipCosmetic,
  grantProduct,
  hasAdFreePerk,
  ownsProduct,
  resolveActiveCosmetics,
} from '../src/monetization/entitlements.ts';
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

console.log(
  `[test-monetization] ALL PASS: ${PRODUCTS.length} products, ECDSA redeem codes (offline + online), cosmetics, save backup/recovery, transfer code, run snapshot, overflow salvage, class weapons, element affixes, tint & fps helpers verified.`,
);
