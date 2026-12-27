/* Runs inside a browser page. Turns scans and drawn noise into two strips of 512 px tiles:
   colour (stored as half the ratio to its own average, so any tint can be applied) and normal + roughness. */
export async function surfaces(url) {
  const S = 512
  let state = 7
  const rnd = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0), state / 4294967296)
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const enc = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
  const load = async (name, turn) => {
    const img = new Image()
    img.src = url + name
    await img.decode()
    const c = new OffscreenCanvas(S, S)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.imageSmoothingQuality = 'high'
    if (turn) {
      g.translate(S, 0)
      g.rotate(Math.PI / 2)
    }
    g.drawImage(img, 0, 0, S, S)
    return g.getImageData(0, 0, S, S).data
  }
  /** Repeating value noise, `n` cells across and `m` down. */
  const noise = (n, m = n) => {
    const v = Float32Array.from({ length: n * m }, rnd)
    const out = new Float32Array(S * S)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * n,
          fy = (y / S) * m
        const i = fx | 0,
          j = fy | 0
        let a = fx - i,
          b = fy - j
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        const at = (p, q) => v[(q % m) * n + (p % n)]
        out[y * S + x] =
          (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
          (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      }
    return out
  }
  const mix = (...parts) => {
    const out = new Float32Array(S * S)
    for (const [f, k] of parts) for (let i = 0; i < out.length; i++) out[i] += (f[i] - 0.5) * k
    return out
  }
  const lines = (count, length, wide, bent = 1) => {
    const c = new OffscreenCanvas(S, S)
    const g = c.getContext('2d')
    g.fillStyle = '#000'
    g.fillRect(0, 0, S, S)
    for (let n = 0; n < count; n++) {
      const x = rnd() * S,
        y = rnd() * S,
        a = (rnd() - 0.5) * Math.PI * bent,
        l = length * (0.2 + rnd())
      g.strokeStyle = `rgba(255,255,255,${0.15 + 0.85 * rnd() ** 2})`
      g.lineWidth = wide * (0.4 + rnd())
      for (const ox of [-S, 0, S])
        for (const oy of [-S, 0, S]) {
          g.beginPath()
          g.moveTo(x + ox, y + oy)
          g.quadraticCurveTo(
            x + ox + Math.cos(a) * l * 0.5 + 4,
            y + oy + Math.sin(a) * l * 0.5,
            x + ox + Math.cos(a) * l,
            y + oy + Math.sin(a) * l,
          )
          g.stroke()
        }
    }
    const d = g.getImageData(0, 0, S, S).data
    return Float32Array.from({ length: S * S }, (_, i) => d[i * 4] / 255)
  }
  const names = []
  const cols = [],
    auxs = []
  const put = (name, col, aux) => (names.push(name), cols.push(col), auxs.push(aux))
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)))
  const scan = async (name, file, { turn = false, flat = 0, contrast = 1, rough = 1, chroma = 1 } = {}) => {
    const d = await load(`${file}_diff.jpg`, turn)
    const n = await load(`${file}_nor_gl.jpg`, turn)
    const r = await load(`${file}_rough.jpg`, turn)
    const L = new Float32Array(S * S * 3)
    const mean = [0, 0, 0]
    for (let i = 0; i < S * S; i++)
      for (let k = 0; k < 3; k++) mean[k] += (L[i * 3 + k] = lin(d[i * 4 + k] / 255)) / (S * S)
    // Broad light and dark areas repeat visibly, so they are evened out.
    const B = 16
    const low = new Float32Array(B * B * 3)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++)
        for (let k = 0; k < 3; k++)
          low[(((y * B) / S) | 0) * B * 3 + (((x * B) / S) | 0) * 3 + k] +=
            L[(y * S + x) * 3 + k] / (S / B) ** 2
    const lowAt = (x, y, k) => {
      const fx = (x / S) * B - 0.5 + B,
        fy = (y / S) * B - 0.5 + B
      const i = fx | 0,
        j = fy | 0,
        a = fx - i,
        b = fy - j
      const at = (p, q) => low[((q % B) * B + (p % B)) * 3 + k]
      return (
        (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
      )
    }
    const col = new Uint8ClampedArray(S * S * 4),
      aux = new Uint8ClampedArray(S * S * 4)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x
        const q = [0, 1, 2].map((k) => {
          const base = mean[k] * (1 - flat) + lowAt(x, y, k) * flat
          return (L[i * 3 + k] / base) ** contrast
        })
        const grey = (q[0] + q[1] + q[2]) / 3
        for (let k = 0; k < 3; k++)
          col[i * 4 + k] = clamp(enc(Math.min(1, (grey + (q[k] - grey) * chroma) * 0.5)) * 255)
        let nx = n[i * 4],
          ny = n[i * 4 + 1]
        // A quarter turn of the picture turns the slopes as well.
        if (turn) [nx, ny] = [ny, 255 - nx]
        aux[i * 4] = nx
        aux[i * 4 + 1] = ny
        aux[i * 4 + 2] = clamp(r[i * 4] * rough)
        col[i * 4 + 3] = aux[i * 4 + 3] = 255
      }
    put(name, col, aux)
  }
  /** Tile from drawn fields: tone and height are centred on 0, roughness on 0..1. */
  const drawn = (name, tone, height, bump, rough) => {
    const col = new Uint8ClampedArray(S * S * 4),
      aux = new Uint8ClampedArray(S * S * 4)
    const h = (x, y) => height[((y + S) % S) * S + ((x + S) % S)]
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x
        const t = tone[i]
        const v = Array.isArray(t) ? t : [t, t, t]
        for (let k = 0; k < 3; k++)
          col[i * 4 + k] = clamp(enc(Math.max(0, Math.min(1, 0.5 * (1 + v[k])))) * 255)
        const dx = (h(x - 1, y) - h(x + 1, y)) * bump,
          dy = (h(x, y + 1) - h(x, y - 1)) * bump
        const l = 1 / Math.hypot(dx, dy, 1)
        aux[i * 4] = clamp((dx * l * 0.5 + 0.5) * 255)
        aux[i * 4 + 1] = clamp((dy * l * 0.5 + 0.5) * 255)
        aux[i * 4 + 2] = clamp(rough[i] * 255)
        col[i * 4 + 3] = aux[i * 4 + 3] = 255
      }
    put(name, col, aux)
  }
  const map = (f, g) => Float32Array.from(f, g)
  const fine = noise(256),
    small = noise(128),
    mid = noise(32),
    big = noise(7),
    huge = noise(4)
  const scratch = lines(150, 60, 0.9)

  const smudge = mix([big, 0.5], [mid, 0.3], [small, 0.2])
  drawn(
    'paint',
    map(smudge, (v, i) => v * 0.22 - scratch[i] * 0.05 + (fine[i] - 0.5) * 0.03),
    mix([small, 0.5], [fine, 0.35], [mid, 0.4]),
    0.55,
    map(smudge, (v, i) => 0.5 + v * 0.35 + scratch[i] * 0.2),
  )
  const brush = mix([noise(6, 256), 0.6], [noise(24, 512), 0.5])
  drawn(
    'steel',
    map(brush, (v, i) => v * 0.2 + smudge[i] * 0.3 - scratch[i] * 0.1),
    map(brush, (v, i) => v + scratch[i] * 0.4),
    0.5,
    map(brush, (v, i) => 0.5 + v * 0.25 + smudge[i] * 0.5),
  )
  await scan('rust', 'rust_coarse_01', { flat: 0.75, contrast: 1.2 })
  await scan('timber', 'rough_wood', { turn: true, flat: 0.5 })
  await scan('ply', 'plywood', { flat: 0.4, contrast: 1.15 })
  await scan('concrete', 'concrete_floor_worn_02', { flat: 0.6, contrast: 1.25 })
  // Moulded plastic: small rounded pebbles.
  const cells = Array.from({ length: 2600 }, () => [rnd() * S, rnd() * S])
  const pebble = new Float32Array(S * S).fill(1)
  for (const [cx, cy] of cells)
    for (let dy = -9; dy <= 9; dy++)
      for (let dx = -9; dx <= 9; dx++) {
        const x = (Math.floor(cx) + dx + S) % S,
          y = (Math.floor(cy) + dy + S) % S
        const d = Math.hypot(dx + Math.floor(cx) - cx, dy + Math.floor(cy) - cy) / 8
        const i = y * S + x
        pebble[i] = Math.min(pebble[i], d)
      }
  drawn(
    'plastic',
    map(smudge, (v, i) => v * 0.16 - pebble[i] * 0.05 + scratch[i] * 0.12),
    map(pebble, (v) => -v * v),
    0.9,
    map(smudge, (v, i) => 0.55 + v * 0.25 + pebble[i] * 0.1),
  )
  await scan('cloth', 'denim_fabric_04', { flat: 0.8, contrast: 1.1, chroma: 0.3 })
  await scan('vinyl', 'leather_white', { flat: 0.8, contrast: 1.6 })
  const fibre = lines(1400, 18, 0.7, 2)
  const flute = Float32Array.from(
    { length: S * S },
    (_, i) => Math.sin((((i / S) | 0) / S) * Math.PI * 2 * 40) * 0.5,
  )
  drawn(
    'carton',
    map(smudge, (v, i) => v * 0.2 + flute[i] * 0.045 + (fibre[i] - 0.2) * 0.07 + (fine[i] - 0.5) * 0.06),
    map(flute, (v, i) => v * 1.5 + (small[i] - 0.5) * 0.5),
    0.35,
    map(fine, (v) => 0.86 + v * 0.08),
  )
  await scan('veneer', 'wood_table_worn', { flat: 0.5, contrast: 0.9, rough: 0.9 })
  await scan('soil', 'farm_soil', { flat: 0.7, contrast: 1.5 })
  // One leaf fills the tile: base at u = 0, tip at u = 1, rib along v = 0.5.
  const vein = Float32Array.from({ length: S * S }, (_, i) => {
    const u = (i % S) / S,
      v = Math.abs(((i / S) | 0) / S - 0.5) * 2
    const side = Math.abs(((((u * 9 - v * 2.1 + 20) % 1) + 1) % 1) - 0.5) * 2
    return Math.max(Math.exp(-((v / 0.035) ** 2)), 0.55 * Math.max(0, 1 - side / 0.13) * (1 - v * 0.5))
  })
  drawn(
    'leaf',
    Array.from(vein, (v, i) => {
      const edge = Math.abs(((i / S) | 0) / S - 0.5) * 2
      const t = v * 0.42 + smudge[i] * 0.55 + (small[i] - 0.5) * 0.12
      const dry = Math.max(0, edge - 0.86) * 4 * mid[i]
      return [t + dry * 1.6, t + dry * 0.2, t - dry * 0.3]
    }),
    map(vein, (v, i) => -v * 2 + (mid[i] - 0.5) * 1.4),
    0.8,
    map(vein, (v, i) => 0.42 + v * 0.2 + (small[i] - 0.5) * 0.15),
  )
  // Masks, not a surface: rust bloom, scratches, dust. The colour half holds woven webbing.
  const bloom = await load('rusty_metal_02_diff.jpg')
  const long = lines(260, 90, 1.1)
  const weave = Float32Array.from({ length: S * S }, (_, i) => {
    const x = i % S,
      y = (i / S) | 0
    return (
      Math.sin((x / S) * Math.PI * 64 + (((y / 16) | 0) % 2) * Math.PI) *
      0.5 *
      Math.abs(Math.sin((y / 16) * Math.PI))
    )
  })
  const col = new Uint8ClampedArray(S * S * 4),
    aux = new Uint8ClampedArray(S * S * 4)
  for (let i = 0; i < S * S; i++) {
    const v = clamp(enc(0.5 * (1 + weave[i] * 0.5 + smudge[i] * 0.3)) * 255)
    col.set([v, v, v, 255], i * 4)
    const sat = (bloom[i * 4] - bloom[i * 4 + 2]) / Math.max(1, bloom[i * 4])
    aux.set([clamp(sat * 255), clamp(long[i] * 255), clamp((0.5 + smudge[i] * 1.3) * 255), 255], i * 4)
  }
  put('webbing', col, aux)

  const strip = async (tiles) => {
    const c = new OffscreenCanvas(S, S * tiles.length)
    const g = c.getContext('2d')
    tiles.forEach((t, i) => g.putImageData(new ImageData(t, S, S), 0, i * S))
    const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let s = ''
    for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768))
    return btoa(s)
  }
  return { names, col: await strip(cols), aux: await strip(auxs) }
}
