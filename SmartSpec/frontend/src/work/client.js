import axiosClient from '@/utils/axiosClient'

/**
 * Gọi API của phân hệ Công việc (backend WorkHub) từ ứng dụng chung.
 *
 * - Đường dẫn đi qua proxy `/wh` của Vite (xem vite.config.js), nên không cần CORS.
 * - Phiên WorkHub lấy bằng vé đăng nhập một lần: SmartSpec xin vé qua ForgeBridge (`POST /api/workhub/sso`),
 *   rồi đổi vé lấy access token (`POST /api/auth/sso`). Token chỉ nằm trong bộ nhớ; hết hạn (401) thì xin vé mới
 *   một lần rồi gửi lại. Khi Lõi cấp token chung (sprint 1 của devB) chỉ cần thay hàm signIn().
 */
const BASE = import.meta.env.VITE_WORKHUB_PROXY || '/wh'

let session = null // { accessToken, user }
let signInFlight = null

export class WhError extends Error {
  constructor(status, message, code, fieldErrors) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

async function signIn() {
  signInFlight ??= (async () => {
    const { data } = await axiosClient.post('/api/workhub/sso', { next: '/' })
    const ticket = new URL(data.data.url, window.location.origin).searchParams.get('ticket')
    if (!ticket) throw new WhError(0, 'Không lấy được vé đăng nhập Công việc', 'INVALID_TICKET')
    const res = await fetch(`${BASE}/api/auth/sso`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    })
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new WhError(res.status, body?.detail ?? `HTTP ${res.status}`, body?.code)
    session = { accessToken: body.accessToken, user: body.user }
    return session
  })().finally(() => {
    signInFlight = null
  })
  return signInFlight
}

/** Người đang đăng nhập phía Công việc (id dùng để so với người phụ trách, tác giả bình luận...). */
export async function whUser() {
  if (!session) await signIn()
  return session.user
}

export function whToken() {
  return session?.accessToken ?? null
}

/** Token còn dùng được (đăng nhập nếu chưa có); `fresh` = bỏ token cũ và xin vé mới (sau khi socket bị từ chối). */
export async function ensureWhToken(fresh = false) {
  if (fresh) session = null
  if (!session) await signIn()
  return session.accessToken
}

/** Bỏ phiên hiện tại (đăng xuất SmartSpec hoặc đổi tài khoản). */
export function resetWhSession() {
  session = null
}

/** `body` gửi dạng JSON, hoặc multipart khi là FormData. */
export async function wh(path, { method = 'GET', body } = {}) {
  if (!session) await signIn()
  const send = () => {
    const headers = { Authorization: `Bearer ${session.accessToken}` }
    const isForm = body instanceof FormData
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
    return fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    })
  }
  let res = await send()
  if (res.status === 401) {
    session = null
    await signIn()
    res = await send()
  }
  if (res.status === 204) return undefined
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new WhError(res.status, data?.detail ?? `HTTP ${res.status}`, data?.code, data?.errors)
  return data
}

/** Tải tệp cần token (liên kết thường không gửi được header): fetch rồi lưu blob. */
export async function downloadWh(path, fileName) {
  if (!session) await signIn()
  const send = () => fetch(BASE + path, { headers: { Authorization: `Bearer ${session.accessToken}` } })
  let res = await send()
  if (res.status === 401) {
    session = null
    await signIn()
    res = await send()
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new WhError(res.status, data?.detail ?? `HTTP ${res.status}`, data?.code)
  }
  const suggested = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1]
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = fileName ?? (suggested ? decodeURIComponent(suggested) : 'download')
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
