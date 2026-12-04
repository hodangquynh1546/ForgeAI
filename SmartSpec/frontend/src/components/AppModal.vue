<template>
  <div v-if="modelValue" class="am-backdrop" @click.self="close" @keydown.esc="close">
    <div class="am-card" role="dialog" aria-modal="true" :aria-label="title">
      <div class="am-header">
        <span v-if="type === 'success'" class="material-symbols-outlined icon success">check_circle</span>
        <span v-else-if="type === 'error' || danger" class="material-symbols-outlined icon error">warning</span>
        <h3 class="am-title">{{ title }}</h3>
      </div>
      <p class="am-body">{{ message }}</p>
      <div class="am-footer">
        <button v-if="!isConfirmation" type="button" class="am-btn am-primary" @click="close">Đóng</button>
        <template v-else>
          <button type="button" class="am-btn am-secondary" @click="close">Huỷ</button>
          <button type="button" class="am-btn" :class="danger ? 'am-danger' : 'am-primary'" @click="confirmAction">
            {{ confirmLabel }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: 'AppModal',
  props: {
    modelValue: { type: Boolean, default: false },
    title: { type: String, default: 'Thông báo' },
    message: { type: String, default: '' },
    isConfirmation: { type: Boolean, default: false },
    type: { type: String, default: '' }, // success | error
    danger: { type: Boolean, default: false },
    confirmLabel: { type: String, default: 'Xác nhận' },
  },
  emits: ['update:modelValue', 'confirm'],
  methods: {
    close() {
      this.$emit('update:modelValue', false)
    },
    confirmAction() {
      this.$emit('confirm')
      this.close()
    },
  },
}
</script>

<style scoped>
.am-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 16px;
}
.am-card {
  width: 100%;
  max-width: 420px;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  padding: 20px 22px 18px;
}
.am-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.am-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text);
}
.icon {
  font-size: 22px;
}
.success {
  color: var(--text);
}
.error {
  color: var(--danger);
}
.am-body {
  margin: 0 0 18px;
  font-size: 13px;
  line-height: 1.55;
  color: var(--muted);
  white-space: pre-line;
}
.am-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.am-btn {
  padding: 7px 14px;
  border-radius: 8px;
  cursor: pointer;
  border: 1px solid transparent;
  font-size: 13px;
  font-weight: 500;
}
.am-primary {
  background: var(--ink);
  color: var(--ink-text);
}
.am-danger {
  background: var(--danger);
  color: #fff;
}
.am-secondary {
  background: var(--surface);
  color: var(--text);
  border-color: var(--border-strong);
}
.am-btn:hover {
  opacity: 0.9;
}
</style>
