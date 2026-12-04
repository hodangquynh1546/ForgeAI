<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { downloadWh, wh } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { downloadText } from '../meetings/labels'
import { DOCUMENT_TYPE_LABELS, formatBytes, formatWhen } from './labels'
import { diffLines, foldDiff } from './lineDiff'
import WkMarkdown from '../WkMarkdown.vue'

// Trình soạn trực tiếp (CodeMirror + Yjs) là chunk riêng: chỉ tải khi có người bắt đầu sửa.
const CollabEditor = defineAsyncComponent(() => import('./collab/CollabEditor.vue'))
const MAX_FILE = 10 * 1024 * 1024
const LINK_LABEL = { ISSUE: 'Công việc', SPRINT: 'Sprint', MEETING: 'Cuộc họp' }

const route = useRoute()
const router = useRouter()
const { ssId, whId, can, tick, bump, issueLink } = useWork()
const documentId = computed(() => String(route.params.documentId))
const { data: doc, error, reload } = useResource(computed(() => `/api/documents/${documentId.value}`))
const folders = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/document-folders` : null)))
const versions = useResource(computed(() => (doc.value ? `/api/documents/${doc.value.id}/versions?rev=${doc.value.version}` : null)))
// Khi đang sửa trực tiếp, trình soạn giữ văn bản; chỉ phần xung quanh được tải lại.
watch(tick, () => {
  reload()
  folders.reload()
})

const editing = ref(false)

// Đọc tài liệu: phần đầu (tab, tiêu đề, nút) đứng yên, chỉ vùng nội dung cuộn
const root = ref(null)
const docTop = ref(200)
function measure() {
  if (root.value) docTop.value = Math.max(0, Math.round(root.value.getBoundingClientRect().top + window.scrollY))
}
onMounted(() => { measure(); window.addEventListener('resize', measure) })
onBeforeUnmount(() => window.removeEventListener('resize', measure))
watch(() => !!doc.value, () => nextTick(measure))
const viewing = ref(null)
const diffMode = ref(false)
const actionError = ref(null)
const archived = computed(() => doc.value?.status === 'ARCHIVED')
// Tài liệu do Đặc tả quản lý chỉ đọc phần nội dung; tệp đính kèm và liên kết vẫn thêm được (WorkHub cho phép).
const canAttach = computed(() => !!doc.value && (doc.value.canEdit || (doc.value.managed && can('EDIT_DOCUMENTS'))))
const listLink = computed(() => `/project/${ssId.value}/work/documents`)
const folderName = computed(() => folders.data.value?.find((f) => f.id === doc.value?.folderId)?.name ?? 'Chưa phân loại')

async function run(action) {
  actionError.value = null
  try {
    await action()
  } catch (e) {
    actionError.value = errorMessage(e)
  } finally {
    reload()
    bump()
  }
}
const toggleArchive = () => run(() => wh(`/api/documents/${doc.value.id}/${archived.value ? 'unarchive' : 'archive'}`, { method: 'POST' }))
async function remove() {
  if (!await appConfirm('Xóa tài liệu này? Lịch sử phiên bản cũng sẽ không còn xem được.')) return
  try {
    await wh(`/api/documents/${doc.value.id}`, { method: 'DELETE' })
    await router.push(listLink.value)
    bump()
  } catch (e) {
    actionError.value = errorMessage(e)
  }
}
const printPage = () => window.print()

// Phiên bản
async function openVersion(number) {
  actionError.value = null
  diffMode.value = false
  try {
    viewing.value = await wh(`/api/documents/${doc.value.id}/versions/${number}`)
  } catch (e) {
    actionError.value = errorMessage(e)
  }
}
const isCurrent = computed(() => viewing.value?.version === doc.value?.version)
const diffRows = computed(() => {
  if (!diffMode.value || !viewing.value) return null
  const lines = diffLines(viewing.value.content, doc.value.content)
  return lines ? { changed: lines.some((l) => l.kind !== 'same'), rows: foldDiff(lines) } : 'too-long'
})
async function restore(number) {
  if (!await appConfirm(`Khôi phục phiên bản ${number}? Nó sẽ trở thành phiên bản mới nhất, lịch sử vẫn được giữ.`)) return
  run(async () => {
    await wh(`/api/documents/${doc.value.id}/versions/${number}/restore`, { method: 'POST' })
    viewing.value = null
  })
}

// Tệp đính kèm
const fileInput = ref(null)
const uploadBusy = ref(false)
const attachError = ref(null)
async function upload(event) {
  const files = [...(event.target.files ?? [])]
  event.target.value = ''
  if (!files.length) return
  attachError.value = null
  uploadBusy.value = true
  try {
    for (const file of files) {
      if (file.size > MAX_FILE) throw new Error(`"${file.name}" lớn hơn 10 MB.`)
      const form = new FormData()
      form.append('file', file)
      await wh(`/api/documents/${doc.value.id}/attachments`, { method: 'POST', body: form })
    }
  } catch (e) {
    attachError.value = errorMessage(e)
  } finally {
    uploadBusy.value = false
    reload()
  }
}
async function download(a) {
  attachError.value = null
  try {
    await downloadWh(`/api/documents/${doc.value.id}/attachments/${a.id}`, a.fileName)
  } catch (e) {
    attachError.value = errorMessage(e)
  }
}
const removeAttachment = async (a) => await appConfirm(`Xóa "${a.fileName}"?`) && run(() => wh(`/api/documents/${doc.value.id}/attachments/${a.id}`, { method: 'DELETE' }))

// Gắn với công việc / sprint / cuộc họp
const adding = ref(false)
const linkKind = ref('ISSUE')
const linkQ = ref('')
const linkQDebounced = ref('')
let linkTimer = null
watch(linkQ, (v) => {
  clearTimeout(linkTimer)
  linkTimer = setTimeout(() => (linkQDebounced.value = v.trim()), 300)
})
const linked = computed(() => new Set((doc.value?.links ?? []).map((l) => l.targetId)))
const candidatesPath = computed(() => {
  if (!adding.value || !whId.value) return null
  if (linkKind.value === 'ISSUE') return linkQDebounced.value ? `/api/projects/${whId.value}/issues?q=${encodeURIComponent(linkQDebounced.value)}&size=8` : null
  if (linkKind.value === 'SPRINT') return `/api/projects/${whId.value}/sprints`
  return `/api/projects/${whId.value}/meetings?newestFirst=true`
})
const candidatesRes = useResource(candidatesPath)
const candidates = computed(() => {
  const data = candidatesRes.data.value
  const list = linkKind.value === 'ISSUE' ? (data?.items ?? []) : (data ?? [])
  return list
    .filter((x) => !linked.value.has(x.id))
    .map((x) => ({ id: x.id, label: linkKind.value === 'ISSUE' ? `${x.key} ${x.title}` : linkKind.value === 'SPRINT' ? x.name : `${x.title} · ${formatWhen(x.startsAt)}` }))
})
const addLink = (id) =>
  run(async () => {
    await wh(`/api/documents/${doc.value.id}/links`, { method: 'POST', body: { targetType: linkKind.value, targetId: id } })
    adding.value = false
  })
const removeLink = (l) => run(() => wh(`/api/documents/${doc.value.id}/links/${l.targetType}/${l.targetId}`, { method: 'DELETE' }))
function linkHref(l) {
  if (l.targetType === 'ISSUE') return issueLink(l.targetId)
  if (l.targetType === 'SPRINT') return `/project/${ssId.value}/work/sprints/${l.targetId}`
  return `/project/${ssId.value}/work/meetings/${l.targetId}`
}
</script>

<template>
  <div ref="root" class="wk-stack" :class="{ 'wk-doc-fixed': doc && !editing }" :style="{ '--doc-top': `${docTop}px` }">
    <router-link :to="listLink" class="wk-muted wk-small">← Tài liệu</router-link>
    <div v-if="error" class="wk-card wk-alert">{{ error }}</div>
    <p v-else-if="!doc" class="wk-muted">Đang tải…</p>
    <template v-else>
      <div class="wk-between">
        <div class="wk-stack" style="gap: 3px">
          <div class="wk-row">
            <span class="wk-badge">{{ DOCUMENT_TYPE_LABELS[doc.type] }}</span>
            <span class="wk-badge">Phiên bản {{ doc.version }}</span>
            <span v-if="doc.managed" class="wk-badge">Do Đặc tả quản lý</span>
            <span v-if="archived" class="wk-badge">Đã lưu trữ</span>
          </div>
          <h2 style="font-size: 18px">{{ doc.title }}</h2>
          <span v-if="doc.managed" class="wk-muted wk-small wk-prewrap">
            Nội dung được sinh tự động từ phần Đặc tả nên chỉ đọc ở đây (vẫn xem được lịch sử và đính kèm tệp). Muốn sửa, hãy sửa ở các tab
            <router-link :to="`/project/${ssId}/editor`">Use case</router-link>, UML, Cơ sở dữ liệu, Test case.
          </span>
        </div>
        <div v-if="!editing" class="wk-row wk-no-print">
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="printPage">Xuất PDF</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="downloadText(`${doc.title}.md`, doc.content)">Tải .md</button>
          <button v-if="doc.canEdit" type="button" class="wk-btn" @click="(viewing = null), (editing = true)">Chỉnh sửa</button>
          <button v-if="!doc.managed && can('EDIT_DOCUMENTS')" type="button" class="wk-btn wk-btn-secondary" @click="toggleArchive">{{ archived ? 'Bỏ lưu trữ' : 'Lưu trữ' }}</button>
          <button v-if="doc.canDelete" type="button" class="wk-btn wk-btn-danger" @click="remove">Xóa</button>
        </div>
      </div>
      <div v-if="archived" class="wk-card wk-info">Tài liệu đã lưu trữ: chỉ xem. Bỏ lưu trữ để sửa tiếp.</div>
      <p v-if="actionError" class="wk-error-line">{{ actionError }}</p>

      <div class="wk-two">
        <div class="wk-col">
          <CollabEditor v-if="editing" :doc="doc" :folders="folders.data.value ?? []" @done="(editing = false), reload()" @reload="reload" />
          <section v-else-if="viewing" class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Phiên bản {{ viewing.version }}{{ isCurrent ? ' (hiện tại)' : '' }}</h2>
              <div class="wk-row">
                <button v-if="doc.canEdit && !isCurrent" type="button" class="wk-btn wk-btn-small" @click="restore(viewing.version)">Khôi phục bản này</button>
                <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="viewing = null">Đóng</button>
              </div>
            </div>
            <span class="wk-muted wk-small">{{ viewing.author?.fullName ?? 'Ai đó' }} lưu lúc {{ formatWhen(viewing.createdAt) }}<template v-if="viewing.note"> · {{ viewing.note }}</template></span>
            <span v-if="!isCurrent" class="wk-segmented" role="group" aria-label="Cách xem" style="align-self: flex-start">
              <button type="button" :class="{ on: !diffMode }" @click="diffMode = false">Nội dung</button>
              <button type="button" :class="{ on: diffMode }" @click="diffMode = true">So với bản hiện tại</button>
            </span>
            <template v-if="!diffMode || isCurrent">
              <span v-if="viewing.title !== doc.title" class="wk-muted wk-small">Tiêu đề lúc đó: {{ viewing.title }}</span>
              <WkMarkdown :source="viewing.content" />
            </template>
            <div v-else-if="diffRows === 'too-long'" class="wk-card wk-info">Văn bản quá dài để so sánh từng dòng. Hãy xem từng phiên bản riêng.</div>
            <p v-else-if="!diffRows.changed" class="wk-muted">Hai phiên bản có nội dung giống nhau.</p>
            <div v-else class="wk-stack" style="gap: 4px">
              <span class="wk-muted wk-small">Dòng đỏ chỉ có ở phiên bản này, dòng xanh chỉ có ở bản hiện tại.</span>
              <div class="wk-diff" role="region" aria-label="So sánh phiên bản">
                <div v-for="(r, i) in diffRows.rows" :key="i" :class="r.kind === 'fold' ? 'wk-diff-fold' : `wk-diff-line wk-diff-${r.kind}`">{{ r.text }}</div>
              </div>
            </div>
          </section>
          <section v-else class="wk-card">
            <WkMarkdown v-if="doc.content" :source="doc.content" />
            <p v-else class="wk-muted">Tài liệu chưa có nội dung.{{ doc.canEdit ? ' Bấm "Chỉnh sửa" để bắt đầu viết.' : '' }}</p>
          </section>
        </div>

        <div class="wk-col">
          <section class="wk-card wk-stack">
            <h2>Thông tin</h2>
            <dl class="wk-facts">
              <dt>Người tạo</dt><dd>{{ doc.createdBy?.fullName ?? '—' }}</dd>
              <dt>Tạo lúc</dt><dd>{{ formatWhen(doc.createdAt) }}</dd>
              <dt>Sửa gần nhất</dt><dd>{{ doc.updatedBy?.fullName ?? '—' }}, {{ formatWhen(doc.updatedAt) }}</dd>
              <dt>Thư mục</dt><dd>{{ folderName }}</dd>
            </dl>
          </section>

          <section class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Tệp đính kèm</h2>
              <template v-if="canAttach">
                <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="uploadBusy" @click="fileInput.click()">Tải tệp lên</button>
                <input ref="fileInput" type="file" multiple hidden @change="upload" />
              </template>
            </div>
            <p v-if="!doc.attachments.length" class="wk-muted wk-small">Chưa có tệp nào. Mỗi tệp tối đa 10 MB.</p>
            <div v-for="a in doc.attachments" :key="a.id" class="wk-between">
              <div class="wk-stack" style="gap: 1px; min-width: 0">
                <button type="button" class="wk-link" style="color: var(--text); text-align: left; font-size: 13px" @click="download(a)">{{ a.fileName }}</button>
                <span class="wk-muted wk-small">{{ formatBytes(a.sizeBytes) }} · {{ a.uploadedBy?.fullName ?? 'Ai đó' }}, {{ formatWhen(a.createdAt) }}</span>
              </div>
              <button v-if="canAttach" type="button" class="wk-link" @click="removeAttachment(a)">Xóa</button>
            </div>
            <p v-if="attachError" class="wk-error-line">{{ attachError }}</p>
          </section>

          <section class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Gắn với</h2>
              <button v-if="canAttach" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="adding = !adding">{{ adding ? 'Đóng' : 'Thêm' }}</button>
            </div>
            <p v-if="!doc.links.length && !adding" class="wk-muted wk-small">Chưa gắn với công việc, sprint hay cuộc họp nào.</p>
            <div v-for="l in doc.links" :key="`${l.targetType}-${l.targetId}`" class="wk-between">
              <div class="wk-stack" style="gap: 1px">
                <router-link :to="linkHref(l)">{{ l.label }}</router-link>
                <span class="wk-muted wk-small">{{ LINK_LABEL[l.targetType] }}</span>
              </div>
              <button v-if="canAttach" type="button" class="wk-link" @click="removeLink(l)">Gỡ</button>
            </div>
            <template v-if="adding">
              <span class="wk-segmented" role="group" aria-label="Loại đối tượng" style="align-self: flex-start">
                <button v-for="(label, k) in LINK_LABEL" :key="k" type="button" :class="{ on: linkKind === k }" @click="linkKind = k">{{ label }}</button>
              </span>
              <input v-if="linkKind === 'ISSUE'" v-model="linkQ" type="search" placeholder="Tìm công việc theo tên hoặc mã…" aria-label="Tìm công việc" />
              <p v-if="candidatesRes.error.value" class="wk-error-line">{{ candidatesRes.error.value }}</p>
              <p v-if="candidatesPath && candidatesRes.data.value && !candidates.length" class="wk-muted wk-small">Không còn gì để gắn.</p>
              <div v-for="c in candidates" :key="c.id" class="wk-between">
                <span class="wk-small">{{ c.label }}</span>
                <button type="button" class="wk-btn wk-btn-small" @click="addLink(c.id)">Gắn</button>
              </div>
            </template>
          </section>

          <section class="wk-card wk-stack">
            <h2>Lịch sử phiên bản</h2>
            <p v-if="versions.error.value" class="wk-error-line">{{ versions.error.value }}</p>
            <div v-for="v in versions.data.value ?? []" :key="v.version" class="wk-between" :style="viewing?.version === v.version ? 'background: var(--sunken); border-radius: 8px; padding: 0 4px' : ''">
              <div class="wk-stack" style="gap: 1px">
                <button type="button" class="wk-link" style="color: var(--text); text-align: left; font-size: 13px" @click="openVersion(v.version)">Phiên bản {{ v.version }}{{ v.version === doc.version ? ' (hiện tại)' : '' }}</button>
                <span class="wk-muted wk-small">{{ v.author?.fullName ?? 'Ai đó' }}, {{ formatWhen(v.createdAt) }}</span>
                <span v-if="v.note" class="wk-small">{{ v.note }}</span>
              </div>
              <button v-if="doc.canEdit && v.version !== doc.version" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="restore(v.version)">Khôi phục</button>
            </div>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
