/** Gọi `fn` sau khi ngừng gọi `wait` ms (giữ nguyên `this` và tham số của lần gọi cuối). */
export function debounce(fn, wait = 0) {
  let timer = null
  function debounced(...args) {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn.apply(this, args)
    }, wait)
  }
  debounced.cancel = () => {
    clearTimeout(timer)
    timer = null
  }
  return debounced
}
