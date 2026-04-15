"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const fastify_1 = __importDefault(require("fastify"));
const cors_1 = __importDefault(require("@fastify/cors"));
const jwt_1 = __importDefault(require("@fastify/jwt"));
const websocket_1 = __importDefault(require("@fastify/websocket"));
const helmet_1 = __importDefault(require("@fastify/helmet"));
const rate_limit_1 = __importDefault(require("@fastify/rate-limit"));
const secureLogger_1 = require("./utils/secureLogger");
const env_1 = require("./config/env");
// Validate environment before starting
const config = (0, env_1.validateEnvironment)();
// Create Fastify instance with secure logging
const fastify = (0, fastify_1.default)({
    logger: secureLogger_1.logger,
    trustProxy: config.NODE_ENV === 'production',
    genReqId: () => `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
});
// Initialize security plugins
async function initializeSecurity() {
    // Security headers with helmet
    await fastify.register(helmet_1.default, {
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
        crossOriginEmbedderPolicy: false,
        crossOriginResourcePolicy: { policy: "cross-origin" },
        dnsPrefetchControl: { allow: false },
        frameguard: { action: 'deny' },
        hidePoweredBy: true,
        hsts: config.NODE_ENV === 'production' ? {
            maxAge: 31536000,
            includeSubDomains: true,
            preload: true,
        } : false,
        noSniff: true,
        originAgentCluster: true,
        referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
        xssFilter: true,
    });
    // HTTPS redirect in production
    if (config.NODE_ENV === 'production') {
        fastify.addHook('onRequest', async (request, reply) => {
            const forwardedProto = request.headers['x-forwarded-proto'];
            if (forwardedProto && forwardedProto !== 'https') {
                reply.code(301).redirect(`https://${request.hostname}${request.url}`);
            }
        });
    }
    // Security response headers
    fastify.addHook('onSend', async (request, reply, payload) => {
        reply.header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        reply.header('Pragma', 'no-cache');
        reply.header('Expires', '0');
        reply.header('X-Content-Type-Options', 'nosniff');
        reply.header('X-Frame-Options', 'DENY');
        reply.header('X-XSS-Protection', '1; mode=block');
        reply.header('Permissions-Policy', 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
        return payload;
    });
    // CORS configuration
    const allowedOrigins = [
        config.FRONTEND_URL,
        'http://localhost:5173',
        'http://localhost:3000',
    ].filter(Boolean);
    await fastify.register(cors_1.default, {
        origin: (origin, cb) => {
            if (!origin || config.NODE_ENV === 'development') {
                cb(null, true);
                return;
            }
            if (allowedOrigins.includes(origin)) {
                cb(null, true);
                return;
            }
            cb(new Error('Not allowed by CORS'), false);
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
        exposedHeaders: ['X-Request-Id', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
        maxAge: 86400,
    });
    // JWT configuration
    await fastify.register(jwt_1.default, {
        secret: config.JWT_SECRET,
        sign: { algorithm: 'HS256', expiresIn: '15m' },
        verify: { algorithms: ['HS256'], maxAge: '15m' },
        messages: {
            badRequestErrorMessage: 'Invalid token format',
            noAuthorizationInHeaderMessage: 'No authorization header found',
            authorizationTokenExpiredMessage: 'Authorization token expired',
            authorizationTokenInvalid: 'Authorization token is invalid',
        },
    });
    // Global rate limiting
    await fastify.register(rate_limit_1.default, {
        max: 100,
        timeWindow: '15 minutes',
        skipOnError: true,
        keyGenerator: (request) => request.ip || 'unknown',
        errorResponseBuilder: (request, context) => ({
            success: false,
            error: 'Too many requests. Please try again later.',
            code: 'RATE_LIMIT_EXCEEDED',
            retryAfter: context.ttl,
        }),
    });
    // Request logging
    fastify.addHook('onRequest', async (request) => {
        request.startTime = Date.now();
    });
    fastify.addHook('onResponse', async (request, reply) => {
        const duration = Date.now() - (request.startTime || Date.now());
        secureLogger_1.logger.info({
            requestId: request.id,
            method: request.method,
            url: request.url,
            statusCode: reply.statusCode,
            duration,
            ip: request.ip,
            user: request.user?.userId,
        }, 'Request completed');
    });
    // Enhanced error handler
    fastify.setErrorHandler((error, request, reply) => {
        const statusCode = error.statusCode || 500;
        secureLogger_1.logger.error({
            err: error,
            request: {
                id: request.id,
                method: request.method,
                url: request.url,
                ip: request.ip,
            },
            user: request.user?.userId,
        }, 'Request error');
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
    // 404 handler
    fastify.setNotFoundHandler((request, reply) => {
        secureLogger_1.logger.warn({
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
    secureLogger_1.logger.info('Security plugins initialized');
}
// Health check & root route
fastify.get('/health', async () => {
    return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        version: '1.0.0',
    };
});
fastify.get('/', async () => {
    return {
        status: 'ok',
        version: '1.0.0',
        service: 'NexaStock API',
        security: 'enhanced',
    };
});
// Register routes
fastify.register(async function (fastify) {
    // Use secure routes when available, fall back to original routes
    try {
        fastify.register(require('./routes/secureAuth'), { prefix: '/api/v1/auth' });
    }
    catch {
        fastify.register(require('./routes/auth'), { prefix: '/api/v1/auth' });
    }
    try {
        fastify.register(require('./routes/secureProducts'), { prefix: '/api/v1/products' });
    }
    catch {
        fastify.register(require('./routes/products'), { prefix: '/api/v1/products' });
    }
    fastify.register(require('./routes/sales'), { prefix: '/api/v1/sales' });
    fastify.register(require('./routes/purchases'), { prefix: '/api/v1/purchases' });
    fastify.register(require('./routes/manufacturing'), { prefix: '/api/v1/manufacturing' });
    fastify.register(require('./routes/dashboard'), { prefix: '/api/v1/dashboard' });
    fastify.register(require('./routes/audit'), { prefix: '/api/v1/audit' });
    fastify.register(require('./routes/simulation'), { prefix: '/api/v1/simulation' });
    fastify.register(require('./routes/echo'), { prefix: '/api/v1/echo' });
});
// WebSocket setup
fastify.register(async function (fastify) {
    fastify.register(require('./websocket/index'));
});
// Start server
const start = async () => {
    try {
        await initializeSecurity();
        await fastify.register(websocket_1.default);
        await fastify.listen({ port: config.PORT, host: '0.0.0.0' });
        secureLogger_1.logger.info(`Server running on port ${config.PORT} in ${config.NODE_ENV} mode`);
        // Graceful shutdown
        const closeGracefully = async (signal) => {
            secureLogger_1.logger.info(`Received signal ${signal}, shutting down...`);
            await fastify.close();
            process.exit(0);
        };
        process.on('SIGTERM', () => closeGracefully('SIGTERM'));
        process.on('SIGINT', () => closeGracefully('SIGINT'));
    }
    catch (err) {
        if (err.code === 'EADDRINUSE') {
            secureLogger_1.logger.fatal(`Port ${config.PORT} already in use`);
            process.exit(1);
        }
        else if (err.code === 'EACCES') {
            secureLogger_1.logger.fatal(`Permission denied on port ${config.PORT}`);
            process.exit(1);
        }
        else {
            secureLogger_1.logger.fatal({ err }, 'Server startup failed');
            process.exit(1);
        }
    }
};
start();
exports.default = fastify;
