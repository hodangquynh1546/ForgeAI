import { reactive } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Tuỳ chọn hiển thị của tài khoản: giao diện (sáng/tối/theo hệ thống) và ngôn ngữ (vi/en/ja).
 * Lưu ở localStorage để áp ngay khi tải trang (không nháy màu), đồng bộ với máy chủ
 * (`/api/users/me/preferences`) để tài khoản dùng cùng lựa chọn trên mọi máy.
 */
const KEY = 'forge.prefs'
export const THEMES = [
  { value: 'light', label: 'Sáng', icon: 'light_mode' },
  { value: 'dark', label: 'Tối', icon: 'dark_mode' },
  { value: 'system', label: 'Theo hệ thống', icon: 'contrast' },
]
export const LANGUAGES = [
  { value: 'vi', label: 'Tiếng Việt' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
]

function readLocal() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '{}')
    return {
      theme: THEMES.some((t) => t.value === v.theme) ? v.theme : 'system',
      language: LANGUAGES.some((l) => l.value === v.language) ? v.language : 'vi',
    }
  } catch {
    return { theme: 'system', language: 'vi' }
  }
}

export const prefs = reactive(readLocal())
const languageHandlers = new Set()
/** Bộ dịch giao diện đăng ký ở đây để đổi ngôn ngữ ngay khi người dùng chọn. */
export function onLanguageChange(fn) {
  languageHandlers.add(fn)
  return () => languageHandlers.delete(fn)
}

const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
function resolvedTheme() {
  if (prefs.theme === 'system') return media?.matches ? 'dark' : 'light'
  return prefs.theme
}
function applyTheme() {
  document.documentElement.dataset.theme = resolvedTheme()
}
function applyLanguage() {
  document.documentElement.lang = prefs.language
  languageHandlers.forEach((fn) => fn(prefs.language))
}
function persist() {
  localStorage.setItem(KEY, JSON.stringify({ theme: prefs.theme, language: prefs.language }))
}

/** Gọi một lần ở main.js, trước khi mount. */
export function initPreferences() {
  applyTheme()
  document.documentElement.lang = prefs.language
  media?.addEventListener?.('change', () => prefs.theme === 'system' && applyTheme())
}

/** Lấy lựa chọn đã lưu trên máy chủ (sau khi đăng nhập). Lỗi mạng thì giữ lựa chọn của máy này. */
export async function syncPreferences() {
  try {
    const d = (await axiosClient.get('/api/users/me/preferences')).data?.data
    if (!d) return
    const langChanged = d.language && d.language !== prefs.language
    if (d.theme) prefs.theme = d.theme
    if (d.language) prefs.language = d.language
    persist()
    applyTheme()
    if (langChanged) applyLanguage()
  } catch { /* chưa đăng nhập hoặc máy chủ lỗi */ }
}

export async function setPreference(patch) {
  const langChanged = patch.language && patch.language !== prefs.language
  Object.assign(prefs, patch)
  persist()
  applyTheme()
  if (langChanged) applyLanguage()
  try {
    await axiosClient.put('/api/users/me/preferences', patch)
  } catch { /* vẫn giữ trên máy này */ }
}
