<script setup>
import { computed } from 'vue'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { DOCUMENT_TYPE_LABELS } from './labels'

/** Tài liệu gắn với một công việc, sprint hoặc cuộc họp; không có thì không hiện gì. */
const props = defineProps({ targetType: { type: String, required: true }, targetId: { type: String, required: true } })
const { ssId, whId } = useWork()
const { data } = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/documents?linkedType=${props.targetType}&linkedId=${props.targetId}&size=20` : null)))
</script>

<template>
  <section v-if="data?.items.length" class="wk-card wk-stack">
    <h2>Tài liệu liên quan</h2>
    <div v-for="doc in data.items" :key="doc.id" class="wk-stack" style="gap: 1px">
      <router-link :to="`/project/${ssId}/work/documents/${doc.id}`">{{ doc.title }}</router-link>
      <span class="wk-muted wk-small">{{ DOCUMENT_TYPE_LABELS[doc.type] }}</span>
    </div>
  </section>
</template>
