"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = authRoutes;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const prisma = new client_1.PrismaClient();
async function authRoutes(fastify) {
    // POST /api/v1/auth/login
    fastify.post('/login', async (request, reply) => {
        const { email, password } = request.body;
        if (!email || !password) {
            return reply.code(400).send({
                success: false,
                error: 'Email and password are required',
                code: 'MISSING_FIELDS'
            });
        }
        const user = await prisma.user.findUnique({
            where: { email }
        });
        if (!user) {
            return reply.code(401).send({
                success: false,
                error: 'Invalid credentials',
                code: 'INVALID_CREDENTIALS'
            });
        }
        const isValidPassword = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!isValidPassword) {
            return reply.code(401).send({
                success: false,
                error: 'Invalid credentials',
                code: 'INVALID_CREDENTIALS'
            });
        }
        // Generate access token (15 minutes)
        const accessToken = fastify.jwt.sign({
            userId: user.id,
            email: user.email,
            role: user.role
        }, { expiresIn: '15m' });
        // Generate refresh token (7 days)
        const refreshToken = jsonwebtoken_1.default.sign({ userId: user.id }, process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-here', { expiresIn: '7d' });
        // Store refresh token in Redis (simplified - in production use actual Redis)
        // For now, we'll skip Redis implementation and return tokens
        return {
            success: true,
            data: {
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    role: user.role
                },
                accessToken,
                refreshToken
            }
        };
    });
    // POST /api/v1/auth/refresh
    fastify.post('/refresh', async (request, reply) => {
        const { refreshToken } = request.body;
        if (!refreshToken) {
            return reply.code(400).send({
                success: false,
                error: 'Refresh token is required',
                code: 'MISSING_TOKEN'
            });
        }
        try {
            const decoded = jsonwebtoken_1.default.verify(refreshToken, process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-here');
            const user = await prisma.user.findUnique({
                where: { id: decoded.userId }
            });
            if (!user) {
                return reply.code(401).send({
                    success: false,
                    error: 'Invalid refresh token',
                    code: 'INVALID_TOKEN'
                });
            }
            // Generate new access token
            const accessToken = fastify.jwt.sign({
                userId: user.id,
                email: user.email,
                role: user.role
            }, { expiresIn: '15m' });
            return {
                success: true,
                data: { accessToken }
            };
        }
        catch (err) {
            return reply.code(401).send({
                success: false,
                error: 'Invalid or expired refresh token',
                code: 'INVALID_TOKEN'
            });
        }
    });
    // POST /api/v1/auth/logout
    fastify.post('/logout', async (request, reply) => {
        // In production, invalidate refresh token in Redis
        return {
            success: true,
            data: { message: 'Logged out successfully' }
        };
    });
    // GET /api/v1/auth/me
    fastify.get('/me', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const user = request.user;
        const dbUser = await prisma.user.findUnique({
            where: { id: user.userId },
            select: {
                id: true,
                email: true,
                name: true,
                role: true,
                createdAt: true
            }
        });
        if (!dbUser) {
            return reply.code(404).send({
                success: false,
                error: 'User not found',
                code: 'USER_NOT_FOUND'
            });
        }
        return {
            success: true,
            data: { user: dbUser }
        };
    });
}
