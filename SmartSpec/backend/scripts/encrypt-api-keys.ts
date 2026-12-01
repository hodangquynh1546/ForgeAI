/**
 * Mã hoá các API key còn lưu dạng rõ trong CSDL (chạy một lần sau khi đặt SECRETS_KEY):
 *   npx ts-node scripts/encrypt-api-keys.ts          # chạy thử, chỉ đếm
 *   npx ts-node scripts/encrypt-api-keys.ts --apply  # mã hoá thật
 */
import "dotenv/config";
import mongoose from "mongoose";
import ApiKey from "../internal/model/api_key";
import { encryptSecret, hashSecret, isEncrypted } from "../lib/secrets";

async function main() {
  if (!process.env.SECRETS_KEY) throw new Error("Chưa đặt SECRETS_KEY");
  const apply = process.argv.includes("--apply");
  await mongoose.connect(String(process.env.MONGO_URI));
  const rows: any[] = await ApiKey.collection.find({}).toArray();
  const plain = rows.filter((r) => r.key_value && !isEncrypted(r.key_value));
  console.log(`${rows.length} key, ${plain.length} key chưa mã hoá${apply ? "" : " (chạy thử: thêm --apply để mã hoá)"}`);
  if (apply) {
    for (const r of plain) {
      // ghi thẳng bằng driver: không qua hook pre-save, tự mã hoá + băm
      await ApiKey.collection.updateOne({ _id: r._id }, { $set: { key_value: encryptSecret(r.key_value), key_hash: hashSecret(r.key_value) } });
    }
    console.log(`Đã mã hoá ${plain.length} key`);
  }
  await mongoose.disconnect();
}

main().catch((e) => { console.error(e.message); process.exit(1); });
