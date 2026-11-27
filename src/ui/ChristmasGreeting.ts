interface StrokeEntry {
  path: SVGPathElement;
  length: number;
  width: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const STROKE_SPEED_PX_PER_SEC = 440;
const PEN_LIFT_PAUSE_SEC = 0.06;

const CALLIGRAPHY_STROKES: Array<{ d: string; width: number }> = [
  // 1. 左侧花式入笔卷曲装饰
  {
    d: 'M 34 98 C 22 72, 56 54, 72 78 C 82 94, 62 114, 48 98 C 42 90, 62 76, 84 96',
    width: 3.1,
  },
  // 2. 花体大写 M
  {
    d: 'M 84 96 C 92 66, 98 34, 108 32 C 114 32, 110 74, 104 108 C 114 70, 126 36, 138 34 C 146 34, 140 76, 134 108 C 146 72, 158 38, 168 38 C 176 38, 166 86, 168 104 C 170 110, 178 106, 184 96',
    width: 4.1,
  },
  // 3. 连写花体 e-r-r-y
  {
    d: 'M 184 96 C 192 86, 206 76, 202 74 C 192 74, 184 92, 192 106 C 198 112, 210 104, 218 88 C 224 76, 228 72, 232 76 C 238 78, 240 74, 238 94 C 236 106, 242 110, 250 94 C 256 76, 260 72, 264 76 C 270 78, 272 74, 270 94 C 268 106, 274 110, 284 92 C 290 76, 294 74, 294 94 C 294 108, 304 108, 312 88 C 316 74, 318 74, 314 104 C 310 128, 302 148, 290 144 C 280 140, 292 120, 336 96',
    width: 3.6,
  },
  // 4. 花体大写 C
  {
    d: 'M 442 46 C 430 28, 396 32, 382 64 C 370 92, 384 114, 412 110 C 426 108, 436 100, 444 92',
    width: 4.1,
  },
  // 5. 连写花体 h-r-i-s-t-m-a-s + 右侧收笔飞白
  {
    d: 'M 444 92 C 462 72, 478 44, 476 32 C 474 24, 464 34, 462 64 L 458 108 C 464 86, 478 72, 486 76 C 492 80, 486 102, 492 108 C 498 110, 506 100, 512 88 C 518 76, 522 72, 526 76 C 532 78, 534 74, 532 94 C 530 106, 536 110, 544 92 C 548 80, 552 74, 550 94 C 548 106, 554 110, 564 94 C 572 80, 582 74, 588 78 C 594 84, 594 104, 578 108 C 570 108, 574 96, 600 88 C 610 70, 620 42, 622 36 C 620 56, 616 86, 616 102 C 616 110, 624 108, 634 94 C 640 76, 646 74, 646 96 L 644 108 C 650 82, 662 74, 668 78 C 674 82, 670 102, 670 108 C 676 82, 688 74, 694 78 C 700 82, 696 102, 698 108 C 704 110, 712 100, 718 90 C 726 76, 744 72, 748 84 C 750 96, 734 110, 724 106 C 716 102, 724 80, 746 76 C 748 92, 748 106, 754 108 C 760 108, 766 100, 774 90 C 784 78, 794 72, 800 78 C 806 86, 804 106, 788 108 C 780 108, 786 96, 812 94 C 828 92, 842 84, 852 72',
    width: 3.6,
  },
  // 6. 字母 i 顶星点
  {
    d: 'M 551 54 C 554 50, 559 54, 555 58 C 552 60, 548 56, 551 54',
    width: 4.0,
  },
  // 7. 字母 t 飘逸横划
  {
    d: 'M 590 66 C 612 60, 634 62, 652 56',
    width: 3.3,
  },
  // 8. 底部优雅花体下划线收尾
  {
    d: 'M 190 148 C 360 156, 560 132, 785 136 C 815 137, 836 128, 822 118',
    width: 2.6,
  },
];

const SPARKLE_STARS: Array<{ x: number; y: number; size: number }> = [
  { x: 42, y: 54, size: 7 },
  { x: 356, y: 40, size: 6.5 },
  { x: 866, y: 58, size: 8 },
  { x: 838, y: 118, size: 5.5 },
];

export class ChristmasGreeting {
  private readonly root: HTMLDivElement;
  private readonly strokes: StrokeEntry[] = [];
  private readonly penTipGroup: SVGGElement;
  private readonly sparklesGroup: SVGGElement;
  private readonly mainPathsGroup: SVGGElement;

  private isVisible = false;
  private isWriting = false;
  private isCompleted = false;
  private activeStrokeIndex = 0;
  private drawnOnCurrentStroke = 0;
  private pauseRemaining = 0;

  constructor(container: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className =
      'pointer-events-none fixed inset-x-0 top-5 z-10 flex justify-center px-4 ' +
      'md:pl-[336px] opacity-0 -translate-y-2 transition-[padding,opacity,transform] duration-500 ease-out';

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 960 180');
    svg.setAttribute('class', 'w-[min(86vw,680px)] max-w-full overflow-visible');
    svg.setAttribute('aria-label', 'Merry Christmas');

    // 渐变与发光滤镜定义
    const defs = document.createElementNS(SVG_NS, 'defs');

    const grad = document.createElementNS(SVG_NS, 'linearGradient');
    grad.setAttribute('id', 'merry-gold-grad');
    grad.setAttribute('x1', '0%');
    grad.setAttribute('y1', '0%');
    grad.setAttribute('x2', '100%');
    grad.setAttribute('y2', '15%');

    const stops: Array<[string, string]> = [
      ['0%', '#fde68a'],
      ['28%', '#fff8e7'],
      ['62%', '#ffd166'],
      ['100%', '#f9a8d4'],
    ];
    for (const [offset, color] of stops) {
      const stop = document.createElementNS(SVG_NS, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', color);
      grad.appendChild(stop);
    }

    const filter = document.createElementNS(SVG_NS, 'filter');
    filter.setAttribute('id', 'merry-glow');
    filter.setAttribute('x', '-20%');
    filter.setAttribute('y', '-30%');
    filter.setAttribute('width', '140%');
    filter.setAttribute('height', '160%');

    const blur = document.createElementNS(SVG_NS, 'feGaussianBlur');
    blur.setAttribute('in', 'SourceGraphic');
    blur.setAttribute('stdDeviation', '3.2');
    blur.setAttribute('result', 'blur');

    const merge = document.createElementNS(SVG_NS, 'feMerge');
    const mergeBlur = document.createElementNS(SVG_NS, 'feMergeNode');
    mergeBlur.setAttribute('in', 'blur');
    const mergeSrc = document.createElementNS(SVG_NS, 'feMergeNode');
    mergeSrc.setAttribute('in', 'SourceGraphic');
    merge.append(mergeBlur, mergeSrc);
    filter.append(blur, merge);

    defs.append(grad, filter);
    svg.appendChild(defs);

    // 笔画层
    this.mainPathsGroup = document.createElementNS(SVG_NS, 'g');
    this.mainPathsGroup.setAttribute('filter', 'url(#merry-glow)');

    for (const strokeSpec of CALLIGRAPHY_STROKES) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', strokeSpec.d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'url(#merry-gold-grad)');
      path.setAttribute('stroke-width', String(strokeSpec.width));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      this.mainPathsGroup.appendChild(path);

      const length = path.getTotalLength();
      path.style.strokeDasharray = `${length}`;
      path.style.strokeDashoffset = `${length}`;
      this.strokes.push({ path, length, width: strokeSpec.width });
    }
    svg.appendChild(this.mainPathsGroup);

    // 书写完成后淡入的点缀四角星芒
    this.sparklesGroup = document.createElementNS(SVG_NS, 'g');
    this.sparklesGroup.setAttribute('filter', 'url(#merry-glow)');
    this.sparklesGroup.style.opacity = '0';
    this.sparklesGroup.style.transition = 'opacity 0.6s ease';

    for (const sp of SPARKLE_STARS) {
      const star = document.createElementNS(SVG_NS, 'path');
      const s = sp.size;
      const d = `M ${sp.x} ${sp.y - s} Q ${sp.x} ${sp.y} ${sp.x + s} ${sp.y} Q ${sp.x} ${sp.y} ${sp.x} ${sp.y + s} Q ${sp.x} ${sp.y} ${sp.x - s} ${sp.y} Q ${sp.x} ${sp.y} ${sp.x} ${sp.y - s} Z`;
      star.setAttribute('d', d);
      star.setAttribute('fill', '#fff5cc');
      this.sparklesGroup.appendChild(star);
    }
    svg.appendChild(this.sparklesGroup);

    // 实时书写笔尖星光点
    this.penTipGroup = document.createElementNS(SVG_NS, 'g');
    this.penTipGroup.setAttribute('filter', 'url(#merry-glow)');
    this.penTipGroup.style.display = 'none';

    const outerOrb = document.createElementNS(SVG_NS, 'circle');
    outerOrb.setAttribute('r', '7.5');
    outerOrb.setAttribute('fill', '#fde68a');
    outerOrb.setAttribute('opacity', '0.55');

    const innerStar = document.createElementNS(SVG_NS, 'path');
    innerStar.setAttribute('d', 'M 0 -9 Q 0 0 9 0 Q 0 0 0 9 Q 0 0 -9 0 Q 0 0 0 -9 Z');
    innerStar.setAttribute('fill', '#ffffff');

    this.penTipGroup.append(outerOrb, innerStar);
    svg.appendChild(this.penTipGroup);

    this.root.appendChild(svg);
    container.appendChild(this.root);
  }

  public startWriting(): void {
    this.isVisible = true;
    this.isWriting = true;
    this.isCompleted = false;
    this.activeStrokeIndex = 0;
    this.drawnOnCurrentStroke = 0;
    this.pauseRemaining = 0;

    for (const entry of this.strokes) {
      entry.path.style.strokeDasharray = `${entry.length}`;
      entry.path.style.strokeDashoffset = `${entry.length}`;
    }

    this.sparklesGroup.style.opacity = '0';
    this.mainPathsGroup.style.opacity = '1';
    this.penTipGroup.style.display = '';
    this.updatePenTipPosition();

    this.root.classList.remove('opacity-0', '-translate-y-2');
    this.root.classList.add('opacity-100', 'translate-y-0');
  }

  public hide(): void {
    this.isVisible = false;
    this.isWriting = false;
    this.penTipGroup.style.display = 'none';
    this.root.classList.remove('opacity-100', 'translate-y-0');
    this.root.classList.add('opacity-0', '-translate-y-2');
  }

  public setPanelCollapsed(collapsed: boolean): void {
    this.root.classList.toggle('md:pl-[336px]', !collapsed);
  }

  public update(elapsedTime: number, delta: number): void {
    if (!this.isVisible) return;

    if (this.isWriting) {
      if (this.pauseRemaining > 0) {
        this.pauseRemaining = Math.max(0, this.pauseRemaining - delta);
        return;
      }

      let remainingDelta = delta;
      while (remainingDelta > 0 && this.activeStrokeIndex < this.strokes.length) {
        const entry = this.strokes[this.activeStrokeIndex];
        const progress = entry.length > 0 ? this.drawnOnCurrentStroke / entry.length : 1;
        // 起笔略舒展、中段流畅、收笔柔和
        const speedFactor = 0.72 + 0.52 * Math.sin(progress * Math.PI);
        const step = STROKE_SPEED_PX_PER_SEC * speedFactor * remainingDelta;
        const leftOnStroke = entry.length - this.drawnOnCurrentStroke;

        if (step >= leftOnStroke) {
          this.drawnOnCurrentStroke = entry.length;
          entry.path.style.strokeDashoffset = '0';
          const consumedTime = leftOnStroke / (STROKE_SPEED_PX_PER_SEC * speedFactor);
          remainingDelta = Math.max(0, remainingDelta - consumedTime);

          this.activeStrokeIndex++;
          this.drawnOnCurrentStroke = 0;

          if (this.activeStrokeIndex < this.strokes.length) {
            // 断笔处短暂停顿，模拟真实落笔感
            this.pauseRemaining = PEN_LIFT_PAUSE_SEC;
            break;
          }
        } else {
          this.drawnOnCurrentStroke += step;
          entry.path.style.strokeDashoffset = `${entry.length - this.drawnOnCurrentStroke}`;
          remainingDelta = 0;
        }
      }

      if (this.activeStrokeIndex >= this.strokes.length) {
        this.isWriting = false;
        this.isCompleted = true;
        this.penTipGroup.style.display = 'none';
        this.sparklesGroup.style.opacity = '0.92';
      } else {
        this.updatePenTipPosition();
      }
    } else if (this.isCompleted) {
      // 书写完成后的星光呼吸微闪
      const pulse = 0.86 + 0.14 * Math.sin(elapsedTime * 2.1);
      this.mainPathsGroup.style.opacity = pulse.toFixed(3);
      this.sparklesGroup.style.opacity = (0.55 + 0.4 * Math.sin(elapsedTime * 3.0)).toFixed(3);
    }
  }

  private updatePenTipPosition(): void {
    const entry = this.strokes[this.activeStrokeIndex];
    if (!entry) return;
    const clampedLen = Math.min(entry.length, Math.max(0, this.drawnOnCurrentStroke));
    const pt = entry.path.getPointAtLength(clampedLen);
    this.penTipGroup.setAttribute('transform', `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)})`);
  }

  public dispose(): void {
    this.root.remove();
  }
}
