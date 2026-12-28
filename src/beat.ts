/** Bas enerjisi kısa süreli ortalamanın belirgin üstüne çıkınca vuruş sayar. */
export class BeatDetector {
  private history: number[] = [];
  private lastBeat = -Infinity;

  push(energy: number, now: number): boolean {
    const average = this.history.reduce((a, b) => a + b, 0) / (this.history.length || 1);
    const ready = this.history.length >= 15;
    this.history.push(energy);
    if (this.history.length > 45) this.history.shift();
    if (!ready || energy < 0.08 || energy < average * 1.25 || now - this.lastBeat < 260) return false;
    this.lastBeat = now;
    return true;
  }
}
