// 🔥 SỬA HOÀN TOÀN project.js - FIXED INVITATION APIS
import axiosClient from "./../utils/axiosClient";

// Projects
export const getMyProjects = () => axiosClient.get(`/api/projects/myproject`);
export const getSharedProjects = () => axiosClient.get(`/api/projects/shared`);
export const getRecentProjects = () => axiosClient.get(`/api/projects/recent`);
export const getTrashedProjects = () => axiosClient.get(`/api/projects/trashed`);
// { [projectId]: { usecases, testcases, passed, executed, tables, tasks, tasksDone } } của phiên bản hiện tại
export const getProjectSummaries = () => axiosClient.get(`/api/projects/summary`);
export const getProjectDetail = (id) => axiosClient.get(`/api/projects/${id}`);

export const createProject = (data) => axiosClient.post(`/api/projects`, data);
export const updateProject = (id, data) => axiosClient.put(`/api/projects/${id}`, data);
export const deleteProject = (id) => axiosClient.delete(`/api/projects/${id}`);
export const restoreProject = (id) => axiosClient.post(`/api/projects/${id}/restore`);
// Trong file api/project.js
export const retryProjectAnalysis = (projectId, versionId, userId) => {
   // THÊM LOG

  return axiosClient.post(`/api/orchestrate/projects/${projectId}/versions/${versionId}/retry`, {
    mode: 'incremental',
    files: [],
    rawText: ""
  },
    {
      headers: {
        'x-user-id': userId
      }
    });
};

// ================== USECASE MANAGEMENT ============================
export const usecaseApi = {
  getUsecases: (versionId) => axiosClient.get(`/api/usecaseManagement/versions/${versionId}/usecases`),
  createUsecase: (versionId, data) => axiosClient.post(`/api/usecaseManagement/versions/${versionId}/usecases`, data),
  updateUsecase: (versionId, usecaseId, data) =>
    axiosClient.put(`/api/usecaseManagement/versions/${versionId}/usecases/${usecaseId}`, data),
  deleteUsecase: (versionId, usecaseId) =>
    axiosClient.delete(`/api/usecaseManagement/versions/${versionId}/usecases/${usecaseId}`),
  // Kiểm tra chất lượng đặc tả (không dùng AI)
  getSpecQuality: (versionId) => axiosClient.get(`/api/usecaseManagement/versions/${versionId}/quality`),
  // Tác động khi sửa/xoá: test case, bảng CSDL, sơ đồ, task bên Công việc
  getUsecaseImpact: (versionId, usecaseId) =>
    axiosClient.get(`/api/usecaseManagement/versions/${versionId}/usecases/${usecaseId}/impact`),
  // Bulk operations
  bulkUpdateUsecases: (versionId, data) =>
    axiosClient.put(`/api/usecaseManagement/versions/${versionId}/usecases/bulk-update`, data),
  bulkDeleteUsecases: (versionId, data) =>
    axiosClient.delete(`/api/usecaseManagement/versions/${versionId}/usecases/bulk-delete`, { data })
};

// DATABASE
export const generateDatabaseSchema = (versionId) => {
  return axiosClient.post(`/api/databases/versions/${versionId}/generate-database`);
};

export const getDatabasesByVersion = (versionId) => {
  return axiosClient.get(`/api/databases?versionId=${versionId}`);
};

export const getDatabaseById = (databaseId) => {
  return axiosClient.get(`/api/databases/${databaseId}`);
};

export const getDatabaseWithReferences = (databaseId) => {
  return axiosClient.get(`/api/databases/${databaseId}/with-references`);
};

export const getTableRelationships = (databaseId, tableName) => {
  return axiosClient.get(`/api/databases/${databaseId}/tables/${tableName}/relationships`);
};

export const validateForeignKey = (databaseId, data) => {
  return axiosClient.post(`/api/databases/${databaseId}/validate-foreign-key`, data);
};

export const getAvailableTablesForReferences = (databaseId, excludeTable = null) => {
  const params = excludeTable ? { excludeTable } : {};
  return axiosClient.get(`/api/databases/${databaseId}/available-tables`, { params });
};

export const updateDatabase = (databaseId, data) => {
  return axiosClient.put(`/api/databases/${databaseId}`, data);
};

export const deleteDatabase = (databaseId) => {
  return axiosClient.delete(`/api/databases/${databaseId}`);
};

// --- CRUD cho từng Bảng ---
export const addTableToDatabase = (databaseId, tableData) => {
  return axiosClient.post(`/api/databases/${databaseId}/tables`, tableData);
};

export const updateTableInDatabase = (databaseId, tableName, tableData) => {
  return axiosClient.put(`/api/databases/${databaseId}/tables/${tableName}`, tableData);
};

export const deleteTableFromDatabase = (databaseId, tableName) => {
  return axiosClient.delete(`/api/databases/${databaseId}/tables/${tableName}`);
};

// 🔥 THÊM API CHO CẬP NHẬT POSITION CÁC BẢNG
export const updateTablePosition = (databaseId, tableName, position) => {
  return axiosClient.put(`/api/databases/${databaseId}/tables/${tableName}/position`, {
    position
  });
};

