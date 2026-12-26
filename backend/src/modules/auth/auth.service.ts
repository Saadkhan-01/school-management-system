
import bcrypt from "bcryptjs";
import { User, type IUser } from "../users/user.model";
import { AppError } from "../../utils/AppError";
import { hashToken, randomToken, signAccessToken, signRefreshToken, verifyRefreshToken } from "../../utils/tokens";
import { env } from "../../config/env";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "../../utils/totp";
import crypto from "crypto";
const SALT = 12;
export const publicUser = (u: IUser) => ({ id: String(u._id), _id: String(u._id), name: u.name, email: u.email, phone: u.phone ?? null, role: u.role, isActive: u.isActive, isVerified: u.isVerified, lastLoginAt: u.lastLoginAt, totpEnabled: Boolean(u.totpEnabled) });
async function issueTokens(u: IUser) {
  const accessToken = signAccessToken(String(u._id), u.role);
  const refreshToken = signRefreshToken(String(u._id));
  u.refreshTokenHash = hashToken(refreshToken); await u.save();
  return { accessToken, refreshToken };
}
export async function registerUser(input: { name: string; email: string; password: string; role: IUser["role"] }) {
  const existing = await User.findOne({ email: input.email.toLowerCase() });
  if (existing) throw new AppError(409, "EMAIL_TAKEN", "A user with this email already exists");
  const passwordHash = await bcrypt.hash(input.password, SALT);
  const u = await User.create({ name: input.name, email: input.email.toLowerCase(), passwordHash, role: input.role, isVerified: true });
  return publicUser(u);
}
export const TOTP_ROLES = ["admin", "principal", "accountant"] as const;
export async function login(email: string, password: string, meta: { ip?: string; userAgent?: string }, totpCode?: string) {
  const u = await User.findOne({ email: email.toLowerCase() }).select("+passwordHash +totpSecret +totpRecoveryCodeHashes");
  const fail = async () => { if (u) { u.loginHistory.push({ at: new Date(), ...meta, success: false }); await u.save(); } throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password"); };
  if (!u) throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  if (!u.isActive) throw new AppError(403, "ACCOUNT_INACTIVE", "This account is deactivated. Contact the school administration.");
  const ok = await bcrypt.compare(password, u.passwordHash);
  if (!ok) await fail();
  if (u.totpEnabled) {
    if (!totpCode) return { requires2fa: true as const };
    const counter = u.totpSecret ? verifyTotp(u.totpSecret, totpCode.trim()) : -1;
    if (counter >= 0 && counter > (u.totpLastCounter ?? -1)) {
      u.totpLastCounter = counter;
    } else {
      // one-time recovery code fallback (hashed at rest, consumed on use)
      const hash = hashToken(totpCode.trim().toUpperCase());
      const idx = (u.totpRecoveryCodeHashes ?? []).indexOf(hash);
      if (idx < 0) await fail();
      u.totpRecoveryCodeHashes.splice(idx, 1);
    }
  }
  u.loginHistory.push({ at: new Date(), ...meta, success: true }); u.lastLoginAt = new Date();
  const tokens = await issueTokens(u);
  return { user: publicUser(u), ...tokens };
}
export async function refresh(refreshToken: string) {
  let sub: string; try { sub = verifyRefreshToken(refreshToken).sub; } catch { throw new AppError(401, "TOKEN_EXPIRED_OR_INVALID", "Refresh session expired — please log in again"); }
  const u = await User.findById(sub).select("+refreshTokenHash");
  if (!u || !u.isActive || !u.refreshTokenHash || u.refreshTokenHash !== hashToken(refreshToken)) throw new AppError(401, "TOKEN_EXPIRED_OR_INVALID", "Refresh session is no longer valid");
  const tokens = await issueTokens(u); return { user: publicUser(u), ...tokens };
}
export async function logout(userId: string) { await User.findByIdAndUpdate(userId, { refreshTokenHash: null }); }
export async function forgotPassword(email: string): Promise<{ resetToken?: string }> {
  const u = await User.findOne({ email: email.toLowerCase() });
  if (!u) return {}; // never reveal whether an email exists
  const raw = randomToken(); u.passwordResetTokenHash = hashToken(raw); u.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000); await u.save();
  // TODO: send via the configured SMTP channel (SMTP_HOST/SMTP_USER/SMTP_PASSWORD, Phase 9 channels.ts — a no-op until configured). Until a mailer is configured, the token is only exposed in non-production for local testing.
  return env.isProduction ? {} : { resetToken: raw };
}
export async function resetPassword(token: string, newPassword: string) {
  const u = await User.findOne({ passwordResetTokenHash: hashToken(token), passwordResetExpires: { $gt: new Date() } });
  if (!u) throw new AppError(400, "RESET_TOKEN_INVALID", "Reset token is invalid or expired");
  u.passwordHash = await bcrypt.hash(newPassword, SALT); u.passwordResetTokenHash = null; u.passwordResetExpires = null; u.refreshTokenHash = null; await u.save();
}
export async function changePassword(userId: string, current: string, next: string) {
  const u = await User.findById(userId).select("+passwordHash");
  if (!u) throw new AppError(404, "USER_NOT_FOUND", "User not found");
  if (!(await bcrypt.compare(current, u.passwordHash))) throw new AppError(400, "CURRENT_PASSWORD_WRONG", "Current password is incorrect");
  u.passwordHash = await bcrypt.hash(next, SALT); u.refreshTokenHash = null; await u.save();
}
export async function getMe(userId: string) { const u = await User.findById(userId); if (!u) throw new AppError(404, "USER_NOT_FOUND", "User not found"); return publicUser(u); }

