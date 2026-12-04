import crypto from "crypto";
import { runWithUser } from "../shared/requestContext";
import AccessToken from "../../../internal/model/access_token";
import User from "../../../internal/model/user";
import logger from "../../../lib/logger";
import { NextFunction, Response } from "express";
import env from "../utils/env";
import jwt from "jsonwebtoken";
import { HttpRequest } from "../types";
import { allowedWhilePasswordChangeRequired, CORE_ISSUER } from "../features/auth/domain/coreToken";
import { isSessionAlive } from "../features/core/sessions";

/**
 * Token do Lõi cấp chỉ còn hiệu lực khi phiên (`sid`) của nó còn: khoá tài khoản, đổi mật khẩu, đăng xuất mọi nơi xoá
 * phiên nên token cũ bị từ chối ngay (401 SESSION_REVOKED → client làm mới, refresh cũng thất bại → đăng nhập lại).
 */
async function revokedSession(payload: jwt.JwtPayload, res: Response): Promise<boolean> {
  if (payload.iss !== CORE_ISSUER) return false; // token cũ (trước Lõi) hết hạn tự nhiên
  if (payload.sid && (await isSessionAlive(String(payload.sid), String(payload.sub)))) return false;
  res.status(401).json({ success: false, error: "Unauthorized", code: "SESSION_REVOKED", message: "Phiên đăng nhập đã bị thu hồi" });
  return true;
}

/** 403 khi token thuộc người còn giữ mật khẩu tạm và đường dẫn không phải đổi mật khẩu/đăng xuất/hồ sơ. */
function blockedByPasswordChange(payload: jwt.JwtPayload, req: HttpRequest, res: Response): boolean {
  if (payload.pwd_change !== true || allowedWhilePasswordChangeRequired(req.originalUrl || req.url)) return false;
  res.status(403).json({ success: false, error: "Forbidden", code: "PASSWORD_CHANGE_REQUIRED", message: "Bạn cần đổi mật khẩu tạm trước khi tiếp tục" });
  return true;
}

// const requireAuthorizedUser = (
//   req: HttpRequest,
//   res: Response,
//   next: NextFunction
// ) => {
//   try {
//     logger.info(11);
//     const bearerToken = req.headers["authorization"];
//     const jwtToken = bearerToken?.split(" ")[1];

//     if (!jwtToken) {
//       res.sendStatus(401);
//       return;
//     }

//     const payload = jwt.verify(jwtToken, env.JWT_SECRET) as jwt.JwtPayload;

//     if (!payload.sub) {
//       res.sendStatus(401);
//       return;
//     }

//     req.getSubject = () => String(payload.sub);
//     logger.info(22);
//     // (req as HttpRequest).getSubject = () => String(payload.sub);
//     next();
//   } catch (error) {
//     next(error);
//   }
// };


export const PAT_PREFIX = "ssp_";

const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
const lastTouched = new Map<string, number>();

/** Resolves a personal access token to its user id, or null when unknown, revoked or the owner is disabled. */
async function userOfAccessToken(raw: string): Promise<string | null> {
  const hash = sha256(raw);
  const token: any = await AccessToken.findOne({ token_hash: hash, revoked_at: null }).lean();
  if (!token) return null;
  const user: any = await User.findById(token.user_id).select("status").lean();
  if (!user || user.status === "INACTIVE") return null;
  // keep "last used" fresh without a write on every request
  const now = Date.now();
  if (now - (lastTouched.get(hash) ?? 0) > 60_000) {
    lastTouched.set(hash, now);
    AccessToken.updateOne({ _id: token._id }, { $set: { last_used_at: new Date() } }).catch(() => undefined);
  }
  return String(token.user_id);
}

const requireAuthorizedUser = async (
  req: HttpRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const bearerToken = req.headers["authorization"];
    const jwtToken = bearerToken?.split(" ")[1];

    // Personal access token (used by the Claude MCP): acts as its owner, never as an admin
    if (jwtToken?.startsWith(PAT_PREFIX)) {
      const userId = await userOfAccessToken(jwtToken);
      if (!userId) {
        return res.status(401).json({ success: false, error: "Unauthorized", message: "Access token is invalid or revoked" });
      }
      req.getSubject = () => userId;
      (req as any).viaAccessToken = true;
      // Luật cho Claude của người dùng: AI bị tắt, dự án ngoài phạm vi hoặc ở thùng rác → từ chối (nạp muộn để tránh vòng import)
      const { claudeTokenGate } = await import("./projectAccess");
      const denial = await claudeTokenGate(req, userId);
      if (denial) return res.status(denial.status).json({ success: false, error: denial.status === 409 ? "Conflict" : "Forbidden", message: denial.message });
      // Claude tạo dự án mới → danh sách dự án trên web của người đó tự cập nhật
      if (req.method === "POST" && /^\/api\/projects\/?(\?|$)/.test(req.originalUrl ?? "")) {
        res.on("finish", () => {
          if (res.statusCode >= 400) return;
          import("../socket").then(({ io }) => io?.to(`user_${userId}`).emit("projects_changed", { by: "claude", at: Date.now() })).catch(() => undefined);
        });
      }
      return runWithUser(userId, next);
    }

    if (!jwtToken) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized",
        message: "Token is missing or invalid",
      });
    }

    const payload = jwt.verify(jwtToken, env.JWT_SECRET) as jwt.JwtPayload;

    if (!payload.sub) {
      return res.status(401).json({
        success: false,
        error: "Unauthorized",
        message: "Invalid token",
      });
    }

    if (blockedByPasswordChange(payload, req, res)) return;
    if (await revokedSession(payload, res)) return;

    // Lưu subject vào request để controller dùng
    req.getSubject = () => String(payload.sub);

    runWithUser(String(payload.sub), next);
  } catch (error: any) {
    // JWT expired hoặc lỗi khác
    return res.status(401).json({
      success: false,
      error: "Unauthorized",
      message: error.message || "Invalid token",
    });
  }
};


/** Sign-in sessions only: a token must not be able to mint more tokens or change account settings. */
const requireInteractiveSession = (req: HttpRequest, res: Response, next: NextFunction) =>
  requireAuthorizedUser(req, res, () => {
    if ((req as any).viaAccessToken) {
      return res.status(403).json({ success: false, error: "Forbidden", message: "This action needs a signed-in session, not an access token." });
    }
    next();
  });

const requireRole = (system_role: string) => {
  return async (req: HttpRequest, res: Response, next: NextFunction) => {
    try {
      const bearerToken = req.headers["authorization"];
      const jwtToken = bearerToken?.split(" ")[1];

      if (jwtToken?.startsWith(PAT_PREFIX)) {
        return res.status(403).json({ success: false, error: "Forbidden", message: `Access tokens cannot perform ${system_role} actions.` });
      }

      if (!jwtToken) {
        return res.status(401).json({
          success: false,
          error: "Unauthorized",
          message: "Token is missing or invalid",
        });
      }

      const payload = jwt.verify(jwtToken, env.JWT_SECRET) as jwt.JwtPayload;

      logger.info("Payload:", payload);
      logger.info("Required role:", system_role);

      if (blockedByPasswordChange(payload, req, res)) return;
      if (await revokedSession(payload, res)) return;
      if (!payload.sub || payload.system_role !== system_role) {
        return res.status(403).json({
          success: false,
          error: "Forbidden",
          message: `You must have the ${system_role} role to perform this action.`,
        });
      }

      req.getSubject = () => String(payload.sub);
      runWithUser(String(payload.sub), next);
    } catch (error) {
      next(error);
    }
  };
};

export { requireAuthorizedUser, requireInteractiveSession, requireRole };
