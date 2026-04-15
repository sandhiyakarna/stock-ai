"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = exports.moderateRateLimiter = exports.strictRateLimiter = exports.SlidingWindowRateLimiter = exports.aiGenerationLimit = exports.apiRateLimit = exports.authRateLimit = exports.globalRateLimit = void 0;
exports.getClientIP = getClientIP;
const ioredis_1 = require("ioredis");
const secureLogger_1 = require("../utils/secureLogger");
const secureLogger_2 = require("../utils/secureLogger");
// Initialize Redis connection
const redis = new ioredis_1.Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    retryStrategy: (times) => {
        if (times > 3) {
            secureLogger_2.logger.error('Redis connection failed after 3 retries - continuing without distributed rate limiting');
            return null;
        }
        return Math.min(times * 50, 2000);
    },
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true,
});
exports.redis = redis;
redis.on('error', (err) => {
    secureLogger_2.logger.warn({ error: err.message }, 'Redis connection error');
});
redis.on('connect', () => {
    secureLogger_2.logger.info('Redis connected successfully');
});
// In-memory fallback for when Redis is unavailable
const localRateLimitStore = new Map();
function getClientIP(request) {
    const forwarded = request.headers['x-forwarded-for'];
    if (forwarded) {
        const ips = typeof forwarded === 'string'
            ? forwarded.split(',').map(ip => ip.trim())
            : forwarded;
        return ips[0];
    }
    const realIP = request.headers['x-real-ip'];
    if (realIP && typeof realIP === 'string') {
        return realIP;
    }
    return request.ip || 'unknown';
}
// Create rate limiter middleware
function createRateLimiter(config) {
    return async (request, reply) => {
        const key = config.keyGenerator
            ? config.keyGenerator(request)
            : `global:${getClientIP(request)}`;
        const now = Date.now();
        const windowMs = config.timeWindow * 1000;
        try {
            // Try Redis first
            if (redis.status === 'ready') {
                const pipeline = redis.pipeline();
                // Get current count and TTL
                pipeline.get(key);
                pipeline.ttl(key);
                const results = await pipeline.exec();
                const currentCount = results?.[0]?.[1] ? parseInt(results[0][1]) : 0;
                const ttl = results?.[1]?.[1] ? parseInt(results[1][1]) : 0;
                let resetTime;
                if (ttl <= 0) {
                    // New window
                    await redis.setex(key, config.timeWindow, '1');
                    resetTime = now + windowMs;
                }
                else {
                    // Existing window
                    resetTime = now + (ttl * 1000);
                    if (currentCount >= config.max) {
                        // Rate limit exceeded
                        (0, secureLogger_1.logSecurityEvent)({
                            type: 'RATE_LIMIT',
                            userId: request.user?.userId,
                            ip: getClientIP(request),
                            userAgent: request.headers['user-agent'],
                            path: request.url,
                            method: request.method,
                            details: {
                                limit: config.max,
                                current: currentCount,
                                window: config.timeWindow,
                                key,
                            },
                            severity: 'medium',
                        });
                        const retryAfter = Math.ceil((resetTime - now) / 1000);
                        reply.header('Retry-After', retryAfter);
                        reply.header('X-RateLimit-Limit', config.max);
                        reply.header('X-RateLimit-Remaining', 0);
                        reply.header('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
                        if (config.errorResponseBuilder) {
                            return reply.code(429).send(config.errorResponseBuilder(request, {
                                max: config.max,
                                after: currentCount,
                                ttl: retryAfter,
                            }));
                        }
                        return reply.code(429).send({
                            success: false,
                            error: 'Too many requests. Please try again later.',
                            code: 'RATE_LIMIT_EXCEEDED',
                            retryAfter,
                        });
                    }
                    await redis.incr(key);
                }
                // Set remaining headers
                const remaining = Math.max(0, config.max - (currentCount + 1));
                reply.header('X-RateLimit-Limit', config.max);
                reply.header('X-RateLimit-Remaining', remaining);
                reply.header('X-RateLimit-Reset', Math.ceil(resetTime / 1000));
            }
            else {
                // Fallback to in-memory store
                const storeKey = key;
                const record = localRateLimitStore.get(storeKey);
                if (!record || record.resetTime < now) {
                    // New window
                    localRateLimitStore.set(storeKey, { count: 1, resetTime: now + windowMs });
                }
                else {
                    // Existing window
                    record.count++;
                    if (record.count > config.max) {
                        (0, secureLogger_1.logSecurityEvent)({
                            type: 'RATE_LIMIT',
                            userId: request.user?.userId,
                            ip: getClientIP(request),
                            userAgent: request.headers['user-agent'],
                            path: request.url,
                            method: request.method,
                            details: {
                                limit: config.max,
                                current: record.count,
                                window: config.timeWindow,
                                key,
                            },
                            severity: 'medium',
                        });
                        const retryAfter = Math.ceil((record.resetTime - now) / 1000);
                        reply.header('Retry-After', retryAfter);
                        return reply.code(429).send({
                            success: false,
                            error: 'Too many requests. Please try again later.',
                            code: 'RATE_LIMIT_EXCEEDED',
                            retryAfter,
                        });
                    }
                }
            }
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Rate limiting error');
            if (!config.skipOnError) {
                throw error;
            }
            // If skipOnError is true, allow the request
            secureLogger_2.logger.warn('Rate limiting failed - allowing request');
        }
    };
}
// Global rate limiter - 100 requests per 15 minutes per IP
exports.globalRateLimit = createRateLimiter({
    max: 100,
    timeWindow: 900, // 15 minutes
    skipOnError: true,
});
// Auth rate limiter - stricter for login/register
exports.authRateLimit = createRateLimiter({
    max: 5,
    timeWindow: 900, // 15 minutes
    keyGenerator: (request) => {
        const body = request.body;
        const email = body?.email?.toLowerCase().trim() || getClientIP(request);
        return `auth:${email}`;
    },
    errorResponseBuilder: (request, context) => {
        const body = request.body;
        (0, secureLogger_1.logSecurityEvent)({
            type: 'BRUTE_FORCE_ATTEMPT',
            ip: getClientIP(request),
            userAgent: request.headers['user-agent'],
            path: request.url,
            method: request.method,
            details: {
                email: body?.email,
                attempts: context.after,
                locked: true,
            },
            severity: 'high',
        });
        // Exponential backoff
        const lockDuration = Math.min(context.ttl * Math.pow(2, context.after - context.max), 3600);
        return {
            success: false,
            error: 'Too many login attempts. Account temporarily locked.',
            code: 'AUTH_RATE_LIMIT',
            retryAfter: lockDuration,
        };
    },
});
// API rate limiter - per user
exports.apiRateLimit = createRateLimiter({
    max: 1000,
    timeWindow: 3600, // 1 hour
    keyGenerator: (request) => {
        const user = request.user;
        const userId = user?.userId || getClientIP(request);
        return `api:${userId}`;
    },
});
// AI generation rate limiter - expensive operations
exports.aiGenerationLimit = createRateLimiter({
    max: 10,
    timeWindow: 3600, // 1 hour
    keyGenerator: (request) => {
        const user = request.user;
        const userId = user?.userId || getClientIP(request);
        return `ai:${userId}`;
    },
    errorResponseBuilder: (request, context) => ({
        success: false,
        error: 'AI generation quota exceeded. Please try again later.',
        code: 'AI_QUOTA_EXCEEDED',
        retryAfter: context.ttl,
    }),
});
// Sliding window rate limiter for fine-grained control
class SlidingWindowRateLimiter {
    constructor(windowSizeSeconds, maxRequests) {
        this.redis = redis;
        this.windowSize = windowSizeSeconds;
        this.maxRequests = maxRequests;
    }
    async isAllowed(key) {
        const now = Date.now();
        const windowStart = now - (this.windowSize * 1000);
        try {
            if (this.redis.status !== 'ready') {
                // Fallback - allow request
                return { allowed: true, remaining: this.maxRequests, resetTime: now + (this.windowSize * 1000) };
            }
            // Use Redis sorted set for sliding window
            const pipeline = this.redis.pipeline();
            // Remove old entries
            pipeline.zremrangebyscore(key, 0, windowStart);
            // Add current request
            pipeline.zadd(key, now, `${now}-${Math.random().toString(36).substr(2, 9)}`);
            // Count requests in window
            pipeline.zcard(key);
            // Set expiry
            pipeline.expire(key, this.windowSize * 2);
            const results = await pipeline.exec();
            const count = results?.[2]?.[1] || 0;
            const remaining = Math.max(0, this.maxRequests - count);
            const resetTime = now + (this.windowSize * 1000);
            return {
                allowed: count <= this.maxRequests,
                remaining,
                resetTime,
            };
        }
        catch (error) {
            secureLogger_2.logger.error({ error }, 'Sliding window rate limiting error - allowing request');
            return { allowed: true, remaining: this.maxRequests, resetTime: now + (this.windowSize * 1000) };
        }
    }
    async checkRateLimit(request, reply, key) {
        const actualKey = key || `sliding:${getClientIP(request)}`;
        const result = await this.isAllowed(actualKey);
        reply.header('X-RateLimit-Limit', this.maxRequests);
        reply.header('X-RateLimit-Remaining', result.remaining);
        reply.header('X-RateLimit-Reset', Math.ceil(result.resetTime / 1000));
        if (!result.allowed) {
            (0, secureLogger_1.logSecurityEvent)({
                type: 'RATE_LIMIT',
                userId: request.user?.userId,
                ip: getClientIP(request),
                userAgent: request.headers['user-agent'],
                path: request.url,
                method: request.method,
                details: { type: 'sliding_window' },
                severity: 'medium',
            });
            reply.code(429).send({
                success: false,
                error: 'Too many requests. Please try again later.',
                code: 'RATE_LIMIT_EXCEEDED',
                retryAfter: Math.ceil((result.resetTime - Date.now()) / 1000),
            });
            return false;
        }
        return true;
    }
}
exports.SlidingWindowRateLimiter = SlidingWindowRateLimiter;
// Create specific sliding window limiters
exports.strictRateLimiter = new SlidingWindowRateLimiter(60, 10); // 10 requests per minute
exports.moderateRateLimiter = new SlidingWindowRateLimiter(60, 60); // 60 requests per minute
