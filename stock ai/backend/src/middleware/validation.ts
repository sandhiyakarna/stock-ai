import { FastifyRequest, FastifyReply } from 'fastify';
import { z, ZodSchema, ZodError } from 'zod';
import validator from 'validator';
import { logSecurityEvent } from '../utils/secureLogger';

// XSS protection whitelist
const xssOptions = {
  whiteList: {},
  stripIgnoreTag: true,
  stripIgnoreTagBody: ['script'],
};

// Import xss - fallback if not installed
import * as xssModule from 'xss';
const xss = (xssModule as any).default || xssModule || ((str: string) => str);

// Custom sanitizers
const sanitizeString = (str: string): string => {
  if (typeof str !== 'string') return '';
  
  // Remove null bytes
  let clean = str.replace(/\0/g, '');
  
  // XSS protection
  if (typeof xss === 'function') {
    clean = xss(clean, xssOptions);
  }
  
  // Trim and limit length
  return clean.trim().substring(0, 1000);
};

const sanitizeSQL = (str: string): string => {
  if (typeof str !== 'string') return '';
  
  // Prevent SQL injection patterns
  const dangerous = /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|DECLARE|TRUNCATE)\b)|(--)|(\/\*)|(\*\/)|(\bOR\b.*=.*)/gi;
  
  if (dangerous.test(str)) {
    throw new ValidationError('Potential SQL injection detected', 'SQL_INJECTION');
  }
  
  return str;
};

const sanitizeNoSQL = (str: string): string => {
  if (typeof str !== 'string') return '';
  
  // Prevent NoSQL injection patterns
  const dangerous = /\$[a-zA-Z]+/g;
  
  if (dangerous.test(str)) {
    throw new ValidationError('Potential NoSQL injection detected', 'NOSQL_INJECTION');
  }
  
  return str;
};

// Custom error class
class ValidationError extends Error {
  code: string;
  
  constructor(message: string, code: string = 'VALIDATION_ERROR') {
    super(message);
    this.code = code;
    this.name = 'ValidationError';
  }
}

// Product creation schema with strict validation
export const ProductCreateSchema = z.object({
  code: z.string()
    .min(1, 'Product code required')
    .max(50, 'Product code too long')
    .regex(/^[A-Z0-9\-_]+$/, 'Invalid product code format - use only uppercase letters, numbers, hyphens, and underscores')
    .transform(sanitizeString),

  name: z.string()
    .min(1, 'Product name required')
    .max(200, 'Product name too long')
    .transform(sanitizeString),

  description: z.string()
    .max(1000, 'Description too long')
    .optional()
    .transform((val) => val ? sanitizeString(val) : undefined),

  category: z.string()
    .max(100, 'Category too long')
    .transform(sanitizeString)
    .default('General'),

  unit: z.enum(['pcs', 'kg', 'liter', 'meter', 'box', 'set', 'pair', 'gram', 'ml', 'unit'], {
    errorMap: () => ({ message: 'Invalid unit type. Must be one of: pcs, kg, liter, meter, box, set, pair, gram, ml, unit' })
  }),

  weight: z.number()
    .min(0, 'Weight cannot be negative')
    .max(1000000, 'Weight exceeds maximum')
    .optional(),

  quantity: z.number()
    .int('Quantity must be integer')
    .min(0, 'Quantity cannot be negative')
    .max(1000000, 'Quantity exceeds maximum')
    .default(0),

  costPrice: z.number()
    .min(0, 'Cost price cannot be negative')
    .max(1000000000, 'Cost price exceeds maximum')
    .default(0),

  sellingPrice: z.number()
    .min(0, 'Selling price cannot be negative')
    .max(1000000000, 'Selling price exceeds maximum')
    .default(0),

  safetyStock: z.number()
    .int('Safety stock must be integer')
    .min(0, 'Safety stock cannot be negative')
    .max(100000, 'Safety stock exceeds maximum')
    .default(10),

  reorderPoint: z.number()
    .int('Reorder point must be integer')
    .min(0, 'Reorder point cannot be negative')
    .max(100000, 'Reorder point exceeds maximum')
    .default(20),

  reorderQty: z.number()
    .int('Reorder quantity must be integer')
    .min(1, 'Reorder quantity must be at least 1')
    .max(100000, 'Reorder quantity exceeds maximum')
    .default(50),

  hsnCode: z.string()
    .max(50, 'HSN code too long')
    .regex(/^[0-9]*$/, 'HSN code must contain only numbers')
    .optional()
    .transform((val) => val ? sanitizeString(val) : undefined),

  gstRate: z.number()
    .min(0, 'GST rate cannot be negative')
    .max(100, 'GST rate cannot exceed 100%')
    .default(18),

  supplierId: z.string()
    .uuid('Invalid supplier ID format - must be a valid UUID')
    .optional(),
}).strict(); // Reject unknown fields

