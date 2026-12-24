/**
 * Centralized Combat HUD Overlay Slot Contract & Single-Slot Priority Manager (v3.1.0).
 *
 * Guarantees that passive combat overlays NEVER stack into the central playfield
 * (`x: 12..88%`, `y: 22..78%` of `.stage-viewport`) on mobile viewports, and that
 * Awakening Ult casts automatically collapse lower-priority prompts.
 */

export type HudOverlaySlot = 'ribbon-top' | 'rail-l' | 'rail-r' | 'dock-bottom' | 'modal';

export type HudCenterBannerId =
  | 'multikill'
  | 'wave-banner'
  | 'coach'
  | 'challenge'
  | 'objective';

export type HudOverlayId =
  | 'cutin'
  | 'boss-intro'
  | HudCenterBannerId
  | 'tutorial'
  | 'training-bar'
  | 'go-banner';

export interface HudOverlaySpec {
  id: HudOverlayId;
  domId: string;
  slot: HudOverlaySlot;
  priority: number;
}

/** Canonical overlay registry inspected by both runtime HUD and static/live guards. */
export const HUD_OVERLAY_IDS: Readonly<Record<HudOverlayId, HudOverlaySpec>> = Object.freeze({
  cutin: { id: 'cutin', domId: 'hud-cutin', slot: 'ribbon-top', priority: 100 },
  'boss-intro': { id: 'boss-intro', domId: 'hud-boss-intro', slot: 'ribbon-top', priority: 90 },
  multikill: { id: 'multikill', domId: 'hud-multikill-pill', slot: 'dock-bottom', priority: 80 },
  'wave-banner': { id: 'wave-banner', domId: 'hud-wave-banner', slot: 'dock-bottom', priority: 70 },
  tutorial: { id: 'tutorial', domId: 'hud-tutorial', slot: 'dock-bottom', priority: 65 },
  coach: { id: 'coach', domId: 'hud-coach-pill', slot: 'dock-bottom', priority: 60 },
  'training-bar': { id: 'training-bar', domId: 'hud-training-bar', slot: 'dock-bottom', priority: 55 },
  challenge: { id: 'challenge', domId: 'hud-challenge', slot: 'dock-bottom', priority: 50 },
  'go-banner': { id: 'go-banner', domId: 'hud-go-banner', slot: 'rail-r', priority: 45 },
  objective: { id: 'objective', domId: 'hud-objective-pill', slot: 'dock-bottom', priority: 40 },
});

const CENTER_PRIORITY_ORDER: readonly HudCenterBannerId[] = [
  'multikill',
  'wave-banner',
  'coach',
  'challenge',
  'objective',
];

export type CenterBannerVisibility = Record<HudCenterBannerId, boolean>;

export interface CenterSlotResolveInput {
  isMobile: boolean;
  cutinVisible: boolean;
  bossIntroVisible?: boolean;
  tutorialVisible: boolean;
  tutorialCollapsed: boolean;
  minimalPrompts: boolean;
  suppressObjective?: boolean;
  trainingActive?: boolean;
  want: CenterBannerVisibility;
}

/**
 * Pure arbitration function for `.hud-center-stack` children.
 * - On mobile: enforces STRICT single-slot rendering (<= 1 visible child), yields to
 *   active `#hud-cutin` or expanded `#hud-tutorial`.
 * - On desktop: yields to active tutorial, hides low-priority prompts in minimal mode.
 */
export function resolveCenterStackSlots(input: CenterSlotResolveInput): CenterBannerVisibility {
  const out: CenterBannerVisibility = {
    multikill: false,
    'wave-banner': false,
    coach: false,
    challenge: false,
    objective: false,
  };

  if (input.isMobile) {
    // Ult ribbon, Boss intro nameplate, training dock, or expanded bottom tutorial owns the prompt lane — zero stacking.
    if (input.cutinVisible || input.bossIntroVisible) return out;
    if (input.trainingActive) return out;
    if (input.tutorialVisible && !input.tutorialCollapsed) return out;

    for (const id of CENTER_PRIORITY_ORDER) {
      if (!input.want[id]) continue;
      if (id === 'objective' && (input.minimalPrompts || input.suppressObjective)) continue;
      out[id] = true;
      break; // Strictly 1 active banner in `.hud-center-stack` on mobile
    }
    return out;
  }

  // Desktop: allow non-blocking stack except when tutorial is expanded or minimal prompts enabled
  if (input.tutorialVisible && !input.tutorialCollapsed) {
    out.challenge = input.want.challenge;
    return out;
  }

  out.multikill = input.want.multikill;
  out['wave-banner'] = input.want['wave-banner'];
  out.coach = input.want.coach;
  out.challenge = input.want.challenge;
  out.objective =
    input.want.objective &&
    !input.minimalPrompts &&
    !input.suppressObjective &&
    !input.want['wave-banner'];
  return out;
}

