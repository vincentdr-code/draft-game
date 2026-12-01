export const FIELD_WIDTH = 500;
export const FIELD_HEIGHT = 200;
const END_ZONE = 40;

export interface FieldController {
  /** Moves the ball to `yard` (0..100 from the offense's own goal). `rightward` is true for your drives. */
  moveBall(yard: number, rightward: boolean, durationMs: number): void;
  destroy(): void;
}

const toX = (yard: number, rightward: boolean) => {
  const x = END_ZONE + (yard / 100) * (FIELD_WIDTH - END_ZONE * 2);
  return rightward ? x : FIELD_WIDTH - x;
};

export async function createField(parent: HTMLElement, youColor: string, themColor: string): Promise<FieldController> {
  const Phaser = await import('phaser');
  const color = (hex: string) => Number.parseInt(hex.replace('#', ''), 16);

  let ball: { x: number } | undefined;
  let tweens: InstanceType<typeof Phaser.Scene>['tweens'] | undefined;
  // Latest requested position, kept so a moveBall that arrives before create() is not lost.
  let target = { yard: 25, rightward: true };

  class FieldScene extends Phaser.Scene {
    create() {
      for (let i = 0; i < 10; i++) {
        const w = (FIELD_WIDTH - END_ZONE * 2) / 10;
        this.add.rectangle(END_ZONE + w * i + w / 2, FIELD_HEIGHT / 2, w, FIELD_HEIGHT, i % 2 ? 0x11672f : 0x0f5a2a);
        this.add.rectangle(END_ZONE + w * i, FIELD_HEIGHT / 2, 2, FIELD_HEIGHT, 0xe8f7ff, 0.5);
      }
      this.add.rectangle(END_ZONE / 2, FIELD_HEIGHT / 2, END_ZONE, FIELD_HEIGHT, color(themColor), 0.7);
      this.add.rectangle(FIELD_WIDTH - END_ZONE / 2, FIELD_HEIGHT / 2, END_ZONE, FIELD_HEIGHT, color(youColor), 0.7);
      ball = this.add.ellipse(toX(target.yard, target.rightward), FIELD_HEIGHT / 2, 16, 10, 0xc98a4a).setStrokeStyle(2, 0xffffff);
      tweens = this.tweens;
    }
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: FIELD_WIDTH,
    height: FIELD_HEIGHT,
    pixelArt: true,
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: FieldScene,
  });

  return {
    moveBall(yard, rightward, durationMs) {
      target = { yard, rightward };
      if (!tweens || !ball) return;
      tweens.killTweensOf(ball);
      if (durationMs <= 0) ball.x = toX(yard, rightward);
      else tweens.add({ targets: ball, x: toX(yard, rightward), duration: durationMs, ease: 'Sine.easeInOut' });
    },
    destroy() {
      game.destroy(true);
    },
  };
}
