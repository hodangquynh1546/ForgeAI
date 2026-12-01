-- Task trỏ tới use case của Đặc tả (id ổn định qua các phiên bản = lineage_id ở Lõi) và phiên bản đặc tả đã dùng.
-- Khi use case đổi ở phiên bản mới, task được gắn cờ "Yêu cầu đã thay đổi" kèm phần khác biệt tới khi người phụ trách
-- quyết định giữ nguyên hay làm lại.
ALTER TABLE issues ADD COLUMN usecase_id VARCHAR(64);
ALTER TABLE issues ADD COLUMN spec_version VARCHAR(32);
ALTER TABLE issues ADD COLUMN requirement_changed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE issues ADD COLUMN requirement_from_version VARCHAR(32);
ALTER TABLE issues ADD COLUMN requirement_to_version VARCHAR(32);
ALTER TABLE issues ADD COLUMN requirement_removed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE issues ADD COLUMN requirement_diff TEXT;
CREATE INDEX ix_issues_project_usecase ON issues (project_id, usecase_id);

-- Story do ForgeBridge tạo mang external_ref "smartspec:usecase/<id dự án 24 ký tự>/<lineage>": lấy lineage làm usecase_id.
UPDATE issues SET usecase_id = SUBSTRING(external_ref FROM 44)
 WHERE external_ref LIKE 'smartspec:usecase/%' AND usecase_id IS NULL AND CHAR_LENGTH(external_ref) > 43;
