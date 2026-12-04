<template>
  <svg 
    class="relationships-layer" 
    :class="layerClass" 
    :style="layerStyle" 
    :width="svgWidth" 
    :height="svgHeight"
    v-if="showRelationships"
  >
    <defs>
      <marker
        :id="`arrowhead-${layer}`"
        markerWidth="10"
        markerHeight="7"
        refX="9"
        refY="3.5"
        orient="auto"
      >
        <polygon points="0 0, 10 3.5, 0 7" class="arrowhead" />
      </marker>
      <marker
        :id="`arrowhead-highlighted-${layer}`"
        markerWidth="12"
        markerHeight="9"
        refX="11"
        refY="4.5"
        orient="auto"
      >
        <polygon points="0 0, 12 4.5, 0 9" class="arrowhead-highlighted" />
      </marker>
    </defs>

    <!-- Render relationships -->
    <path
      v-for="(relationship, index) in relationships"
      :key="`rel-${layer}-${index}`"
      :d="calculateRelationshipPath(relationship)"
      class="relationship-path"
      :class="[
        relationship.type,
        {
          'relationship-colored': relationship.isColored,
          'relationship-highlighted': isRelationshipHighlighted(relationship),
          'relationship-selected': isRelationshipSelected(relationship),
          'relationship-related': isRelationshipRelated(relationship),
        },
      ]"
      :marker-end="
        isRelationshipHighlighted(relationship)
          ? `url(#arrowhead-highlighted-${layer})`
          : `url(#arrowhead-${layer})`
      "
      @click.stop="$emit('relationship-click', relationship)"
      @mouseenter="$emit('relationship-enter', relationship)"
      @mouseleave="$emit('relationship-leave')"
    />
  </svg>
</template>

<script>
import { route, toPath } from '@/utils/orthoRouter'

