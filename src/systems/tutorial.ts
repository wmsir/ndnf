import type { InputState } from '../types.ts';
import { getLocale, t, type Locale } from '../platform/i18n.ts';
import { inputBindings } from '../platform/input-bindings.ts';

/** Minimal view of the combat world the tutorial needs (keeps it testable headless). */
export interface TutorialWorldView {
  player: { skillCooldowns: Record<string, number> };
}

export type GuideHighlightTarget = 'joy' | 'attack' | 'skill' | 'dash';

export interface TutorialStepView {
  index: number;
  total: number;
  text: string;
  highlightTarget: GuideHighlightTarget;
}

export type TutorialStepId = 'move' | 'attack' | 'skill' | 'evade';

interface TutorialStep {
  readonly id: TutorialStepId;
  readonly keyboard: string;
  readonly touch: string;
  readonly highlightTarget: GuideHighlightTarget;
}

/** Resolves a tutorial prompt live from current keybinds + locale (`zh-CN` / `en-US`). */
export function formatTutorialStepText(
  id: TutorialStepId,
  touch: boolean,
  locale?: Locale,
): string {
  const loc = locale ?? getLocale();
  if (touch) {
    return t(`tutorial.${id}.touch`, undefined, loc);
  }
  return t(
    `tutorial.${id}.kb`,
    {
      move: inputBindings.formatMoveKeysHint(),
      attack: inputBindings.formatActionHint('attack'),
      jump: inputBindings.formatActionHint('jump'),
      dash: inputBindings.formatActionHint('dash'),
      skills: inputBindings.formatSkillKeysHint('kb', 'xbox', loc),
      awakening: inputBindings.formatActionHint('awakening'),
    },
    loc,
  );
}

function makeTutorialStep(id: TutorialStepId, highlightTarget: GuideHighlightTarget): TutorialStep {
  return {
    id,
    highlightTarget,
    get keyboard(): string {
      return formatTutorialStepText(id, false);
    },
    get touch(): string {
      return formatTutorialStepText(id, true);
    },
  };
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  makeTutorialStep('move', 'joy'),
  makeTutorialStep('attack', 'attack'),
  makeTutorialStep('skill', 'skill'),
  makeTutorialStep('evade', 'dash'),
];

/**
 * First-run combat tutorial. Watches player input and world state and advances
 * one step at a time; returns 'done' once every step is completed.
 */
export class TutorialTracker {
  private index = 0;
  private progress = 0;
  private lastAttack = false;
  private lastDash = false;
  private doneHold = 0;
  private readonly touch: boolean;

  constructor(touch: boolean) {
    this.touch = touch;
  }

  public get stepIndex(): number {
    return this.index;
  }

  public update(world: TutorialWorldView, input: InputState, dt: number): TutorialStepView | 'done' {
    if (this.index >= TUTORIAL_STEPS.length) return 'done';
    const step = TUTORIAL_STEPS[this.index];
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;

    let complete = false;
    switch (step.id) {
      case 'move':
        if (input.left || input.right || input.up || input.down) this.progress += safeDt;
        complete = this.progress >= 0.6;
        break;
      case 'attack':
        if (input.attack && !this.lastAttack) this.progress += 1;
        complete = this.progress >= 3;
        break;
      case 'skill':
        complete = Object.keys(world.player.skillCooldowns).length > 0;
        break;
      case 'evade':
        if (input.dash && !this.lastDash) this.progress += 1;
        complete = this.progress >= 1;
        break;
    }
    this.lastAttack = input.attack;
    this.lastDash = input.dash;

    if (complete) {
      // Short beat so the player sees the step tick over before the next prompt.
      this.doneHold += safeDt;
      if (this.doneHold >= 0.25) {
        this.index += 1;
        this.progress = 0;
        this.doneHold = 0;
        if (this.index >= TUTORIAL_STEPS.length) return 'done';
      }
    }

    const cur = TUTORIAL_STEPS[this.index];
    return {
      index: this.index,
      total: TUTORIAL_STEPS.length,
      text: formatTutorialStepText(cur.id, this.touch, getLocale()),
      highlightTarget: cur.highlightTarget,
    };
  }
}
