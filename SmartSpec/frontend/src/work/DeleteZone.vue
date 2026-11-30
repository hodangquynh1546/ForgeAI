<script setup>
import { ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'

/** Xoá không hoàn tác: phải gõ đúng tên mới bấm được (máy chủ kiểm tra lại). */
const props = defineProps({
  title: { type: String, required: true },
  name: { type: String, required: true },
  warning: { type: String, required: true },
  path: { type: String, required: true },
})
const emit = defineEmits(['deleted'])
const open = ref(false)
const typed = ref('')
const error = ref(null)
const busy = ref(false)
async function submit() {
  busy.value = true
  error.value = null
  try {
    await wh(props.path, { method: 'DELETE', body: { name: typed.value } })
    emit('deleted')
  } catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<template>
  <section class="wk-card wk-stack" style="border-color: var(--danger)">
    <h2>{{ title }}</h2>
    <p class="wk-muted wk-prewrap">{{ warning }}</p>
    <div v-if="!open"><button type="button" class="wk-btn wk-btn-danger" @click="open = true">{{ title }}</button></div>
    <form v-else class="wk-stack" @submit.prevent="submit">
      <label class="wk-field"><span>Nhập "{{ name }}" để xác nhận</span><input v-model="typed" type="text" autocomplete="off" /></label>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <div class="wk-row">
        <button type="submit" class="wk-btn wk-btn-danger" :disabled="busy || typed.trim() !== name.trim()">Xóa vĩnh viễn</button>
        <button type="button" class="wk-btn wk-btn-secondary" @click="(open = false), (typed = '')">Hủy</button>
      </div>
    </form>
  </section>
</template>