// Product update schema (allows partial updates)
export const ProductUpdateSchema = ProductCreateSchema.partial().extend({
  id: z.string().uuid('Invalid product ID').optional(),
}).strict();

// Sales order schemas
export const SalesOrderItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number()
    .int('Quantity must be integer')
    .min(1, 'Quantity must be at least 1')
    .max(1000000, 'Quantity exceeds maximum'),
  unitPrice: z.number()
    .min(0, 'Unit price cannot be negative')
    .max(1000000000, 'Unit price exceeds maximum'),
  gstRate: z.number()
    .min(0, 'GST rate cannot be negative')
    .max(100, 'GST rate cannot exceed 100%')
    .default(18),
});

export const SalesOrderCreateSchema = z.object({
  customerId: z.string().uuid('Invalid customer ID'),
  orderDate: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
    .optional(),
  dueDate: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
    .optional(),
  expectedDelivery: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
    .optional(),
  notes: z.string()
    .max(2000, 'Notes too long')
    .optional()
    .transform((val) => val ? sanitizeString(val) : undefined),
  items: z.array(SalesOrderItemSchema)
    .min(1, 'At least one item required')
    .max(100, 'Maximum 100 items per order'),
}).strict();

// Purchase order schemas
export const PurchaseOrderItemSchema = z.object({
  productId: z.string().uuid('Invalid product ID'),
  quantity: z.number()
    .int('Quantity must be integer')
    .min(1, 'Quantity must be at least 1')
    .max(1000000, 'Quantity exceeds maximum'),
  unitCost: z.number()
    .min(0, 'Unit cost cannot be negative')
    .max(1000000000, 'Unit cost exceeds maximum'),
});

export const PurchaseOrderCreateSchema = z.object({
  supplierId: z.string().uuid('Invalid supplier ID'),
  expectedDate: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format. Use YYYY-MM-DD')
    .optional(),
  items: z.array(PurchaseOrderItemSchema)
    .min(1, 'At least one item required')
    .max(100, 'Maximum 100 items per order'),
}).strict();

// Auth schemas
export const LoginSchema = z.object({
  email: z.string()
    .email('Invalid email address')
    .max(255, 'Email too long')
    .transform((val) => val.toLowerCase().trim()),
  password: z.string()
    .min(1, 'Password is required')
    .max(128, 'Password too long'),
  captchaToken: z.string().optional(),
}).strict();

export const RegisterSchema = z.object({
  email: z.string()
    .email('Invalid email address')
    .max(255, 'Email too long')
    .transform((val) => val.toLowerCase().trim()),
  password: z.string()
    .min(12, 'Password must be at least 12 characters')
    .max(128, 'Password too long'),
  name: z.string()
    .min(1, 'Name is required')
    .max(255, 'Name too long')
    .transform(sanitizeString),
}).strict();

// Generic validation middleware factory
export function validateRequest<T extends ZodSchema>(schema: T) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const validated = await schema.parseAsync(request.body);
      request.body = validated;
    } catch (error) {
      if (error instanceof ZodError) {
        const errors = error.errors.map(e => ({
          field: e.path.join('.'),
          message: e.message,
          code: e.code,
        }));

        // Log security event for validation failures
        logSecurityEvent({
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
        logSecurityEvent({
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
export async function sanitizeQueryParams(request: FastifyRequest, reply: FastifyReply) {
  const query = request.query as Record<string, any>;

  for (const key in query) {
    if (typeof query[key] === 'string') {
      try {
        // Apply multiple sanitization layers
        let sanitized = sanitizeString(query[key]);
        sanitized = sanitizeSQL(sanitized);
        sanitized = sanitizeNoSQL(sanitized);
        query[key] = sanitized;
      } catch (error) {
        if (error instanceof ValidationError) {
          logSecurityEvent({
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
export function sanitizePathParams(request: FastifyRequest, reply: FastifyReply, done: Function) {
  const params = request.params as Record<string, string>;

  for (const key in params) {
    if (typeof params[key] === 'string') {
      try {
        params[key] = sanitizeSQL(sanitizeString(params[key]));
      } catch (error) {
        if (error instanceof ValidationError) {
          logSecurityEvent({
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
export function validateUUID(value: string): boolean {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidPattern.test(value);
}

// Email validation helper
export function validateEmail(email: string): boolean {
  return validator.isEmail(email);
}

// URL validation helper
export function validateURL(url: string): boolean {
  return validator.isURL(url, { protocols: ['http', 'https'] });
}

// Export validation utilities
export const validationUtils = {
  sanitizeString,
  sanitizeSQL,
  sanitizeNoSQL,
  validateUUID,
  validateEmail,
  validateURL,
};
