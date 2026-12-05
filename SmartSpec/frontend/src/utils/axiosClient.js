import axios from "axios";

const backendBaseURL = (import.meta.env.VITE_BACKEND_URL ?? "http://localhost:8000");

// Tạo instance riêng
const axiosClient = axios.create({
  baseURL: backendBaseURL,
  withCredentials: true,
});

// Thêm interceptor để gắn accessToken vào mọi request
axiosClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      config.headers["Authorization"] = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

const PUBLIC_PATH = /^\/(login|register|forgot-password|reset-password|verify|oauth)/;

/**
 * Làm mới token đúng một lần cho mọi request cùng gặp 401 (trước đây mỗi request tự gọi /auth/token: refresh token
 * xoay vòng nên lần gọi thứ hai bị từ chối và đá người dùng ra trang đăng nhập).
 */
let refreshing = null;
function refreshOnce() {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = localStorage.getItem("refreshToken");
      if (!refreshToken) throw new Error("No refresh token");
      const res = await axios.post(`${backendBaseURL}/api/auth/token`, { refreshToken });
      // backend trả cả snake_case và camelCase; chấp nhận cả hai và không bao giờ lưu "undefined"
      const newAccessToken = res.data.accessToken || res.data.access_token;
      const newRefreshToken = res.data.refreshToken || res.data.refresh_token;
      if (!newAccessToken || !newRefreshToken) throw new Error("Refresh response has no tokens");
      localStorage.setItem("accessToken", newAccessToken);
      localStorage.setItem("refreshToken", newRefreshToken);
      return newAccessToken;
    })().finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  }
  return refreshing;
}

// Xử lý response + refresh token nếu accessToken hết hạn
axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Các endpoint đăng nhập/đăng ký tự trả 401 có ý nghĩa (sai mật khẩu...): không refresh, để trang tự hiện lỗi.
    const isAuthEndpoint = /\/api\/auth\/(login|register|verify-otp|forgot-password|reset-password|verify-email|token)\b/.test(originalRequest?.url || "");

    // Nếu lỗi là 401 (token hết hạn) và chưa thử refresh
    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      originalRequest._retry = true;

      try {
        const newAccessToken = await refreshOnce();
        originalRequest.headers["Authorization"] = `Bearer ${newAccessToken}`;
        return axiosClient(originalRequest);
      } catch {
        // Hết phiên: xoá token; chỉ chuyển về /login khi đang ở trang cần đăng nhập (đang ở /login thì không tải lại trang)
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
        if (!PUBLIC_PATH.test(window.location.pathname)) window.location.href = "/login";
      }
    }

    // Còn giữ mật khẩu tạm: mọi API (trừ đổi mật khẩu) trả 403 PASSWORD_CHANGE_REQUIRED → về trang đổi mật khẩu.
    if (error.response?.status === 403 && error.response?.data?.code === "PASSWORD_CHANGE_REQUIRED" && window.location.pathname !== "/change-password") {
      window.location.href = "/change-password";
    }

    return Promise.reject(error);
  }
);

export default axiosClient;
