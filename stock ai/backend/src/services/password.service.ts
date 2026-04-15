import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { logger } from '../utils/secureLogger';

const SALT_ROUNDS = 12;

// Password complexity requirements
interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
  strength: 'weak' | 'fair' | 'good' | 'strong';
  score: number;
}

class PasswordService {
  private readonly MIN_LENGTH = 12;
  private readonly MAX_LENGTH = 128;
  private readonly REQUIRE_UPPERCASE = true;
  private readonly REQUIRE_LOWERCASE = true;
  private readonly REQUIRE_NUMBERS = true;
  private readonly REQUIRE_SPECIAL = true;
  
  // Common passwords to check against
  private commonPasswords: Set<string>;
  
  constructor() {
    // Load common passwords
    this.commonPasswords = new Set([
      'password', 'password123', '12345678', '123456789', 'qwerty', 
      'qwerty123', 'admin', 'admin123', 'letmein', 'welcome',
      'welcome123', 'monkey', 'dragon', 'master', 'shadow',
      'sunshine', 'princess', 'football', 'baseball', 'iloveyou',
      'trustno1', 'abc123', 'password1', '123456', '1234567890',
      'adminadmin', 'user', 'login', 'password!', 'p@ssw0rd',
      'p@ssword', 'passw0rd', '123qwe', 'qwe123', 'qwertyuiop',
      'lovely', 'whatever', 'starwars', 'starwars123', 'harrypotter',
      'batman', 'superman', 'spiderman', 'matrix', 'microsoft',
      'computer', 'internet', 'website', 'google', 'facebook',
    ]);
  }
  
  /**
   * Validates password strength according to security policy
   */
  validatePasswordStrength(password: string): PasswordValidationResult {
    const errors: string[] = [];
    let score = 0;
    
    // Check minimum length
    if (password.length < this.MIN_LENGTH) {
      errors.push(`Password must be at least ${this.MIN_LENGTH} characters`);
    } else {
      score += Math.min(2, Math.floor(password.length / 6));
    }
    
    // Check maximum length
    if (password.length > this.MAX_LENGTH) {
      errors.push(`Password cannot exceed ${this.MAX_LENGTH} characters`);
    }
    
    // Check uppercase
    if (this.REQUIRE_UPPERCASE && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    } else if (this.REQUIRE_UPPERCASE) {
      score += 1;
    }
    
    // Check lowercase
    if (this.REQUIRE_LOWERCASE && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    } else if (this.REQUIRE_LOWERCASE) {
      score += 1;
    }
    
    // Check numbers
    if (this.REQUIRE_NUMBERS && !/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    } else if (this.REQUIRE_NUMBERS) {
      score += 1;
    }
    
    // Check special characters
    if (this.REQUIRE_SPECIAL && !/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
      errors.push('Password must contain at least one special character');
    } else if (this.REQUIRE_SPECIAL) {
      score += 1;
    }
    
    // Check against common passwords
    const lowerPassword = password.toLowerCase();
    if (this.commonPasswords.has(lowerPassword)) {
      errors.push('Password is too common and easily guessable');
    }
    
    // Check for common patterns
    if (/^[a-zA-Z]+$/.test(password)) {
      errors.push('Password cannot be only letters');
    }
    if (/^\d+$/.test(password)) {
      errors.push('Password cannot be only numbers');
    }
    if (/(.+)\1{2,}/.test(password)) {
      errors.push('Password contains repeated characters');
    }
    if (/^[a-zA-Z]+\d+$/.test(password)) {
      errors.push('Password pattern is too simple');
    }
    
    // Determine strength level
    let strength: 'weak' | 'fair' | 'good' | 'strong' = 'weak';
    if (errors.length === 0) {
      if (score >= 6) strength = 'strong';
      else if (score >= 4) strength = 'good';
      else if (score >= 2) strength = 'fair';
    }
    
    return {
      valid: errors.length === 0,
      errors,
      strength,
      score,
    };
  }
  
