/**
 * Đăng nhập thiết bị với Lõi ForgeAI (device code): xin mã → người dùng duyệt trên web → nhận token ngắn hạn.
 * Token lưu trong SecretStorage của VS Code (bộ lưu khoá của hệ điều hành), tự làm mới trước khi hết hạn.
 */
export interface StoredTokens { accessToken: string; refreshToken: string; expiresAt: number; deviceId: string }

export interface SecretStore {
  get(key: string): PromiseLike<string | undefined>;
  store(key: string, value: string): PromiseLike<void>;
  delete(key: string): PromiseLike<void>;
}

const KEY = "forgeai.tokens";

export class CoreAuthError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

async function post(base: string, path: string, body: unknown, fetchImpl: typeof fetch): Promise<any> {
  const res = await fetchImpl(`${base.replace(/\/$/, "")}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new CoreAuthError(json.error ?? json.code ?? `HTTP_${res.status}`, json.message ?? `HTTP ${res.status}`);
  return json.data;
}

export class DeviceAuth {
  private refreshing: Promise<StoredTokens> | null = null;

  constructor(private base: () => string, private secrets: SecretStore, private fetchImpl: typeof fetch = fetch, private now: () => number = Date.now) {}

  async startSignIn(deviceName: string, platform: string): Promise<{ userCode: string; verificationUriComplete: string; deviceCode: string; interval: number; expiresIn: number }> {
    return post(this.base(), "/api/devices/code", { name: deviceName, platform }, this.fetchImpl);
  }

  /** Thăm dò tới khi được duyệt / từ chối / hết hạn / huỷ. */
  async waitForApproval(deviceCode: string, interval: number, expiresIn: number, cancelled: () => boolean, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<StoredTokens> {
    const deadline = this.now() + expiresIn * 1000;
    let wait = interval * 1000;
    while (this.now() < deadline) {
      if (cancelled()) throw new CoreAuthError("cancelled", "Đã huỷ đăng nhập");
      await sleep(wait);
      try {
        return await this.save(await post(this.base(), "/api/devices/token", { grantType: "device_code", deviceCode }, this.fetchImpl));
      } catch (e) {
        const code = (e as CoreAuthError).code;
        if (code === "authorization_pending") continue;
        if (code === "slow_down") { wait += 5000; continue; }
        throw e;
      }
    }
    throw new CoreAuthError("expired_token", "Mã đăng nhập đã hết hạn");
  }

  private async save(d: any): Promise<StoredTokens> {
    const t: StoredTokens = { accessToken: d.accessToken, refreshToken: d.refreshToken, expiresAt: this.now() + d.expiresIn * 1000, deviceId: d.deviceId };
    await this.secrets.store(KEY, JSON.stringify(t));
    return t;
  }

  async current(): Promise<StoredTokens | null> {
    const raw = await this.secrets.get(KEY);
    try { return raw ? (JSON.parse(raw) as StoredTokens) : null; } catch { return null; }
  }

  /** Access token còn hạn ít nhất 2 phút (làm mới nếu cần), hoặc null khi chưa đăng nhập / phiên đã bị thu hồi. */
  async accessToken(): Promise<string | null> {
    const t = await this.current();
    if (!t) return null;
    if (t.expiresAt - this.now() > 120_000) return t.accessToken;
    try {
      this.refreshing ??= post(this.base(), "/api/devices/token", { grantType: "refresh_token", refreshToken: t.refreshToken }, this.fetchImpl).then((d) => this.save(d));
      return (await this.refreshing).accessToken;
    } catch (e) {
      if ((e as CoreAuthError).code === "invalid_grant") await this.signOut();
      throw e;
    } finally {
      this.refreshing = null;
    }
  }

  async signOut(): Promise<void> {
    await this.secrets.delete(KEY);
  }
}
