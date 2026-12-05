// src/api/admin.js
import axiosClient from "@/utils/axiosClient";
import { isAuthenticated, isAdmin, isTokenExpired, logout } from "@/utils/authGuard";


/**
 * Interceptor phụ — nếu token hết hạn hoặc không phải admin thì logout
 */
axiosClient.interceptors.request.use((config) => {
  if (!isAuthenticated() || !isAdmin() || isTokenExpired()) {
    console.warn("⚠️ Token invalid or expired — logging out");
    logout();
    window.location.href = "/login";
    return Promise.reject("Unauthorized");
  }
  return config;
});

// ==================== DASHBOARD ====================
export const getDashboardStats = () => axiosClient.get(`/api/admin/dashboard/stats`);
export const getRecentActivities = () => axiosClient.get(`/api/admin/dashboard/activities`);

// ==================== USER PROFILE MANAGEMENT ====================
/**
 * Update user profile
 * @param {Object} profileData - Profile data including name, dob, gender, avatar_url, status
 * @returns {Promise} API response
 */
export const updateProfile = (profileData) => {
  return axiosClient.patch('/api/users/update-profile', profileData);
};

/**
 * Change user password
 * @param {Object} passwordData - { oldPassword, newPassword }
 * @returns {Promise} API response
 */
export const changePassword = (passwordData) => {
  return axiosClient.post('/api/users/change-password', passwordData);
};

/**
 * Change user email
 * @param {string} newEmail - New email address
 * @returns {Promise} API response
 */
export const changeEmail = (newEmail) => {
  return axiosClient.post('/api/users/change-email', { newEmail });
};

// ==================== ADMIN USER MANAGEMENT ====================
/**
 * Get all users (Admin only)
 * @returns {Promise} API response
 */
export const getUsers = () => {
  return axiosClient.get('/api/users');
};

/**
 * Get user by ID (Admin only)
 * @param {string} id - User ID
 * @returns {Promise} API response
 */
export const getUserById = (id) => {
  return axiosClient.get(`/api/users/${id}`);
};

/**
 * Create new user
 * @param {Object} data - User data
 * @returns {Promise} API response
 */
export const createUser = (data) => {
  return axiosClient.post(`/api/users`, data);
};

/**
 * Update user by ID (Admin only)
 * @param {string} id - User ID
 * @param {Object} userData - User data
 * @returns {Promise} API response
 */
export const updateUser = (id, userData) => {
  return axiosClient.patch(`/api/users/${id}`, userData);
};

/**
 * Delete user by ID (Admin only)
 * @param {string} id - User ID
 * @returns {Promise} API response
 */
export const deleteUser = (id) => {
  return axiosClient.delete(`/api/users/${id}`);
};

/**
 * Reset user password by ID (Admin only)
 * @param {string} id - User ID
 * @returns {Promise} API response
 */
export const resetUserPassword = (id) => {
  return axiosClient.put(`/api/users/reset-password/${id}`);
};

/**
 * Search users by name or email (Admin only)
 * @param {string} content - Search content
 * @returns {Promise} API response
 */
export const searchUsers = (content) => {
  return axiosClient.post('/api/users/search', { 
    content 
  });
};

/**
 * Filter users by criteria (Admin only)
 * @param {Object} filters - { system_role, status, gender }
 * @returns {Promise} API response
 */
export const filterUsers = (filters) => {
  return axiosClient.post('/api/users/filter', filters);
};

// Legacy functions for backward compatibility
export const toggleUserStatus = (id, active) =>
  axiosClient.patch(`/api/users/${id}/status`, { active });
export const bulkUserAction = (userIds, action) =>
  axiosClient.post(`/api/users/bulk-action`, { userIds, action });

// ==================== API KEYS ====================
// Lấy tất cả API keys (không có filter/search params như Frontend hiện tại)
export const getApiKeys = () => axiosClient.get(`/api/keys`);
// Lấy API key theo ID
export const getApiKeyById = (id) => axiosClient.get(`/api/keys/${id}`);
// Tạo API key mới
export const createApiKey = (data) => axiosClient.post(`/api/keys`, data);
// Cập nhật API key
export const updateApiKey = (id, data) => axiosClient.patch(`/api/keys/${id}`, data);
// Xóa API key
export const deleteApiKey = (id) => axiosClient.delete(`/api/keys/${id}`);
// Tìm kiếm API keys (POST /api/keys/search)
export const searchApiKeys = (content) => axiosClient.post(`/api/keys/search`, { content });

// ==================== PROJECTS ====================
export const getAllProjectsForAdmin = () => {
  return axiosClient.get(`/api/projects/admin/all`);
};

export const deleteProjectPermanently = (projectId) => {
  return axiosClient.delete(`/api/projects/${projectId}`);
};

export const restoreProject = (projectId) => {
  return axiosClient.post(`/api/projects/${projectId}/restore`);
};

export const getProjectDetail = (projectId) => {
  return axiosClient.get(`/api/projects/${projectId}`);
};
// ==================== SYSTEM ====================
export const getSystemInfo = () => axiosClient.get(`/api/admin/system/info`);
export const getSystemLogs = (params = {}) => axiosClient.get(`/api/admin/system/logs`, { params });

// ==================== EXPORT DEFAULT ====================
export default {
  getDashboardStats,
  getRecentActivities,
  // User Profile Management
  updateProfile,
  changePassword,
  changeEmail,
  // Admin User Management
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  resetUserPassword,
  searchUsers,
  filterUsers,
  toggleUserStatus,
  bulkUserAction,
  getApiKeys,
  getApiKeyById,
  createApiKey,
  updateApiKey,
  deleteApiKey,
  searchApiKeys,
  // Admin Projects
  getAllProjectsForAdmin,
  getProjectDetail,
  deleteProjectPermanently,
  restoreProject,
  // System
  getSystemInfo,
  getSystemLogs,
};