export class HudOverlayManager {
  private cutinActive = false;
  private cutinDismissed = false;
  private tutorialCollapsed = false;
  private tutorialAutoCollapsedByMinimal = false;
  private dismissedCoachText = '';
  private seenBossIntroId = '';
  private bossIntroUntilMs = 0;

  reset(minimalPrompts = false): void {
    this.cutinActive = false;
    this.cutinDismissed = false;
    this.tutorialCollapsed = minimalPrompts;
    this.tutorialAutoCollapsedByMinimal = minimalPrompts;
    this.dismissedCoachText = '';
    this.seenBossIntroId = '';
    this.bossIntroUntilMs = 0;
  }

  /**
   * Triggers a 2.2s non-occluding top-ribbon nameplate the first time a Boss id appears,
   * and returns whether the ribbon should currently be shown (yields immediately to Ult cut-in).
   */
  syncBossIntro(
    bossId: string | null,
    cutinVisible: boolean,
    nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now(),
    durationMs = 2200,
  ): boolean {
    if (!bossId) {
      this.seenBossIntroId = '';
      this.bossIntroUntilMs = 0;
      return false;
    }
    if (bossId !== this.seenBossIntroId) {
      this.seenBossIntroId = bossId;
      this.bossIntroUntilMs = nowMs + durationMs;
    }
    if (cutinVisible) return false;
    return nowMs < this.bossIntroUntilMs;
  }

  syncMinimalPrompts(minimalPrompts: boolean): void {
    if (minimalPrompts && !this.tutorialAutoCollapsedByMinimal) {
      this.tutorialAutoCollapsedByMinimal = true;
      this.tutorialCollapsed = true;
    } else if (!minimalPrompts && this.tutorialAutoCollapsedByMinimal) {
      this.tutorialAutoCollapsedByMinimal = false;
    }
  }

  /**
   * Tracks Awakening cut-in transitions. Starting a new cast resets manual dismiss
   * and auto-collapses active tutorial & coach prompts so gameplay stays unobstructed.
   */
  syncCutInTimer(active: boolean): { shouldAutoCollapse: boolean } {
    if (active && !this.cutinActive) {
      this.cutinActive = true;
      this.cutinDismissed = false;
      this.tutorialCollapsed = true;
      return { shouldAutoCollapse: true };
    }
    if (!active && this.cutinActive) {
      this.cutinActive = false;
      this.cutinDismissed = false;
    }
    return { shouldAutoCollapse: false };
  }

  dismissCutIn(): void {
    this.cutinDismissed = true;
  }

  isCutInDismissed(): boolean {
    return this.cutinDismissed;
  }

  isTutorialCollapsed(): boolean {
    return this.tutorialCollapsed;
  }

  setTutorialCollapsed(collapsed: boolean): void {
    this.tutorialCollapsed = collapsed;
  }

  toggleTutorialCollapsed(): boolean {
    this.tutorialCollapsed = !this.tutorialCollapsed;
    return this.tutorialCollapsed;
  }

  dismissCoach(text: string): void {
    this.dismissedCoachText = text;
  }

  isCoachDismissed(text: string): boolean {
    return Boolean(text && this.dismissedCoachText === text);
  }

  clearCoachDismissIfChanged(text: string): void {
    if (this.dismissedCoachText && text && text !== this.dismissedCoachText) {
      this.dismissedCoachText = '';
    }
  }

  resolveCenterStack(input: CenterSlotResolveInput): CenterBannerVisibility {
    return resolveCenterStackSlots(input);
  }
}
