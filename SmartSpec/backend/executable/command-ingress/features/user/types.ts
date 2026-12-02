type ExchangeTokenResult = {
  sub: string;
  refreshToken: string;
  accessToken: string;
};

type ExchangeTokenRequest = {
  code: string;
  idp: string;
};

interface UserResponse {
  id: string;
  email: string;
  avatar_url: string;
  name: string;
  dob: Date;
  system_role: string;
  status: string;
  gender: string;
  isTwoFactorEnabled: boolean;
  email_verified?: boolean;
  must_change_password?: boolean;
  provider?: string;
  created_at?: Date;
  owned_projects?: number;
}

interface UserService {
  getAllUsers(): Promise<UserResponse[]>;
  getUserById(id: string): Promise<UserResponse>;
  getme(token: string): Promise<any>;
  updateProfile(userId: string, body: any, asAdmin?: boolean): Promise<UserResponse>;
  createUserByAdmin(input: { email: string; password?: string; name?: string; system_role?: string; requirePasswordChange?: boolean; sendWelcomeEmail?: boolean }): Promise<UserResponse & { temporaryPassword?: string; emailed: boolean }>;
  setUserStatus(actorId: string, id: string, active: boolean): Promise<string>;
  bulkAction(actorId: string, ids: string[], action: "activate" | "deactivate" | "delete"): Promise<{ done: number; skipped: number }>;
  changePassword(userId: string, body: any): Promise<string>;
  resetPasswordById(id: string): Promise<{ message: string; temporaryPassword: string; emailed: boolean }>;
  deleteUserById(id: string, actorId?: string): Promise<string>;
  setUserRole(actorId: string, id: string, role: string): Promise<string>;
  searchUsersByNameOrEmail(content: string): Promise<UserResponse[]>;
  filterUsers(system_role?: string, status?: string, gender?: string): Promise<UserResponse[]>;
  changeEmail(userId: string, newEmail: string): Promise<string>;
  uploadAvatar(userId: string, avatarFile: any): Promise<string>; // Thêm method mới
}

export { UserService, ExchangeTokenRequest, ExchangeTokenResult, UserResponse };