  /**
   * Hash password using bcrypt with secure salt rounds
   */
  async hashPassword(password: string): Promise<string> {
    try {
      // Validate password strength before hashing
      const validation = this.validatePasswordStrength(password);
      if (!validation.valid) {
        throw new Error(`Weak password: ${validation.errors.join(', ')}`);
      }
      
      // Generate salt and hash
      const salt = await bcrypt.genSalt(SALT_ROUNDS);
      const hash = await bcrypt.hash(password, salt);
      
      return hash;
    } catch (error) {
      logger.error({ error }, 'Password hashing failed');
      throw new Error('Failed to hash password');
    }
  }
  
  /**
   * Verify password against hash with timing attack prevention
   */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    try {
      if (!password || !hash) {
        return false;
      }
      
      // Use bcrypt's secure comparison
      const isValid = await bcrypt.compare(password, hash);
      
      // Add small random delay to mask timing (between 50-150ms)
      // This helps prevent timing attacks while not significantly impacting UX
      const minDelay = 50;
      const maxDelay = 150;
      const randomDelay = Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;
      
      // Only add delay in production to not slow down development
      if (process.env.NODE_ENV === 'production') {
        await new Promise(resolve => setTimeout(resolve, randomDelay));
      }
      
      return isValid;
    } catch (error) {
      logger.error({ error }, 'Password verification failed');
      return false;
    }
  }
  
  /**
   * Check if password needs rehashing (algorithm/cost factor upgrade)
   */
  async needsRehash(hash: string): Promise<boolean> {
    try {
      if (!hash) return true;
      
      const rounds = bcrypt.getRounds(hash);
      return rounds < SALT_ROUNDS;
    } catch {
      return true;
    }
  }
  
  /**
   * Generate cryptographically secure token
   */
  generateSecureToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }
  
  /**
   * Generate secure random string with custom charset
   */
  generateRandomString(length: number = 32, charset?: string): string {
    const defaultCharset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const useCharset = charset || defaultCharset;
    
    const bytes = crypto.randomBytes(length);
    let result = '';
    
    for (let i = 0; i < length; i++) {
      result += useCharset[bytes[i] % useCharset.length];
    }
    
    return result;
  }
  
  /**
   * Generate password reset token with expiration
   */
  generatePasswordResetToken(): { token: string; expiresAt: Date } {
    const token = this.generateSecureToken(32);
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 1); // 1 hour expiration
    
    return { token, expiresAt };
  }
  
  /**
   * Generate email verification token
   */
  generateEmailVerificationToken(): { token: string; expiresAt: Date } {
    const token = this.generateSecureToken(32);
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24 hour expiration
    
    return { token, expiresAt };
  }
  
  /**
   * Hash token for storage (not for passwords, for tokens like reset tokens)
   */
  async hashToken(token: string): Promise<string> {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
  
  /**
   * Generate API key with prefix
   */
  generateApiKey(): { key: string; prefix: string; hashedKey: string } {
    const prefix = 'nx_';
    const randomPart = this.generateRandomString(32);
    const key = `${prefix}${randomPart}`;
    const hashedKey = crypto.createHash('sha256').update(key).digest('hex');
    
    return { key, prefix, hashedKey };
  }
  
  /**
   * Constant time comparison to prevent timing attacks
   */
  secureCompare(a: string, b: string): boolean {
    if (a.length !== b.length) {
      // Perform comparison anyway to prevent timing attack
      crypto.timingSafeEqual(Buffer.from(a), Buffer.from(a));
      return false;
    }
    
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  }
  
  /**
   * Calculate password entropy (bits of randomness)
   */
  calculateEntropy(password: string): number {
    let poolSize = 0;
    
    if (/[a-z]/.test(password)) poolSize += 26;
    if (/[A-Z]/.test(password)) poolSize += 26;
    if (/\d/.test(password)) poolSize += 10;
    if (/[^a-zA-Z0-9]/.test(password)) poolSize += 32;
    
    return password.length * Math.log2(poolSize);
  }
  
  /**
   * Check if password meets minimum entropy
   */
  hasMinimumEntropy(password: string, minBits: number = 50): boolean {
    return this.calculateEntropy(password) >= minBits;
  }
}

// Export singleton instance
export const passwordService = new PasswordService();

// Export for testing
export { PasswordService };
