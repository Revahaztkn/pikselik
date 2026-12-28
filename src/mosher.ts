/**
 * Bozma kararları. Tarayıcıya bağlı değildir, bu yüzden doğrudan test edilir.
 *
 * Kodlayıcıdan sırayla paketler gelir: "key" resmin tamamını, "delta" yalnızca
 * önceki kareye göre değişimi taşır. next(), her paket için çözücüye hangi
 * paketlerin gideceğini söyler. Çözücü eksik ya da fazla değişim aldığında
 * elindeki eski resmi yeni hareketle sürükler; erime etkisi budur.
 */
export type Effect = "uzat" | "akit" | "kopar" | "parazit";

export interface Packet {
  type: "key" | "delta";
}

export class Mosher<P extends Packet> {
  private keyWanted = true;
  private hasPicture = false;
  private dirty = false;
  private skip = 0;
  private lastDelta: P | null = null;
  /** Parazitin geri çağırdığı son hareketler. */
  private recent: P[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  /** Bir sonraki ana kare bilerek istendi; geldiğinde resim temizlenecek. */
  expectKey() {
    this.keyWanted = true;
  }

  /** Sahne değişimini taşıyan paketleri at: eski resim kalır, yeni hareket biner. */
  skipNext(count: number) {
    this.skip = count;
  }

  reset() {
    this.keyWanted = true;
    this.hasPicture = false;
    this.dirty = false;
    this.skip = 0;
    this.lastDelta = null;
    this.recent = [];
  }

  next(packet: P, active: ReadonlySet<Effect>, strength: number): P[] {
    if (packet.type === "key") {
      // Kodlayıcı kendiliğinden ana kare üretirse bozulmuş resmi silmesin.
      const wanted = this.keyWanted || !this.hasPicture;
      if (!wanted && (this.dirty || this.skip > 0 || active.size > 0)) {
        this.dirty = true;
        if (this.skip > 0) this.skip--;
        return [];
      }
      this.keyWanted = false;
      this.hasPicture = true;
      this.dirty = false;
      this.lastDelta = null;
      this.recent = [];
      return [packet];
    }

    if (!this.hasPicture) return [];
    // İstenen ana kare yoldayken eski paketler normal akar, atlama beklemede kalır.
    if (this.skip > 0 && !this.keyWanted) {
      this.skip--;
      this.dirty = true;
      return [];
    }
    if (active.has("kopar")) {
      this.dirty = true;
      return [];
    }
    if (active.has("akit") && this.lastDelta) {
      this.dirty = true;
      return Array<P>(Math.max(1, Math.round(strength / 3))).fill(this.lastDelta);
    }
    this.lastDelta = packet;
    this.recent.push(packet);
    if (this.recent.length > 12) this.recent.shift();
    if (active.has("parazit")) {
      const chance = Math.min(0.85, 0.1 + strength * 0.07);
      const roll = this.random();
      if (roll < chance) {
        this.dirty = true;
        if (roll < chance * 0.35) return [];
        const old = this.recent[Math.floor(this.random() * this.recent.length)];
        return Array<P>(1 + Math.floor(this.random() * 3)).fill(old);
      }
    }
    if (active.has("uzat")) {
      this.dirty = true;
      return Array<P>(strength).fill(packet);
    }
    return [packet];
  }
}
