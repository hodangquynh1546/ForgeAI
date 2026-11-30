type ExchangeTokenResult = {
  sub: string;
  refreshToken: string;
  accessToken: string;
};

type ExchangeTokenRequest = {
  code: string;
  idp: string;
};

interface LoginResponse {
  isTwoFactorEnabled: boolean;
  mustChangePassword?: boolean;
  otpToken?: string;
  accessToken?: string;
  refreshToken?: string;
  sub?: string;
}

interface AuthService {
  exchangeWithGoogleIDP(
    request: ExchangeTokenRequest, ip?: string, userAgent?:string
  ): Promise<ExchangeTokenResult>;

  logout(token: string,ip?: string, userAgent?:string): Promise<string>;

  refreshToken(token: string): Promise<ExchangeTokenResult>;

  register(email: string, password: string, confirmPassword: string, ip?: string, userAgent?: string): Promise<ExchangeTokenResult & { emailVerified: boolean }>;
  // có sửa
  login(email: string, password: string,ip?: string, userAgent?:string): Promise<LoginResponse>;

  forgotPassword(email: string, ip?: string, userAgent?:string): Promise<string>;

  resetPassword(token: string, newPassword: string,ip?: string, userAgent?:string): Promise<string>;

  toggleTwoFactorAuth(userId: string, enable: boolean,ip?: string, userAgent?:string): Promise<string>;

  sendVerificationEmail(userId: string): Promise<boolean>;
  verifyOTP(email: string, otp: string, otpToken: string,ip?: string, userAgent?:string): Promise<ExchangeTokenResult>;
  verifyEmail(token: string,ip?: string, userAgent?:string): Promise<boolean>;
  getProfile(userId: string): Promise<any>;
  changePassword(userId: string, currentPassword: string, newPassword: string, ip?: string, userAgent?: string): Promise<ExchangeTokenResult>;
}

export { AuthService, ExchangeTokenRequest, ExchangeTokenResult, LoginResponse };
