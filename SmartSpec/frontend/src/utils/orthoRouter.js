/**
 * Định tuyến đường gấp khúc vuông góc tránh các hình chữ nhật (thẻ bảng trong sơ đồ CSDL).
 *
 * Cách làm: lưới thưa ("orthogonal visibility grid") lấy toạ độ từ mép các vật cản nới ra một khoảng `margin`
 * cộng hai điểm ra/vào; tìm đường A* trên lưới, chi phí = độ dài + phạt mỗi lần rẽ, nên đường ngắn và ít gấp.
 * Chỉ xét vật cản nằm gần hai đầu (khung bao nới thêm `reach`) để mỗi đường tính nhanh khi kéo thả.
 *
 * route(start, end, boxes) — start/end: { x, y, dir: 'L' | 'R' | 'U' | 'D' } (hướng đi ra khỏi thẻ);
 * boxes: [{ x, y, w, h }]. Trả về mảng điểm [{x,y}] từ start tới end, hoặc null nếu không tìm được.
 */
const DIRS = { R: [1, 0], L: [-1, 0], D: [0, 1], U: [0, -1] }
const KEYS = ['R', 'L', 'D', 'U']

export function route(start, end, boxes, { margin = 16, bend = 36, reach = 420 } = {}) {
  const out = (p, d) => ({ x: p.x + DIRS[p.dir][0] * d, y: p.y + DIRS[p.dir][1] * d })
  const s1 = out(start, margin)
  const e1 = out(end, margin)

  const minX = Math.min(s1.x, e1.x) - reach
  const maxX = Math.max(s1.x, e1.x) + reach
  const minY = Math.min(s1.y, e1.y) - reach
  const maxY = Math.max(s1.y, e1.y) + reach
  const obs = boxes.filter((b) => b.x < maxX && b.x + b.w > minX && b.y < maxY && b.y + b.h > minY)

  const xsSet = new Set([s1.x, e1.x])
  const ysSet = new Set([s1.y, e1.y])
  for (const b of obs) {
    xsSet.add(b.x - margin).add(b.x + b.w + margin)
    ysSet.add(b.y - margin).add(b.y + b.h + margin)
  }
  const withMid = (set) => {
    const a = [...set].sort((p, q) => p - q)
    const r = [a[0]]
    for (let i = 1; i < a.length; i++) {
      if (a[i] - a[i - 1] > 2 * margin) r.push((a[i] + a[i - 1]) / 2) // kênh giữa hai thẻ: đường đi chính giữa
      if (a[i] - r[r.length - 1] > 0.5) r.push(a[i])
    }
    return r.sort((p, q) => p - q)
  }
  const xs = withMid(xsSet)
  const ys = withMid(ysSet)
  const W = xs.length
  const H = ys.length

  const inside = (x, y) => obs.some((b) => x > b.x - margin + 1 && x < b.x + b.w + margin - 1 && y > b.y - margin + 1 && y < b.y + b.h + margin - 1)
  const free = new Uint8Array(W * H)
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) free[j * W + i] = inside(xs[i], ys[j]) ? 0 : 1
  const near = (arr, v) => arr.reduce((bi, a, i) => (Math.abs(a - v) < Math.abs(arr[bi] - v) ? i : bi), 0)
  const si = near(xs, s1.x) + near(ys, s1.y) * W
  const ei = near(xs, e1.x) + near(ys, e1.y) * W
  free[si] = 1
  free[ei] = 1

  // A*: trạng thái = (nút, hướng vừa đi)
  const N = W * H * 4
  const g = new Float64Array(N).fill(Infinity)
  const prev = new Int32Array(N).fill(-1)
  const heap = new MinHeap()
  const h = (n) => Math.abs(xs[n % W] - e1.x) + Math.abs(ys[(n / W) | 0] - e1.y)
  const sd = KEYS.indexOf(start.dir)
  g[si * 4 + sd] = 0
  heap.push(si * 4 + sd, h(si))
  const finalDir = KEYS.indexOf({ L: 'R', R: 'L', U: 'D', D: 'U' }[end.dir]) // hướng đi vào thẻ đích
  let best = -1
  let bestCost = Infinity
  while (heap.size) {
    const [st, f] = heap.pop()
    if (f >= bestCost) break
    const node = st >> 2
    const dir = st & 3
    const cost = g[st]
    if (node === ei) {
      const total = cost + (dir === finalDir ? 0 : bend)
      if (total < bestCost) { bestCost = total; best = st }
      continue
    }
    const i = node % W
    const j = (node / W) | 0
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = DIRS[KEYS[d]]
      if (dx === -DIRS[KEYS[dir]][0] && dy === -DIRS[KEYS[dir]][1]) continue // không quay đầu
      const ni = i + dx
      const nj = j + dy
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue
      const nn = nj * W + ni
      if (!free[nn]) continue
      const nc = cost + Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]) + (d === dir ? 0 : bend)
      const ns = nn * 4 + d
      if (nc < g[ns]) {
        g[ns] = nc
        prev[ns] = st
        heap.push(ns, nc + h(nn))
      }
    }
  }
  if (best < 0) return null
  const pts = []
  for (let st = best; st >= 0; st = prev[st]) pts.push({ x: xs[(st >> 2) % W], y: ys[((st >> 2) / W) | 0] })
  pts.reverse()
  return simplify([{ x: start.x, y: start.y }, ...pts, { x: end.x, y: end.y }])
}

/** Bỏ điểm trùng / thẳng hàng. */
export function simplify(pts) {
  const r = []
  for (const p of pts) {
    const a = r[r.length - 1]
    if (a && Math.abs(a.x - p.x) < 0.5 && Math.abs(a.y - p.y) < 0.5) continue
    const b = r[r.length - 2]
    if (a && b && ((Math.abs(b.x - a.x) < 0.5 && Math.abs(a.x - p.x) < 0.5) || (Math.abs(b.y - a.y) < 0.5 && Math.abs(a.y - p.y) < 0.5))) r.pop()
    r.push(p)
  }
  return r
}

/** Đường SVG qua các điểm, bo góc bán kính tối đa `radius`. */
export function toPath(pts, radius = 8) {
  if (!pts?.length) return ''
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let k = 1; k < pts.length - 1; k++) {
    const a = pts[k - 1]
    const b = pts[k]
    const c = pts[k + 1]
    const r = Math.min(radius, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2)
    const p1 = { x: b.x - Math.sign(b.x - a.x) * r, y: b.y - Math.sign(b.y - a.y) * r }
    const p2 = { x: b.x + Math.sign(c.x - b.x) * r, y: b.y + Math.sign(c.y - b.y) * r }
    d += ` L ${p1.x} ${p1.y} Q ${b.x} ${b.y} ${p2.x} ${p2.y}`
  }
  const z = pts[pts.length - 1]
  return `${d} L ${z.x} ${z.y}`
}

class MinHeap {
  constructor() { this.k = []; this.v = [] }
  get size() { return this.k.length }
  push(key, val) {
    const { k, v } = this
    let i = k.length
    k.push(key); v.push(val)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (v[p] <= v[i]) break
      ;[k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]
      i = p
    }
  }
  pop() {
    const { k, v } = this
    const top = [k[0], v[0]]
    const lk = k.pop(); const lv = v.pop()
    if (k.length) {
      k[0] = lk; v[0] = lv
      let i = 0
      for (;;) {
        const l = 2 * i + 1; const r = l + 1
        let m = i
        if (l < k.length && v[l] < v[m]) m = l
        if (r < k.length && v[r] < v[m]) m = r
        if (m === i) break
        ;[k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]
        i = m
      }
    }
    return top
  }
}
