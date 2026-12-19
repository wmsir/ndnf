// Headless playtest bot: drives the real CombatWorld (no rendering) with a simple
// scripted player so whole rooms & 5400px Contra stages can be played end-to-end in Node.
// Used by `npm run playtest` (balance report) and by the combat smoke test.

import { FIXED_DT } from '../src/data/constants.ts';
import { CLASSES } from '../src/data/classes.ts';
import { BOONS } from '../src/data/boons.ts';
import { computeEquipmentBonuses, createStarterEquipment } from '../src/data/equipment.ts';
import { CombatWorld } from '../src/engine/world.ts';
import { aggregateBoonMods, countElementTags } from '../src/systems/boon-engine.ts';

const CLASS_ELEMENT = {
  berserker: 'blood',
  blademaster: 'thunder',
  elementalist: 'void',
  warden: 'frost',
  gunner: 'thunder',
  assassin: 'void',
  paladin: 'blood',
  brawler: 'blood',
  archer: 'frost',
  mecha: 'thunder',
};

/**
 * A plausible loadout for a player reaching the given act: starter gear plus roughly
 * three boons per act already cleared, favouring the class's own element.
 */
export function makeLoadout(classId, act, boonCountOverride) {
  const gear = createStarterEquipment(classId);
  const eq = computeEquipmentBonuses(gear);
  const boonCount = boonCountOverride ?? Math.max(0, (act - 1) * 3);
  const el = CLASS_ELEMENT[classId] ?? 'blood';
  const own = BOONS.filter((b) => b.element === el);
  const other = BOONS.filter((b) => b.element !== el);
  const boonIds = [...own, ...other].slice(0, boonCount).map((b) => b.id);
  const mods = aggregateBoonMods({ boonIds, duoIds: [], equippedItems: gear });
  return {
    mods,
    boonIds,
    elementCounts: countElementTags(boonIds),
    playerBonuses: {
      flatAtk: eq.flatAtk,
      flatHp: eq.flatHp,
      flatMp: eq.flatMp,
      weaponEnhanceLevel: eq.weaponEnhanceLevel,
      potionMax: 3,
    },
  };
}

const NEUTRAL = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };

function aliveEnemies(world) {
  return world.enemies.filter((e) => e.state !== 'dead' && e.hp > 0);
}

/**
 * Picks the bot's input for one tick. Deliberately mediocre: it walks into range,
 * mashes attack, uses skills off cooldown, drinks potions when low and walks out of
 * telegraphed zones, but never kites or i-frames attacks. A room the bot clears is comfortably clearable by people.
 */
function findHazard(world, p) {
  for (const t of world.telegraphs) {
    if (t.triggered) continue;
    if (t.kind === 'circle') {
      const dx = p.x - t.x;
      const dy = (p.y - t.y) * 1.6;
      if (dx * dx + dy * dy < (t.radius + 20) ** 2) return { x: t.x, y: t.y, urgent: t.timer < 0.35 };
    } else if (Math.abs(p.x - t.x) < t.width / 2 + 20 && Math.abs(p.y - t.y) < t.height / 2 + 12) {
      return { x: t.x, y: t.y, urgent: t.timer < 0.35 };
    }
  }
  return null;
}

function tryCastSkill(world, p, state) {
  const skills = CLASSES[world.classId].skills;
  for (let i = skills.length - 1; i >= 0; i--) {
    const slot = skills[i];
    if (slot.requiresAwakening && p.awakeningCharge < 100) continue;
    if ((p.skillCooldowns[slot.moveId] ?? 0) > 0) continue;
    if (world.triggerSkill(i)) {
      state.skillsCast += 1;
      break;
    }
  }
}

function maybeUsePotions(world, p, state) {
  if (p.hp / p.maxHp < 0.35 && world.potions.hp > 0 && world.potionCooldown <= 0) {
    if (world.usePotion('hp')) state.potionsUsed += 1;
  }
  if (p.mp / p.maxMp < 0.2 && world.potions.mp > 0 && world.potionCooldown <= 0) {
    if (world.usePotion('mp')) state.potionsUsed += 1;
  }
}

