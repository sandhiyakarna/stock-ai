"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = productRoutes;
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const prisma = new client_1.PrismaClient();
async function productRoutes(fastify) {
    // GET /api/v1/products
    fastify.get('/', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const { page = 1, limit = 20, search, category } = request.query;
        const skip = (page - 1) * limit;
        const where = { isActive: true };
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { code: { contains: search } }
            ];
        }
        if (category) {
            where.category = category;
        }
        const [products, total] = await Promise.all([
            prisma.product.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' }
            }),
            prisma.product.count({ where })
        ]);
        return {
            success: true,
            data: { products },
            meta: { page, limit, total }
        };
    });
    // POST /api/v1/products
    fastify.post('/', {
        preHandler: [auth_1.authenticate, (0, auth_1.authorize)('ADMIN', 'MANAGER')]
    }, async (request, reply) => {
        const data = request.body;
        try {
            // Validate required fields
            if (!data.code || !data.name || !data.unit) {
                return reply.code(400).send({
                    success: false,
                    error: 'Missing required fields: code, name, unit',
                    code: 'VALIDATION_ERROR'
                });
            }
            // Remove supplierId if not provided or invalid to avoid FK constraint errors
            const createData = {
                code: data.code,
                name: data.name,
                category: data.category || 'General',
                unit: data.unit,
                quantity: data.quantity || 0,
                costPrice: data.costPrice || 0,
                sellingPrice: data.sellingPrice || 0,
                safetyStock: data.safetyStock || 10,
                reorderPoint: data.reorderPoint || 20,
                reorderQty: data.reorderQty || 50,
                isActive: true
            };
            // Only add supplierId if it's a valid string
            if (data.supplierId && typeof data.supplierId === 'string' && data.supplierId.length > 0) {
                // Verify supplier exists
                const supplier = await prisma.supplier.findUnique({
                    where: { id: data.supplierId }
                });
                if (supplier) {
                    createData.supplierId = data.supplierId;
                }
            }
            const product = await prisma.product.create({
                data: createData
            });
            // Emit PROOF event (would go to queue in production)
            // await emitProofEvent({ eventType: 'PRODUCT_CREATED', ... });
            return {
                success: true,
                data: { product }
            };
        }
        catch (error) {
            console.error('Product creation error:', error);
            return reply.code(400).send({
                success: false,
                error: error.message || 'Failed to create product',
                code: 'CREATE_FAILED'
            });
        }
    });
    // GET /api/v1/products/:id
    fastify.get('/:id', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const { id } = request.params;
        const product = await prisma.product.findUnique({
            where: { id },
            include: {
                forecasts: {
                    orderBy: { createdAt: 'desc' },
                    take: 1
                },
                ledgerEntries: {
                    orderBy: { blockIndex: 'desc' },
                    take: 10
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
        return {
            success: true,
            data: { product }
        };
    });
    // PUT /api/v1/products/:id
    fastify.put('/:id', {
        preHandler: [auth_1.authenticate, (0, auth_1.authorize)('ADMIN', 'MANAGER')]
    }, async (request, reply) => {
        const { id } = request.params;
        const data = request.body;
        try {
            const product = await prisma.product.update({
                where: { id },
                data
            });
            return {
                success: true,
                data: { product }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message || 'Failed to update product',
                code: 'UPDATE_FAILED'
            });
        }
    });
    // DELETE /api/v1/products/:id
    fastify.delete('/:id', {
        preHandler: [auth_1.authenticate, (0, auth_1.authorize)('ADMIN')]
    }, async (request, reply) => {
        const { id } = request.params;
        try {
            await prisma.product.update({
                where: { id },
                data: { isActive: false }
            });
            return {
                success: true,
                data: { message: 'Product deleted successfully' }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message || 'Failed to delete product',
                code: 'DELETE_FAILED'
            });
        }
    });
    // GET /api/v1/products/:id/forecast
    fastify.get('/:id/forecast', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const { id } = request.params;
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
        return {
            success: true,
            data: { forecast }
        };
    });
}
