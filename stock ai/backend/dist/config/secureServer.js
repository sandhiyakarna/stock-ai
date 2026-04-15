"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = exports.fastify = void 0;
exports.initializeSecurity = initializeSecurity;
exports.startServer = startServer;
require("dotenv/config");
const fastify_1 = __importDefault(require("fastify"));
const cors_1 = __importDefault(require("@fastify/cors"));
const jwt_1 = __importDefault(require("@fastify/jwt"));
const websocket_1 = __importDefault(require("@fastify/websocket"));
const helmet_1 = __importDefault(require("@fastify/helmet"));
const rate_limit_1 = __importDefault(require("@fastify/rate-limit"));
const secureLogger_1 = require("../utils/secureLogger");
const env_1 = require("./env");
// Validate environment before starting
const config = (0, env_1.validateEnvironment)();
exports.config = config;
// Create Fastify instance with secure logging
exports.fastify = (0, fastify_1.default)({
    logger: secureLogger_1.logger,
    trustProxy: config.NODE_ENV === 'production', // Trust proxy in production
    genReqId: () => {
        // Generate secure random request ID
        return `req-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    },
});
// Security headers with helmet
async function registerHelmet() {
    await exports.fastify.register(helmet_1.default, {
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
        exports.fastify.addHook('onRequest', async (request, reply) => {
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
    exports.fastify.addHook('onSend', async (request, reply, payload) => {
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
        reply.header('Permissions-Policy', 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()');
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
    await exports.fastify.register(cors_1.default, {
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
    await exports.fastify.register(jwt_1.default, {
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
    await exports.fastify.register(rate_limit_1.default, {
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
            secureLogger_1.logger.warn({
                ip: request.ip,
                url: request.url,
                method: request.method,
            }, 'Rate limit exceeded');
        },
    });
}
// Enhanced error handler
function registerErrorHandler() {
    exports.fastify.setErrorHandler((error, request, reply) => {
        const statusCode = error.statusCode || 500;
        // Log error with context
        secureLogger_1.logger.error({
            err: error,
            request: {
                id: request.id,
                method: request.method,
                url: request.url,
                ip: request.ip,
                userAgent: request.headers['user-agent'],
            },
            user: request.user?.userId,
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
    exports.fastify.setNotFoundHandler((request, reply) => {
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
}
// Request logging hook
function registerRequestLogging() {
    exports.fastify.addHook('onRequest', async (request, reply) => {
        request.startTime = Date.now();
    });
    exports.fastify.addHook('onResponse', async (request, reply) => {
        const duration = Date.now() - (request.startTime || Date.now());
        secureLogger_1.logger.info({
            requestId: request.id,
            method: request.method,
            url: request.url,
            statusCode: reply.statusCode,
            duration,
            ip: request.ip,
            userAgent: request.headers['user-agent'],
            user: request.user?.userId,
        }, 'Request completed');
    });
}
// Initialize all security plugins
async function initializeSecurity() {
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
        secureLogger_1.logger.info('Security plugins initialized successfully');
    }
    catch (error) {
        secureLogger_1.logger.fatal({ error }, 'Failed to initialize security plugins');
        throw error;
    }
}
// Server startup with error handling
async function startServer() {
    try {
        await initializeSecurity();
        await exports.fastify.register(websocket_1.default);
        const port = config.PORT;
        await exports.fastify.listen({ port, host: '0.0.0.0' });
        secureLogger_1.logger.info(`Server running on port ${port} in ${config.NODE_ENV} mode`);
        // Graceful shutdown
        const closeGracefully = async (signal) => {
            secureLogger_1.logger.info(`Received signal ${signal}, starting graceful shutdown...`);
            // Close server (stop accepting new connections)
            await exports.fastify.close();
            secureLogger_1.logger.info('Server closed, exiting...');
            process.exit(0);
        };
        process.on('SIGTERM', () => closeGracefully('SIGTERM'));
        process.on('SIGINT', () => closeGracefully('SIGINT'));
    }
    catch (err) {
        if (err.code === 'EADDRINUSE') {
            secureLogger_1.logger.fatal(`Port ${config.PORT} already in use. Exiting...`);
            process.exit(1);
        }
        else if (err.code === 'EACCES') {
            secureLogger_1.logger.fatal(`Permission denied on port ${config.PORT}. Requires elevated privileges.`);
            process.exit(1);
        }
        else {
            secureLogger_1.logger.fatal({ err }, 'Server startup failed');
            process.exit(1);
        }
    }
}
