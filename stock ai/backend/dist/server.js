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
const fastify = (0, fastify_1.default)({
    logger: {
        level: process.env.LOG_LEVEL || 'info',
        transport: {
            target: 'pino-pretty',
            options: {
                translateTime: 'HH:MM:ss Z',
                ignore: 'pid,hostname'
            }
        }
    }
});
// Register plugins
fastify.register(cors_1.default, {
    origin: true,
    credentials: true
});
fastify.register(jwt_1.default, {
    secret: process.env.JWT_SECRET || 'your-256-bit-secret-here'
});
fastify.register(websocket_1.default);
// Health check & root route
fastify.get('/health', async () => {
    return { status: 'ok', timestamp: new Date().toISOString() };
});
fastify.get('/', async () => {
    return { status: 'ok', version: '1.0.0', service: 'NexaStock API' };
});
// Register routes
fastify.register(async function (fastify) {
    fastify.register(require('./routes/auth'), { prefix: '/api/v1/auth' });
    fastify.register(require('./routes/products'), { prefix: '/api/v1/products' });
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
// Global error handler
fastify.setErrorHandler((error, request, reply) => {
    fastify.log.error(error);
    reply.code(error.statusCode || 500).send({
        success: false,
        error: error.message || 'Internal server error',
        code: error.code || 'INTERNAL_ERROR'
    });
});
// Start server
const start = async () => {
    try {
        const port = parseInt(process.env.PORT || '3001');
        await fastify.listen({ port, host: '0.0.0.0' });
        fastify.log.info(`Server listening on port ${port}`);
    }
    catch (err) {
        fastify.log.error(err);
        process.exit(1);
    }
};
start();
exports.default = fastify;
