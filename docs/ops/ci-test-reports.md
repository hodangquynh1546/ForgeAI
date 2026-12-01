# Nối kết quả test CI về đặc tả (ForgeAI)

ForgeAI đọc báo cáo test **JUnit XML** từ CI của kho đã liên kết với dự án, khớp từng test với test case trong đặc tả
qua **mã test case** và tính độ phủ theo use case. Mã nguồn vẫn ở GitHub; ForgeAI chỉ lưu kết quả.

## 1. Đặt mã test case vào tên test

Mỗi test case có mã cố định `TC-XXXXXX` (6 ký tự hex, không đổi qua các phiên bản đặc tả). Xem danh sách:

```
GET /api/ci/projects/<projectId>/testcase-codes
```

Đặt mã ở bất kỳ đâu trong tên test hoặc tên lớp (chấp nhận `TC-3F2A9C`, `TC_3f2a9c`):

```ts
it("TC-3F2A9C sai mật khẩu bị từ chối", async () => { … });       // Jest / Vitest / Mocha
```
```java
@DisplayName("TC-3F2A9C sai mật khẩu bị từ chối") @Test void wrongPassword() { … }   // JUnit 5
```
```python
def test_TC_3F2A9C_wrong_password(): …                              # pytest
```

AI agent của ForgeAI tự làm việc này: ngữ cảnh lượt chạy có danh sách test case của use case kèm mã.

## 2. Xuất JUnit XML và tải lên làm artifact (GitHub Actions)

Tên artifact phải chứa `junit`, `test-results`, `test-report` hoặc `forgeai-tests`. Khi workflow chạy xong, GitHub
gửi webhook `workflow_run` cho GitHub App của ForgeAI và Lõi tự tải artifact về đọc.

```yaml
      - run: npx jest --ci --reporters=default --reporters=jest-junit   # JEST_JUNIT_OUTPUT_DIR=reports
        env: { JEST_JUNIT_OUTPUT_DIR: reports }
      # Maven: target/surefire-reports/*.xml · Gradle: build/test-results/test/*.xml
      # pytest: pytest --junitxml=reports/junit.xml · Vitest: --reporter=junit --outputFile=reports/junit.xml
      - uses: actions/upload-artifact@v4
        if: always()            # cả khi test hỏng
        with:
          name: junit-results
          path: reports/**/*.xml
```

GitHub App cần quyền **Actions: Read** và đăng ký sự kiện **Workflow run**.

## 3. Hoặc CI gửi thẳng (mọi hệ CI)

Dùng token cá nhân `ssp_…` của một thành viên dự án:

```bash
curl -X POST "$FORGEAI/api/ci/projects/$PROJECT_ID/reports" \
  -H "Authorization: Bearer $FORGEAI_TOKEN" -H "Content-Type: application/json" \
  -d "$(jq -n --arg c "$(cat reports/junit.xml)" --arg sha "$GIT_SHA" '{files:[{name:"junit.xml",content:$c}],sha:$sha,branch:"main"}')"
```

## 4. Kết quả

- Test case khớp mã: `automation.is_automated = true`, `last_run_status`, `last_run_at`, liên kết tới lần chạy CI. Kết
  quả chạy tay (`status`, lịch sử thực thi) không bị đụng.
- `GET /api/ci/projects/<id>/coverage`: mỗi use case → số test case, đã tự động hoá, đạt/hỏng lần gần nhất, % phủ (test
  case đạt / tổng); use case chưa có test case nào hiện 0%.
- `GET /api/ci/projects/<id>/reports`: các lần CI báo kết quả, kèm mã có trong test nhưng không có trong đặc tả
  (`unknownCodes`, thường do test case đã bị xoá hoặc gõ sai mã).
- Lượt chạy AI của nhánh đó nhận sự kiện "CI: x đạt, y hỏng; khớp n test case; hỏng: TC-…".
