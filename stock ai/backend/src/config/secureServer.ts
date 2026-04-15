import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import websocket from '@fastify/websocket';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { logger } from '../utils/secureLogger';
import { validateEnvironment } from './env';

// Validate environment before starting
const config = validateEnvironment();

// Create Fastify instance with secure logging
export const fastify = Fastify({
  logger: logger as any,
  trustProxy: config.NODE_ENV === 'production', // Trust proxy in production
  genReqId: () => {
    // Generate secure random request ID
    return `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  },
});

// Security headers with helmet
async function registerHelmet() {
  await fastify.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
        upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false, // Allow for development
    crossOriginResourcePolicy: { policy: "cross-origin" },
    dnsPrefetchControl: { allow: false },
    frameguard: { action: 'deny' },
    hidePoweredBy: true,
    hsts: config.NODE_ENV === 'production' ? {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    } : false,
    ieNoOpen: true,
    noSniff: true,
    originAgentCluster: true,
    permittedCrossDomainPolicies: { permittedPolicies: 'none' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xssFilter: true,
  });
}

// HTTPS redirect hook
async function registerHTTPSRedirect() {
  if (config.NODE_ENV === 'production') {
    fastify.addHook('onRequest', async (request, reply) => {
      const forwardedProto = request.headers['x-forwarded-proto'];
      
      if (forwardedProto && forwardedProto !== 'https') {
        const httpsUrl = `https://${request.hostname}${request.url}`;
        reply.code(301).redirect(httpsUrl);
      }
    });
  }
}

// Security response headers
async function registerSecurityHeaders() {
  fastify.addHook('onSend', async (request, reply, payload) => {
    // Prevent caching of sensitive data
    reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    reply.header('Pragma', 'no-cache');
    reply.header('Expires', '0');
    
    // Content type options
    reply.header('X-Content-Type-Options', 'nosniff');
    
    // Frame options (clickjacking protection)
    reply.header('X-Frame-Options', 'DENY');
    
    // XSS Protection
    reply.header('X-XSS-Protection', '1; mode=block');
    
    // Permissions policy
    reply.header('Permissions-Policy', 
      'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()'
    );
    
    return payload;
  });
}

// CORS configuration
async function registerCORS() {
  // Whitelist of allowed origins
  const allowedOrigins = [
    config.FRONTEND_URL,
    'http://localhost:5173',
    'http://localhost:3000',
  ].filter(Boolean);

  await fastify.register(cors, {
    origin: (origin, cb) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) {
        cb(null, true);
        return;
      }

      // In development, allow all origins
      if (config.NODE_ENV === 'development') {
        cb(null, true);
        return;
      }

      // Check if origin is in whitelist
      if (allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }

      // Reject other origins
      cb(new Error('Not allowed by CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'X-CSRF-Token',
    ],
    exposedHeaders: ['X-Request-Id', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
    maxAge: 86400, // 24 hours
  });
}

// JWT configuration
async function registerJWT() {
  await fastify.register(jwt, {
    secret: config.JWT_SECRET,
    decode: { complete: false },
    sign: {
      algorithm: 'HS256',
      expiresIn: '15m',
    },
    verify: {
      algorithms: ['HS256'],
      maxAge: '15m',
    },
    messages: {
      badRequestErrorMessage: 'Invalid token format',
      noAuthorizationInHeaderMessage: 'No authorization header found',
      authorizationTokenExpiredMessage: 'Authorization token expired',
      authorizationTokenInvalid: 'Authorization token is invalid',
      authorizationTokenUntrusted: 'Untrusted authorization token',
    },
  });
}

// Global rate limit
async function registerGlobalRateLimit() {
  await fastify.register(rateLimit, {
    max: 100,
    timeWindow: '15 minutes',
    skipOnError: true,
    keyGenerator: (request) => {
      return request.ip || 'unknown';
    },
    errorResponseBuilder: (request, context) => {
      return {
        success: false,
        error: 'Too many requests. Please try again later.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: context.ttl,
      };
    },
    onExceeded: async (request, reply) => {
      logger.warn({
        ip: request.ip,
        url: request.url,
        method: request.method,
      }, 'Rate limit exceeded');
    },
  });
}

// Enhanced error handler
function registerErrorHandler() {
  fastify.setErrorHandler((error: any, request, reply) => {
    const statusCode = error.statusCode || 500;
    
    // Log error with context
    logger.error({
      err: error,
      request: {
        id: request.id,
        method: request.method,
        url: request.url,
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      },
      user: (request as any).user?.userId,
    }, 'Request error');

    // Don't expose internal errors in production
    let errorMessage = error.message || 'Internal server error';
    let errorCode = error.code || 'INTERNAL_ERROR';
    
    if (config.NODE_ENV === 'production' && statusCode >= 500) {
      errorMessage = 'Internal server error';
      errorCode = 'INTERNAL_ERROR';
    }

    reply.code(statusCode).send({
      success: false,
      error: errorMessage,
      code: errorCode,
      requestId: request.id,
    });
  });

  // Handle 404s
  fastify.setNotFoundHandler((request, reply) => {
    logger.warn({
      method: request.method,
      url: request.url,
      ip: request.ip,
    }, 'Route not found');

    reply.code(404).send({
      success: false,
      error: 'Resource not found',
      code: 'NOT_FOUND',
    });
  });
}

// Request logging hook
function registerRequestLogging() {
  fastify.addHook('onRequest', async (request, reply) => {
    (request as any).startTime = Date.now();
  });

  fastify.addHook('onResponse', async (request, reply) => {
    const duration = Date.now() - ((request as any).startTime || Date.now());
    
    logger.info({
      requestId: request.id,
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      duration,
      ip: request.ip,
      userAgent: request.headers['user-agent'],
      user: (request as any).user?.userId,
    }, 'Request completed');
  });
}

// Initialize all security plugins
export async function initializeSecurity() {
  try {
    // Order matters for some plugins
    await registerHelmet();
    await registerHTTPSRedirect();
    await registerSecurityHeaders();
    await registerCORS();
    await registerJWT();
    await registerGlobalRateLimit();
    
    registerErrorHandler();
    registerRequestLogging();
    
    logger.info('Security plugins initialized successfully');
  } catch (error) {
    logger.fatal({ error }, 'Failed to initialize security plugins');
    throw error;
  }
}

// Server startup with error handling
export async function startServer() {
  try {
    await initializeSecurity();
    await fastify.register(websocket);
    
    const port = config.PORT;
    await fastify.listen({ port, host: '0.0.0.0' });
    
    logger.info(`Server running on port ${port} in ${config.NODE_ENV} mode`);
    
    // Graceful shutdown
    const closeGracefully = async (signal: string) => {
      logger.info(`Received signal ${signal}, starting graceful shutdown...`);
      
      // Close server (stop accepting new connections)
      await fastify.close();
      
      logger.info('Server closed, exiting...');
      process.exit(0);
    };
    
    process.on('SIGTERM', () => closeGracefully('SIGTERM'));
    process.on('SIGINT', () => closeGracefully('SIGINT'));
    
  } catch (err: any) {
    if (err.code === 'EADDRINUSE') {
      logger.fatal(`Port ${config.PORT} already in use. Exiting...`);
      process.exit(1);
    } else if (err.code === 'EACCES') {
      logger.fatal(`Permission denied on port ${config.PORT}. Requires elevated privileges.`);
      process.exit(1);
    } else {
      logger.fatal({ err }, 'Server startup failed');
      process.exit(1);
    }
  }
}

// Export for testing
export { config };
