import { onBeforeUnmount, onMounted, ref } from 'vue'

// Biểu đồ vẽ tay bằng SVG (chép từ WorkHub components/charts). Ba sắc độ trung tính --chart-ink/mid/soft.
export const toneColor = (tone) => `var(--chart-${tone})`

/** Bề rộng thật của phần tử gắn `el` (biểu đồ vẽ đúng cỡ điểm ảnh, chữ không bị co giãn). */
export function useWidth() {
  const el = ref(null)
  const width = ref(0)
  let observer = null
  onMounted(() => {
    observer = new ResizeObserver(([entry]) => (width.value = Math.round(entry.contentRect.width)))
    if (el.value) observer.observe(el.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return { el, width }
}

/** Giá trị trên cùng tròn và khoảng 4 vạch chia đều (số nguyên khi `integer`). */
export function niceScale(max, integer = true) {
  if (!(max > 0)) return { top: integer ? 4 : 1, ticks: integer ? [0, 1, 2, 3, 4] : [0, 0.25, 0.5, 0.75, 1] }
  const rough = max / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  let step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? rough
  if (integer) step = Math.max(1, Math.ceil(step))
  const top = Math.ceil(max / step) * step
  const ticks = []
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100)
  return { top, ticks }
}

export const fmt = (value) => (Number.isInteger(value) ? String(value) : value.toFixed(1))

/** Đường của một chuỗi; giá trị null làm đứt đường để ngày thiếu dữ liệu không bị vẽ thành 0. */
export function linePath(values, x, y) {
  let d = ''
  let open = false
  values.forEach((v, i) => {
    if (v == null) {
      open = false
      return
    }
    d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
    open = true
  })
  return d
}

/** Cột bo góc trên, đáy vuông. */
export function columnPath(x, y, w, h, radius = 4) {
  const r = Math.min(radius, w / 2, h)
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline']

function save(blob, name) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Bản SVG độc lập của biểu đồ: style đã tính (kể cả biến CSS), có nền. */
function standalone(svg) {
  const copy = svg.cloneNode(true)
  const sources = [svg, ...svg.querySelectorAll('*')]
  const targets = [copy, ...copy.querySelectorAll('*')]
  sources.forEach((source, i) => {
    const style = getComputedStyle(source)
    const target = targets[i]
    target.setAttribute('style', PROPS.map((p) => `${p}:${style.getPropertyValue(p)}`).join(';'))
    target.removeAttribute('class')
    for (const attr of ['fill', 'stroke']) if (target.getAttribute(attr)?.includes('var(')) target.removeAttribute(attr)
  })
  const width = svg.width.baseVal.value
  const height = svg.height.baseVal.value
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('viewBox', `0 0 ${width} ${height}`)
  const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  background.setAttribute('width', String(width))
  background.setAttribute('height', String(height))
  background.setAttribute('fill', getComputedStyle(document.body).getPropertyValue('--surface') || '#ffffff')
  copy.insertBefore(background, copy.firstChild)
  return { markup: new XMLSerializer().serializeToString(copy), width, height }
}

/** Lưu biểu đồ trong `root` thành SVG, hoặc PNG gấp đôi độ phân giải. */
export async function exportChart(root, format, name) {
  const svg = root.querySelector('.chart svg[role="img"]')
  if (!svg) throw new Error('Không có biểu đồ để xuất (đang xem dạng bảng?).')
  const { markup, width, height } = standalone(svg)
  const file = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'chart'}`
  if (format === 'svg') return save(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }), `${file}.svg`)
  const image = new Image()
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = () => reject(new Error('Không tạo được ảnh PNG.'))
    image.src = url
  })
  const canvas = document.createElement('canvas')
  canvas.width = width * 2
  canvas.height = height * 2
  const ctx = canvas.getContext('2d')
  ctx.scale(2, 2)
  ctx.drawImage(image, 0, 0, width, height)
  URL.revokeObjectURL(url)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Không tạo được ảnh PNG.')
  save(blob, `${file}.png`)
}
