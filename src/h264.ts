/**
 * H.264 paketleri sıra numarası (frame_num) taşır. Paket tekrarlandığında ya da
 * atıldığında numaralar şaşar ve bazı çözücüler akışı reddeder. Bu sınıf, çözücüye
 * giden her paketi baştan numaralar; görüntü verisine dokunmaz.
 */
interface Sps {
  frameNumBits: number;
  /** 0 ise sıra bilgisi (POC) pakette ayrıca yazılıdır. */
  pocLsbBits: number;
}

class Bits {
  pos = 0;
  constructor(readonly bytes: Uint8Array) {}
  bit() {
    const value = (this.bytes[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
    this.pos++;
    return value;
  }
  read(count: number) {
    let value = 0;
    while (count--) value = value * 2 + this.bit();
    return value;
  }
  golomb() {
    let zeros = 0;
    while (!this.bit()) if (++zeros > 31) throw new Error("Bozuk H.264 başlığı");
    return 2 ** zeros - 1 + this.read(zeros);
  }
  write(value: number, count: number) {
    while (count--) {
      const mask = 0x80 >> (this.pos & 7);
      if ((value >> count) & 1) this.bytes[this.pos >> 3] |= mask;
      else this.bytes[this.pos >> 3] &= ~mask;
      this.pos++;
    }
  }
}

/** 00 00 03 dizilerindeki koruma baytlarını çıkarır. */
export function unescapeNal(nal: Uint8Array) {
  const out = new Uint8Array(nal.length);
  let length = 0;
  let zeros = 0;
  for (const byte of nal) {
    if (zeros >= 2 && byte === 3) {
      zeros = 0;
      continue;
    }
    out[length++] = byte;
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return out.slice(0, length);
}

export function escapeNal(raw: Uint8Array) {
  const out = new Uint8Array(Math.ceil(raw.length * 1.5) + 1);
  let length = 0;
  let zeros = 0;
  for (const byte of raw) {
    if (zeros >= 2 && byte <= 3) {
      out[length++] = 3;
      zeros = 0;
    }
    out[length++] = byte;
    zeros = byte === 0 ? zeros + 1 : 0;
  }
  return out.slice(0, length);
}

export class H264Renumberer {
  private frameNum = 0;

  private constructor(private readonly lengthSize: number, private readonly sps: Sps) {}

  /** avcC açıklamasından kurulur; desteklenmeyen profilde null döner. */
  static from(description: AllowSharedBufferSource | undefined): H264Renumberer | null {
    if (!description) return null;
    const avcc = ArrayBuffer.isView(description)
      ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
      : new Uint8Array(description);
    // Yüksek profillerde başlık farklıdır; istediğimiz kodek hep Baseline (66).
    if (avcc[0] !== 1 || avcc[1] !== 66 || (avcc[5] & 31) < 1) return null;
    const size = (avcc[6] << 8) | avcc[7];
    const bits = new Bits(unescapeNal(avcc.subarray(8, 8 + size)));
    bits.pos = 32; // nal başlığı, profil, kısıtlar, seviye
    bits.golomb();
    const frameNumBits = bits.golomb() + 4;
    const pocType = bits.golomb();
    if (pocType === 1) return null;
    return new H264Renumberer((avcc[4] & 3) + 1, { frameNumBits, pocLsbBits: pocType === 0 ? bits.golomb() + 4 : 0 });
  }

  next(packet: Uint8Array): Uint8Array {
    const parts: Uint8Array[] = [];
    let reference = false;
    let offset = 0;
    while (offset + this.lengthSize <= packet.length) {
      let size = 0;
      for (let i = 0; i < this.lengthSize; i++) size = size * 256 + packet[offset++];
      let nal = packet.subarray(offset, offset + size);
      offset += size;
      const type = nal[0] & 31;
      if (type === 5) this.frameNum = 0;
      if (type === 1 || type === 5) {
        nal = this.renumber(nal, type === 5);
        reference ||= (nal[0] & 0x60) !== 0;
      }
      const prefix = new Uint8Array(4);
      new DataView(prefix.buffer).setUint32(0, nal.length);
      parts.push(prefix.subarray(4 - this.lengthSize), nal);
    }
    if (reference) this.frameNum++;
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }

  private renumber(nal: Uint8Array, idr: boolean) {
    const bits = new Bits(unescapeNal(nal));
    bits.pos = 8;
    bits.golomb(); // first_mb_in_slice
    bits.golomb(); // slice_type
    bits.golomb(); // pic_parameter_set_id
    bits.write(this.frameNum % 2 ** this.sps.frameNumBits, this.sps.frameNumBits);
    if (idr) bits.golomb(); // idr_pic_id
    if (this.sps.pocLsbBits) bits.write((this.frameNum * 2) % 2 ** this.sps.pocLsbBits, this.sps.pocLsbBits);
    return escapeNal(bits.bytes);
  }
}
