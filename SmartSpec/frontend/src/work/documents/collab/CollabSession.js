import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness'
import * as Y from 'yjs'
import { wh } from '../../client'
import { onRealtime, realtimeStatus, sendRealtime, startRealtime } from '../../realtime'

/**
 * Bản sao trực tiếp của một tài liệu (chép từ WorkHub pages/documents/collab/CollabSession.ts): một Y.Doc + awareness
 * (con trỏ, tên), đồng bộ với người khác qua máy chủ chuyển tiếp. Máy chủ chỉ lưu và chuyển bytes; trộn nội dung làm ở
 * đây nên hai người gõ cùng lúc không ghi đè nhau. Sửa khi mất mạng vẫn nằm trong Y.Doc và được gửi đủ khi nối lại.
 */
const REMOTE = 'remote'
const SNAPSHOT_AFTER_MS = 6000

export function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  return btoa(binary)
}
export function fromBase64(text) {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** Phiên đang sống của mỗi tài liệu trong tab: phiên bị thay thế không được kéo phiên mới ra khỏi phòng. */
const active = new Map()

export class CollabSession {
  constructor(documentId, onChange, onReset) {
    this.documentId = documentId
    this.onChange = onChange
    this.onReset = onReset
    this.doc = new Y.Doc()
    this.text = this.doc.getText('content')
    this.awareness = new Awareness(this.doc)
    this.status = 'connecting' // connecting | syncing | ready | offline | reset | error
    this.canEdit = false
    this.savedAt = null
    this.error = null
    this.epoch = 0
    this.lastSeq = 0
    this.pending = 0
    this.changedSinceSnapshot = false
    this.snapshotTimer = null
    this.offs = []
    this.destroyed = false
    this.joinWaiter = null
    this.seedContent = ''
    this.onLocalUpdate = (update, origin) => {
      this.touch()
      if (origin === REMOTE || !this.canEdit) return
      this.pending++
      sendRealtime({ type: 'doc.update', documentId: this.documentId, epoch: this.epoch, update: toBase64(update) })
      if (realtimeStatus.value !== 'open') this.set('offline')
    }
    this.onAwarenessUpdate = (change, origin) => {
      if (origin === REMOTE) return
      this.broadcastAwareness([...change.added, ...change.updated, ...change.removed])
    }
  }

  // ---- vòng đời ----
  async start(user) {
    startRealtime()
    active.set(this.documentId, this)
    this.awareness.setLocalStateField('user', { id: user.id, name: user.name, color: user.color, colorLight: `${user.color}33` })
    this.listen()
    // Gắn trước lần đồng bộ đầu: nạp văn bản đã lưu vào CRDT là thay đổi cục bộ phải được gửi đi.
    this.doc.on('update', this.onLocalUpdate)
    this.awareness.on('update', this.onAwarenessUpdate)
    try {
      await this.sync(true)
      this.broadcastAwareness([this.doc.clientID])
    } catch (err) {
      this.fail(err)
    }
  }
  /** Ngừng nghe ngay nhưng giữ tài liệu cho lần flush cuối. */
  detach() {
    this.destroyed = true
    clearTimeout(this.snapshotTimer)
    this.offs.forEach((off) => off())
    this.offs = []
    this.doc.off('update', this.onLocalUpdate)
    this.awareness.off('update', this.onAwarenessUpdate)
  }
  destroy() {
    this.detach()
    if (active.get(this.documentId) === this) {
      active.delete(this.documentId)
      sendRealtime({ type: 'doc.leave', documentId: this.documentId })
    }
    this.awareness.destroy()
    this.doc.destroy()
  }
  get unsaved() {
    return this.changedSinceSnapshot || this.pending > 0
  }
  async flush() {
    clearTimeout(this.snapshotTimer)
    if (this.changedSinceSnapshot && this.canEdit) await this.snapshot(false, null)
  }
  async saveVersion(note) {
    clearTimeout(this.snapshotTimer)
    return this.snapshot(true, note)
  }

  // ---- vào phòng và bắt kịp ----
  async sync(first) {
    this.set('connecting')
    const joined = await this.join()
    this.epoch = joined.epoch
    this.canEdit = joined.canEdit
    this.set('syncing')
    const state = await wh(`/api/documents/${this.documentId}/collab`)
    if (state.epoch !== joined.epoch) throw new Error('RESTART')
    this.seedContent = state.content
    this.doc.transact(() => {
      if (state.snapshot) Y.applyUpdate(this.doc, fromBase64(state.snapshot), REMOTE)
      for (const u of state.updates) Y.applyUpdate(this.doc, fromBase64(u.update), REMOTE)
    }, REMOTE)
    this.lastSeq = Math.max(this.lastSeq, state.lastSeq)
    if (joined.init) this.seed()
    this.set(state.empty && !joined.init && state.content.length > 0 && this.text.length === 0 ? 'syncing' : 'ready')
    if (!first && (this.pending > 0 || this.changedSinceSnapshot)) {
      this.pending++
      sendRealtime({ type: 'doc.update', documentId: this.documentId, epoch: this.epoch, update: toBase64(Y.encodeStateAsUpdate(this.doc)) })
    }
    if (!first) this.broadcastAwareness([this.doc.clientID])
  }
  async join() {
    for (let attempt = 0; attempt < 30; attempt++) {
      if (this.destroyed) throw new Error('DESTROYED')
      let timer
      const joined = new Promise((resolve, reject) => {
        this.joinWaiter = resolve
        timer = setTimeout(() => reject(new Error('TIMEOUT')), 6000)
      })
      if (sendRealtime({ type: 'doc.join', documentId: this.documentId })) {
        try {
          return await joined
        } catch {
          // không có trả lời: thử lại
        } finally {
          clearTimeout(timer)
        }
      } else {
        clearTimeout(timer)
        joined.catch(() => {})
        await new Promise((r) => setTimeout(r, 500))
      }
    }
    throw new Error('Không kết nối được tới máy chủ thời gian thực. Hãy kiểm tra mạng rồi thử lại.')
  }
  /** Văn bản đã lưu thành dữ liệu CRDT đúng một lần, do người soạn mà máy chủ chọn. */
  seed() {
    if (this.text.length === 0 && this.seedContent.length > 0) this.doc.transact(() => this.text.insert(0, this.seedContent), 'seed')
  }

  // ---- tin từ máy chủ ----
  listen() {
    const mine = (f) => f.documentId === this.documentId
    this.offs.push(
      onRealtime('doc.joined', (f) => {
        if (!mine(f)) return
        this.joinWaiter?.({ epoch: Number(f.epoch), canEdit: Boolean(f.canEdit), init: Boolean(f.init) })
        this.joinWaiter = null
      }),
      onRealtime('doc.update', (f) => {
        if (!mine(f) || Number(f.epoch) !== this.epoch) return
        Y.applyUpdate(this.doc, fromBase64(String(f.update)), REMOTE)
        this.lastSeq = Math.max(this.lastSeq, Number(f.seq))
        if (this.status === 'syncing' && this.text.length > 0) this.set('ready')
        this.touch()
      }),
      onRealtime('doc.ack', (f) => {
        if (!mine(f)) return
        this.pending = Math.max(0, this.pending - 1)
        this.lastSeq = Math.max(this.lastSeq, Number(f.seq))
      }),
      onRealtime('doc.awareness', (f) => {
        if (mine(f)) applyAwarenessUpdate(this.awareness, fromBase64(String(f.update)), REMOTE)
      }),
      onRealtime('doc.peer_left', (f) => {
        if (mine(f)) removeAwarenessStates(this.awareness, f.clientIds ?? [], REMOTE)
      }),
      onRealtime('doc.init', (f) => {
        if (!mine(f)) return
        this.seed()
        this.set('ready')
      }),
      onRealtime('doc.reset', (f) => {
        if (!mine(f)) return
        this.set('reset')
        this.onReset()
      }),
      onRealtime('doc.error', (f) => {
        if (mine(f)) this.fail(new Error(f.code === 'FORBIDDEN' ? 'Bạn không có quyền sửa tài liệu này.' : `Lỗi đồng bộ (${String(f.code)}).`))
      }),
      onRealtime('reconnected', () => {
        if (this.destroyed) return
        this.sync(false).catch((err) => this.fail(err))
      }),
    )
  }

  broadcastAwareness(clients) {
    sendRealtime({ type: 'doc.awareness', documentId: this.documentId, clientId: this.doc.clientID, update: toBase64(encodeAwarenessUpdate(this.awareness, clients)) })
  }

  // ---- lưu ----
  touch() {
    this.changedSinceSnapshot = true
    this.onChange()
    clearTimeout(this.snapshotTimer)
    if (this.canEdit) this.snapshotTimer = setTimeout(() => void this.snapshot(false, null).catch(() => {}), SNAPSHOT_AFTER_MS)
  }
  async snapshot(createVersion, note) {
    const result = await wh(`/api/documents/${this.documentId}/collab/snapshot`, {
      method: 'POST',
      body: { epoch: this.epoch, seq: this.lastSeq, state: toBase64(Y.encodeStateAsUpdate(this.doc)), text: this.text.toString(), createVersion, note },
    })
    this.changedSinceSnapshot = false
    this.savedAt = new Date()
    this.onChange()
    return result
  }

  set(status) {
    if (this.status !== status) {
      this.status = status
      this.onChange()
    }
  }
  fail(err) {
    const message = err instanceof Error ? err.message : String(err)
    if (message === 'DESTROYED') return
    if (message === 'RESTART') {
      this.set('reset')
      this.onReset()
      return
    }
    this.error = message
    this.set('error')
  }
}
