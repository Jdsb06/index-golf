/**
 * Draws work as dots: the whole field is the query with no index, and the lit dots are
 * the work it takes now. Dots are to scale on every hole.
 */
export class Fairway {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.start = 1;
    this.lit = 0;
    this.still = matchMedia("(prefers-reduced-motion: reduce)");
    new ResizeObserver(() => this.draw(this.lit)).observe(canvas);
  }

  tee(strokes) {
    this.start = strokes;
    this.lit = strokes;
  }

  play(strokes) {
    cancelAnimationFrame(this.frame);
    const from = this.lit;
    const began = performance.now();
    const step = (now) => {
      const t = this.still.matches ? 1 : Math.min(1, (now - began) / 700);
      this.lit = from + (strokes - from) * (1 - (1 - t) ** 3);
      this.draw(this.lit);
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    step(began);
    const share = strokes / this.start;
    this.canvas.setAttribute("aria-label", `${share >= 0.995 ? "All" : share < 0.001 ? "Almost none" : `${(share * 100).toFixed(1)}%`} of the field is lit: the share of work this query needs now.`);
  }

  draw(strokes) {
    const { canvas, context } = this;
    const ratio = devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return;
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const gap = width < 500 ? 7 : 9;
    const columns = Math.floor(width / gap);
    const rows = Math.floor(height / gap);
    const total = columns * rows;
    // One dot at least: no query is free.
    const on = Math.max(1, Math.round(total * Math.min(1, strokes / this.start)));
    for (let i = 0; i < total; i += 1) {
      // Fill from the bottom, like a tee shot up the fairway.
      const row = rows - 1 - Math.floor(i / columns);
      context.fillStyle = i < on ? "#fffdf0" : "#2c6a4f";
      context.fillRect((i % columns) * gap + 2, row * gap + 2, gap - 5, gap - 5);
    }
  }
}
