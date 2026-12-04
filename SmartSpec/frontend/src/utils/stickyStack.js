import { onBeforeUnmount, watch } from 'vue'

/**
 * Thanh cố định xếp chồng: header dự án + thanh tab (`--pl-top`), header Công việc (`--wk-head-h`).
 * Ghi chiều cao thật của phần tử vào biến CSS ở :root để thanh bộ lọc/tiêu đề bên dưới dính đúng chỗ
 * (`top: var(--pl-top)`, `top: var(--wk-top)`), kể cả khi thanh xuống dòng hay đổi ngôn ngữ.
 */
export function useStickyHeight(elRef, name) {
  let ro = null
  const root = document.documentElement.style
  const stop = watch(
    elRef,
    (v) => {
      ro?.disconnect()
      const el = v?.$el ?? v
      if (!el) { root.removeProperty(name); return }
      const set = () => root.setProperty(name, `${el.offsetHeight}px`)
      ro = new ResizeObserver(set)
      ro.observe(el)
      set()
    },
    { flush: 'post', immediate: true },
  )
  onBeforeUnmount(() => { stop(); ro?.disconnect(); root.removeProperty(name) })
}

/**
 * Xếp chồng các thanh dính là con trực tiếp của `containerRef` (khớp `selector`, theo thứ tự trên trang):
 * thanh sau dính ngay dưới thanh trước (`top` cộng dồn chiều cao), tự cập nhật khi đổi trang con/kích thước.
 * Dùng cho khung có nhiều trang con như trang quản trị (tiêu đề trang → thanh công cụ → thanh chọn hàng loạt).
 */
export function useStickyChain(containerRef, selector, { base = '0px', subtree = false } = {}) {
  let mo = null
  let ro = null
  const layout = () => {
    const box = containerRef.value
    if (!box) return
    let acc = 0
    for (const el of box.querySelectorAll(selector)) {
      el.style.top = `calc(${base} + ${acc}px)`
      acc += el.offsetHeight
    }
    box.style.setProperty('--chain-h', `${acc}px`) // tổng chiều cao, cho tiêu đề bảng dính ngay dưới
  }
  let queued = false
  const observe = () => {
    if (queued) return
    queued = true
    requestAnimationFrame(() => { queued = false; observeNow() })
  }
  const observeNow = () => {
    ro?.disconnect()
    ro = new ResizeObserver(layout)
    for (const el of containerRef.value?.querySelectorAll(selector) ?? []) ro.observe(el)
    layout()
  }
  const stop = watch(
    containerRef,
    (box) => {
      mo?.disconnect()
      if (!box) return
      mo = new MutationObserver(observe)
      mo.observe(box, { childList: true, subtree })
      observeNow()
    },
    { flush: 'post', immediate: true },
  )
  onBeforeUnmount(() => { stop(); mo?.disconnect(); ro?.disconnect() })
}
