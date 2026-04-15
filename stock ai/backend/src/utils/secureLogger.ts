import pino from 'pino';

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

function sanitizeLogData(data: any): any {
  if (typeof data === 'string') {
    // Remove potential log injection characters
    return data.replace(/[\n\r\x00-\x08\x0b-\x0c\x0e-\x1f]/g, ' ').substring(0, 2000);
  }

  if (Array.isArray(data)) {
    return data.map(item => sanitizeLogData(item));
  }

  if (typeof data === 'object' && data !== null) {
    const sanitized: any = {};
    for (const [key, value] of Object.entries(data)) {
      const lowerKey = key.toLowerCase();
      if (SENSITIVE_FIELDS.some(sf => lowerKey.includes(sf.toLowerCase()))) {
        sanitized[key] = '[REDACTED]';
      } else {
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
export const logger = pino({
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
      if (!req) return req;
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
      if (!res) return res;
      return sanitizeLogData({
        statusCode: res.statusCode,
        responseTime: res.responseTime,
      });
    },
    err: pino.stdSerializers.err,
    error: pino.stdSerializers.err,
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
    logMethod(inputArgs: any[], method: (msg: string, ...args: any[]) => void) {
      // Sanitize all arguments before logging
      const sanitized = inputArgs.map(arg => {
        if (typeof arg === 'object' && arg !== null) {
          return sanitizeLogData(arg);
        }
        return arg;
      });
      return (method as any).apply(this, sanitized);
    },
  },
});

// Security event types
export type SecurityEventType = 
  | 'AUTH_FAILURE'
  | 'AUTH_SUCCESS'
  | 'RATE_LIMIT'
  | 'SUSPICIOUS_ACTIVITY'
  | 'UNAUTHORIZED_ACCESS'
  | 'FORBIDDEN_ACCESS'
  | 'VALIDATION_FAILURE'
  | 'INJECTION_ATTEMPT'
  | 'BOT_DETECTED'
  | 'BRUTE_FORCE_ATTEMPT'
  | 'SESSION_HIJACK'
  | 'DATA_EXFILTRATION'
  | 'PRIVILEGE_ESCALATION'
  | 'DATA_INTEGRITY_VIOLATION';

export interface SecurityEvent {
  type: SecurityEventType;
  userId?: string;
  email?: string;
  ip: string;
  userAgent?: string;
  path?: string;
  method?: string;
  details?: any;
  severity?: 'low' | 'medium' | 'high' | 'critical';
}

// Security event logger
export function logSecurityEvent(event: SecurityEvent): void {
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
      logger.fatal(logData, `SECURITY: ${event.type}`);
      break;
    case 'high':
      logger.error(logData, `SECURITY: ${event.type}`);
      break;
    case 'medium':
      logger.warn(logData, `SECURITY: ${event.type}`);
      break;
    default:
      logger.info(logData, `SECURITY: ${event.type}`);
  }

  // In production, send to SIEM/monitoring service
  if (isProduction && ['high', 'critical'].includes(severity)) {
    // Could integrate with external SIEM here
    logger.warn({ alert: 'SECURITY_ALERT', event: sanitized }, 'High severity security event detected');
  }
}

// Audit logger for compliance
export function auditLog(action: string, resource: string, resourceId: string | null, userId: string | null, details?: any): void {
  logger.info({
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
export function logDatabaseError(error: any, operation: string, model: string, attempt?: number): void {
  const errorData: any = {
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
    logger.fatal(errorData, `Database fatal error: ${operation}`);
  } else if (transientCodes.includes(error.code)) {
    logger.warn(errorData, `Database transient error (attempt ${attempt}): ${operation}`);
  } else {
    logger.error(errorData, `Database error: ${operation}`);
  }
}

// Export child logger factory
export function createChildLogger(bindings: Record<string, any>) {
  return logger.child(bindings);
}

// Request context logger
export function createRequestLogger(requestId: string, userId?: string) {
  return logger.child({
    requestId,
    userId: userId || 'anonymous',
  });
}
