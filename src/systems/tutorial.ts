import type { InputState } from '../types.ts';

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

interface TutorialStep {
  id: 'move' | 'attack' | 'skill' | 'evade';
  keyboard: string;
  touch: string;
  highlightTarget: GuideHighlightTarget;
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'move',
    keyboard: '用 WASD 移动（双击方向键冲刺，Shift / 右键 极限闪避）',
    touch: '拖动左下摇杆移动，拉至外圈自动疾跑',
    highlightTarget: 'joy',
  },
  {
    id: 'attack',
    keyboard: '连按 J / 左键打出 4 段连招，Space / K 跳起后按 ↓+J 空中下劈',
    touch: '连点右下「普攻」打 4 段连招，滞空可点「下劈」',
    highlightTarget: 'attack',
  },
  {
    id: 'skill',
    keyboard: '普攻中按 1~5 接技能可触发 +15% 连携增伤（5 为觉醒奥义）',
    touch: '普攻后点技能 +15% 连携；滑指可瞄准，拖入右上可取消',
    highlightTarget: 'skill',
  },
  {
    id: 'evade',
    keyboard: '敌招前摇或红圈预警时按 Shift / 右键触发【极限闪避】（全方向无敌 + 慢镜必暴）',
    touch: '红圈或敌招前摇时点「闪避」触发【极限闪避】（无敌 + 慢镜必暴）',
    highlightTarget: 'dash',
  },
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
      text: this.touch ? cur.touch : cur.keyboard,
      highlightTarget: cur.highlightTarget,
    };
  }
}