/**
 * Self-service profile update (§6, Phase 6). Only `name` and `phone` may ever
 * change here — the Zod schema is strict, so role/email/isActive in the body
 * fail validation (422) before this runs. The phone is mirrored into whichever
 * ERP profile the account owns (parent/teacher/staff/student) so the portals
 * and the admin people-views stay consistent; profiles are imported lazily to
 * avoid a module cycle (user.service already imports publicUser from here).
 */
export async function updateMyProfile(userId: string, input: { name?: string; phone?: string }) {
  const u = await User.findById(userId);
  if (!u) throw new AppError(404, "USER_NOT_FOUND", "User not found");
  if (input.name !== undefined) u.name = input.name.trim();
  if (input.phone !== undefined) u.phone = input.phone.trim() || undefined;
  await u.save();
  if (input.phone !== undefined) {
    const phone = u.phone;
    const [{ ParentProfile }, { TeacherProfile }, { StaffProfile }, { Student }] = await Promise.all([
      import("../parents/parent.model"), import("../teachers/teacher.model"), import("../staff/staff.model"), import("../students/student.model"),
    ]);
    await Promise.all([
      ParentProfile.updateOne({ user: userId }, { $set: { phone } }),
      TeacherProfile.updateOne({ user: userId }, { $set: { phone } }),
      StaffProfile.updateOne({ user: userId }, { $set: { phone } }),
      Student.updateOne({ user: userId }, { $set: { phone } }),
    ]);
  }
  return publicUser(u);
}

/* ---------- Optional TOTP 2FA (privileged roles only) ---------- */
async function requirePrivileged(userId: string) {
  const u = await User.findById(userId).select("+passwordHash +totpSecret +totpRecoveryCodeHashes");
  if (!u) throw new AppError(404, "USER_NOT_FOUND", "User not found");
  if (!(TOTP_ROLES as readonly string[]).includes(u.role)) throw new AppError(403, "FORBIDDEN", "Two-factor authentication is available for Admin, Principal and Accountant accounts");
  return u;
}
export async function totpSetup(userId: string, currentPassword: string) {
  const u = await requirePrivileged(userId);
  if (u.totpEnabled) throw new AppError(409, "TOTP_ALREADY_ENABLED", "Two-factor authentication is already enabled. Disable it first to set up a new authenticator.");
  if (!(await bcrypt.compare(currentPassword, u.passwordHash))) throw new AppError(400, "CURRENT_PASSWORD_WRONG", "Current password is incorrect");
  u.totpSecret = generateTotpSecret(); u.totpLastCounter = -1; await u.save();
  return { secret: u.totpSecret, otpauthUrl: otpauthUrl(u.totpSecret, u.email) };
}
export async function totpEnable(userId: string, code: string) {
  const u = await requirePrivileged(userId);
  if (u.totpEnabled) throw new AppError(409, "TOTP_ALREADY_ENABLED", "Two-factor authentication is already enabled");
  if (!u.totpSecret) throw new AppError(400, "TOTP_NOT_SET_UP", "Start setup first, then enter the code from your authenticator app");
  const counter = verifyTotp(u.totpSecret, code);
  if (counter < 0) throw new AppError(400, "TOTP_CODE_INVALID", "That code is not valid. Check your authenticator app and try again.");
  u.totpEnabled = true; u.totpLastCounter = counter;
  const recoveryCodes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString("hex").toUpperCase().replace(/(.{5})/, "$1-"));
  u.totpRecoveryCodeHashes = recoveryCodes.map((c) => hashToken(c));
  await u.save();
  return { totpEnabled: true, recoveryCodes };
}
export async function totpDisable(userId: string, currentPassword: string, code: string) {
  const u = await requirePrivileged(userId);
  if (!u.totpEnabled) throw new AppError(400, "TOTP_NOT_ENABLED", "Two-factor authentication is not enabled");
  if (!(await bcrypt.compare(currentPassword, u.passwordHash))) throw new AppError(400, "CURRENT_PASSWORD_WRONG", "Current password is incorrect");
  const counter = u.totpSecret ? verifyTotp(u.totpSecret, code.trim()) : -1;
  const hash = hashToken(code.trim().toUpperCase());
  if (counter < 0 && !(u.totpRecoveryCodeHashes ?? []).includes(hash)) throw new AppError(400, "TOTP_CODE_INVALID", "That code is not valid");
  u.totpEnabled = false; u.totpSecret = null; u.totpRecoveryCodeHashes = []; u.totpLastCounter = -1;
  await u.save();
  return { totpEnabled: false };
}
