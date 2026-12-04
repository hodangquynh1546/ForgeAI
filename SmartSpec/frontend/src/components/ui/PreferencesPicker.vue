<script setup>
import { prefs, setPreference, THEMES, LANGUAGES } from '@/utils/preferences'

/** Chọn giao diện (sáng/tối/theo hệ thống) và ngôn ngữ; dùng trong menu tài khoản và thanh bên quản trị. */
defineProps({ compact: { type: Boolean, default: false } })
</script>

<template>
  <div class="pref" :class="{ compact }" @click.stop>
    <div class="pref-row">
      <span class="pref-label">Giao diện</span>
      <div class="pref-seg" role="radiogroup" aria-label="Giao diện">
        <button
          v-for="t in THEMES"
          :key="t.value"
          type="button"
          role="radio"
          :aria-checked="prefs.theme === t.value"
          :class="{ on: prefs.theme === t.value }"
          :title="t.label"
          @click="setPreference({ theme: t.value })"
        >
          <span class="material-symbols-outlined" aria-hidden="true">{{ t.icon }}</span>
          <span class="pref-seg-text">{{ t.label }}</span>
        </button>
      </div>
    </div>
    <label class="pref-row">
      <span class="pref-label">Ngôn ngữ</span>
      <select :value="prefs.language" data-no-i18n @change="setPreference({ language: $event.target.value })">
        <option v-for="l in LANGUAGES" :key="l.value" :value="l.value">{{ l.label }}</option>
      </select>
    </label>
  </div>
</template>

<style scoped>
.pref { display: flex; flex-direction: column; gap: 8px; padding: 6px 10px; }
.pref-row { display: flex; flex-direction: column; gap: 4px; }
.pref-label { font-size: 12px; color: var(--muted); }
.pref-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 2px; background: var(--sunken); border: 1px solid var(--border); border-radius: 10px; }
.pref-seg button { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 5px 4px; border: none; border-radius: 8px; background: none; color: var(--muted); cursor: pointer; font: inherit; font-size: 12px; white-space: nowrap; }
.pref-seg button .material-symbols-outlined { font-size: 16px; }
.pref-seg button.on { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgb(0 0 0 / 0.12); }
.compact .pref-seg-text { display: none; }
.pref select { width: 100%; padding: 6px 8px; font-size: 13px; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 10px; }
</style>
