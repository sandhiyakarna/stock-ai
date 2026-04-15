"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.config = void 0;
exports.validateEnvironment = validateEnvironment;
exports.getConfig = getConfig;
const zod_1 = require("zod");
const EnvSchema = zod_1.z.object({
    // Database
    DATABASE_URL: zod_1.z.string().min(1, 'DATABASE_URL is required'),
    // JWT Secrets (min 32 chars for security)
    JWT_SECRET: zod_1.z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: zod_1.z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    // Redis
    REDIS_URL: zod_1.z.string().url('REDIS_URL must be a valid URL').default('redis://localhost:6379'),
    // AI Engine
    AI_ENGINE_URL: zod_1.z.string().url('AI_ENGINE_URL must be a valid URL').default('http://localhost:8000'),
    // Application
    NODE_ENV: zod_1.z.enum(['development', 'production', 'test']).default('development'),
    PORT: zod_1.z.coerce.number().min(1024).max(65535).default(3001),
    LOG_LEVEL: zod_1.z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
    // Encryption (optional but recommended)
    ENCRYPTION_KEY: zod_1.z.string().length(64).optional().or(zod_1.z.literal('')),
    MASTER_ENCRYPTION_KEY: zod_1.z.string().min(32).optional().or(zod_1.z.literal('')),
    // Email (optional for development)
    SMTP_HOST: zod_1.z.string().optional().or(zod_1.z.literal('')),
    SMTP_PORT: zod_1.z.coerce.number().optional(),
    SMTP_SECURE: zod_1.z.enum(['true', 'false']).optional().or(zod_1.z.literal('')),
    SMTP_USER: zod_1.z.string().optional().or(zod_1.z.literal('')),
    SMTP_PASSWORD: zod_1.z.string().optional().or(zod_1.z.literal('')),
    SMTP_FROM: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    // Frontend URL
    FRONTEND_URL: zod_1.z.string().url().default('http://localhost:5173'),
    // CAPTCHA (optional for development)
    RECAPTCHA_SECRET_KEY: zod_1.z.string().optional().or(zod_1.z.literal('')),
    RECAPTCHA_SITE_KEY: zod_1.z.string().optional().or(zod_1.z.literal('')),
    // Monitoring (optional)
    ELASTICSEARCH_URL: zod_1.z.string().url().optional().or(zod_1.z.literal('')),
    ELASTIC_USER: zod_1.z.string().optional().or(zod_1.z.literal('')),
    ELASTIC_PASSWORD: zod_1.z.string().optional().or(zod_1.z.literal('')),
    // Vault (optional)
    VAULT_URL: zod_1.z.string().url().optional().or(zod_1.z.literal('')),
    VAULT_TOKEN: zod_1.z.string().optional().or(zod_1.z.literal('')),
    // Aria Configuration
    ARIA_AUTO_APPROVE_LIMIT: zod_1.z.coerce.number().default(50000),
});
let validatedConfig = null;
function validateEnvironment() {
    if (validatedConfig) {
        return validatedConfig;
    }
    try {
        validatedConfig = EnvSchema.parse(process.env);
        return validatedConfig;
    }
    catch (error) {
        if (error instanceof zod_1.z.ZodError) {
            const missing = error.errors.map(e => ({
                field: e.path.join('.'),
                message: e.message
            }));
            console.error('\n❌ Environment Validation Failed:');
            console.error('Missing or invalid environment variables:\n');
            missing.forEach(m => {
                console.error(`  • ${m.field}: ${m.message}`);
            });
            console.error('\nPlease check your .env file\n');
            throw new Error(`Environment validation failed: ${missing.map(m => m.field).join(', ')}`);
        }
        throw error;
    }
}
function getConfig() {
    if (!validatedConfig) {
        return validateEnvironment();
    }
    return validatedConfig;
}
// Re-export for convenience
exports.config = getConfig();
