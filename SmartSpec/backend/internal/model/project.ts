import { attachProjectHooks } from "../hooks/design-changed";
import { attachCoreProjectHooks } from "../hooks/core-changed";
import { InferSchemaType, model, Schema } from "mongoose";

// Định nghĩa schema lịch sử thành viên
const memberHistorySchema = new Schema({
  action: {
    type: String,
    enum: ['invited', 'accepted', 'rejected', 'canceled', 'unshared', 'left', 'role_changed'],
    required: true
  },
  by: {
    type: Schema.Types.ObjectId,
    ref: 'users',
    required: true
  },
  at: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

// Định nghĩa schema thành viên
const memberSchema = new Schema({
  user_id: {
    type: Schema.Types.ObjectId,
    ref: 'users',
    required: true
  },
  role: {
    type: String,
    enum: ['owner', 'editor', 'viewer'],
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'accepted', 'rejected', 'canceled'],
    required: true
  },
  invited_by: {
    type: Schema.Types.ObjectId,
    ref: 'users',
    required: true
  },
  invited_at: {
    type: Date,
    default: Date.now
  },
  responded_at: {
    type: Date,
    default: null
  },
  invite_token: { type: String, default: null },
  history: [memberHistorySchema]
}, { _id: false });

// Định nghĩa schema trạng thái
const statusSchema = new Schema({
  is_trashed: {
    type: Boolean,
    default: false
  },
  trashed_at: {
    type: Date,
    default: null
  },
  delete_after_days: {
    type: Number,
    default: 30
  }
}, { _id: false });

// Định nghĩa schema dự án
const projectSchema = new Schema({
  name: {
    type: String,
    required: true
  },
  description: {
    type: String,
    default: ''
  },
  language: {
    type: String,
    enum: ['vi-VN', 'en-US'],
    required: true,
    default: 'vi-VN'
  },
  // Thông tin phản chiếu từ WorkHub (sprint đang chạy...), do ForgeBridge cập nhật
  workhub: { type: Schema.Types.Mixed, default: null },
  // Dự án tương ứng ở module Công việc (backend WorkHub): id/khoá/workspace/team. Lõi giữ liên kết này (trước chỉ nằm ở
  // ForgeBridge); từ sprint 4 Lõi tự tạo dự án Công việc và ghi vào đây.
  // Mốc "yêu cầu đã thay đổi": phiên bản đặc tả đã báo sang Công việc lần cuối + băm nội dung từng use case (lineage).
  requirements_baseline: { type: Schema.Types.Mixed, default: null },
  work_link: {
    type: new Schema({
      project_id: { type: String, required: true },
      project_key: { type: String, default: null },
      workspace_id: { type: String, default: null },
      team_id: { type: String, default: null },
      linked_at: { type: Date, default: Date.now },
    }, { _id: false }),
    default: null,
  },
  // Kho mã nguồn trên GitHub (GitHub App của ForgeAI đã cài): agent tạo nhánh/PR ở đây. ForgeAI chỉ lưu tham chiếu.
  repo: {
    type: new Schema({
      installation_id: { type: Number, required: true },
      repo_id: { type: Number, required: true },
      full_name: { type: String, required: true }, // owner/name
      default_branch: { type: String, default: 'main' },
      private: { type: Boolean, default: true },
      html_url: { type: String, default: null },
      linked_by: { type: Schema.Types.ObjectId, ref: 'users', default: null },
      linked_at: { type: Date, default: Date.now },
    }, { _id: false }),
    default: null,
  },
  owner_id: {
    type: Schema.Types.ObjectId,
    ref: 'users',
    required: true
  },
  members: [memberSchema],
  current_version: {
    type: Schema.Types.ObjectId,
    ref: 'versions',
    default: null
  },
  status: statusSchema,
  last_accessed_at: {
    type: Date,
    default: Date.now
  },
  created_at: {
    type: Date,
    default: Date.now
  },
  updated_at: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// tra dự án Lõi từ id dự án Công việc (liên kết dự án, thông báo, sự kiện)
projectSchema.index({ "work_link.project_id": 1 }, { sparse: true });
projectSchema.index({ "repo.full_name": 1 }, { sparse: true });

// Kiểu dữ liệu cho project
type ProjectSchemaInferType = InferSchemaType<typeof projectSchema>;
attachProjectHooks(projectSchema); // tạo/đổi tên/đổi thành viên → đồng bộ WorkHub ngay
attachCoreProjectHooks(projectSchema); // Lõi sở hữu dự án: sự kiện một chiều sang module Công việc
export default model<ProjectSchemaInferType>("projects", projectSchema);