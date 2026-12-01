-- Lõi ForgeAI sở hữu dự án: dự án ở module Công việc mang id dự án của Lõi (một project_id chung cho Đặc tả và Công việc).
ALTER TABLE projects ADD COLUMN core_project_id VARCHAR(64);
CREATE UNIQUE INDEX ux_projects_core_project_id ON projects (core_project_id);

-- Workspace mặc định của một chủ dự án ở Lõi: dự án Lõi tạo mới được đặt vào đây (mỗi dự án một team).
CREATE TABLE core_workspaces (
    core_user_id VARCHAR(64) PRIMARY KEY,
    workspace_id UUID        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE
);
