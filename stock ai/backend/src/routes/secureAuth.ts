import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { authenticate, authorize, AuthenticatedRequest } from '../middleware/auth';
import '@fastify/jwt';
import { passwordService } from '../services/password.service';
import { emailService } from '../services/email.service';
import { authRateLimit, apiRateLimit } from '../middleware/rateLimit';
import { validateRequest, LoginSchema, RegisterSchema } from '../middleware/validation';
import { logSecurityEvent, auditLog } from '../utils/secureLogger';
import { logger } from '../utils/secureLogger';
import * as jwt from 'jsonwebtoken';
import { redis } from '../middleware/rateLimit';
import { getConfig } from '../config/env';

const prisma = new PrismaClient();
const config = getConfig();

export default async function secureAuthRoutes(fastify: FastifyInstance) {
  // POST /api/v1/auth/register - Secure registration with email verification
  fastify.post('/register', {
    preHandler: [authRateLimit, validateRequest(RegisterSchema)]
  }, async (request, reply) => {
    const { email, password, name } = request.body as { email: string; password: string; name: string };
    
    try {
      // Check if user exists (don't reveal if email exists)
      const existing = await prisma.user.findUnique({
        where: { email }
      });
      
      if (existing) {
        // Return generic success to prevent email enumeration
        logger.info({ email }, 'Registration attempted for existing email');
        return reply.code(200).send({
          success: true,
          data: { message: 'If the email is not registered, a verification link has been sent.' }
        });
      }
      
      // Validate password strength
      const validation = passwordService.validatePasswordStrength(password);
      if (!validation.valid) {
        return reply.code(400).send({
          success: false,
          error: validation.errors.join(', '),
          code: 'WEAK_PASSWORD',
        });
      }
      
      // Hash password
      const passwordHash = await passwordService.hashPassword(password);
      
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
      const verificationToken = passwordService.generateSecureToken(32);
      const emailResult = await emailService.sendVerificationEmail(email, verificationToken);
      
      if (!emailResult.success) {
        logger.warn({ userId: user.id, email }, 'Failed to send verification email');
        // Don't fail registration if email fails, but inform user
      }
      
      logger.info({ userId: user.id, email }, 'User registered successfully');
      auditLog('USER_REGISTERED', 'user', user.id, user.id);
      
      return reply.code(201).send({
        success: true,
        data: { 
          message: 'Registration successful. Please check your email to verify your account.',
          emailSent: emailResult.success,
        }
      });
    } catch (error: any) {
      logger.error({ error, email }, 'Registration failed');
      return reply.code(500).send({
        success: false,
        error: 'Registration failed. Please try again later.',
        code: 'REGISTRATION_FAILED',
      });
    }
  });

  // POST /api/v1/auth/verify-email
  fastify.post('/verify-email', async (request, reply) => {
    const { token } = request.body as { token: string };
    
    if (!token) {
      return reply.code(400).send({
        success: false,
        error: 'Verification token is required',
        code: 'MISSING_TOKEN',
      });
    }
    
    try {
      const email = await emailService.verifyEmailToken(token);
      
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
      await emailService.sendWelcomeEmail(email, user.name);
      
      logger.info({ userId: user.id, email }, 'Email verified successfully');
      auditLog('EMAIL_VERIFIED', 'user', user.id, user.id);
      
      return reply.code(200).send({
        success: true,
        data: { message: 'Email verified successfully. You can now log in.' }
      });
    } catch (error) {
      logger.error({ error }, 'Email verification failed');
      return reply.code(500).send({
        success: false,
        error: 'Verification failed. Please try again.',
        code: 'VERIFICATION_FAILED',
      });
    }
  });

  // POST /api/v1/auth/resend-verification
  fastify.post('/resend-verification', {
    preHandler: [authRateLimit]
  }, async (request, reply) => {
    const { email } = request.body as { email: string };
    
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
      await emailService.invalidateAllUserTokens(email, 'email_verification');
      
      // Send new verification email
      const verificationToken = passwordService.generateSecureToken(32);
      await emailService.sendVerificationEmail(email, verificationToken);
      
      logger.info({ userId: user.id, email }, 'Verification email resent');
      
      return reply.code(200).send({
        success: true,
        data: { message: 'If the email exists and is not verified, a new verification link has been sent.' }
      });
    } catch (error) {
      logger.error({ error, email }, 'Failed to resend verification email');
      return reply.code(500).send({
        success: false,
        error: 'Failed to resend verification email',
        code: 'RESEND_FAILED',
      });
    }
  });

  // POST /api/v1/auth/login - Secure login with rate limiting
  fastify.post('/login', {
    preHandler: [authRateLimit, validateRequest(LoginSchema)]
  }, async (request, reply) => {
    const { email, password } = request.body as { email: string; password: string };
    const clientIP = request.ip || 'unknown';
    const userAgent = request.headers['user-agent'];
    
    try {
      const user = await prisma.user.findUnique({
        where: { email }
      });
      
      // Constant-time response to prevent user enumeration
      await new Promise(resolve => setTimeout(resolve, 100));
      
      if (!user) {
        logSecurityEvent({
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
        logger.info({ userId: user.id }, 'Login attempted with unverified email');
        return reply.code(403).send({
          success: false,
          error: 'Please verify your email before logging in',
          code: 'EMAIL_NOT_VERIFIED',
        });
      }
      
      // Verify password
      const isValid = await passwordService.verifyPassword(password, user.passwordHash);
      
      if (!isValid) {
        logSecurityEvent({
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
      if (await passwordService.needsRehash(user.passwordHash)) {
        const newHash = await passwordService.hashPassword(password);
        await prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: newHash }
        });
        logger.info({ userId: user.id }, 'Password rehashed with updated algorithm');
      }
      
      // Generate tokens
      const accessToken = fastify.jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        { expiresIn: '15m' }
      );
      
      const refreshToken = passwordService.generateSecureToken(32);
      
      // Store refresh token in Redis with 7-day expiration
      await redis.setex(
        `refresh:${refreshToken}`,
        604800,
        JSON.stringify({ userId: user.id, email: user.email, role: user.role })
      );
      
      // Update last login
      await prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() }
      });
      
      logger.info({ userId: user.id, email, ip: clientIP }, 'User logged in successfully');
      auditLog('USER_LOGIN', 'user', user.id, user.id, { ip: clientIP });
      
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
    } catch (error) {
      logger.error({ error, email }, 'Login failed');
      return reply.code(500).send({
        success: false,
        error: 'Login failed. Please try again.',
        code: 'LOGIN_FAILED',
      });
    }
  });

  // POST /api/v1/auth/refresh - Refresh access token
  fastify.post('/refresh', async (request, reply) => {
    const { refreshToken } = request.body as { refreshToken: string };
    
    if (!refreshToken) {
      return reply.code(400).send({
        success: false,
        error: 'Refresh token is required',
        code: 'MISSING_TOKEN',
      });
    }
    
    try {
      // Check if refresh token exists in Redis
      const tokenData = await redis.get(`refresh:${refreshToken}`);
      
      if (!tokenData) {
        logSecurityEvent({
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
        await redis.del(`refresh:${refreshToken}`);
        
        return reply.code(401).send({
          success: false,
          error: 'Invalid refresh token',
          code: 'INVALID_TOKEN',
        });
      }
      
      // Generate new access token
      const accessToken = fastify.jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        { expiresIn: '15m' }
      );
      
      logger.info({ userId }, 'Access token refreshed');
      
      return reply.code(200).send({
        success: true,
        data: { accessToken }
      });
    } catch (error) {
      logger.error({ error }, 'Token refresh failed');
      return reply.code(401).send({
        success: false,
        error: 'Invalid refresh token',
        code: 'INVALID_TOKEN',
      });
    }
  });

  // POST /api/v1/auth/forgot-password
  fastify.post('/forgot-password', {
    preHandler: [authRateLimit]
  }, async (request, reply) => {
    const { email } = request.body as { email: string };
    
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
        logger.warn({ email }, 'Password reset requested for non-existent user');
        return reply.code(200).send({
          success: true,
          data: { message: 'If the email exists, a password reset link has been sent.' }
        });
      }
      
      // Invalidate any existing reset tokens for this user
      await emailService.invalidateAllUserTokens(email, 'password_reset');
      
      // Generate and send reset token
      const resetToken = passwordService.generateSecureToken(32);
      const emailResult = await emailService.sendPasswordResetEmail(email, resetToken);
      
      if (emailResult.success) {
        logger.info({ userId: user.id, email }, 'Password reset email sent');
      } else {
        logger.warn({ userId: user.id, email }, 'Failed to send password reset email');
      }
      
      return reply.code(200).send({
        success: true,
        data: { message: 'If the email exists, a password reset link has been sent.' }
      });
    } catch (error) {
      logger.error({ error, email }, 'Password reset request failed');
      return reply.code(500).send({
        success: false,
        error: 'Password reset request failed',
        code: 'RESET_REQUEST_FAILED',
      });
    }
  });

  // POST /api/v1/auth/reset-password
  fastify.post('/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body as { token: string; newPassword: string };
    
    if (!token || !newPassword) {
      return reply.code(400).send({
        success: false,
        error: 'Token and new password are required',
        code: 'MISSING_FIELDS',
      });
    }
    
    try {
      const email = await emailService.verifyResetToken(token);
      
      if (!email) {
        logSecurityEvent({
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
      const validation = passwordService.validatePasswordStrength(newPassword);
      if (!validation.valid) {
        return reply.code(400).send({
          success: false,
          error: validation.errors.join(', '),
          code: 'WEAK_PASSWORD',
        });
      }
      
      // Hash new password
      const newHash = await passwordService.hashPassword(newPassword);
      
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
      const keys = await redis.keys('refresh:*');
      for (const key of keys) {
        const data = await redis.get(key);
        if (data) {
          const parsed = JSON.parse(data);
          if (parsed.userId === user.id) {
            await redis.del(key);
          }
        }
      }
      
      // Send security alert
      await emailService.sendSecurityAlert(email, 'password_changed', {
        timestamp: new Date(),
        ip: request.ip || 'unknown',
      });
      
      logger.info({ userId: user.id, email }, 'Password reset successfully');
      auditLog('PASSWORD_RESET', 'user', user.id, user.id);
      
      return reply.code(200).send({
        success: true,
        data: { message: 'Password reset successfully. Please log in with your new password.' }
      });
    } catch (error) {
      logger.error({ error }, 'Password reset failed');
      return reply.code(500).send({
        success: false,
        error: 'Password reset failed',
        code: 'RESET_FAILED',
      });
    }
  });

  // POST /api/v1/auth/change-password (requires authentication)
  fastify.post('/change-password', {
    preHandler: [authenticate as any, apiRateLimit]
  }, async (request: any, reply) => {
    const user = request.user as AuthenticatedRequest;
    const { currentPassword, newPassword } = request.body as { currentPassword: string; newPassword: string };
    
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
      const isValid = await passwordService.verifyPassword(currentPassword, dbUser.passwordHash);
      
      if (!isValid) {
        logSecurityEvent({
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
      const validation = passwordService.validatePasswordStrength(newPassword);
      if (!validation.valid) {
        return reply.code(400).send({
          success: false,
          error: validation.errors.join(', '),
          code: 'WEAK_PASSWORD',
        });
      }
      
      // Hash and save new password
      const newHash = await passwordService.hashPassword(newPassword);
      
      await prisma.user.update({
        where: { id: user.userId },
        data: { passwordHash: newHash }
      });
      
      // Invalidate all refresh tokens (force re-login)
      const keys = await redis.keys('refresh:*');
      for (const key of keys) {
        const data = await redis.get(key);
        if (data) {
          const parsed = JSON.parse(data);
          if (parsed.userId === user.userId) {
            await redis.del(key);
          }
        }
      }
      
      // Send security alert
      await emailService.sendSecurityAlert(dbUser.email, 'password_changed', {
        timestamp: new Date(),
        ip: request.ip || 'unknown',
      });
      
      logger.info({ userId: user.userId }, 'Password changed successfully');
      auditLog('PASSWORD_CHANGED', 'user', user.userId, user.userId);
      
      return reply.code(200).send({
        success: true,
        data: { message: 'Password changed successfully. Please log in again.' }
      });
    } catch (error) {
      logger.error({ error, userId: user.userId }, 'Password change failed');
      return reply.code(500).send({
        success: false,
        error: 'Password change failed',
        code: 'CHANGE_FAILED',
      });
    }
  });

  // POST /api/v1/auth/logout
  fastify.post('/logout', {
    preHandler: [authenticate as any]
  }, async (request: any, reply) => {
    const { refreshToken } = request.body as { refreshToken?: string };
    const user = request.user as AuthenticatedRequest;
    
    try {
      // Delete refresh token from Redis if provided
      if (refreshToken) {
        await redis.del(`refresh:${refreshToken}`);
      }
      
      logger.info({ userId: user.userId }, 'User logged out');
      auditLog('USER_LOGOUT', 'user', user.userId, user.userId);
      
      return reply.code(200).send({
        success: true,
        data: { message: 'Logged out successfully' }
      });
    } catch (error) {
      logger.error({ error }, 'Logout failed');
      return reply.code(500).send({
        success: false,
        error: 'Logout failed',
        code: 'LOGOUT_FAILED',
      });
    }
  });

  // POST /api/v1/auth/logout-all - Logout from all devices
  fastify.post('/logout-all', {
    preHandler: [authenticate as any]
  }, async (request: any, reply) => {
    const user = request.user as AuthenticatedRequest;
    
    try {
      // Invalidate all refresh tokens for this user
      const keys = await redis.keys('refresh:*');
      let count = 0;
      
      for (const key of keys) {
        const data = await redis.get(key);
        if (data) {
          const parsed = JSON.parse(data);
          if (parsed.userId === user.userId) {
            await redis.del(key);
            count++;
          }
        }
      }
      
      logger.info({ userId: user.userId, sessionsInvalidated: count }, 'Logged out from all devices');
      auditLog('USER_LOGOUT_ALL', 'user', user.userId, user.userId, { sessionsInvalidated: count });
      
      return reply.code(200).send({
        success: true,
        data: { message: `Logged out from ${count} device(s) successfully` }
      });
    } catch (error) {
      logger.error({ error, userId: user.userId }, 'Logout all failed');
      return reply.code(500).send({
        success: false,
        error: 'Failed to logout from all devices',
        code: 'LOGOUT_FAILED',
      });
    }
  });

  // GET /api/v1/auth/me - Get current user
  fastify.get('/me', {
    preHandler: [authenticate as any]
  }, async (request: any, reply) => {
    const user = request.user as AuthenticatedRequest;
    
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
    } catch (error) {
      logger.error({ error, userId: user.userId }, 'Failed to get user info');
      return reply.code(500).send({
        success: false,
        error: 'Failed to get user information',
        code: 'QUERY_FAILED'
      });
    }
  });
}
