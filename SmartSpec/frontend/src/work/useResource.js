import { ref, watch, isRef, unref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'

/**
 * Tải một tài nguyên Công việc: `{ data, error, loading, reload }`.
 * `path` có thể là ref/computed; trả về null thì chưa tải (ví dụ chưa biết id dự án).
 */
export function useResource(path) {
  const data = ref(null)
  const error = ref(null)
  const loading = ref(false)
  let seq = 0

  async function reload() {
    const p = unref(path)
    if (!p) return
    const mine = ++seq
    loading.value = true
    try {
      const result = await wh(p)
      if (mine !== seq) return
      data.value = result
      error.value = null
    } catch (e) {
      if (mine === seq) error.value = errorMessage(e)
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  if (isRef(path) || typeof path === 'function') watch(path, reload, { immediate: true })
  else reload()

  return { data, error, loading, reload }
}