export function botInput(world, tick, state) {
  const p = world.player;
  const input = { ...NEUTRAL };
  const classDef = CLASSES[world.classId];
  const isContra = world.roomMode === 'contra_assault';
  const isRanged = classDef?.archetype === 'ranged' || (isContra && Boolean(world.contraWeapon));
  const reach = isRanged ? 190 : 95;

  maybeUsePotions(world, p, state);

  // Step out of enemy telegraphed zones the way a player would (void rifts are the player's own).
  const hazard = findHazard(world, p);
  if (hazard) {
    const awayX = p.x - hazard.x || 1;
    const awayY = p.y - hazard.y || 1;
    if (awayX > 0) input.right = true;
    else input.left = true;
    if (awayY > 0) input.down = true;
    else input.up = true;
    if (hazard.urgent && tick % 20 === 0) input.dash = true;
    return input;
  }

  // Contra Assault mode: grab nearby power-up drops, pop overhead red capsules, smash barricades,
  // engage ambush enemies/turrets/boss, and push RIGHT across the 5400px stage corridor.
  if (isContra) {
    const nearDrop = (world.contraDrops ?? []).find(
      (d) => !d.pickedUp && Math.abs(d.x - p.x) <= 280 && d.z <= 40,
    );
    if (nearDrop) {
      const dx = nearDrop.x - p.x;
      const dy = nearDrop.y - p.y;
      if (Math.abs(dx) > 12) {
        if (dx > 0) input.right = true;
        else input.left = true;
      }
      if (Math.abs(dy) > 12) {
        if (dy > 0) input.down = true;
        else input.up = true;
      }
      return input;
    }

    // Check overhead flying red capsule within jump-shot range
    const nearCap = (world.contraCapsules ?? []).find(
      (c) => Math.abs(c.x - p.x) <= (isRanged ? 340 : 180) && Math.abs(c.y - p.y) <= 70,
    );

    // Find closest active enemy in the current engagement screen (or any boss/locked-arena enemy)
    const enemies = aliveEnemies(world);
    let target = null;
    let bestDist = Infinity;
    for (const e of enemies) {
      const dxAbs = Math.abs(e.x - p.x);
      // Ignore far-ahead static turrets until we scroll near them, unless boss is active
      if (e.enemyId === 'turret_bunker' && dxAbs > 620) continue;
      if (!e.isBoss && dxAbs > 820) continue;
      const d = dxAbs + Math.abs(e.y - p.y) * 1.5;
      if (d < bestDist) {
        bestDist = d;
        target = e;
      }
    }

    // Check destructible barricade directly ahead
    if (!target) {
      let bestBar = null;
      let bestBarDx = Infinity;
      for (const pr of world.props) {
        if (pr.kind === 'barricade' && pr.hp > 0 && pr.x >= p.x - 40 && pr.x - p.x <= 460) {
          const d = Math.abs(pr.x - p.x);
          if (d < bestBarDx) {
            bestBarDx = d;
            bestBar = pr;
          }
        }
      }
      if (bestBar) target = bestBar;
    }

    if (nearCap && (!target || Math.abs(nearCap.x - p.x) < 220)) {
      const dx = nearCap.x - p.x;
      if (Math.abs(dx) > 40) {
        if (dx > 0) input.right = true;
        else input.left = true;
      }
      if (p.z <= 4 && tick % 14 === 0) input.jump = true;
      input.attack = tick % 2 === 0;
      return input;
    }

    if (target) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      if (Math.abs(dx) > reach) {
        if (dx > 0) input.right = true;
        else input.left = true;
      } else if (Math.sign(dx) !== p.facing && Math.abs(dx) > 10) {
        if (dx > 0) input.right = true;
        else input.left = true;
      }
      if (Math.abs(dy) > 18) {
        if (dy > 0) input.down = true;
        else input.up = true;
      }
      const inRange = Math.abs(dx) <= reach + 60 && Math.abs(dy) <= 42;
      if (inRange) {
        input.attack = tick % 2 === 0;
        if (tick % 15 === 0) tryCastSkill(world, p, state);
      }
      return input;
    }

    // Corridor clear ahead: march RIGHT toward next ambush/barricade/boss trigger (don't stall in attack animation!)
    input.right = true;
    const midY = 545;
    if (p.y < midY - 24) input.down = true;
    else if (p.y > midY + 24) input.up = true;
    return input;
  }

  // Standard rooms (combat / hell_pillar / boss / endless_abyss)
  let target = null;
  let bestDist = Infinity;
  for (const e of aliveEnemies(world)) {
    const d = Math.abs(e.x - p.x) + Math.abs(e.y - p.y) * 1.5;
    if (d < bestDist) {
      bestDist = d;
      target = e;
    }
  }
  if (!target) {
    const pillar = world.props.find((pr) => pr.kind === 'abyss_pillar' && !pr.activated && pr.hp > 0);
    if (pillar) target = pillar;
  }
  if (!target) return input;

  const dx = target.x - p.x;
  const dy = target.y - p.y;
  if (Math.abs(dx) > reach) {
    if (dx > 0) input.right = true;
    else input.left = true;
  } else if (Math.sign(dx) !== p.facing && Math.abs(dx) > 10) {
    if (dx > 0) input.right = true;
    else input.left = true;
  }
  if (Math.abs(dy) > 18) {
    if (dy > 0) input.down = true;
    else input.up = true;
  }

  const inRange = Math.abs(dx) <= reach + 40 && Math.abs(dy) <= 34;
  if (inRange) {
    // Attack is edge-triggered for combo steps: press on alternate ticks.
    input.attack = tick % 2 === 0;
    if (tick % 15 === 0) tryCastSkill(world, p, state);
  }
  return input;
}

