"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = secureProductRoutes;
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const validation_1 = require("../middleware/validation");
const ownership_1 = require("../middleware/ownership");
const rateLimit_1 = require("../middleware/rateLimit");
const secureLogger_1 = require("../utils/secureLogger");
const secureLogger_2 = require("../utils/secureLogger");
const prisma = new client_1.PrismaClient();
async function secureProductRoutes(fastify) {
    // GET /api/v1/products - List with row-level security
    fastify.get('/', {
        preHandler: [auth_1.authenticate, validation_1.sanitizeQueryParams, rateLimit_1.apiRateLimit]
    }, async (request, reply) => {
        const user = request.user;
        const { page = 1, limit = 20, search, category, sortBy = 'createdAt', sortOrder = 'desc' } = request.query;
        const skip = (page - 1) * limit;
        const take = Math.min(parseInt(limit), 100); // Max 100 per page
        try {
            // Build base query with filters
            let baseWhere = { isActive: true };
            if (search) {
                baseWhere.OR = [
                    { name: { contains: search, mode: 'insensitive' } },
                    { code: { contains: search, mode: 'insensitive' } },
                    { description: { contains: search, mode: 'insensitive' } },
                ];
            }
            if (category) {
                baseWhere.category = { equals: category, mode: 'insensitive' };
            }
            // Apply row-level security
            const where = await ownership_1.RowLevelSecurity.filterByUser(user.userId, user.role, baseWhere, ['ADMIN'] // Only admins see all products
            );
            // Get fields based on role
            const select = (0, ownership_1.getSecureFields)(user.role, 'product');
            const [products, total] = await Promise.all([
                prisma.product.findMany({
                    where,
                    skip,
                    take,
                    select,
                    orderBy: { [sortBy]: sortOrder },
                }),
                prisma.product.count({ where })
            ]);
            return reply.code(200).send({
                success: true,
                data: { products },
                meta: {
                    page: parseInt(page),
                    limit: take,
                    total,
                    totalPages: Math.ceil(total / take),
                }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Product list query failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to retrieve products',
                code: 'QUERY_FAILED'
            });
        }
    });
    // POST /api/v1/products - Create with ownership
    fastify.post('/', {
        preHandler: [
            auth_1.authenticate,
            (0, auth_1.authorize)('ADMIN', 'MANAGER'),
            (0, validation_1.validateRequest)(validation_1.ProductCreateSchema),
            rateLimit_1.apiRateLimit,
        ]
    }, async (request, reply) => {
        const user = request.user;
        const data = request.body;
        try {
            // Verify supplier ownership if provided
            if (data.supplierId) {
                const supplier = await prisma.supplier.findUnique({
                    where: { id: data.supplierId }
                });
                if (!supplier) {
                    return reply.code(400).send({
                        success: false,
                        error: 'Invalid supplier ID',
                        code: 'INVALID_SUPPLIER'
                    });
                }
                // Check if user has access to this supplier
                if (user.role !== 'ADMIN' && supplier.createdById !== user.userId) {
                    (0, secureLogger_1.logSecurityEvent)({
                        type: 'UNAUTHORIZED_ACCESS',
                        userId: user.userId,
                        ip: request.ip || 'unknown',
                        userAgent: request.headers['user-agent'],
                        path: request.url,
                        method: request.method,
                        details: {
                            attempted: 'link_unowned_supplier',
                            supplierId: data.supplierId
                        },
                        severity: 'medium',
                    });
                    return reply.code(403).send({
                        success: false,
                        error: 'You do not have access to this supplier',
                        code: 'FORBIDDEN'
                    });
                }
            }
            // Create product with ownership
            const product = await prisma.product.create({
                data: {
                    ...data,
                    createdById: user.userId,
                    isActive: true,
                },
                select: (0, ownership_1.getSecureFields)(user.role, 'product'),
            });
            secureLogger_2.logger.info({ productId: product.id, userId: user.userId }, 'Product created');
            (0, secureLogger_1.auditLog)('PRODUCT_CREATED', 'product', String(product.id), user.userId, { code: data.code });
            return reply.code(201).send({
                success: true,
                data: { product }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Product creation failed');
            if (error.code === 'P2002') {
                return reply.code(409).send({
                    success: false,
                    error: 'Product code already exists',
                    code: 'DUPLICATE_CODE'
                });
            }
            return reply.code(500).send({
                success: false,
                error: 'Failed to create product',
                code: 'CREATE_FAILED'
            });
        }
    });
    // GET /api/v1/products/:id - Get single with ownership check
    fastify.get('/:id', {
        preHandler: [auth_1.authenticate, validation_1.sanitizeQueryParams]
    }, async (request, reply) => {
        const user = request.user;
        const { id } = request.params;
        try {
            // Get product with all relations
            const product = await prisma.product.findUnique({
                where: { id, isActive: true },
                include: {
                    forecasts: {
                        orderBy: { createdAt: 'desc' },
                        take: 1,
                    },
                    supplier: {
                        select: {
                            id: true,
                            code: true,
                            name: true,
                        }
                    },
                    ledgerEntries: {
                        orderBy: { blockIndex: 'desc' },
                        take: 5,
                        select: {
                            id: true,
                            eventType: true,
                            quantityDelta: true,
                            valueDelta: true,
                            createdAt: true,
                        }
                    }
                }
            });
            if (!product) {
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            // Verify user has access to this product
            const canAccess = user.role === 'ADMIN' || product.createdById === user.userId;
            if (!canAccess) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'UNAUTHORIZED_ACCESS',
                    userId: user.userId,
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    path: request.url,
                    method: request.method,
                    details: {
                        resourceType: 'product',
                        resourceId: id,
                        owner: product.createdById
                    },
                    severity: 'medium',
                });
                // Return 404 to prevent IDOR enumeration
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            // Filter fields based on role (remove costPrice for non-admins)
            const filteredProduct = { ...product };
            if (user.role !== 'ADMIN') {
                delete filteredProduct.costPrice;
            }
            return reply.code(200).send({
                success: true,
                data: { product: filteredProduct }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, productId: id }, 'Product retrieval failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to retrieve product',
                code: 'QUERY_FAILED'
            });
        }
    });
    // PUT /api/v1/products/:id - Update with ownership verification
    fastify.put('/:id', {
        preHandler: [
            auth_1.authenticate,
            (0, auth_1.authorize)('ADMIN', 'MANAGER'),
            (0, ownership_1.checkOwnership)({ resourceType: 'product', allowRoles: ['ADMIN'] }),
            (0, validation_1.validateRequest)(validation_1.ProductUpdateSchema),
            rateLimit_1.apiRateLimit,
        ]
    }, async (request, reply) => {
        const user = request.user;
        const { id } = request.params;
        const data = request.body;
        try {
            // Prevent modification of ownership fields
            delete data.id;
            delete data.createdById;
            delete data.createdAt;
            delete data.updatedAt;
            // Verify supplier if changing
            if (data.supplierId) {
                const supplier = await prisma.supplier.findUnique({
                    where: { id: data.supplierId }
                });
                if (!supplier) {
                    return reply.code(400).send({
                        success: false,
                        error: 'Invalid supplier ID',
                        code: 'INVALID_SUPPLIER'
                    });
                }
            }
            const product = await prisma.product.update({
                where: { id },
                data,
                select: (0, ownership_1.getSecureFields)(user.role, 'product'),
            });
            secureLogger_2.logger.info({ productId: id, userId: user.userId }, 'Product updated');
            (0, secureLogger_1.auditLog)('PRODUCT_UPDATED', 'product', id, user.userId, { updatedFields: Object.keys(data) });
            return reply.code(200).send({
                success: true,
                data: { product }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, productId: id }, 'Product update failed');
            if (error.code === 'P2025') {
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            if (error.code === 'P2002') {
                return reply.code(409).send({
                    success: false,
                    error: 'Product code already exists',
                    code: 'DUPLICATE_CODE'
                });
            }
            return reply.code(500).send({
                success: false,
                error: 'Failed to update product',
                code: 'UPDATE_FAILED'
            });
        }
    });
    // DELETE /api/v1/products/:id - Soft delete with ownership
    fastify.delete('/:id', {
        preHandler: [
            auth_1.authenticate,
            (0, auth_1.authorize)('ADMIN'),
            (0, ownership_1.checkOwnership)({ resourceType: 'product', allowRoles: ['ADMIN'] }),
        ]
    }, async (request, reply) => {
        const user = request.user;
        const { id } = request.params;
        try {
            // Soft delete
            await prisma.product.update({
                where: { id },
                data: { isActive: false }
            });
            secureLogger_2.logger.info({ productId: id, userId: user.userId }, 'Product deleted (soft)');
            (0, secureLogger_1.auditLog)('PRODUCT_DELETED', 'product', id, user.userId);
            return reply.code(200).send({
                success: true,
                data: { message: 'Product deleted successfully' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, productId: id }, 'Product deletion failed');
            if (error.code === 'P2025') {
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            return reply.code(500).send({
                success: false,
                error: 'Failed to delete product',
                code: 'DELETE_FAILED'
            });
        }
    });
    // GET /api/v1/products/:id/forecast - Get forecast with ownership check
    fastify.get('/:id/forecast', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const user = request.user;
        const { id } = request.params;
        try {
            // First check if user has access to this product
            const product = await prisma.product.findUnique({
                where: { id, isActive: true },
                select: { id: true, createdById: true }
            });
            if (!product) {
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            const canAccess = user.role === 'ADMIN' || product.createdById === user.userId;
            if (!canAccess) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'UNAUTHORIZED_ACCESS',
                    userId: user.userId,
                    ip: request.ip || 'unknown',
                    details: { resourceType: 'product', resourceId: id },
                    severity: 'medium',
                });
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            const forecast = await prisma.demandForecast.findFirst({
                where: { productId: id },
                orderBy: { createdAt: 'desc' }
            });
            if (!forecast) {
                return reply.code(404).send({
                    success: false,
                    error: 'No forecast available for this product',
                    code: 'NO_FORECAST'
                });
            }
            return reply.code(200).send({
                success: true,
                data: { forecast }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, productId: id }, 'Forecast retrieval failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to retrieve forecast',
                code: 'QUERY_FAILED'
            });
        }
    });
    // POST /api/v1/products/:id/generate-forecast - Generate AI forecast
    fastify.post('/:id/generate-forecast', {
        preHandler: [
            auth_1.authenticate,
            (0, auth_1.authorize)('ADMIN', 'MANAGER'),
            (0, ownership_1.checkOwnership)({ resourceType: 'product', allowRoles: ['ADMIN'] }),
            rateLimit_1.aiGenerationLimit, // Rate limit expensive AI operations
        ]
    }, async (request, reply) => {
        const user = request.user;
        const { id } = request.params;
        try {
            const product = await prisma.product.findUnique({
                where: { id, isActive: true }
            });
            if (!product) {
                return reply.code(404).send({
                    success: false,
                    error: 'Product not found',
                    code: 'NOT_FOUND'
                });
            }
            // Check if there's enough historical data
            const snapshots = await prisma.inventorySnapshot.findMany({
                where: { productId: id },
                orderBy: { recordedAt: 'desc' },
                take: 30,
            });
            if (snapshots.length < 7) {
                return reply.code(400).send({
                    success: false,
                    error: 'Insufficient historical data. At least 7 days of data required.',
                    code: 'INSUFFICIENT_DATA'
                });
            }
            // TODO: Call AI Engine for forecast generation
            // This would integrate with the AI Engine microservice
            secureLogger_2.logger.info({ productId: id, userId: user.userId }, 'Forecast generation requested');
            (0, secureLogger_1.auditLog)('FORECAST_GENERATED', 'product', id, user.userId);
            return reply.code(202).send({
                success: true,
                data: { message: 'Forecast generation queued' }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, productId: id }, 'Forecast generation failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to generate forecast',
                code: 'FORECAST_FAILED'
            });
        }
    });
    // GET /api/v1/products/categories - Get all unique categories
    fastify.get('/categories/all', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const user = request.user;
        try {
            const categories = await prisma.product.findMany({
                where: await ownership_1.RowLevelSecurity.filterByUser(user.userId, user.role, { isActive: true }, ['ADMIN']),
                distinct: ['category'],
                select: { category: true },
                orderBy: { category: 'asc' },
            });
            const categoryNames = categories.map(c => c.category).filter(Boolean);
            return reply.code(200).send({
                success: true,
                data: { categories: categoryNames }
            });
        }
        catch (error) {
            secureLogger_2.logger.error({ error, userId: user.userId }, 'Categories query failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to retrieve categories',
                code: 'QUERY_FAILED'
            });
        }
    });
}
