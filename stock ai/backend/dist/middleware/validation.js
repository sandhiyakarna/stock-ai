"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.validationUtils = exports.RegisterSchema = exports.LoginSchema = exports.PurchaseOrderCreateSchema = exports.PurchaseOrderItemSchema = exports.SalesOrderCreateSchema = exports.SalesOrderItemSchema = exports.ProductUpdateSchema = exports.ProductCreateSchema = void 0;
exports.validateRequest = validateRequest;
exports.sanitizeQueryParams = sanitizeQueryParams;
exports.sanitizePathParams = sanitizePathParams;
exports.validateUUID = validateUUID;
exports.validateEmail = validateEmail;
exports.validateURL = validateURL;
const zod_1 = require("zod");
const validator_1 = __importDefault(require("validator"));
const secureLogger_1 = require("../utils/secureLogger");
// XSS protection whitelist
const xssOptions = {
    whiteList: {},
    stripIgnoreTag: true,
    stripIgnoreTagBody: ['script'],
};
// Import xss - fallback if not installed
const xssModule = __importStar(require("xss"));
const xss = xssModule.default || xssModule || ((str) => str);
// Custom sanitizers
const sanitizeString = (str) => {
    if (typeof str !== 'string')
        return '';
    // Remove null bytes
    let clean = str.replace(/\0/g, '');
    // XSS protection
    if (typeof xss === 'function') {
        clean = xss(clean, xssOptions);
    }
    // Trim and limit length
    return clean.trim().substring(0, 1000);
};
const sanitizeSQL = (str) => {
    if (typeof str !== 'string')
        return '';
    // Prevent SQL injection patterns
    const dangerous = /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|DECLARE|TRUNCATE)\b)|(--)|(\/\*)|(\*\/)|(\bOR\b.*=.*)/gi;
    if (dangerous.test(str)) {
        throw new ValidationError('Potential SQL injection detected', 'SQL_INJECTION');
    }
    return str;
};
const sanitizeNoSQL = (str) => {
    if (typeof str !== 'string')
        return '';
    // Prevent NoSQL injection patterns
    const dangerous = /\$[a-zA-Z]+/g;
    if (dangerous.test(str)) {
        throw new ValidationError('Potential NoSQL injection detected', 'NOSQL_INJECTION');
    }
    return str;
};
// Custom error class
class ValidationError extends Error {
    constructor(message, code = 'VALIDATION_ERROR') {
        super(message);
        this.code = code;
        this.name = 'ValidationError';
    }
}
// Product creation schema with strict validation
exports.ProductCreateSchema = zod_1.z.object({
    code: zod_1.z.string()
        .min(1, 'Product code required')
        .max(50, 'Product code too long')
        .regex(/^[A-Z0-9\-_]+$/, 'Invalid product code format - use only uppercase letters, numbers, hyphens, and underscores')
        .transform(sanitizeString),
    name: zod_1.z.string()
        .min(1, 'Product name required')
        .max(200, 'Product name too long')
        .transform(sanitizeString),
    description: zod_1.z.string()
        .max(1000, 'Description too long')
        .optional()
        .transform((val) => val ? sanitizeString(val) : undefined),
    category: zod_1.z.string()
        .max(100, 'Category too long')
        .transform(sanitizeString)
        .default('General'),
    unit: zod_1.z.enum(['pcs', 'kg', 'liter', 'meter', 'box', 'set', 'pair', 'gram', 'ml', 'unit'], {
        errorMap: () => ({ message: 'Invalid unit type. Must be one of: pcs, kg, liter, meter, box, set, pair, gram, ml, unit' })
    }),
    weight: zod_1.z.number()
        .min(0, 'Weight cannot be negative')
        .max(1000000, 'Weight exceeds maximum')
        .optional(),
    quantity: zod_1.z.number()
        .int('Quantity must be integer')
        .min(0, 'Quantity cannot be negative')
        .max(1000000, 'Quantity exceeds maximum')
        .default(0),
    costPrice: zod_1.z.number()
        .min(0, 'Cost price cannot be negative')
        .max(1000000000, 'Cost price exceeds maximum')
        .default(0),
    sellingPrice: zod_1.z.number()
        .min(0, 'Selling price cannot be negative')
        .max(1000000000, 'Selling price exceeds maximum')
        .default(0),
    safetyStock: zod_1.z.number()
        .int('Safety stock must be integer')
        .min(0, 'Safety stock cannot be negative')
        .max(100000, 'Safety stock exceeds maximum')
        .default(10),
    reorderPoint: zod_1.z.number()
        .int('Reorder point must be integer')
        .min(0, 'Reorder point cannot be negative')
        .max(100000, 'Reorder point exceeds maximum')
        .default(20),
    reorderQty: zod_1.z.number()
        .int('Reorder quantity must be integer')
        .min(1, 'Reorder quantity must be at least 1')
        .max(100000, 'Reorder quantity exceeds maximum')
        .default(50),
    hsnCode: zod_1.z.string()
        .max(50, 'HSN code too long')
        .regex(/^[0-9]*$/, 'HSN code must contain only numbers')
        .optional()
        .transform((val) => val ? sanitizeString(val) : undefined),
    gstRate: zod_1.z.number()
        .min(0, 'GST rate cannot be negative')
        .max(100, 'GST rate cannot exceed 100%')
        .default(18),
    supplierId: zod_1.z.string()
        .uuid('Invalid supplier ID format - must be a valid UUID')
        .optional(),
}).strict(); // Reject unknown fields
// Product update schema (allows partial updates)
exports.ProductUpdateSchema = exports.ProductCreateSchema.partial().extend({
    id: zod_1.z.string().uuid('Invalid product ID').optional(),
}).strict();
// Sales order schemas
exports.SalesOrderItemSchema = zod_1.z.object({
    productId: zod_1.z.string().uuid('Invalid product ID'),
    quantity: zod_1.z.number()
        .int('Quantity must be integer')
        .min(1, 'Quantity must be at least 1')
        .max(1000000, 'Quantity exceeds maximum'),
    unitPrice: zod_1.z.number()
        .min(0, 'Unit price cannot be negative')
        .max(1000000000, 'Unit price exceeds maximum'),
    gstRate: zod_1.z.number()
        .min(0, 'GST rate cannot be negative')
        .max(100, 'GST rate cannot exceed 100%')
        .default(18),
});
exports.SalesOrderCreateSchema = zod_1.z.object({
    customerId: zod_1.z.string().uuid('Invalid customer ID'),
    orderDate: zod_1.z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
        .optional(),
    dueDate: zod_1.z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
        .optional(),
    expectedDelivery: zod_1.z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
        .optional(),
    notes: zod_1.z.string()
        .max(2000, 'Notes too long')
        .optional()
        .transform((val) => val ? sanitizeString(val) : undefined),
    items: zod_1.z.array(exports.SalesOrderItemSchema)
        .min(1, 'At least one item required')
        .max(100, 'Maximum 100 items per order'),
}).strict();
// Purchase order schemas
exports.PurchaseOrderItemSchema = zod_1.z.object({
    productId: zod_1.z.string().uuid('Invalid product ID'),
    quantity: zod_1.z.number()
        .int('Quantity must be integer')
        .min(1, 'Quantity must be at least 1')
        .max(1000000, 'Quantity exceeds maximum'),
    unitCost: zod_1.z.number()
        .min(0, 'Unit cost cannot be negative')
        .max(1000000000, 'Unit cost exceeds maximum'),
});
exports.PurchaseOrderCreateSchema = zod_1.z.object({
    supplierId: zod_1.z.string().uuid('Invalid supplier ID'),
    expectedDate: zod_1.z.string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
        .optional(),
    items: zod_1.z.array(exports.PurchaseOrderItemSchema)
        .min(1, 'At least one item required')
        .max(100, 'Maximum 100 items per order'),
}).strict();
// Auth schemas
exports.LoginSchema = zod_1.z.object({
    email: zod_1.z.string()
        .email('Invalid email address')
        .max(255, 'Email too long')
        .transform((val) => val.toLowerCase().trim()),
    password: zod_1.z.string()
        .min(1, 'Password is required')
        .max(128, 'Password too long'),
    captchaToken: zod_1.z.string().optional(),
}).strict();
exports.RegisterSchema = zod_1.z.object({
    email: zod_1.z.string()
        .email('Invalid email address')
        .max(255, 'Email too long')
        .transform((val) => val.toLowerCase().trim()),
    password: zod_1.z.string()
        .min(12, 'Password must be at least 12 characters')
        .max(128, 'Password too long'),
    name: zod_1.z.string()
        .min(1, 'Name is required')
        .max(255, 'Name too long')
        .transform(sanitizeString),
}).strict();
// Generic validation middleware factory
function validateRequest(schema) {
    return async (request, reply) => {
        try {
            const validated = await schema.parseAsync(request.body);
            request.body = validated;
        }
        catch (error) {
            if (error instanceof zod_1.ZodError) {
                const errors = error.errors.map(e => ({
                    field: e.path.join('.'),
                    message: e.message,
                    code: e.code,
                }));
                // Log security event for validation failures
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'VALIDATION_FAILURE',
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    path: request.url,
                    method: request.method,
                    details: { validationErrors: errors, body: request.body },
                    severity: 'low',
                });
                return reply.code(400).send({
                    success: false,
                    error: 'Validation failed',
                    code: 'VALIDATION_ERROR',
                    details: errors,
                });
            }
            if (error instanceof ValidationError) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'SUSPICIOUS_ACTIVITY',
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    path: request.url,
                    method: request.method,
                    details: { message: error.message, code: error.code },
                    severity: 'high',
                });
                return reply.code(400).send({
                    success: false,
                    error: 'Invalid input detected',
                    code: error.code,
                });
            }
            throw error;
        }
    };
}
// Query parameter sanitization middleware
async function sanitizeQueryParams(request, reply) {
    const query = request.query;
    for (const key in query) {
        if (typeof query[key] === 'string') {
            try {
                // Apply multiple sanitization layers
                let sanitized = sanitizeString(query[key]);
                sanitized = sanitizeSQL(sanitized);
                sanitized = sanitizeNoSQL(sanitized);
                query[key] = sanitized;
            }
            catch (error) {
                if (error instanceof ValidationError) {
                    (0, secureLogger_1.logSecurityEvent)({
                        type: 'SUSPICIOUS_ACTIVITY',
                        ip: request.ip || 'unknown',
                        userAgent: request.headers['user-agent'],
                        path: request.url,
                        method: request.method,
                        details: {
                            suspectedInjection: query[key],
                            field: key,
                            code: error.code,
                        },
                        severity: 'high',
                    });
                    return reply.code(400).send({
                        success: false,
                        error: 'Invalid query parameter detected',
                        code: error.code,
                    });
                }
                throw error;
            }
        }
    }
}
// Path parameter sanitization
function sanitizePathParams(request, reply, done) {
    const params = request.params;
    for (const key in params) {
        if (typeof params[key] === 'string') {
            try {
                params[key] = sanitizeSQL(sanitizeString(params[key]));
            }
            catch (error) {
                if (error instanceof ValidationError) {
                    (0, secureLogger_1.logSecurityEvent)({
                        type: 'SUSPICIOUS_ACTIVITY',
                        ip: request.ip || 'unknown',
                        userAgent: request.headers['user-agent'],
                        path: request.url,
                        method: request.method,
                        details: {
                            suspectedInjection: params[key],
                            field: key,
                        },
                        severity: 'high',
                    });
                    return reply.code(400).send({
                        success: false,
                        error: 'Invalid path parameter detected',
                        code: error.code,
                    });
                }
                throw error;
            }
        }
    }
    done();
}
// UUID validation helper
function validateUUID(value) {
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidPattern.test(value);
}
// Email validation helper
function validateEmail(email) {
    return validator_1.default.isEmail(email);
}
// URL validation helper
function validateURL(url) {
    return validator_1.default.isURL(url, { protocols: ['http', 'https'] });
}
// Export validation utilities
exports.validationUtils = {
    sanitizeString,
    sanitizeSQL,
    sanitizeNoSQL,
    validateUUID,
    validateEmail,
    validateURL,
};
