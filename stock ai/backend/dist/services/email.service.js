"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmailService = exports.emailService = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
const ioredis_1 = require("ioredis");
const secureLogger_1 = require("../utils/secureLogger");
const env_1 = require("../config/env");
class EmailService {
    constructor() {
        this.transporter = null;
        this.isConfigured = false;
        this.config = (0, env_1.getConfig)();
        this.redis = new ioredis_1.Redis(this.config.REDIS_URL, {
            retryStrategy: (times) => Math.min(times * 50, 2000),
            lazyConnect: true,
        });
        this.initializeTransporter();
    }
    initializeTransporter() {
        // Check if email is configured
        if (!this.config.SMTP_HOST || !this.config.SMTP_USER) {
            secureLogger_1.logger.warn('Email service not configured - SMTP_HOST or SMTP_USER missing');
            this.isConfigured = false;
            return;
        }
        try {
            this.transporter = nodemailer_1.default.createTransport({
                host: this.config.SMTP_HOST,
                port: this.config.SMTP_PORT || 587,
                secure: this.config.SMTP_SECURE === 'true',
                auth: {
                    user: this.config.SMTP_USER,
                    pass: this.config.SMTP_PASSWORD,
                },
                tls: {
                    rejectUnauthorized: process.env.NODE_ENV === 'production',
                },
                pool: true,
                maxConnections: 5,
                maxMessages: 100,
                rateDelta: 1000,
                rateLimit: 5,
            });
            this.isConfigured = true;
            secureLogger_1.logger.info('Email service initialized successfully');
        }
        catch (error) {
            secureLogger_1.logger.error({ error }, 'Failed to initialize email transporter');
            this.isConfigured = false;
        }
    }
    async verifyConnection() {
        if (!this.transporter || !this.isConfigured) {
            return false;
        }
        try {
            await this.transporter.verify();
            return true;
        }
        catch (error) {
            secureLogger_1.logger.error({ error }, 'Email transporter verification failed');
            return false;
        }
    }
    async sendEmail(options) {
        if (!this.transporter || !this.isConfigured) {
            secureLogger_1.logger.warn('Email service not configured - email not sent');
            return { success: false, error: 'Email service not configured' };
        }
        try {
            const result = await this.transporter.sendMail({
                from: this.config.SMTP_FROM || 'noreply@nexastock.com',
                to: options.to,
                subject: options.subject,
                text: options.text,
                html: options.html,
                attachments: options.attachments,
            });
            secureLogger_1.logger.info({ to: options.to, messageId: result.messageId }, 'Email sent successfully');
            return { success: true, messageId: result.messageId };
        }
        catch (error) {
            secureLogger_1.logger.error({ error, to: options.to }, 'Failed to send email');
            return { success: false, error: error.message };
        }
    }
    // Store token in Redis with expiration
    async storeToken(token, email, type, expirationSeconds) {
        const key = `${type}:${token}`;
        const data = JSON.stringify({ email, createdAt: new Date().toISOString() });
        await this.redis.setex(key, expirationSeconds, data);
        // Also store reverse lookup for invalidating all tokens for a user
        const userKey = `${type}:user:${email}`;
        await redis.sadd(userKey, token);
        await redis.expire(userKey, expirationSeconds);
    }
    // Verify and retrieve token data
    async verifyToken(token, type) {
        const key = `${type}:${token}`;
        const data = await this.redis.get(key);
        if (!data) {
            return null;
        }
        try {
            return JSON.parse(data);
        }
        catch {
            return null;
        }
    }
    // Invalidate token after use
    async invalidateToken(token, type) {
        const key = `${type}:${token}`;
        await this.redis.del(key);
    }
    // Invalidate all tokens for a user
    async invalidateAllUserTokens(email, type) {
        const userKey = `${type}:user:${email}`;
        const tokens = await this.redis.smembers(userKey);
        const pipeline = this.redis.pipeline();
        for (const token of tokens) {
            pipeline.del(`${type}:${token}`);
        }
        pipeline.del(userKey);
        await pipeline.exec();
        secureLogger_1.logger.info({ email, type, count: tokens.length }, 'Invalidated user tokens');
    }
    async sendVerificationEmail(email, token) {
        const verificationUrl = `${this.config.FRONTEND_URL}/verify-email?token=${encodeURIComponent(token)}`;
        try {
            // Store token with 24-hour expiration
            await this.storeToken(token, email, 'email_verification', 86400);
            const result = await this.sendEmail({
                to: email,
                subject: 'Verify your email address - NexaStock',
                text: `Please verify your email by clicking this link: ${verificationUrl}\n\nThis link expires in 24 hours.\n\nIf you didn't request this, please ignore this email.`,
                html: `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Email Verification</title>
          </head>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: #f8f9fa; border-radius: 8px; padding: 30px; margin-top: 20px;">
              <h2 style="color: #2c3e50; margin-top: 0;">Email Verification</h2>
              <p>Thank you for registering with NexaStock. Please click the button below to verify your email address:</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${verificationUrl}" style="background: #3498db; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">Verify Email</a>
              </div>
              <p style="font-size: 14px; color: #7f8c8d;">Or copy and paste this link into your browser:</p>
              <p style="word-break: break-all; font-size: 12px; color: #95a5a6;">${verificationUrl}</p>
              <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;">
              <p style="font-size: 13px; color: #7f8c8d;">
                <strong>Important:</strong> This link expires in 24 hours.<br>
                If you didn't request this, please ignore this email.
              </p>
            </div>
          </body>
          </html>
        `,
            });
            if (!result.success) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'SUSPICIOUS_ACTIVITY',
                    email,
                    ip: 'system',
                    details: { reason: 'failed_to_send_verification_email', error: result.error },
                    severity: 'medium',
                });
            }
            return { success: result.success, error: result.error };
        }
        catch (error) {
            secureLogger_1.logger.error({ error, email }, 'Failed to send verification email');
            return { success: false, error: 'Failed to send verification email' };
        }
    }
    async verifyEmailToken(token) {
        try {
            const data = await this.verifyToken(token, 'email_verification');
            if (!data) {
                return null;
            }
            // Delete token after successful verification (one-time use)
            await this.invalidateToken(token, 'email_verification');
            secureLogger_1.logger.info({ email: data.email }, 'Email token verified successfully');
            return data.email;
        }
        catch (error) {
            secureLogger_1.logger.error({ error }, 'Email token verification failed');
            return null;
        }
    }
    async sendPasswordResetEmail(email, token) {
        const resetUrl = `${this.config.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
        try {
            // Store token with 1-hour expiration
            await this.storeToken(token, email, 'password_reset', 3600);
            const result = await this.sendEmail({
                to: email,
                subject: 'Password Reset Request - NexaStock',
                text: `You requested a password reset. Click this link to reset your password: ${resetUrl}\n\nThis link expires in 1 hour.\n\nIf you didn't request this, please ignore this email and your password will remain unchanged.`,
                html: `
          <!DOCTYPE html>
          <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Password Reset</title>
          </head>
          <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: #f8f9fa; border-radius: 8px; padding: 30px; margin-top: 20px;">
              <h2 style="color: #2c3e50; margin-top: 0;">Password Reset</h2>
              <p>We received a request to reset your password. Click the button below to create a new password:</p>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${resetUrl}" style="background: #e74c3c; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">Reset Password</a>
              </div>
              <p style="font-size: 14px; color: #7f8c8d;">Or copy and paste this link into your browser:</p>
              <p style="word-break: break-all; font-size: 12px; color: #95a5a6;">${resetUrl}</p>
              <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0;">
              <p style="font-size: 13px; color: #7f8c8d;">
                <strong>Important:</strong> This link expires in 1 hour and can only be used once.<br>
                If you didn't request this, please ignore this email. Your password will remain unchanged.
              </p>
            </div>
          </body>
          </html>
        `,
            });
            secureLogger_1.logger.info({ email }, 'Password reset email sent');
            return { success: result.success, error: result.error };
        }
        catch (error) {
            secureLogger_1.logger.error({ error, email }, 'Failed to send password reset email');
            return { success: false, error: 'Failed to send password reset email' };
        }
    }
    async verifyResetToken(token) {
        try {
            const data = await this.verifyToken(token, 'password_reset');
            if (!data) {
                return null;
            }
            // Check if token has already been used
            const usedKey = `password_reset:used:${token}`;
            const isUsed = await this.redis.get(usedKey);
            if (isUsed) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'SUSPICIOUS_ACTIVITY',
                    email: data.email,
                    ip: 'system',
                    details: { reason: 'attempted_reuse_of_reset_token', token },
                    severity: 'high',
                });
                return null;
            }
            // Mark token as used immediately
            await this.redis.setex(usedKey, 3600, 'true');
            // Invalidate the main token
            await this.invalidateToken(token, 'password_reset');
            return data.email;
        }
        catch (error) {
            secureLogger_1.logger.error({ error }, 'Reset token verification failed');
            return null;
        }
    }
    async sendWelcomeEmail(email, name) {
        const loginUrl = `${this.config.FRONTEND_URL}/login`;
        return await this.sendEmail({
            to: email,
            subject: 'Welcome to NexaStock!',
            html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Welcome to NexaStock</title>
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #f8f9fa; border-radius: 8px; padding: 30px; margin-top: 20px;">
            <h2 style="color: #2c3e50; margin-top: 0;">Welcome to NexaStock, ${name}!</h2>
            <p>Your account has been successfully verified. You can now access all features of NexaStock.</p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${loginUrl}" style="background: #27ae60; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block; font-weight: bold;">Log In Now</a>
            </div>
            <p style="font-size: 13px; color: #7f8c8d;">
              If you have any questions, please contact our support team.
            </p>
          </div>
        </body>
        </html>
      `,
        });
    }
    async sendSecurityAlert(email, alertType, details) {
        const subjectMap = {
            new_login: 'New Login Detected - NexaStock',
            password_changed: 'Password Changed - NexaStock',
            suspicious_activity: 'Security Alert - NexaStock',
        };
        const titleMap = {
            new_login: 'New Login Detected',
            password_changed: 'Password Changed Successfully',
            suspicious_activity: 'Suspicious Activity Detected',
        };
        const colorMap = {
            new_login: '#3498db',
            password_changed: '#27ae60',
            suspicious_activity: '#e74c3c',
        };
        const formattedTime = details.timestamp.toLocaleString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
        return await this.sendEmail({
            to: email,
            subject: subjectMap[alertType],
            html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${titleMap[alertType]}</title>
        </head>
        <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: #f8f9fa; border-radius: 8px; padding: 30px; margin-top: 20px;">
            <h2 style="color: ${colorMap[alertType]}; margin-top: 0;">${titleMap[alertType]}</h2>
            <p>We detected the following activity on your account:</p>
            <div style="background: white; border-left: 4px solid ${colorMap[alertType]}; padding: 15px; margin: 20px 0;">
              <p style="margin: 5px 0;"><strong>Time:</strong> ${formattedTime}</p>
              ${details.ip ? `<p style="margin: 5px 0;"><strong>IP Address:</strong> ${details.ip}</p>` : ''}
              ${details.location ? `<p style="margin: 5px 0;"><strong>Location:</strong> ${details.location}</p>` : ''}
              ${details.userAgent ? `<p style="margin: 5px 0;"><strong>Device:</strong> ${details.userAgent}</p>` : ''}
            </div>
            <p style="font-size: 13px; color: #7f8c8d;">
              ${alertType === 'suspicious_activity'
                ? 'If this wasn\'t you, please <a href="' + this.config.FRONTEND_URL + '/security">secure your account immediately</a>.'
                : 'If this wasn\'t you, please contact support immediately.'}
            </p>
          </div>
        </body>
        </html>
      `,
        });
    }
}
exports.EmailService = EmailService;
// Initialize Redis for email service
const redis = new ioredis_1.Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    retryStrategy: (times) => Math.min(times * 50, 2000),
    lazyConnect: true,
});
// Export singleton instance
exports.emailService = new EmailService();
