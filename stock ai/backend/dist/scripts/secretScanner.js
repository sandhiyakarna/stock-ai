"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.runSecretScan = runSecretScan;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const secureLogger_1 = require("../utils/secureLogger");
const SECRET_PATTERNS = [
    {
        name: 'AWS Access Key ID',
        pattern: /AKIA[0-9A-Z]{16}/,
        severity: 'critical',
        description: 'AWS Access Key ID found',
    },
    {
        name: 'AWS Secret Key',
        pattern: /aws[_-]?(?:secret[_-]?)?(?:access[_-]?)?key[_-]?(?:id)?\s*[:=]\s*['"]?[A-Za-z0-9/+=]{40}['"]?/i,
        severity: 'critical',
        description: 'AWS Secret Access Key found',
    },
    {
        name: 'Generic API Key',
        pattern: /api[_-]?key\s*[:=]\s*['"]([a-zA-Z0-9_\-]{32,})['"]/i,
        severity: 'high',
        description: 'API key found in code',
    },
    {
        name: 'Generic Secret',
        pattern: /secret\s*[:=]\s*['"]([a-zA-Z0-9_\-]{20,})['"]/i,
        severity: 'high',
        description: 'Secret value found in code',
    },
    {
        name: 'JWT Secret',
        pattern: /jwt[_-]?secret\s*[:=]\s*['"]([^'"\n]{20,})['"]/i,
        severity: 'critical',
        description: 'JWT secret found in code',
    },
    {
        name: 'Password in Code',
        pattern: /password\s*[:=]\s*['"](?!\s*process\.env\.)([^'"\n]{8,})['"]/i,
        severity: 'critical',
        description: 'Hardcoded password found',
    },
    {
        name: 'Database URL with Credentials',
        pattern: /(?:postgres|mysql|mongodb|redis):\/\/[^:\s]+:[^@\s]+@[^\s]+/i,
        severity: 'critical',
        description: 'Database connection string with credentials',
    },
    {
        name: 'Private Key',
        pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
        severity: 'critical',
        description: 'Private key found',
    },
    {
        name: 'GitHub Token',
        pattern: /ghp_[a-zA-Z0-9]{36}/,
        severity: 'critical',
        description: 'GitHub personal access token',
    },
    {
        name: 'Slack Token',
        pattern: /xox[baprs]-[0-9]{10,13}-[0-9]{10,13}(-[a-zA-Z0-9]{24})?/,
        severity: 'high',
        description: 'Slack API token',
    },
    {
        name: 'Google API Key',
        pattern: /AIza[0-9A-Za-z_-]{35}/,
        severity: 'high',
        description: 'Google API key',
    },
    {
        name: 'Stripe API Key',
        pattern: /sk_live_[0-9a-zA-Z]{24}/,
        severity: 'critical',
        description: 'Stripe live secret key',
    },
    {
        name: 'Stripe Test Key',
        pattern: /sk_test_[0-9a-zA-Z]{24}/,
        severity: 'medium',
        description: 'Stripe test secret key',
    },
    {
        name: 'Basic Auth in URL',
        pattern: /:\/\/[^:\s]+:[^@\s]+@[^\s]+/,
        severity: 'high',
        description: 'Basic auth credentials in URL',
    },
    {
        name: 'Bearer Token',
        pattern: /bearer\s+[a-zA-Z0-9_\-\.=]{20,}/i,
        severity: 'high',
        description: 'Bearer token found',
    },
    {
        name: 'Cloudinary URL',
        pattern: /cloudinary:\/\/[^:\s]+:[^@\s]+@[^\s]+/,
        severity: 'high',
        description: 'Cloudinary credentials in URL',
    },
    {
        name: 'Firebase API Key',
        pattern: /AAAA[A-Za-z0-9_-]{7}:[A-Za-z0-9_-]{140}/,
        severity: 'high',
        description: 'Firebase API key',
    },
    {
        name: 'SendGrid API Key',
        pattern: /SG\.[a-zA-Z0-9_-]{22}\.[a-zA-Z0-9_-]{43}/,
        severity: 'critical',
        description: 'SendGrid API key',
    },
    {
        name: 'Twilio API Key',
        pattern: /SK[0-9a-fA-F]{32}/,
        severity: 'high',
        description: 'Twilio API key',
    },
    {
        name: 'Heroku API Key',
        pattern: /[hH][eE][rR][oO][kK][uU].*[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/,
        severity: 'high',
        description: 'Heroku API key',
    },
    {
        name: 'SSH Private Key',
        pattern: /BEGIN OPENSSH PRIVATE KEY/,
        severity: 'critical',
        description: 'SSH private key found',
    },
    {
        name: 'Docker Registry Auth',
        pattern: /"auth":\s*"[a-zA-Z0-9+/=]+"/,
        severity: 'high',
        description: 'Docker registry auth token',
    },
    {
        name: 'Kubernetes Secret',
        pattern: /apiVersion:\s*v1\s*\nkind:\s*Secret/,
        severity: 'medium',
        description: 'Kubernetes Secret definition',
    },
    {
        name: 'NPM Token',
        pattern: /npm_[a-zA-Z0-9]{36}/,
        severity: 'high',
        description: 'NPM authentication token',
    },
    {
        name: 'PyPI Token',
        pattern: /pypi-[Ag][a-zA-Z0-9_-]{155,}/,
        severity: 'high',
        description: 'PyPI authentication token',
    },
];
const EXCLUDED_DIRECTORIES = [
    'node_modules',
    '.git',
    'dist',
    'build',
    'coverage',
    '.next',
    '.nuxt',
    '__pycache__',
    '.pytest_cache',
    'venv',
    '.venv',
    'env',
    'logs',
];
const EXCLUDED_FILES = [
    '.env.example',
    '.env.template',
    '.env.sample',
    'secretScanner.ts',
    'secretScanner.js',
    'package-lock.json',
    'yarn.lock',
    'pnpm-lock.yaml',
];
const EXCLUDED_EXTENSIONS = [
    '.log',
    '.lock',
    '.md',
    '.svg',
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.ico',
    '.woff',
    '.woff2',
    '.ttf',
    '.eot',
];
function shouldScanFile(filePath) {
    const fileName = path_1.default.basename(filePath);
    const ext = path_1.default.extname(filePath).toLowerCase();
    // Check excluded files
    if (EXCLUDED_FILES.some(excluded => fileName === excluded || filePath.includes(excluded))) {
        return false;
    }
    // Check excluded extensions
    if (EXCLUDED_EXTENSIONS.includes(ext)) {
        return false;
    }
    // Check excluded directories
    const parts = filePath.split(path_1.default.sep);
    if (parts.some(part => EXCLUDED_DIRECTORIES.includes(part))) {
        return false;
    }
    return true;
}
function scanFile(filePath) {
    const matches = [];
    if (!shouldScanFile(filePath)) {
        return matches;
    }
    try {
        const content = fs_1.default.readFileSync(filePath, 'utf8');
        const lines = content.split('\n');
        lines.forEach((line, index) => {
            SECRET_PATTERNS.forEach(({ name, pattern, severity }) => {
                const match = line.match(pattern);
                if (match) {
                    // Check if it's in an env example file (allowed)
                    if (filePath.includes('.env') && (line.includes('example') || line.includes('placeholder'))) {
                        return;
                    }
                    // Check if it's commented out (less severe)
                    const isCommented = line.trim().startsWith('//') ||
                        line.trim().startsWith('#') ||
                        line.trim().startsWith('*') ||
                        line.trim().startsWith('/*') ||
                        line.trim().startsWith('--');
                    // Check if it's a false positive
                    if (isFalsePositive(match[0], name)) {
                        return;
                    }
                    matches.push({
                        file: filePath,
                        line: index + 1,
                        type: name,
                        value: match[0].substring(0, 50) + (match[0].length > 50 ? '...' : ''),
                        severity: isCommented ? 'low' : severity,
                    });
                }
            });
        });
    }
    catch (error) {
        // Skip files that can't be read
    }
    return matches;
}
function isFalsePositive(value, patternName) {
    // Check for common false positives
    const falsePositives = [
        'xxxxxxxx',
        '********',
        'your-',
        'example',
        'placeholder',
        'test',
        'mock',
        'fake',
        'dummy',
        'sample',
        'template',
        'changeme',
        'replace',
        'todo',
        'fixme',
    ];
    const lowerValue = value.toLowerCase();
    if (falsePositives.some(fp => lowerValue.includes(fp))) {
        return true;
    }
    // Specific false positives for certain patterns
    if (patternName === 'Password in Code' && (lowerValue.includes('process.env') ||
        lowerValue.includes('config.') ||
        lowerValue.includes('env['))) {
        return true;
    }
    if (patternName === 'Generic API Key' && (lowerValue.includes('api-key-header') ||
        lowerValue.includes('x-api-key'))) {
        return true;
    }
    return false;
}
function scanDirectory(dir, rootDir = dir) {
    let matches = [];
    try {
        const entries = fs_1.default.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path_1.default.join(dir, entry.name);
            if (entry.isDirectory()) {
                // Skip excluded directories
                if (!EXCLUDED_DIRECTORIES.includes(entry.name)) {
                    matches = matches.concat(scanDirectory(fullPath, rootDir));
                }
            }
            else if (entry.isFile()) {
                matches = matches.concat(scanFile(fullPath));
            }
        }
    }
    catch (error) {
        secureLogger_1.logger.error({ error, dir }, 'Failed to scan directory');
    }
    return matches;
}
function runSecretScan(projectRoot) {
    const root = projectRoot || process.cwd();
    secureLogger_1.logger.info('Starting secret scan...');
    const matches = scanDirectory(root);
    // Group by severity
    const bySeverity = {
        critical: matches.filter(m => m.severity === 'critical'),
        high: matches.filter(m => m.severity === 'high'),
        medium: matches.filter(m => m.severity === 'medium'),
        low: matches.filter(m => m.severity === 'low'),
    };
    // Log results
    if (matches.length > 0) {
        secureLogger_1.logger.warn({ total: matches.length }, 'Potential secrets found:');
        if (bySeverity.critical.length > 0) {
            secureLogger_1.logger.error({ count: bySeverity.critical.length }, 'CRITICAL severity secrets found:');
            bySeverity.critical.forEach(m => {
                secureLogger_1.logger.error(`  ${m.file}:${m.line} - ${m.type}`);
            });
        }
        if (bySeverity.high.length > 0) {
            secureLogger_1.logger.warn({ count: bySeverity.high.length }, 'HIGH severity secrets found:');
            bySeverity.high.forEach(m => {
                secureLogger_1.logger.warn(`  ${m.file}:${m.line} - ${m.type}`);
            });
        }
        if (bySeverity.medium.length > 0) {
            secureLogger_1.logger.info({ count: bySeverity.medium.length }, 'MEDIUM severity secrets found:');
            bySeverity.medium.forEach(m => {
                secureLogger_1.logger.info(`  ${m.file}:${m.line} - ${m.type}`);
            });
        }
        if (bySeverity.low.length > 0) {
            secureLogger_1.logger.info({ count: bySeverity.low.length }, 'LOW severity secrets found:');
            bySeverity.low.forEach(m => {
                secureLogger_1.logger.info(`  ${m.file}:${m.line} - ${m.type}`);
            });
        }
    }
    else {
        secureLogger_1.logger.info('No potential secrets found - good job!');
    }
    return {
        matches,
        hasCritical: bySeverity.critical.length > 0
    };
}
// CLI usage
if (require.main === module) {
    const { matches, hasCritical } = runSecretScan();
    // Exit with error if critical secrets found
    if (hasCritical && process.env.CI === 'true') {
        secureLogger_1.logger.fatal('Critical secrets found in CI - failing build');
        process.exit(1);
    }
    if (matches.length > 0) {
        process.exit(1);
    }
    process.exit(0);
}
