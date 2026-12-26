/**
 * A typed array that grows as it is written, for meshes whose size is not known beforehand. The corners of a
 * city run into millions of numbers, which plain arrays hold several times over while they are being built.
 */
export class Grow<A extends Float32Array | Float64Array | Int16Array | Uint32Array> {
  data: A
  length = 0
  private readonly make: new (length: number) => A
  constructor(make: new (length: number) => A, size = 1024) {
    this.make = make
    this.data = new make(size)
  }
  /** Makes room for `n` more numbers and says where they start. Read `data` only after asking. */
  room(n: number) {
    const at = this.length
    this.length += n
    if (this.length > this.data.length) {
      const more = new this.make(Math.max(this.length, this.data.length * 2))
      more.set(this.data)
      this.data = more
    }
    return at
  }
  /** What was written, as an array of just that length. */
  cut() {
    return this.data.slice(0, this.length) as A
  }
}
