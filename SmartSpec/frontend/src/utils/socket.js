import { io } from "socket.io-client";

const BACKEND_URL = (import.meta.env.VITE_BACKEND_URL ?? "http://localhost:8000");

// Danh tính do server xác định từ access token (đọc lại mỗi lần kết nối/kết nối lại, nên luôn là token mới nhất).
export const socket = io(BACKEND_URL, {
  transports: ["websocket"],
  reconnection: true,
  auth: (cb) => { socket.__uid = localStorage.getItem("userId"); cb({ token: localStorage.getItem("accessToken") }) },
});

let initialized = false
let identity = null // tài khoản (userId) mà kết nối hiện tại đang đại diện

/**
 * Gắn các listener chung một lần. Mỗi lần (kết nối lại) đều vào phòng cá nhân theo userId hiện tại, nên sau khi đăng
 * nhập/đổi tài khoản chỉ cần gọi lại hàm này: nếu token đổi thì kết nối lại để server nhận đúng người.
 */
export function initSocketConnection() {
  const userId = localStorage.getItem("userId")
  if (!initialized) {
    initialized = true
    socket.on("connect", () => {
      const userId = localStorage.getItem("userId")
      if (userId) socket.emit("notification", userId) // phòng cá nhân: thông báo, dự án do Claude tạo…
      socket.emit("join_system_logs")
    })
    socket.on("log_event", (event) => {
      // eslint-disable-next-line no-console -- chỉ in ở môi trường dev
      if (import.meta.env.DEV) console.debug(event.projectId ? "📘 [Project Log Event]:" : "🌍 [System Log Event]:", event)
    })
    socket.on("disconnect", () => {
      // eslint-disable-next-line no-console -- chỉ in ở môi trường dev
      if (import.meta.env.DEV) console.debug("Socket disconnected")
    })
  }
  // Chỉ kết nối lại khi đổi tài khoản (vừa đăng nhập): làm mới token thì giữ nguyên kết nối và các phòng dự án đã vào
  if (userId && userId !== identity) {
    const first = identity === null && socket.connected && socket.__uid === userId
    identity = userId
    if (first) return
    if (socket.connected) socket.disconnect().connect()
    else socket.connect()
  }
}
