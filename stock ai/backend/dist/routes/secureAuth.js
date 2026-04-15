"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = secureAuthRoutes;
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const password_service_1 = require("../services/password.service");
const email_service_1 = require("../services/email.service");
const rateLimit_1 = require("../middleware/rateLimit");
const validation_1 = require("../middleware/validation");
const secureLogger_1 = require("../utils/secureLogger");
const secureLogger_2 = require("../utils/secureLogger");
const rateLimit_2 = require("../middleware/rateLimit");
const env_1 = require("../config/env");
const prisma = new client_1.PrismaClient();
const config = (0, env_1.getConfig)();
async function secureAuthRoutes(fastify) {
    // POST /api/v1/auth/register - Secure registration with email verification
    fastify.post('/register', {
        preHandler: [rateLimit_1.authRateLimit, (0, validation_1.validateRequest)(validation_1.RegisterSchema)]
    }, async (request, reply) => {
        const { email, password, name } = request.body;
        try {
            // Check if user exists (don't reveal if email exists)
            const existing = await prisma.user.findUnique({
                where: { email }
            });
            if (existing) {
                // Return generic success to prevent email enumeration
                secureLogger_2.logger.info({ email }, 'Registration attempted for existing email');
                return reply.code(200).send({
                    success: true,
                    data: { message: 'If the email is not registered, a verification link has been sent.' }
                });
            }
            // Validate password strength
            const validation = password_service_1.passwordService.validatePasswordStrength(password);
            if (!validation.valid) {
                return reply.code(400).send({
                    success: false,
                    error: validation.errors.join(', '),
                    code: 'WEAK_PASSWORD',
                });
            }
            // Hash password
            const passwordHash = await password_service_1.passwordService.hashPassword(password);
            // Create user (unverified)
            const user = await prisma.user.create({
                data: {
                    email,
                    name,
                    passwordHash,
                    emailVerified: false,
                    role: 'USER',
                }
            });
            // Generate and send verification email
            const verificationToken = password_service_1.passwordService.generateSecureToken(32);
            const emailResult = await email_service_1.emailService.sendVerificationEmail(email, verificationToken);
            if (!emailResult.success) {
                secureLogger_2.logger.warn({ userId: user.id, email }, 'Failed to send verification email');
                // Don't fail registration if email fails, but inform user
            }
            secureLogger_2.logger.info({ userId: user.id, email }, 'User registered successfully');
            (0, secureLogger_1.auditLog)('USER_REGISTERED', 'user', user.id, user.id);
            return reply.code(201).send({
                success: true,
                data: {
                    message: 'Registration successful. Please check your email to verify your account.',
                    emailSent: emailResult.success,
                }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, email }, 'Registration failed');
            return reply.code(500).send({
                success: false,
                error: 'Registration failed. Please try again later.',
                code: 'REGISTRATION_FAILED',
            });
        }
    });
    // POST /api/v1/auth/verify-email
    fastify.post('/verify-email', async (request, reply) => {
        const { token } = request.body;
        if (!token) {
            return reply.code(400).send({
                success: false,
                error: 'Verification token is required',
                code: 'MISSING_TOKEN',
            });
        }
        try {
            const email = await email_service_1.emailService.verifyEmailToken(token);
            if (!email) {
                return reply.code(400).send({
                    success: false,
                    error: 'Invalid or expired verification token',
                    code: 'INVALID_TOKEN',
                });
            }
            // Check if user exists
            const user = await prisma.user.findUnique({
                where: { email }
            });
            if (!user) {
                return reply.code(400).send({
                    success: false,
                    error: 'Invalid or expired verification token',
                    code: 'INVALID_TOKEN',
                });
            }
            if (user.emailVerified) {
                return reply.code(200).send({
                    success: true,
                    data: { message: 'Email is already verified' }
                });
            }
            // Mark email as verified
            await prisma.user.update({
                where: { email },
                data: { emailVerified: true }
            });
            // Send welcome email
            await email_service_1.emailService.sendWelcomeEmail(email, user.name);
            secureLogger_2.logger.info({ userId: user.id, email }, 'Email verified successfully');
            (0, secureLogger_1.auditLog)('EMAIL_VERIFIED', 'user', user.id, user.id);
            return reply.code(200).send({
                success: true,
                data: { message: 'Email verified successfully. You can now log in.' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Email verification failed');
            return reply.code(500).send({
                success: false,
                error: 'Verification failed. Please try again.',
                code: 'VERIFICATION_FAILED',
            });
        }
    });
    // POST /api/v1/auth/resend-verification
    fastify.post('/resend-verification', {
        preHandler: [rateLimit_1.authRateLimit]
    }, async (request, reply) => {
        const { email } = request.body;
        if (!email) {
            return reply.code(400).send({
                success: false,
                error: 'Email is required',
                code: 'MISSING_EMAIL',
            });
        }
        try {
            const user = await prisma.user.findUnique({
                where: { email }
            });
            // Always return success to prevent email enumeration
            if (!user || user.emailVerified) {
                return reply.code(200).send({
                    success: true,
                    data: { message: 'If the email exists and is not verified, a new verification link has been sent.' }
                });
            }
            // Invalidate any existing tokens
            await email_service_1.emailService.invalidateAllUserTokens(email, 'email_verification');
            // Send new verification email
            const verificationToken = password_service_1.passwordService.generateSecureToken(32);
            await email_service_1.emailService.sendVerificationEmail(email, verificationToken);
            secureLogger_2.logger.info({ userId: user.id, email }, 'Verification email resent');
            return reply.code(200).send({
                success: true,
                data: { message: 'If the email exists and is not verified, a new verification link has been sent.' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, email }, 'Failed to resend verification email');
            return reply.code(500).send({
                success: false,
                error: 'Failed to resend verification email',
                code: 'RESEND_FAILED',
            });
        }
    });
    // POST /api/v1/auth/login - Secure login with rate limiting
    fastify.post('/login', {
        preHandler: [rateLimit_1.authRateLimit, (0, validation_1.validateRequest)(validation_1.LoginSchema)]
    }, async (request, reply) => {
        const { email, password } = request.body;
        const clientIP = request.ip || 'unknown';
        const userAgent = request.headers['user-agent'];
        try {
            const user = await prisma.user.findUnique({
                where: { email }
            });
            // Constant-time response to prevent user enumeration
            await new Promise(resolve => setTimeout(resolve, 100));
            if (!user) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'AUTH_FAILURE',
                    ip: clientIP,
                    userAgent,
                    details: { email, reason: 'user_not_found' },
                    severity: 'medium',
                });
                return reply.code(401).send({
                    success: false,
                    error: 'Invalid credentials',
                    code: 'INVALID_CREDENTIALS',
                });
            }
            // Check if email is verified
            if (!user.emailVerified) {
                secureLogger_2.logger.info({ userId: user.id }, 'Login attempted with unverified email');
                return reply.code(403).send({
                    success: false,
                    error: 'Please verify your email before logging in',
                    code: 'EMAIL_NOT_VERIFIED',
                });
            }
            // Verify password
            const isValid = await password_service_1.passwordService.verifyPassword(password, user.passwordHash);
            if (!isValid) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'AUTH_FAILURE',
                    userId: user.id,
                    email,
                    ip: clientIP,
                    userAgent,
                    details: { reason: 'invalid_password' },
                    severity: 'medium',
                });
                return reply.code(401).send({
                    success: false,
                    error: 'Invalid credentials',
                    code: 'INVALID_CREDENTIALS',
                });
            }
            // Check if password needs rehashing
            if (await password_service_1.passwordService.needsRehash(user.passwordHash)) {
                const newHash = await password_service_1.passwordService.hashPassword(password);
                await prisma.user.update({
                    where: { id: user.id },
                    data: { passwordHash: newHash }
                });
                secureLogger_2.logger.info({ userId: user.id }, 'Password rehashed with updated algorithm');
            }
            // Generate tokens
            const accessToken = fastify.jwt.sign({ userId: user.id, email: user.email, role: user.role }, { expiresIn: '15m' });
            const refreshToken = password_service_1.passwordService.generateSecureToken(32);
            // Store refresh token in Redis with 7-day expiration
            await rateLimit_2.redis.setex(`refresh:${refreshToken}`, 604800, JSON.stringify({ userId: user.id, email: user.email, role: user.role }));
            // Update last login
            await prisma.user.update({
                where: { id: user.id },
                data: { lastLoginAt: new Date() }
            });
            secureLogger_2.logger.info({ userId: user.id, email, ip: clientIP }, 'User logged in successfully');
            (0, secureLogger_1.auditLog)('USER_LOGIN', 'user', user.id, user.id, { ip: clientIP });
            // Send security alert for new login (in production, check if IP is new)
            if (process.env.NODE_ENV === 'production') {
                // Could add logic to check if this is a new IP/device
                // await emailService.sendSecurityAlert(email, 'new_login', { ip: clientIP, userAgent, timestamp: new Date() });
            }
            return reply.code(200).send({
                success: true,
                data: {
                    user: {
                        id: user.id,
                        email: user.email,
                        name: user.name,
                        role: user.role,
                    },
                    accessToken,
                    refreshToken,
                }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, email }, 'Login failed');
            return reply.code(500).send({
                success: false,
                error: 'Login failed. Please try again.',
                code: 'LOGIN_FAILED',
            });
        }
    });
    // POST /api/v1/auth/refresh - Refresh access token
    fastify.post('/refresh', async (request, reply) => {
        const { refreshToken } = request.body;
        if (!refreshToken) {
            return reply.code(400).send({
                success: false,
                error: 'Refresh token is required',
                code: 'MISSING_TOKEN',
            });
        }
        try {
            // Check if refresh token exists in Redis
            const tokenData = await rateLimit_2.redis.get(`refresh:${refreshToken}`);
            if (!tokenData) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'SUSPICIOUS_ACTIVITY',
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    details: { reason: 'invalid_refresh_token_attempt' },
                    severity: 'medium',
                });
                return reply.code(401).send({
                    success: false,
                    error: 'Invalid or expired refresh token',
                    code: 'INVALID_TOKEN',
                });
            }
            const { userId, email, role } = JSON.parse(tokenData);
            // Verify user still exists and is active
            const user = await prisma.user.findUnique({
                where: { id: userId }
            });
            if (!user || !user.emailVerified) {
                // Invalidate the refresh token
                await rateLimit_2.redis.del(`refresh:${refreshToken}`);
                return reply.code(401).send({
                    success: false,
                    error: 'Invalid refresh token',
                    code: 'INVALID_TOKEN',
                });
            }
            // Generate new access token
            const accessToken = fastify.jwt.sign({ userId: user.id, email: user.email, role: user.role }, { expiresIn: '15m' });
            secureLogger_2.logger.info({ userId }, 'Access token refreshed');
            return reply.code(200).send({
                success: true,
                data: { accessToken }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Token refresh failed');
            return reply.code(401).send({
                success: false,
                error: 'Invalid refresh token',
                code: 'INVALID_TOKEN',
            });
        }
    });
    // POST /api/v1/auth/forgot-password
    fastify.post('/forgot-password', {
        preHandler: [rateLimit_1.authRateLimit]
    }, async (request, reply) => {
        const { email } = request.body;
        if (!email) {
            return reply.code(400).send({
                success: false,
                error: 'Email is required',
                code: 'MISSING_EMAIL',
            });
        }
        try {
            const user = await prisma.user.findUnique({
                where: { email }
            });
            // Always return success to prevent user enumeration
            if (!user) {
                secureLogger_2.logger.warn({ email }, 'Password reset requested for non-existent user');
                return reply.code(200).send({
                    success: true,
                    data: { message: 'If the email exists, a password reset link has been sent.' }
                });
            }
            // Invalidate any existing reset tokens for this user
            await email_service_1.emailService.invalidateAllUserTokens(email, 'password_reset');
            // Generate and send reset token
            const resetToken = password_service_1.passwordService.generateSecureToken(32);
            const emailResult = await email_service_1.emailService.sendPasswordResetEmail(email, resetToken);
            if (emailResult.success) {
                secureLogger_2.logger.info({ userId: user.id, email }, 'Password reset email sent');
            }
            else {
                secureLogger_2.logger.warn({ userId: user.id, email }, 'Failed to send password reset email');
            }
            return reply.code(200).send({
                success: true,
                data: { message: 'If the email exists, a password reset link has been sent.' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, email }, 'Password reset request failed');
            return reply.code(500).send({
                success: false,
                error: 'Password reset request failed',
                code: 'RESET_REQUEST_FAILED',
            });
        }
    });
    // POST /api/v1/auth/reset-password
    fastify.post('/reset-password', async (request, reply) => {
        const { token, newPassword } = request.body;
        if (!token || !newPassword) {
            return reply.code(400).send({
                success: false,
                error: 'Token and new password are required',
                code: 'MISSING_FIELDS',
            });
        }
        try {
            const email = await email_service_1.emailService.verifyResetToken(token);
            if (!email) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'SUSPICIOUS_ACTIVITY',
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    details: { reason: 'invalid_reset_token_attempt' },
                    severity: 'medium',
                });
                return reply.code(400).send({
                    success: false,
                    error: 'Invalid or expired reset token',
                    code: 'INVALID_TOKEN',
                });
            }
            // Validate new password
            const validation = password_service_1.passwordService.validatePasswordStrength(newPassword);
            if (!validation.valid) {
                return reply.code(400).send({
                    success: false,
                    error: validation.errors.join(', '),
                    code: 'WEAK_PASSWORD',
                });
            }
            // Hash new password
            const newHash = await password_service_1.passwordService.hashPassword(newPassword);
            const user = await prisma.user.findUnique({ where: { email } });
            if (!user) {
                return reply.code(400).send({
                    success: false,
                    error: 'Invalid reset token',
                    code: 'INVALID_TOKEN',
                });
            }
            // Update password
            await prisma.user.update({
                where: { email },
                data: { passwordHash: newHash }
            });
            // Invalidate all refresh tokens for this user
            const keys = await rateLimit_2.redis.keys('refresh:*');
            for (const key of keys) {
                const data = await rateLimit_2.redis.get(key);
                if (data) {
                    const parsed = JSON.parse(data);
                    if (parsed.userId === user.id) {
                        await rateLimit_2.redis.del(key);
                    }
                }
            }
            // Send security alert
            await email_service_1.emailService.sendSecurityAlert(email, 'password_changed', {
                timestamp: new Date(),
                ip: request.ip || 'unknown',
            });
            secureLogger_2.logger.info({ userId: user.id, email }, 'Password reset successfully');
            (0, secureLogger_1.auditLog)('PASSWORD_RESET', 'user', user.id, user.id);
            return reply.code(200).send({
                success: true,
                data: { message: 'Password reset successfully. Please log in with your new password.' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Password reset failed');
            return reply.code(500).send({
                success: false,
                error: 'Password reset failed',
                code: 'RESET_FAILED',
            });
        }
    });
    // POST /api/v1/auth/change-password (requires authentication)
    fastify.post('/change-password', {
        preHandler: [auth_1.authenticate, rateLimit_1.apiRateLimit]
    }, async (request, reply) => {
        const user = request.user;
        const { currentPassword, newPassword } = request.body;
        if (!currentPassword || !newPassword) {
            return reply.code(400).send({
                success: false,
                error: 'Current password and new password are required',
                code: 'MISSING_FIELDS',
            });
        }
        try {
            // Get user with password hash
            const dbUser = await prisma.user.findUnique({
                where: { id: user.userId }
            });
            if (!dbUser) {
                return reply.code(404).send({
                    success: false,
                    error: 'User not found',
                    code: 'USER_NOT_FOUND',
                });
            }
            // Verify current password
            const isValid = await password_service_1.passwordService.verifyPassword(currentPassword, dbUser.passwordHash);
            if (!isValid) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'AUTH_FAILURE',
                    userId: user.userId,
                    ip: request.ip || 'unknown',
                    details: { reason: 'wrong_current_password_change_attempt' },
                    severity: 'medium',
                });
                return reply.code(401).send({
                    success: false,
                    error: 'Current password is incorrect',
                    code: 'INVALID_PASSWORD',
                });
            }
            // Validate new password
            const validation = password_service_1.passwordService.validatePasswordStrength(newPassword);
            if (!validation.valid) {
                return reply.code(400).send({
                    success: false,
                    error: validation.errors.join(', '),
                    code: 'WEAK_PASSWORD',
                });
            }
            // Hash and save new password
            const newHash = await password_service_1.passwordService.hashPassword(newPassword);
            await prisma.user.update({
                where: { id: user.userId },
                data: { passwordHash: newHash }
            });
            // Invalidate all refresh tokens (force re-login)
            const keys = await rateLimit_2.redis.keys('refresh:*');
            for (const key of keys) {
                const data = await rateLimit_2.redis.get(key);
                if (data) {
                    const parsed = JSON.parse(data);
                    if (parsed.userId === user.userId) {
                        await rateLimit_2.redis.del(key);
                    }
                }
            }
            // Send security alert
            await email_service_1.emailService.sendSecurityAlert(dbUser.email, 'password_changed', {
                timestamp: new Date(),
                ip: request.ip || 'unknown',
            });
            secureLogger_2.logger.info({ userId: user.userId }, 'Password changed successfully');
            (0, secureLogger_1.auditLog)('PASSWORD_CHANGED', 'user', user.userId, user.userId);
            return reply.code(200).send({
                success: true,
                data: { message: 'Password changed successfully. Please log in again.' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Password change failed');
            return reply.code(500).send({
                success: false,
                error: 'Password change failed',
                code: 'CHANGE_FAILED',
            });
        }
    });
    // POST /api/v1/auth/logout
    fastify.post('/logout', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const { refreshToken } = request.body;
        const user = request.user;
        try {
            // Delete refresh token from Redis if provided
            if (refreshToken) {
                await rateLimit_2.redis.del(`refresh:${refreshToken}`);
            }
            secureLogger_2.logger.info({ userId: user.userId }, 'User logged out');
            (0, secureLogger_1.auditLog)('USER_LOGOUT', 'user', user.userId, user.userId);
            return reply.code(200).send({
                success: true,
                data: { message: 'Logged out successfully' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Logout failed');
            return reply.code(500).send({
                success: false,
                error: 'Logout failed',
                code: 'LOGOUT_FAILED',
            });
        }
    });
    // POST /api/v1/auth/logout-all - Logout from all devices
    fastify.post('/logout-all', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const user = request.user;
        try {
            // Invalidate all refresh tokens for this user
            const keys = await rateLimit_2.redis.keys('refresh:*');
            let count = 0;
            for (const key of keys) {
                const data = await rateLimit_2.redis.get(key);
                if (data) {
                    const parsed = JSON.parse(data);
                    if (parsed.userId === user.userId) {
                        await rateLimit_2.redis.del(key);
                        count++;
                    }
                }
            }
            secureLogger_2.logger.info({ userId: user.userId, sessionsInvalidated: count }, 'Logged out from all devices');
            (0, secureLogger_1.auditLog)('USER_LOGOUT_ALL', 'user', user.userId, user.userId, { sessionsInvalidated: count });
            return reply.code(200).send({
                success: true,
                data: { message: `Logged out from ${count} device(s) successfully` }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Logout all failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to logout from all devices',
                code: 'LOGOUT_FAILED',
            });
        }
    });
    // GET /api/v1/auth/me - Get current user
    fastify.get('/me', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const user = request.user;
        try {
            const dbUser = await prisma.user.findUnique({
                where: { id: user.userId },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    role: true,
                    emailVerified: true,
                    createdAt: true,
                    lastLoginAt: true,
                }
            });
            if (!dbUser) {
                return reply.code(404).send({
                    success: false,
                    error: 'User not found',
                    code: 'USER_NOT_FOUND'
                });
            }
            return reply.code(200).send({
                success: true,
                data: { user: dbUser }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Failed to get user info');
            return reply.code(500).send({
                success: false,
                error: 'Failed to get user information',
                code: 'QUERY_FAILED'
            });
        }
    });
}
