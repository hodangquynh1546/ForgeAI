import axiosClient from '@/utils/axiosClient'

/**
 * Gọi API của phân hệ Công việc (backend WorkHub) từ ứng dụng chung.
 *
 * - Đường dẫn đi qua proxy `/wh` của Vite (xem vite.config.js), nên không cần CORS.
 * - Đăng nhập chung: module Công việc chấp nhận access token do Lõi cấp (CORE_JWT_SECRET bên WorkHub), nên dùng thẳng
 *   token của Lõi (localStorage `accessToken`, tự làm mới qua axiosClient khi sắp hết hạn hoặc bị từ chối).
 * - Dự phòng khi backend Công việc chưa bật token Lõi: vé đăng nhập một lần qua ForgeBridge (`POST /api/workhub/sso`
 *   → `POST /wh/api/auth/sso`), token Công việc chỉ nằm trong bộ nhớ.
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

/** Hạn (ms) của một JWT, hoặc 0 nếu không đọc được. */
function expiresAt(token) {
  try {
    return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000
  } catch {
    return 0
  }
}

/** Access token của Lõi còn dùng được; `force` = làm mới dù chưa hết hạn (vừa bị module Công việc từ chối). */
async function coreToken(force) {
  let token = localStorage.getItem('accessToken')
  if (!token) return null
  if (force || expiresAt(token) < Date.now() + 15_000) {
    // gọi một API của Lõi bằng token cũ: interceptor của axiosClient làm mới bằng refresh token khi gặp 401
    if (force) localStorage.setItem('accessToken', 'expired')
    await axiosClient.get('/api/auth/me').catch(() => undefined)
    token = localStorage.getItem('accessToken')
  }
  return token && token !== 'expired' ? token : null
}

async function signInWithCore(force) {
  const token = await coreToken(force)
  if (!token) return null
  const res = await fetch(`${BASE}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) return null
  return { accessToken: token, user: await res.json(), core: true }
}

async function signInWithTicket() {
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
  return { accessToken: body.accessToken, user: body.user, core: false }
}

async function signIn(force = false) {
  signInFlight ??= (async () => {
    session = (await signInWithCore(force)) ?? (await signInWithTicket())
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
  if (!session) await signIn(fresh)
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
    await signIn(true)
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
    await signIn(true)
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
