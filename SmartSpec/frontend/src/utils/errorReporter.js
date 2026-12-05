import axiosClient from '@/utils/axiosClient'

/**
 * Gửi lỗi JavaScript trên trình duyệt về máy chủ (trang quản trị → Hệ thống → Lỗi giao diện). Chỉ khi đã đăng nhập;
 * mỗi lỗi giống nhau gửi tối đa 3 lần một phiên; bỏ lỗi mạng/HTTP (đã có thông báo riêng) và lỗi vô hại của trình duyệt.
 */
const IGNORE = [/ResizeObserver loop/i, /^Script error\.?$/i, /Non-Error promise rejection captured/i, /NavigationDuplicated|Avoided redundant navigation/i]
const sent = new Map()
let busy = 0

function report(source, error, extra = '') {
  try {
    if (!localStorage.getItem('accessToken')) return
    if (error?.isAxiosError || error?.response || error?.name === 'CanceledError' || error?.name === 'AbortError') return
    const message = String(error?.message ?? error ?? '').slice(0, 500) + (extra ? ` (${extra})` : '')
    if (!message.trim() || IGNORE.some((re) => re.test(message))) return
    const n = (sent.get(message) ?? 0) + 1
    sent.set(message, n)
    if (n > 3 || busy > 5) return
    busy += 1
    axiosClient
      .post('/api/system/client-errors', {
        message,
        stack: String(error?.stack ?? '').slice(0, 4000),
        source,
        page: location.pathname + location.search,
        agent: navigator.userAgent.slice(0, 200),
      })
      .catch(() => undefined)
      .finally(() => (busy -= 1))
  } catch {
    /* báo lỗi không bao giờ được gây lỗi */
  }
}

export function installErrorReporter(app) {
  window.addEventListener('error', (e) => {
    if (e.target && e.target !== window) return // lỗi tải ảnh/script: không phải lỗi mã
    report('error', e.error ?? e.message)
  })
  window.addEventListener('unhandledrejection', (e) => report('promise', e.reason))
  const prev = app.config.errorHandler
  app.config.errorHandler = (err, instance, info) => {
    report('vue', err, `${instance?.$options?.name || instance?.$options?.__name || 'component'} · ${info}`)
    if (prev) prev(err, instance, info)
    else console.error(err)
  }
}
