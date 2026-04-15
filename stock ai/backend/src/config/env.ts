import { z } from 'zod';

const EnvSchema = z.object({
  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  
  // JWT Secrets (min 32 chars for security)
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  
  // Redis
  REDIS_URL: z.string().url('REDIS_URL must be a valid URL').default('redis://localhost:6379'),
  
  // AI Engine
  AI_ENGINE_URL: z.string().url('AI_ENGINE_URL must be a valid URL').default('http://localhost:8000'),
  
  // Application
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().min(1024).max(65535).default(3001),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  
  // Encryption (optional but recommended)
  ENCRYPTION_KEY: z.string().length(64).optional().or(z.literal('')),
  MASTER_ENCRYPTION_KEY: z.string().min(32).optional().or(z.literal('')),
  
  // Email (optional for development)
  SMTP_HOST: z.string().optional().or(z.literal('')),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_SECURE: z.enum(['true', 'false']).optional().or(z.literal('')),
  SMTP_USER: z.string().optional().or(z.literal('')),
  SMTP_PASSWORD: z.string().optional().or(z.literal('')),
  SMTP_FROM: z.string().email().optional().or(z.literal('')),
  
  // Frontend URL
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  
  // CAPTCHA (optional for development)
  RECAPTCHA_SECRET_KEY: z.string().optional().or(z.literal('')),
  RECAPTCHA_SITE_KEY: z.string().optional().or(z.literal('')),
  
  // Monitoring (optional)
  ELASTICSEARCH_URL: z.string().url().optional().or(z.literal('')),
  ELASTIC_USER: z.string().optional().or(z.literal('')),
  ELASTIC_PASSWORD: z.string().optional().or(z.literal('')),
  
  // Vault (optional)
  VAULT_URL: z.string().url().optional().or(z.literal('')),
  VAULT_TOKEN: z.string().optional().or(z.literal('')),
  
  // Aria Configuration
  ARIA_AUTO_APPROVE_LIMIT: z.coerce.number().default(50000),
});

export type EnvConfig = z.infer<typeof EnvSchema>;

let validatedConfig: EnvConfig | null = null;

export function validateEnvironment(): EnvConfig {
  if (validatedConfig) {
    return validatedConfig;
  }

  try {
    validatedConfig = EnvSchema.parse(process.env);
    return validatedConfig;
  } catch (error) {
    if (error instanceof z.ZodError) {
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

export function getConfig(): EnvConfig {
  if (!validatedConfig) {
    return validateEnvironment();
  }
  return validatedConfig;
}

// Re-export for convenience
export const config = getConfig();