export default {
  name: 'RelationshipLayer',
  props: {
    relationships: Array,
    tables: Array,
    zoomLevel: Number,
    diagramOffset: Object,
    diagramWidth: {
      type: Number,
      default: 2000,
    },
    diagramHeight: {
      type: Number,
      default: 2000,
    },
    layer: {
      type: String,
      default: 'over',
      validator: (value) => ['over', 'under'].includes(value),
    },
    highlightedRelationship: Object,
    highlightedColumn: {
      type: Object,
      default: null,
    },
    selectedRelationship: Object,
    focusedTable: Object,
    /** (tên bảng) => {x,y,w,h} — kích thước thật của thẻ (cha đo DOM) */
    boxOfTable: Function,
    /** (tên bảng, tên cột) => toạ độ y tâm dòng cột trên sơ đồ, hoặc null */
    columnY: Function,
    /** đổi khi thẻ đã vẽ xong / đổi kích thước, để tính lại đường */
    layoutTick: { type: Number, default: 0 },
  },
  data() {
    return { pathCache: new Map() }
  },
  emits: ['relationship-click', 'relationship-enter', 'relationship-leave'],
  computed: {
    layerClass() {
      return `relationships-${this.layer}`
    },
    layerStyle() {
      return {
        transform: `translate(${this.diagramOffset.x}px, ${this.diagramOffset.y}px) scale(${this.zoomLevel})`,
        transformOrigin: '0 0',
        // kích thước theo toạ độ sơ đồ (thuộc tính width/height), không theo khung nhìn: trước đây 100% khung nhìn
        // rồi thu nhỏ theo zoom nên đường ở phần dưới/phải sơ đồ bị cắt mất
        overflow: 'visible',
      }
    },
    // chữ ký vị trí mọi bảng: đổi khi kéo thả / xếp lại → khoá nhớ đệm của đường đổi theo
    layoutKey() {
      return this.layoutTick + ':' + this.tables.map((t) => `${t.name}@${Math.round(t.position?.x || 0)},${Math.round(t.position?.y || 0)}`).join(';')
    },
    showRelationships() {
      return this.relationships && this.relationships.length > 0
    },
    svgWidth() {
      return this.diagramWidth
    },
    svgHeight() {
      return this.diagramHeight
    },
  },
  methods: {
    /** Khung {x,y,w,h} của một bảng: lấy từ cha (đo DOM) nếu có, không thì ước lượng. */
    boxOf(name) {
      if (this.boxOfTable) return this.boxOfTable(name)
      const t = this.tables.find((x) => x.name === name)
      if (!t) return null
      const p = t.position || { x: 0, y: 0 }
      return { x: p.x, y: p.y, w: 320, h: Math.min(500, 64 + (t.columns?.length || 0) * 34) }
    },
    /**
     * Đường quan hệ: đi ra từ đúng dòng cột khoá ngoại, vào đúng dòng khoá chính, gấp khúc vuông góc và vòng
     * tránh các thẻ bảng khác (utils/orthoRouter). Nhớ kết quả theo vị trí mọi bảng nên rê chuột không tính lại.
     */
    calculateRelationshipPath(relationship) {
      const key = `${this.layoutKey}|${relationship.from_table}.${relationship.from_column}>${relationship.to_table}.${relationship.to_column}`
      if (this.pathCache.has(key)) return this.pathCache.get(key)
      const d = this.computePath(relationship)
      if (this.pathCache.size > 500) this.pathCache.clear()
      this.pathCache.set(key, d)
      return d
    },
    computePath(rel) {
      const a = this.boxOf(rel.from_table)
      const b = this.boxOf(rel.to_table)
      if (!a || !b) return ''
      const clampY = (box, y) => Math.max(box.y + 20, Math.min(box.y + box.h - 12, y))
      const ya = clampY(a, this.columnY?.(rel.from_table, rel.from_column) ?? a.y + a.h / 2)
      const yb = clampY(b, this.columnY?.(rel.to_table, rel.to_column) ?? b.y + 24)
      const port = (box, y, dir) => ({ x: dir === 'R' ? box.x + box.w : box.x, y, dir })
      const boxes = this.tables.map((t) => this.boxOf(t.name)).filter(Boolean)
      const GAP = 24
      let options
      if (rel.from_table === rel.to_table) options = [['R', 'R']]
      else if (b.x >= a.x + a.w + GAP) options = [['R', 'L']]
      else if (b.x + b.w + GAP <= a.x) options = [['L', 'R']]
      else options = [['R', 'R'], ['L', 'L']] // xếp chồng dọc: thử vòng bên phải và bên trái, lấy đường ngắn hơn
      let best = null
      let bestLen = Infinity
      for (const [sd, ed] of options) {
        const s = port(a, ya, sd)
        const e = port(b, yb, ed)
        const pts = route(s, e, boxes) || [s, { x: s.x + (sd === 'R' ? 16 : -16), y: s.y }, { x: s.x + (sd === 'R' ? 16 : -16), y: e.y }, e]
        const len = pts.reduce((n, p, i) => (i ? n + Math.abs(p.x - pts[i - 1].x) + Math.abs(p.y - pts[i - 1].y) + 36 : 0), 0)
        if (len < bestLen) { bestLen = len; best = pts }
      }
      return toPath(best)
    },

    isRelationshipHighlighted(relationship) {
      if (!this.highlightedRelationship && !this.highlightedColumn) return false

      if (this.highlightedRelationship === relationship) return true

      if (this.highlightedColumn) {
        const { column, table } = this.highlightedColumn

        return (
          (relationship.from_table === table.name && relationship.from_column === column.name) ||
          (relationship.to_table === table.name && relationship.to_column === column.name)
        )
      }

      return false
    },

    isRelationshipSelected(relationship) {
      return this.selectedRelationship === relationship
    },

    isRelationshipRelated(relationship) {
      if (!this.focusedTable) return true
      return (
        relationship.from_table === this.focusedTable.name ||
        relationship.to_table === this.focusedTable.name
      )
    },
  },
}
</script>

