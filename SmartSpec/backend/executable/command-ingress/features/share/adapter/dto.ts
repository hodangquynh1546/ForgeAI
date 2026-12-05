import { IsNotEmpty, IsEmail, IsIn } from 'class-validator';
import { Transform } from 'class-transformer';

export class InviteMemberByEmailDto {
  // gõ " Ten@Congty.vn " vẫn tìm đúng tài khoản (email lưu chữ thường)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsNotEmpty({ message: 'Nhập email người cần mời' })
  @IsEmail({}, { message: 'Email không hợp lệ' })
  email!: string;

  @IsNotEmpty()
  @IsIn(['editor', 'viewer'], { message: 'Vai trò phải là người chỉnh sửa hoặc người xem' })
  role!: 'editor' | 'viewer';
}
