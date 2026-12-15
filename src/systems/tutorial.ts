import type { InputState } from '../types.ts';

/** Minimal view of the combat world the tutorial needs (keeps it testable headless). */
export interface TutorialWorldView {
  player: { skillCooldowns: Record<string, number> };
}

export interface TutorialStepView {
  index: number;
  total: number;
  text: string;
}

export interface TutorialStep {
  id: 'move' | 'attack' | 'skill' | 'evade';
  keyboard: string;
  touch: string;
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'move', keyboard: '用 WASD 移动角色', touch: '拖动左下摇杆移动角色' },
  { id: 'attack', keyboard: '按 J 普攻，连按打出连段', touch: '点右下「攻击」键，连点打出连段' },
  { id: 'skill', keyboard: '按 1~4 释放技能', touch: '点技能按钮释放技能' },
  { id: 'evade', keyboard: '按 Shift 闪避，闪避中无敌', touch: '点「闪避」键躲开攻击，闪避中无敌' },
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

  /** Keyboard/controller prompts that replace the default ones (custom keys, gamepad). */
  private readonly prompts: Partial<Record<TutorialStep['id'], string>>;

  constructor(touch: boolean, prompts: Partial<Record<TutorialStep['id'], string>> = {}) {
    this.touch = touch;
    this.prompts = prompts;
  }

  /** Swaps the prompts mid-tutorial, e.g. when the player picks up a controller. */
  public setPrompts(prompts: Partial<Record<TutorialStep['id'], string>>): void {
    Object.assign(this.prompts, prompts);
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
      text: this.touch ? cur.touch : this.prompts[cur.id] ?? cur.keyboard,
    };
  }
}