export const updateMultipleTablePositions = (databaseId, positionUpdates) => {
  return axiosClient.put(`/api/databases/${databaseId}/tables/positions`, positionUpdates);
};

// === 🔥 COMPOSITE KEY MANAGEMENT APIs ===
export const getCompositeKeyInfo = (databaseId, tableName) => {
  return axiosClient.get(`/api/databases/${databaseId}/tables/${tableName}/composite-key`);
};

export const createCompositeKey = (databaseId, tableName, columnNames) => {
  return axiosClient.post(`/api/databases/${databaseId}/tables/${tableName}/composite-key`, {
    columnNames
  });
};

export const convertToSingleKey = (databaseId, tableName, primaryKeyColumnName) => {
  return axiosClient.post(`/api/databases/${databaseId}/tables/${tableName}/convert-to-single-key`, {
    primaryKeyColumnName
  });
};

// === 🔥 UTILITY APIs ===
export const getDatabaseStats = (databaseId) => {
  return axiosClient.get(`/api/databases/${databaseId}/stats`);
};

export const exportDatabaseSQL = (databaseId, dialect = 'mysql') => {
  return axiosClient.get(`/api/databases/${databaseId}/export-sql`, {
    params: { dialect }
  });
};

export const validateTableStructure = (databaseId, tableData) => {
  return axiosClient.post(`/api/databases/${databaseId}/validate-table`, tableData);
};

// 🔥 THÊM API CHO BỎ QUA CONFLICT
export const skipConflict = (versionId, conflictId) => {
  return axiosClient.delete(`/api/usecaseManagement/versions/${versionId}/conflicts/${conflictId}`);
};

// 🔥 THÊM API MỚI CHO INCREMENTAL ANALYSIS
export const startIncrementalAnalysis = (projectId, versionId, userId) => {
  return axiosClient.post(
    `/api/orchestrate/projects/${projectId}/versions/${versionId}/process`,
    {
      mode: 'incremental',
      files: [],
      rawText: ""
    },
    {
      headers: {
        'x-user-id': userId
      }
    }
  );
};


// 🔥 THÊM API CHO CONFLICT RESOLUTION
export function findProjectConflicts(projectId, versionId) {
  return axiosClient.post(`/api/orchestrate/projects/${projectId}/versions/${versionId}/find-conflicts`);
}

export function resolveProjectConflict(projectId, versionId, data) {
  return axiosClient.post(`/api/orchestrate/projects/${projectId}/versions/${versionId}/resolve-conflict`, data);
}

// Versions
export const addInputsToVersion = (versionId, data) => axiosClient.post(`/api/input/versions/${versionId}/inputs`, data);
export const deleteSpecificInput = (versionId, inputId) => axiosClient.delete(`/api/input/versions/${versionId}/inputs/${inputId}`);
export const getVersionStatus = (versionId) => axiosClient.get(`/api/projects/versions/${versionId}/status`);
export const getVersionInProject = (projectId) => axiosClient.get(`/api/versions/project/${projectId}`);
export const switchCurrentVersion = (projectId, versionId) => { return axiosClient.patch(`/api/versions/projects/${projectId}/current-version/${versionId}`); }
// Attachments
export const uploadAttachments = (projectId, formData) =>
  axiosClient.post(`/api/projects/${projectId}/attachments`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });

// User
export function getCurrentUser() {
  return axiosClient.get("/api/auth/me");
}

// Documentation generation
export const generateDocumentation = (projectId, payload = {}) =>
  axiosClient.post(`/api/projects/${projectId}/generate`, payload);


export default {
  getMyProjects,
  getSharedProjects,
  getRecentProjects,
  getTrashedProjects,
  createProject,
  updateProject,
  deleteProject,
  restoreProject,
  uploadAttachments,
  generateDocumentation,
  getCurrentUser,
  getVersionStatus,
  getProjectDetail,
  retryProjectAnalysis,
  startIncrementalAnalysis,
  skipConflict,
  generateDatabaseSchema,
  getDatabaseWithReferences,
  getTableRelationships,
  validateForeignKey,
  getAvailableTablesForReferences,
  getDatabaseById,
  updateDatabase,
  deleteDatabase,
  addTableToDatabase,
  updateTableInDatabase,
  deleteTableFromDatabase,
  findProjectConflicts,
  resolveProjectConflict,
  updateTablePosition,
  updateMultipleTablePositions,

  // 🔥 COMPOSITE KEY APIs
  getCompositeKeyInfo,
  createCompositeKey,
  convertToSingleKey,

  // 🔥 UTILITY APIs
  getDatabaseStats,
  exportDatabaseSQL,
  validateTableStructure,

};
// Nhập sơ đồ use case theo tên (idempotent: cùng tên thì thay thế). Ghi vào bản nháp, bản đã chốt tự bump.
export const importUsecaseDiagram = (versionId, data) =>
  axiosClient.post(`/api/import/versions/${versionId}/usecase-diagram`, data);
