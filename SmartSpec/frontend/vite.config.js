import { fileURLToPath, URL } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [vue(), vueDevTools()],
    // Bản build bỏ console.log/debug (code cũ in cả dữ liệu dự án ra console); warn/error vẫn giữ để còn dò lỗi.
    esbuild: mode === 'production' ? { pure: ['console.log', 'console.debug'] } : {},
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host: '0.0.0.0', // cho phép truy cập từ các thiết bị khác
      port: Number(env.VITE_PORT || 5174), // 5173 thuộc WorkHub khi chạy cùng máy
      strictPort: true,
      allowedHosts: ['localhost', '192.168.1.15'],
      proxy: {
        // WebSocket realtime của WorkHub (src/work/realtime.js). Backend chỉ nhận Origin = FRONTEND_BASE_URL của nó, nên
        // ở dev proxy gửi Origin đó; production cần thêm origin của ứng dụng chung vào danh sách cho phép phía backend.
        '/wh/ws': {
          target: (env.VITE_WORKHUB_TARGET || 'http://localhost:8080').replace(/^http/, 'ws'),
          ws: true,
          rewrite: path => path.replace(/^\/wh/, ''),
          headers: { origin: env.VITE_WORKHUB_ORIGIN || 'http://localhost:5173' },
        },
        // Phân hệ Công việc: backend WorkHub, gọi bằng /wh/api/... (src/work/client.js)
        '/wh': {
          target: env.VITE_WORKHUB_TARGET || 'http://localhost:8080',
          changeOrigin: true,
          rewrite: path => path.replace(/^\/wh/, ''),
        },
        // Lõi (backend SmartSpec). Dev chạy giống cổng chung khi đặt VITE_BACKEND_URL= (rỗng): mọi thứ cùng origin :5174.
        '/api': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '/socket.io': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          ws: true,
          changeOrigin: true,
        },
      },
    },
  }
})
