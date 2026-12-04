<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { wh } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES, formatWhen } from './labels'

const ALL = 'all'
const UNFILED = 'none'
const router = useRouter()
const { ssId, whId, can, tick } = useWork()
const canEdit = computed(() => can('EDIT_DOCUMENTS'))

const folders = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/document-folders` : null)))
/** Thư mục theo thứ tự cây kèm độ sâu, để thụt lề. */
const tree = computed(() => {
  const all = folders.data.value ?? []
  const out = []
  const walk = (parentId, depth) => {
    for (const folder of all.filter((f) => f.parentId === parentId)) {
      out.push({ folder, depth })
      walk(folder.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
})

const selected = ref(ALL)
const q = ref('')
const debouncedQ = ref('')
let timer = null
watch(q, (v) => {
  clearTimeout(timer)
  timer = setTimeout(() => (debouncedQ.value = v.trim()), 300)
})
const type = ref('')
const archived = ref(false)
const size = ref(50)
watch([selected, debouncedQ, type, archived], () => (size.value = 50))

const listPath = computed(() => {
  if (!whId.value) return null
  const p = new URLSearchParams({ size: String(size.value), status: archived.value ? 'ARCHIVED' : 'ACTIVE' })
  if (debouncedQ.value) p.set('q', debouncedQ.value)
  if (type.value) p.set('type', type.value)
  if (selected.value === UNFILED) p.set('unfiled', 'true')
  else if (selected.value !== ALL) p.set('folderId', selected.value)
  return `/api/projects/${whId.value}/documents?${p}`
})
const list = useResource(listPath)
watch(tick, () => {
  list.reload()
  folders.reload()
})
const current = computed(() => folders.data.value?.find((f) => f.id === selected.value))
const filtered = computed(() => !!(debouncedQ.value || type.value || archived.value))
const docLink = (id) => `/project/${ssId.value}/work/documents/${id}`

// Công cụ thư mục
const folderForm = reactive({ mode: null, name: '', parentId: '', error: null })
function openFolderForm(mode) {
  folderForm.mode = mode
  folderForm.error = null
  folderForm.name = mode === 'rename' ? current.value.name : ''
  folderForm.parentId = mode === 'new' ? (current.value?.id ?? '') : ''
}
async function saveFolder() {
  folderForm.error = null
  try {
    if (folderForm.mode === 'rename') await wh(`/api/document-folders/${current.value.id}`, { method: 'PUT', body: { name: folderForm.name } })
    else await wh(`/api/projects/${whId.value}/document-folders`, { method: 'POST', body: { name: folderForm.name, parentId: folderForm.parentId || null } })
    folderForm.mode = null
    folders.reload()
  } catch (e) {
    folderForm.error = errorMessage(e)
  }
}
async function removeFolder() {
  if (!current.value || !await appConfirm(`Xóa thư mục "${current.value.name}"?`)) return
  folderForm.error = null
  try {
    await wh(`/api/document-folders/${current.value.id}`, { method: 'DELETE' })
    selected.value = ALL
    folders.reload()
  } catch (e) {
    folderForm.error = errorMessage(e)
  }
}

// Tài liệu mới
const creating = ref(false)
const draft = reactive({ title: '', type: 'OTHER', folderId: '', busy: false, error: null })
function openCreate() {
  creating.value = !creating.value
  Object.assign(draft, { title: '', type: 'OTHER', folderId: current.value?.id ?? '', busy: false, error: null })
}
async function createDocument() {
  draft.busy = true
  draft.error = null
  try {
    const doc = await wh(`/api/projects/${whId.value}/documents`, { method: 'POST', body: { title: draft.title, type: draft.type, folderId: draft.folderId || null, content: '' } })
    router.push(docLink(doc.id))
  } catch (e) {
    draft.error = errorMessage(e)
    draft.busy = false
  }
}
</script>

<template>
  <div class="wk-docs">
    <aside class="wk-card wk-stack wk-docs-side">
      <nav aria-label="Thư mục" class="wk-stack" style="gap: 2px">
        <button type="button" class="wk-folder" :class="{ on: selected === ALL }" @click="selected = ALL">Tất cả tài liệu</button>
        <button type="button" class="wk-folder" :class="{ on: selected === UNFILED }" @click="selected = UNFILED">Chưa phân loại</button>
        <button
          v-for="{ folder, depth } in tree"
          :key="folder.id"
          type="button"
          class="wk-folder"
          :class="{ on: selected === folder.id }"
          :style="{ paddingLeft: `${10 + depth * 14}px` }"
          @click="selected = folder.id"
        >
          <span>{{ folder.name }}</span><span class="wk-muted wk-small">{{ folder.documentCount }}</span>
        </button>
      </nav>
      <p v-if="folders.error.value" class="wk-error-line">{{ folders.error.value }}</p>
      <template v-if="canEdit">
        <form v-if="folderForm.mode" class="wk-stack" @submit.prevent="saveFolder">
          <label class="wk-field"><span>{{ folderForm.mode === 'rename' ? 'Tên mới' : 'Tên thư mục' }}</span><input v-model="folderForm.name" type="text" required maxlength="100" /></label>
          <label v-if="folderForm.mode === 'new'" class="wk-field">
            <span>Nằm trong</span>
            <select v-model="folderForm.parentId">
              <option value="">Gốc</option>
              <option v-for="{ folder, depth } in tree" :key="folder.id" :value="folder.id">{{ '\u00a0\u00a0'.repeat(depth) }}{{ folder.name }}</option>
            </select>
          </label>
          <div class="wk-row">
            <button type="submit" class="wk-btn wk-btn-small">Lưu</button>
            <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="folderForm.mode = null">Hủy</button>
          </div>
        </form>
        <div v-else class="wk-row">
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="openFolderForm('new')">Thư mục mới</button>
          <template v-if="current">
            <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="openFolderForm('rename')">Đổi tên</button>
            <button type="button" class="wk-btn wk-btn-danger wk-btn-small" @click="removeFolder">Xóa</button>
          </template>
        </div>
        <p v-if="folderForm.error" class="wk-error-line">{{ folderForm.error }}</p>
      </template>
    </aside>

    <section class="wk-stack" style="min-width: 0">
      <div class="wk-filters wk-sticky-bar">
        <input v-model="q" type="search" placeholder="Tìm theo tiêu đề hoặc nội dung…" aria-label="Tìm tài liệu" />
        <select v-model="type" aria-label="Loại tài liệu">
          <option value="">Mọi loại</option>
          <option v-for="t in DOCUMENT_TYPES" :key="t" :value="t">{{ DOCUMENT_TYPE_LABELS[t] }}</option>
        </select>
        <label class="wk-check"><input v-model="archived" type="checkbox" /> Đã lưu trữ</label>
        <button v-if="canEdit" type="button" class="wk-btn wk-btn-small" @click="openCreate">Tài liệu mới</button>
      </div>

      <form v-if="creating" class="wk-card wk-stack" @submit.prevent="createDocument">
        <h2>Tài liệu mới</h2>
        <label class="wk-field"><span>Tiêu đề</span><input v-model="draft.title" type="text" required maxlength="200" /></label>
        <div class="wk-row">
          <label class="wk-field">
            <span>Loại</span>
            <select v-model="draft.type"><option v-for="t in DOCUMENT_TYPES" :key="t" :value="t">{{ DOCUMENT_TYPE_LABELS[t] }}</option></select>
          </label>
          <label class="wk-field">
            <span>Thư mục</span>
            <select v-model="draft.folderId">
              <option value="">Chưa phân loại</option>
              <option v-for="{ folder, depth } in tree" :key="folder.id" :value="folder.id">{{ '\u00a0\u00a0'.repeat(depth) }}{{ folder.name }}</option>
            </select>
          </label>
        </div>
        <p v-if="draft.error" class="wk-error-line">{{ draft.error }}</p>
        <div class="wk-row">
          <button type="submit" class="wk-btn" :disabled="draft.busy || !draft.title.trim()">Tạo và bắt đầu viết</button>
          <button type="button" class="wk-btn wk-btn-secondary" @click="creating = false">Hủy</button>
        </div>
      </form>

      <p v-if="list.error.value" class="wk-error-line">{{ list.error.value }}</p>
      <p v-if="!list.data.value && !list.error.value" class="wk-muted">Đang tải…</p>
      <section v-if="list.data.value && !list.data.value.items.length" class="wk-card wk-stack">
        <h2>{{ filtered ? 'Không có tài liệu phù hợp' : 'Chưa có tài liệu nào ở đây' }}</h2>
        <p class="wk-muted wk-prewrap">
          {{ filtered ? 'Thử đổi từ khóa hoặc bỏ bớt bộ lọc.' : canEdit ? 'Tạo tài liệu đầu tiên cho dự án: charter, yêu cầu, thiết kế hay biên bản họp.' : 'Khi có người tạo tài liệu, nó sẽ xuất hiện ở đây.' }}
        </p>
      </section>
      <router-link v-for="doc in list.data.value?.items ?? []" :key="doc.id" :to="docLink(doc.id)" class="wk-card wk-stack" style="gap: 4px; text-decoration: none">
        <div class="wk-row">
          <strong>{{ doc.title }}</strong>
          <span class="wk-badge">{{ DOCUMENT_TYPE_LABELS[doc.type] }}</span>
          <span v-if="doc.managed" class="wk-badge">Từ Đặc tả</span>
          <span v-if="doc.status === 'ARCHIVED'" class="wk-badge">Đã lưu trữ</span>
        </div>
        <span v-if="doc.excerpt" class="wk-muted wk-small" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{ doc.excerpt }}</span>
        <span class="wk-muted wk-small">
          {{ doc.updatedBy?.fullName ?? 'Ai đó' }} cập nhật {{ formatWhen(doc.updatedAt) }} · phiên bản {{ doc.version }}<template v-if="doc.attachmentCount > 0"> · {{ doc.attachmentCount }} tệp</template>
        </span>
      </router-link>
      <div v-if="list.data.value && list.data.value.total > list.data.value.items.length">
        <button type="button" class="wk-btn wk-btn-secondary" @click="size += 50">Xem thêm ({{ list.data.value.items.length }}/{{ list.data.value.total }})</button>
      </div>
    </section>
  </div>
</template>
