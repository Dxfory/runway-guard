function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** 非负有理数。判定、拆单、护栏只用它，不用二进制浮点。 */
export class Q {
  readonly n: bigint;
  readonly d: bigint;

  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error("zero denominator");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
  }

  static zero(): Q {
    return new Q(0n, 1n);
  }

  static fromBig(n: bigint): Q {
    return new Q(n, 1n);
  }

  add(o: Q): Q {
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }

  sub(o: Q): Q {
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }

  mul(o: Q): Q {
    return new Q(this.n * o.n, this.d * o.d);
  }

  div(o: Q): Q {
    if (o.n === 0n) throw new Error("division by zero");
    return new Q(this.n * o.d, this.d * o.n);
  }

  abs(): Q {
    return new Q(this.n < 0n ? -this.n : this.n, this.d);
  }

  cmp(o: Q): number {
    const a = this.n * o.d;
    const b = o.n * this.d;
    if (a < b) return -1;
    if (a > b) return 1;
    return 0;
  }

  gt(o: Q): boolean {
    return this.cmp(o) > 0;
  }

  lt(o: Q): boolean {
    return this.cmp(o) < 0;
  }

  gte(o: Q): boolean {
    return this.cmp(o) >= 0;
  }

  eq(o: Q): boolean {
    return this.cmp(o) === 0;
  }

  max(o: Q): Q {
    return this.cmp(o) >= 0 ? this : o;
  }

  min(o: Q): Q {
    return this.cmp(o) <= 0 ? this : o;
  }

  /** 非负有理数向下取整。 */
  floor(): bigint {
    if (this.n < 0n) {
      if (this.n % this.d === 0n) return this.n / this.d;
      return this.n / this.d - 1n;
    }
    return this.n / this.d;
  }

  toString(): string {
    return `${this.n.toString()}/${this.d.toString()}`;
  }
}

export function parseDecimal(input: string): Q {
  const s = input.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`bad decimal: ${input}`);
  const neg = s.startsWith("-");
  const body = neg ? s.slice(1) : s;
  const [whole, frac = ""] = body.split(".");
  const n = BigInt((whole + frac).replace(/^0+(?=\d)/, "") || "0");
  const d = 10n ** BigInt(frac.length);
  const q = new Q(n, d);
  return neg ? new Q(-q.n, q.d) : q;
}

export const MICRO = 1_000_000n;

export function usdToMicro(usd: Q): bigint {
  return usd.mul(Q.fromBig(MICRO)).floor();
}

export function formatUsdMicro(micro: bigint): string {
  const neg = micro < 0n;
  const v = neg ? -micro : micro;
  const whole = v / MICRO;
  let frac = (v % MICRO).toString().padStart(6, "0");
  frac = frac.replace(/0+$/, "");
  const body = frac.length > 0 ? `${whole.toString()}.${frac}` : whole.toString();
  return `${neg ? "-" : ""}${body} USD`;
}

export function formatBase(amount: bigint): string {
  return `${amount.toString()} base`;
}

export function formatFraction(q: Q): string {
  return q.toString();
}
