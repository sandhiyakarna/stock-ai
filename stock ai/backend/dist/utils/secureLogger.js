"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.logger = void 0;
exports.logSecurityEvent = logSecurityEvent;
exports.auditLog = auditLog;
exports.logDatabaseError = logDatabaseError;
exports.createChildLogger = createChildLogger;
exports.createRequestLogger = createRequestLogger;
const pino_1 = __importDefault(require("pino"));
const SENSITIVE_FIELDS = [
    'password',
    'passwordHash',
    'token',
    'refreshToken',
    'accessToken',
    'secret',
    'apiKey',
    'api_key',
    'authorization',
    'cookie',
    'jwt',
    'auth',
    'credentials',
    'creditCard',
    'credit_card',
    'cvv',
    'ssn',
    'socialSecurity',
    'privateKey',
    'private_key',
    'encryptionKey',
    'encryption_key',
    'smtp_password',
    'smtpPassword',
];
function sanitizeLogData(data) {
    if (typeof data === 'string') {
        // Remove potential log injection characters
        return data.replace(/[\n\r\x00-\x08\x0b-\x0c\x0e-\x1f]/g, ' ').substring(0, 2000);
    }
    if (Array.isArray(data)) {
        return data.map(item => sanitizeLogData(item));
    }
    if (typeof data === 'object' && data !== null) {
        const sanitized = {};
        for (const [key, value] of Object.entries(data)) {
            const lowerKey = key.toLowerCase();
            if (SENSITIVE_FIELDS.some(sf => lowerKey.includes(sf.toLowerCase()))) {
                sanitized[key] = '[REDACTED]';
            }
            else {
                sanitized[key] = sanitizeLogData(value);
            }
        }
        return sanitized;
    }
    return data;
}
const isProduction = process.env.NODE_ENV === 'production';
const logLevel = process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug');
// Create base logger
exports.logger = (0, pino_1.default)({
    level: logLevel,
    redact: {
        paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-api-key"]',
            '*.password',
            '*.passwordHash',
            '*.token',
            '*.secret',
            '*.apiKey',
            'res.body.password',
            'res.body.token',
        ],
        remove: false,
        censor: '[REDACTED]',
    },
    serializers: {
        req: (req) => {
            if (!req)
                return req;
            return sanitizeLogData({
                id: req.id,
                method: req.method,
                url: req.url,
                path: req.routeOptions?.url || req.routerPath,
                ip: req.ip,
                userAgent: req.headers?.['user-agent'],
                contentType: req.headers?.['content-type'],
                contentLength: req.headers?.['content-length'],
            });
        },
        res: (res) => {
            if (!res)
                return res;
            return sanitizeLogData({
                statusCode: res.statusCode,
                responseTime: res.responseTime,
            });
        },
        err: pino_1.default.stdSerializers.err,
        error: pino_1.default.stdSerializers.err,
    },
    base: {
        env: process.env.NODE_ENV || 'development',
        pid: process.pid,
    },
    timestamp: () => `,"time":"${new Date().toISOString()}"`,
    formatters: {
        level: (label) => {
            return { level: label.toUpperCase() };
        },
    },
    hooks: {
        logMethod(inputArgs, method) {
            // Sanitize all arguments before logging
            const sanitized = inputArgs.map(arg => {
                if (typeof arg === 'object' && arg !== null) {
                    return sanitizeLogData(arg);
                }
                return arg;
            });
            return method.apply(this, sanitized);
        },
    },
});
// Security event logger
function logSecurityEvent(event) {
    const sanitized = sanitizeLogData(event);
    const severity = event.severity || 'medium';
    const logData = {
        securityEvent: sanitized,
        timestamp: new Date().toISOString(),
        severity,
    };
    // Use appropriate log level based on severity
    switch (severity) {
        case 'critical':
            exports.logger.fatal(logData, `SECURITY: ${event.type}`);
            break;
        case 'high':
            exports.logger.error(logData, `SECURITY: ${event.type}`);
            break;
        case 'medium':
            exports.logger.warn(logData, `SECURITY: ${event.type}`);
            break;
        default:
            exports.logger.info(logData, `SECURITY: ${event.type}`);
    }
    // In production, send to SIEM/monitoring service
    if (isProduction && ['high', 'critical'].includes(severity)) {
        // Could integrate with external SIEM here
        exports.logger.warn({ alert: 'SECURITY_ALERT', event: sanitized }, 'High severity security event detected');
    }
}
// Audit logger for compliance
function auditLog(action, resource, resourceId, userId, details) {
    exports.logger.info({
        audit: true,
        action,
        resource,
        resourceId,
        userId,
        details: sanitizeLogData(details),
        timestamp: new Date().toISOString(),
    }, `AUDIT: ${action} on ${resource}`);
}
// Database error logger with retry tracking
function logDatabaseError(error, operation, model, attempt) {
    const errorData = {
        error: {
            message: error.message,
            code: error.code,
            meta: error.meta,
        },
        operation,
        model,
    };
    if (attempt !== undefined) {
        errorData.attempt = attempt;
    }
    // Determine severity based on error code
    const transientCodes = ['P2024', 'P1001', 'P1002', 'P1008'];
    const fatalCodes = ['P1003', 'P1010', 'P1011'];
    if (fatalCodes.includes(error.code)) {
        exports.logger.fatal(errorData, `Database fatal error: ${operation}`);
    }
    else if (transientCodes.includes(error.code)) {
        exports.logger.warn(errorData, `Database transient error (attempt ${attempt}): ${operation}`);
    }
    else {
        exports.logger.error(errorData, `Database error: ${operation}`);
    }
}
// Export child logger factory
function createChildLogger(bindings) {
    return exports.logger.child(bindings);
}
// Request context logger
function createRequestLogger(requestId, userId) {
    return exports.logger.child({
        requestId,
        userId: userId || 'anonymous',
    });
}
