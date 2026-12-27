
import { Router, type Request, type Response, type NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../../config/env";
import { validate } from "../../middleware/validate";
import { authenticate, authorize } from "../../middleware/auth";
import { requireDb } from "../../middleware/requireDb";
import { AppError } from "../../utils/AppError";
import { loginSchema, registerSchema, forgotSchema, resetSchema, changePasswordSchema, updateProfileSchema, totpSetupSchema, totpEnableSchema, totpDisableSchema } from "./auth.validation";
import * as svc from "./auth.service";
const r = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 50, standardHeaders: true, legacyHeaders: false, message: { success: false, error: { code: "RATE_LIMITED", message: "Too many attempts — try again later" } } });
const wrap = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);
/**
 * Refresh-cookie attributes. In production the frontend (vercel.app) and API
 * (onrender.com) are CROSS-SITE, so SameSite=Strict/Lax cookies are never sent
 * on the refresh XHR and the session dies when the 15-minute access token
 * expires. Production therefore uses SameSite=None + Secure (required pair);
 * local dev stays Lax. Set and clear MUST share identical attributes or the
 * browser will not clear the cookie.
 */
export function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.isProduction ? true : env.cookieSecure,
    sameSite: (env.isProduction ? "none" : "lax") as "none" | "lax",
    path: "/api/v1/auth",
  };
}
function setRefreshCookie(res: Response, token: string) { res.cookie("refreshToken", token, { ...refreshCookieOptions(), maxAge: env.refreshExpiresDays * 24 * 60 * 60 * 1000 }); }
function clearRefreshCookie(res: Response) { res.clearCookie("refreshToken", refreshCookieOptions()); }
r.post("/login", authLimiter, validate(loginSchema), requireDb, wrap(async (req, res) => { const out = await svc.login(req.body.email, req.body.password, { ip: req.ip, userAgent: req.headers["user-agent"] }, req.body.totpCode); if ("requires2fa" in out) { res.json({ success: true, data: { requires2fa: true } }); return; } setRefreshCookie(res, out.refreshToken); res.json({ success: true, data: { user: out.user, accessToken: out.accessToken } }); }));
/* Optional TOTP 2FA for privileged accounts (Admin/Principal/Accountant). */
r.post("/2fa/setup", authLimiter, authenticate, validate(totpSetupSchema), requireDb, wrap(async (req, res) => { res.json({ success: true, data: await svc.totpSetup(req.user!.id, req.body.currentPassword) }); }));
r.post("/2fa/enable", authLimiter, authenticate, validate(totpEnableSchema), requireDb, wrap(async (req, res) => { res.json({ success: true, data: await svc.totpEnable(req.user!.id, req.body.code) }); }));
r.post("/2fa/disable", authLimiter, authenticate, validate(totpDisableSchema), requireDb, wrap(async (req, res) => { res.json({ success: true, data: await svc.totpDisable(req.user!.id, req.body.currentPassword, req.body.code) }); }));
r.post("/register", requireDb, authenticate, authorize("admin"), validate(registerSchema), wrap(async (req, res) => { const user = await svc.registerUser(req.body); res.status(201).json({ success: true, data: { user } }); }));
r.post("/logout", authenticate, wrap(async (req, res) => { if (req.user) await svc.logout(req.user.id).catch(() => undefined); clearRefreshCookie(res); res.json({ success: true, data: { loggedOut: true } }); }));
r.post("/refresh", requireDb, wrap(async (req, res) => { const token = (req.cookies as Record<string, string> | undefined)?.refreshToken; if (!token) throw new AppError(401, "UNAUTHENTICATED", "No refresh session"); const { user, accessToken, refreshToken } = await svc.refresh(token); setRefreshCookie(res, refreshToken); res.json({ success: true, data: { user, accessToken } }); }));
r.post("/forgot-password", authLimiter, validate(forgotSchema), requireDb, wrap(async (req, res) => { const out = await svc.forgotPassword(req.body.email); res.json({ success: true, data: { message: "If this email exists, a reset link has been issued.", ...(out.resetToken ? { devResetToken: out.resetToken } : {}) } }); }));
r.post("/reset-password", authLimiter, validate(resetSchema), requireDb, wrap(async (req, res) => { await svc.resetPassword(req.body.token, req.body.newPassword); res.json({ success: true, data: { passwordReset: true } }); }));
r.post("/change-password", requireDb, authenticate, validate(changePasswordSchema), wrap(async (req, res) => { await svc.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword); clearRefreshCookie(res); res.json({ success: true, data: { passwordChanged: true } }); }));
r.get("/me", authenticate, requireDb, wrap(async (req, res) => { res.json({ success: true, data: { user: await svc.getMe(req.user!.id) } }); }));
/* Phase 6 (§6): self-service profile edit. Order authenticate → validate → requireDb so 401/422 are probeable without a database; the strict schema rejects role/email/isActive smuggling with 422. */
r.patch("/me/profile", authenticate, validate(updateProfileSchema), requireDb, wrap(async (req, res) => { res.json({ success: true, data: { user: await svc.updateMyProfile(req.user!.id, req.body) } }); }));
export default r;