/**
 * Plays one room (or full 5400px Contra stage) to the end. Returns how it went; never throws.
 * @param {object} opts CombatWorld options minus callbacks, plus maxSeconds.
 */
export function playRoom(opts) {
  const defaultMaxSec = opts.roomMode === 'contra_assault' ? 300 : 240;
  const { maxSeconds = defaultMaxSec, ...worldOpts } = opts;
  const result = {
    cleared: false,
    died: false,
    timedOut: false,
    seconds: 0,
    hpLeftPct: 0,
    potionsUsed: 0,
    skillsCast: 0,
    kills: 0,
    maxCombo: 0,
    contraScore: 0,
    contraLives: 0,
    contraWeapon: null,
    maxX: 0,
    toasts: [],
    nonFinite: null,
  };
  const world = new CombatWorld({
    seed: 1234,
    ...worldOpts,
    callbacks: {
      onRoomCleared: () => {
        result.cleared = true;
      },
      onBossCleared: () => {
        result.cleared = true;
      },
      onGameOver: () => {
        result.died = true;
      },
      onToast: (msg) => {
        if (result.toasts.length < 40) result.toasts.push(msg);
      },
    },
  });

  const maxTicks = Math.ceil(maxSeconds / FIXED_DT);
  const state = { skillsCast: 0, potionsUsed: 0 };
  let tick = 0;
  for (; tick < maxTicks; tick++) {
    world.step(FIXED_DT, botInput(world, tick, state));
    if (world.player.x > result.maxX) result.maxX = Math.round(world.player.x);
    if (tick % 30 === 0) {
      const p = world.player;
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.hp)) {
        result.nonFinite = `player state at tick ${tick}`;
        break;
      }
      for (const e of world.enemies) {
        if (!Number.isFinite(e.x) || !Number.isFinite(e.hp)) {
          result.nonFinite = `enemy ${e.enemyId} at tick ${tick}`;
          break;
        }
      }
      if (result.nonFinite) break;
    }
    if (result.cleared || result.died || world.roomCleared) {
      result.cleared = result.cleared || world.roomCleared;
      break;
    }
  }
  result.timedOut = !result.cleared && !result.died && !result.nonFinite;
  result.seconds = Math.round(tick * FIXED_DT * 10) / 10;
  result.hpLeftPct = Math.max(0, Math.round((world.player.hp / world.player.maxHp) * 100));
  result.potionsUsed = state.potionsUsed;
  result.skillsCast = state.skillsCast;
  result.kills = world.kills ?? 0;
  result.maxCombo = world.maxCombo ?? 0;
  result.contraScore = world.contraScore ?? 0;
  result.contraLives = world.contraLives ?? 0;
  result.contraWeapon = world.contraWeapon ?? null;
  return result;
}