<style scoped>
.relationships-layer {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
}

.relationships-under {
  z-index: 5;
}

.relationships-over {
  z-index: 15;
}

.relationship-path {
  fill: none;
  stroke: var(--muted);
  stroke-width: 2.5;
  pointer-events: stroke;
  cursor: pointer;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  pointer-events: none;
  opacity: 0.7;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.1));
}

.relationship-path:hover,
.relationship-path.relationship-highlighted {
  stroke-width: 3.5;
  opacity: 1;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.15));
}

.relationship-path.relationship-highlighted.one-to-one {
  stroke: var(--success);
  filter: drop-shadow(0 2px 6px rgba(16, 185, 129, 0.4));
}

.relationship-path.relationship-highlighted.one-to-many {
  stroke: var(--ink);
  filter: drop-shadow(0 2px 6px rgba(59, 130, 246, 0.4));
}

.relationship-path.relationship-highlighted.many-to-one {
  stroke: var(--ink);
  filter: drop-shadow(0 2px 6px rgba(139, 92, 246, 0.4));
}

.relationship-path.relationship-highlighted.many-to-many {
  stroke: var(--warning);
  filter: drop-shadow(0 2px 6px rgba(245, 158, 11, 0.4));
}

/* Arrowhead styles */
.arrowhead {
  fill: var(--muted);
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.1));
}

.arrowhead-highlighted {
  fill: var(--text);
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.15));
}

.arrowhead-one-to-one {
  fill: var(--success);
}

.arrowhead-one-to-many {
  fill: var(--success-soft);
}

.arrowhead-many-to-one {
  fill: var(--ink);
}

.arrowhead-many-to-many {
  fill: var(--danger);
}

.relationship-type-badge.one-to-one {
  background: var(--success);
}

.relationship-type-badge.one-to-many {
  background: var(--success-soft);
}

.relationship-type-badge.many-to-one {
  background: var(--ink);
}

.relationship-type-badge.many-to-many {
  background: var(--danger);
}

/* Relationship coloring when enabled */
.relationship-path.relationship-colored.one-to-one {
  stroke: var(--success);
  opacity: 0.8;
}

.relationship-path.relationship-colored.one-to-many {
  stroke: var(--ink);
  opacity: 0.8;
}

.relationship-path.relationship-colored.many-to-one {
  stroke: var(--ink);
  opacity: 0.8;
}

.relationship-path.relationship-colored.many-to-many {
  stroke: var(--warning);
  opacity: 0.8;
}

.relationship-path.relationship-selected {
  stroke-width: 4;
  opacity: 1;
  filter: drop-shadow(0 4px 8px rgba(10, 10, 10, 0.4));
  animation: pulse-relationship 2s ease-in-out infinite;
}

@keyframes pulse-relationship {
  0%, 100% {
    opacity: 1;
  }
  50% {
    opacity: 0.8;
  }
}

/* Relationship type styles */
.relationship-path.one-to-one {
  stroke-dasharray: 5, 5;
}

.relationship-path.one-to-many {
  stroke-dasharray: none;
}

.relationship-path.many-to-one {
  stroke-dasharray: none;
}

.relationship-path.many-to-many {
  stroke-dasharray: 10, 5;
}

.relationship-path:hover .arrowhead,
.relationship-path.relationship-highlighted .arrowhead {
  fill: var(--ink);
}

.relationship-path:not(.relationship-related) {
  opacity: 0.15;
  stroke-width: 1;
  transition: all 0.3s ease;
  pointer-events: none;
}

.relationship-path.relationship-related {
  opacity: 1;
  stroke-width: 2.5;
  transition: all 0.3s ease;
  pointer-events: none;
}

/* Đảm bảo relationship highlight hoạt động */
.relationship-path.relationship-highlighted {
  stroke-width: 4 !important;
  opacity: 1 !important;
  filter: drop-shadow(0 2px 4px rgba(59, 130, 246, 0.5));
}
</style>