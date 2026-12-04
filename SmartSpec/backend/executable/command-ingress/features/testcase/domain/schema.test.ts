import { Types } from "mongoose";
import Testcase from "../../../../../internal/model/testcase";

// Form tạo tay đưa ra mọi loại kiểm thử sau; schema thiếu loại nào thì insertMany({ordered:false}) bỏ im lặng test case đó.
describe("Testcase schema nhận mọi lựa chọn của form tạo tay", () => {
  const base = { project_id: new Types.ObjectId(), version_id: new Types.ObjectId(), title: "Thử", steps: [{ step_number: 1, action: "Làm" }] };
  for (const test_type of ["unit", "integration", "api", "ui", "performance", "security"]) {
    it(`test_type=${test_type}`, () => expect(new Testcase({ ...base, test_type }).validateSync()?.errors?.test_type).toBeUndefined());
  }
  for (const priority of ["critical", "high", "medium", "low"]) {
    it(`priority=${priority}`, () => expect(new Testcase({ ...base, priority }).validateSync()?.errors?.priority).toBeUndefined());
  }
});
