<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref, watch } from 'vue'
import { wh, whUser } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDateTime } from './labels'

const props = defineProps({
  issueId: { type: String, required: true },
  canComment: { type: Boolean, default: false },
  canModerate: { type: Boolean, default: false },
})
const { members, tick } = useWork()
const { data: comments, error: loadError, reload } = useResource(computed(() => `/api/issues/${props.issueId}/comments`))
watch(tick, reload)

const me = ref(null)
whUser().then((u) => (me.value = u)).catch(() => {})

const body = ref('')
const editingId = ref(null)
const editBody = ref('')
const error = ref(null)

async function run(call) {
  error.value = null
  try {
    await call()
    reload()
  } catch (e) {
    error.value = errorMessage(e)
  }
}

/** Người được nhắc = thành viên có "@Họ tên" trong nội dung (tên dài khớp trước), trừ chính mình. */
function extractMentions(text) {
  const lower = text.toLowerCase()
  return [...(members.value ?? [])]
    .sort((a, b) => b.fullName.length - a.fullName.length)
    .filter((m) => m.userId !== me.value?.id && lower.includes(`@${m.fullName.toLowerCase()}`))
    .map((m) => m.userId)
}
function mention(userId) {
  const m = members.value?.find((x) => x.userId === userId)
  if (m) body.value = `${body.value}${body.value && !body.value.endsWith(' ') ? ' ' : ''}@${m.fullName} `
}
const send = () =>
  run(async () => {
    await wh(`/api/issues/${props.issueId}/comments`, { method: 'POST', body: { body: body.value, mentions: extractMentions(body.value) } })
    body.value = ''
  })
const saveEdit = (id) =>
  run(async () => {
    await wh(`/api/comments/${id}`, { method: 'PUT', body: { body: editBody.value } })
    editingId.value = null
  })
const remove = async (id) => await appConfirm('Xóa bình luận này?') && run(() => wh(`/api/comments/${id}`, { method: 'DELETE' }))
</script>

<template>
  <section class="wk-card wk-stack">
    <h2>Bình luận <span v-if="comments" class="wk-muted wk-small">({{ comments.length }})</span></h2>
    <p v-if="loadError || error" class="wk-error-line">{{ loadError || error }}</p>
    <div v-for="c in comments ?? []" :key="c.id" class="wk-comment">
      <span class="wk-small"><strong>{{ c.author.fullName }}</strong> <span class="wk-muted">{{ formatDateTime(c.createdAt) }}{{ c.updatedAt !== c.createdAt ? ' (đã sửa)' : '' }}</span></span>
      <form v-if="editingId === c.id" class="wk-stack" @submit.prevent="saveEdit(c.id)">
        <textarea v-model="editBody" maxlength="5000" aria-label="Sửa bình luận" />
        <div class="wk-row">
          <button type="submit" class="wk-btn wk-btn-small">Lưu</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="editingId = null">Hủy</button>
        </div>
      </form>
      <p v-else class="wk-prewrap">{{ c.body }}</p>
      <div v-if="editingId !== c.id && canComment" class="wk-row">
        <button v-if="c.author.id === me?.id" type="button" class="wk-link" @click="(editingId = c.id), (editBody = c.body)">Sửa</button>
        <button v-if="c.author.id === me?.id || canModerate" type="button" class="wk-link" @click="remove(c.id)">Xóa</button>
      </div>
    </div>
    <form v-if="canComment" class="wk-stack" @submit.prevent="send">
      <textarea v-model="body" maxlength="5000" placeholder="Viết bình luận…" aria-label="Viết bình luận" />
      <div class="wk-row">
        <button type="submit" class="wk-btn" :disabled="!body.trim()">Gửi bình luận</button>
        <select value="" aria-label="Nhắc đến một thành viên" @change="mention($event.target.value), ($event.target.value = '')">
          <option value="">Nhắc đến…</option>
          <option v-for="m in (members ?? []).filter((x) => x.userId !== me?.id)" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
        </select>
      </div>
    </form>
  </section>
</template>
