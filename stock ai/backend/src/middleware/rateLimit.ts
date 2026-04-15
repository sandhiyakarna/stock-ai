import { FastifyRequest, FastifyReply } from 'fastify';
import { Redis } from 'ioredis';
import { logSecurityEvent } from '../utils/secureLogger';
import { logger } from '../utils/secureLogger';

// Initialize Redis connection
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  retryStrategy: (times) => {
    if (times > 3) {
      logger.error('Redis connection failed after 3 retries - continuing without distributed rate limiting');
      return null;
    }
    return Math.min(times * 50, 2000);
  },
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
});

redis.on('error', (err) => {
  logger.warn({ error: err.message }, 'Redis connection error');
});

redis.on('connect', () => {
  logger.info('Redis connected successfully');
});

// Rate limit configuration interface
interface RateLimitConfig {
  max: number;
  timeWindow: number; // in seconds
  keyGenerator?: (request: FastifyRequest) => string;
  skipOnError?: boolean;
  skipSuccessfulRequests?: boolean;
  errorResponseBuilder?: (request: FastifyRequest, context: any) => object;
}

// In-memory fallback for when Redis is unavailable
const localRateLimitStore = new Map<string, { count: number; resetTime: number }>();

function getClientIP(request: FastifyRequest): string {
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
function createRateLimiter(config: RateLimitConfig) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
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
        const currentCount = results?.[0]?.[1] ? parseInt(results[0][1] as string) : 0;
        const ttl = results?.[1]?.[1] ? parseInt(results[1][1] as string) : 0;
        
        let resetTime: number;
        
        if (ttl <= 0) {
          // New window
          await redis.setex(key, config.timeWindow, '1');
          resetTime = now + windowMs;
        } else {
          // Existing window
          resetTime = now + (ttl * 1000);
          
          if (currentCount >= config.max) {
            // Rate limit exceeded
            logSecurityEvent({
              type: 'RATE_LIMIT',
              userId: (request as any).user?.userId,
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
        
      } else {
        // Fallback to in-memory store
        const storeKey = key;
        const record = localRateLimitStore.get(storeKey);
        
        if (!record || record.resetTime < now) {
          // New window
          localRateLimitStore.set(storeKey, { count: 1, resetTime: now + windowMs });
        } else {
          // Existing window
          record.count++;
          
          if (record.count > config.max) {
            logSecurityEvent({
              type: 'RATE_LIMIT',
              userId: (request as any).user?.userId,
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
    } catch (error) {
      logger.error({ error }, 'Rate limiting error');
      
      if (!config.skipOnError) {
        throw error;
      }
      
      // If skipOnError is true, allow the request
      logger.warn('Rate limiting failed - allowing request');
    }
  };
}

// Global rate limiter - 100 requests per 15 minutes per IP
export const globalRateLimit = createRateLimiter({
  max: 100,
  timeWindow: 900, // 15 minutes
  skipOnError: true,
});

// Auth rate limiter - stricter for login/register
export const authRateLimit = createRateLimiter({
  max: 5,
  timeWindow: 900, // 15 minutes
  keyGenerator: (request: FastifyRequest) => {
    const body = request.body as { email?: string };
    const email = body?.email?.toLowerCase().trim() || getClientIP(request);
    return `auth:${email}`;
  },
  errorResponseBuilder: (request, context) => {
    const body = request.body as { email?: string };
    
    logSecurityEvent({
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
export const apiRateLimit = createRateLimiter({
  max: 1000,
  timeWindow: 3600, // 1 hour
  keyGenerator: (request: FastifyRequest) => {
    const user = (request as any).user;
    const userId = user?.userId || getClientIP(request);
    return `api:${userId}`;
  },
});

// AI generation rate limiter - expensive operations
export const aiGenerationLimit = createRateLimiter({
  max: 10,
  timeWindow: 3600, // 1 hour
  keyGenerator: (request: FastifyRequest) => {
    const user = (request as any).user;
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
export class SlidingWindowRateLimiter {
  private redis: Redis;
  private windowSize: number;
  private maxRequests: number;
  
  constructor(windowSizeSeconds: number, maxRequests: number) {
    this.redis = redis;
    this.windowSize = windowSizeSeconds;
    this.maxRequests = maxRequests;
  }
  
  async isAllowed(key: string): Promise<{ allowed: boolean; remaining: number; resetTime: number }> {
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
      const count = results?.[2]?.[1] as number || 0;
      
      const remaining = Math.max(0, this.maxRequests - count);
      const resetTime = now + (this.windowSize * 1000);
      
      return {
        allowed: count <= this.maxRequests,
        remaining,
        resetTime,
      };
    } catch (error) {
      logger.error({ error }, 'Sliding window rate limiting error - allowing request');
      return { allowed: true, remaining: this.maxRequests, resetTime: now + (this.windowSize * 1000) };
    }
  }
  
  async checkRateLimit(request: FastifyRequest, reply: FastifyReply, key?: string): Promise<boolean> {
    const actualKey = key || `sliding:${getClientIP(request)}`;
    const result = await this.isAllowed(actualKey);
    
    reply.header('X-RateLimit-Limit', this.maxRequests);
    reply.header('X-RateLimit-Remaining', result.remaining);
    reply.header('X-RateLimit-Reset', Math.ceil(result.resetTime / 1000));
    
    if (!result.allowed) {
      logSecurityEvent({
        type: 'RATE_LIMIT',
        userId: (request as any).user?.userId,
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

// Create specific sliding window limiters
export const strictRateLimiter = new SlidingWindowRateLimiter(60, 10); // 10 requests per minute
export const moderateRateLimiter = new SlidingWindowRateLimiter(60, 60); // 60 requests per minute

// Export Redis client for other modules
export { redis, getClientIP };
