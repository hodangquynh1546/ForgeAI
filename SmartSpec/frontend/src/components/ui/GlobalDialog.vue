<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { closeDialog, dialogState } from '@/utils/dialog'

const current = computed(() => dialogState.queue[0] ?? null)
const input = ref(null)
const okBtn = ref(null)
const text = ref('')

watch(current, async (d) => {
  if (!d) return
  text.value = d.value
  await nextTick()
  if (d.kind === 'prompt') input.value?.focus()
  else okBtn.value?.focus()
})

const cancel = () => current.value && closeDialog(current.value, current.value.kind === 'confirm' ? false : null)
const ok = () => {
  const d = current.value
  if (!d) return
  if (d.kind === 'prompt') {
    if (d.required && !text.value.trim()) return input.value?.focus()
    return closeDialog(d, text.value)
  }
  closeDialog(d, d.kind === 'confirm' ? true : undefined)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="current" class="gd-backdrop" @click.self="cancel" @keydown.esc.stop="cancel">
      <form class="gd-card" role="dialog" aria-modal="true" :aria-label="current.title" @submit.prevent="ok">
        <div class="gd-head">
          <span v-if="current.danger" class="material-symbols-outlined gd-icon gd-danger-icon">warning</span>
          <span v-else-if="current.kind === 'alert'" class="material-symbols-outlined gd-icon">info</span>
          <h3 class="gd-title">{{ current.title }}</h3>
        </div>
        <p v-if="current.message" class="gd-msg">{{ current.message }}</p>
        <label v-if="current.kind === 'prompt'" class="gd-field">
          <span v-if="current.label">{{ current.label }}</span>
          <input ref="input" v-model="text" :placeholder="current.placeholder" @keydown.esc.stop="cancel" />
        </label>
        <div class="gd-foot">
          <button v-if="current.kind !== 'alert'" type="button" class="gd-btn gd-secondary" @click="cancel">Huỷ</button>
          <button ref="okBtn" type="submit" class="gd-btn" :class="current.danger ? 'gd-danger' : 'gd-primary'">{{ current.confirmLabel }}</button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.gd-backdrop { position: fixed; inset: 0; z-index: 3000; background: rgba(15, 15, 20, 0.45); display: flex; align-items: center; justify-content: center; padding: 16px; animation: gd-fade 0.12s ease-out; }
.gd-card { width: 100%; max-width: 440px; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 18px 48px rgba(0, 0, 0, 0.22); padding: 20px 22px 18px; animation: gd-pop 0.14s ease-out; }
.gd-head { display: flex; align-items: center; gap: 10px; margin: 0 0 8px; }
.gd-title { margin: 0; font-size: 16px; font-weight: 600; color: var(--text); }
.gd-icon { font-size: 22px; color: var(--muted); }
.gd-danger-icon { color: var(--danger); }
.gd-msg { margin: 0 0 16px; font-size: 13.5px; line-height: 1.55; color: var(--muted); white-space: pre-line; word-break: break-word; }
.gd-field { display: flex; flex-direction: column; gap: 6px; margin: 0 0 16px; font-size: 13px; color: var(--muted); }
.gd-field input { padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font-size: 14px; outline: none; }
.gd-field input:focus { border-color: var(--ink); }
.gd-foot { display: flex; justify-content: flex-end; gap: 8px; }
.gd-btn { padding: 8px 16px; border-radius: 8px; border: 1px solid transparent; font-size: 13px; font-weight: 500; cursor: pointer; }
.gd-btn:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
.gd-primary { background: var(--ink); color: var(--ink-text); }
.gd-danger { background: var(--danger); color: #fff; }
.gd-secondary { background: var(--surface); color: var(--text); border-color: var(--border-strong); }
.gd-btn:hover { opacity: 0.9; }
@keyframes gd-fade { from { opacity: 0 } }
@keyframes gd-pop { from { transform: translateY(6px) scale(0.98); opacity: 0 } }
</style>
