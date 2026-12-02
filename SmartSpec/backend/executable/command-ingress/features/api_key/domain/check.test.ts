import { classifyKeyError } from "./check";

describe("classifyKeyError", () => {
  it("nhận ra hết credit", () => {
    const e = { status: 400, error: { error: { message: "Your credit balance is too low to access the Anthropic API." } } };
    expect(classifyKeyError(e).code).toBe("NO_CREDIT");
  });
  it("key sai, giới hạn, mất mạng", () => {
    expect(classifyKeyError({ status: 401, message: "invalid x-api-key" }).code).toBe("INVALID_KEY");
    expect(classifyKeyError({ status: 429 }).code).toBe("RATE_LIMITED");
    expect(classifyKeyError(new Error("fetch failed")).code).toBe("UNREACHABLE");
  });
});
