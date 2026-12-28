import type { Clip } from "./plan";

export interface Snapshot {
  clips: Clip[];
  media: number[];
}

/** Geri al ve yinele. Değişmeyen durum kaydedilmez. */
export class History {
  private entries: string[] = [JSON.stringify({ clips: [], media: [] })];
  private at = 0;

  commit(snapshot: Snapshot) {
    const text = JSON.stringify(snapshot);
    if (text === this.entries[this.at]) return false;
    this.entries = [...this.entries.slice(Math.max(0, this.at - 98), this.at + 1), text];
    this.at = this.entries.length - 1;
    return true;
  }
  differs(snapshot: Snapshot) {
    return JSON.stringify(snapshot) !== this.entries[this.at];
  }
  reset(snapshot: Snapshot) {
    this.entries = [JSON.stringify(snapshot)];
    this.at = 0;
  }
  get canUndo() {
    return this.at > 0;
  }
  get canRedo() {
    return this.at < this.entries.length - 1;
  }
  undo = () => this.step(-1);
  redo = () => this.step(1);

  private step(by: number): { now: Snapshot; before: Snapshot } | null {
    if (!this.entries[this.at + by]) return null;
    const before = JSON.parse(this.entries[this.at]);
    this.at += by;
    return { now: JSON.parse(this.entries[this.at]), before };
  }
}
