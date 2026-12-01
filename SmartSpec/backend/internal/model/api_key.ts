import { InferSchemaType, model, Schema } from 'mongoose';
import { encryptSecret, hashSecret, isEncrypted } from '../../lib/secrets';

const apiKeySchema = new Schema({
    // Mã hoá AES-256-GCM khi lưu (lib/secrets.ts); đọc bằng decryptSecret, hiển thị bằng maskSecret.
    key_value: { type: String, required: true },
    // SHA-256 của key gốc: tra trùng mà không giải mã
    key_hash: { type: String, default: null, index: true },
    // Nhóm tài nguyên AI chứa key này (Cổng AI chọn key theo nhóm của người dùng/dự án)
    group_ids: [{ type: Schema.Types.ObjectId, ref: 'ai_resource_groups' }],
    provider: { type: String, enum: ['gemini', 'openai', 'claude', 'nous', 'qwen', 'deepseek', 'mistral', 'meta', 'allenai', 'google', 'amazon', 'nvidia', 'kwaipilot', 'openrouter', 'nex-agi', 'arcee-ai', 'tngtech', 'alibaba', 'z-ai', 'moonshotai', 'cognitivecomputations', 'meta-llama', 'x-ai'], required: true },
    model_name: { type: String, default: '' },
    is_active: { type: Boolean, default: true },
    created_by: { type: Schema.Types.ObjectId, ref: 'users' },
    // Các field mới cho quản lý nâng cao
    display_name: { type: String, default: '' },
    description: { type: String, default: '' },
    daily_limit: { type: Number, default: null },
    rate_limit: { type: Number, default: null },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    expires_at: { type: Date, default: null },
    permissions: {
        text_generation: { type: Boolean, default: true },
        code_generation: { type: Boolean, default: true },
        analysis: { type: Boolean, default: true },
        chat_models: { type: Boolean, default: true },
        vision_models: { type: Boolean, default: false },
        embedding_models: { type: Boolean, default: false },
    },
    // Thống kê sử dụng
    usage_count: { type: Number, default: 0 },
    last_used: { type: Date, default: null },
}, { timestamps: true });

// key gốc không bao giờ nằm trong CSDL dạng rõ (khi đã đặt SECRETS_KEY)
apiKeySchema.pre('save', function (next) {
    const doc: any = this;
    if (doc.isModified('key_value') && !isEncrypted(doc.key_value)) {
        doc.key_hash = hashSecret(doc.key_value);
        doc.key_value = encryptSecret(doc.key_value);
    }
    next();
});

type ApiKeySchemaInferType = InferSchemaType<typeof apiKeySchema>;
export default model<ApiKeySchemaInferType>('api_keys', apiKeySchema);









