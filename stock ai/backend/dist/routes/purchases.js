"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = purchaseRoutes;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function purchaseRoutes(fastify) {
    // GET /api/v1/purchases
    fastify.get('/', async (request, reply) => {
        const { page = 1, limit = 20, status, isAriaGenerated } = request.query;
        const skip = (page - 1) * limit;
        const where = {};
        if (status)
            where.status = status;
        if (isAriaGenerated !== undefined)
            where.isAriaGenerated = isAriaGenerated === 'true';
        const [orders, total] = await Promise.all([
            prisma.purchaseOrder.findMany({
                where,
                skip,
                take: limit,
                include: {
                    supplier: true,
                    items: { include: { product: true } }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.purchaseOrder.count({ where })
        ]);
        return {
            success: true,
            data: { orders },
            meta: { page, limit, total }
        };
    });
    // POST /api/v1/purchases
    fastify.post('/', async (request, reply) => {
        const data = request.body;
        try {
            const order = await prisma.purchaseOrder.create({
                data: {
                    orderNo: data.orderNo,
                    supplierId: data.supplierId,
                    status: 'RECEIVED',
                    totalAmount: data.totalAmount || 0,
                    isAriaGenerated: data.isAriaGenerated || false,
                    ariaReasoning: data.ariaReasoning,
                    approvedById: data.approvedById,
                    expectedDate: data.expectedDate ? new Date(data.expectedDate) : null,
                    items: {
                        create: data.items.map((item) => ({
                            productId: item.productId,
                            quantity: item.quantity,
                            unitCost: item.unitCost,
                            lineTotal: item.lineTotal
                        }))
                    }
                },
                include: {
                    supplier: true,
                    items: { include: { product: true } }
                }
            });
            return {
                success: true,
                data: { order }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'CREATE_FAILED'
            });
        }
    });
    // PUT /api/v1/purchases/:id/status
    fastify.put('/:id/status', async (request, reply) => {
        const { id } = request.params;
        const { status } = request.body;
        try {
            const order = await prisma.purchaseOrder.update({
                where: { id },
                data: { status },
                include: { items: true }
            });
            // If status is COMPLETED, add inventory
            if (status === 'COMPLETED') {
                for (const item of order.items) {
                    await prisma.product.update({
                        where: { id: item.productId },
                        data: {
                            quantity: {
                                increment: item.quantity
                            }
                        }
                    });
                }
            }
            return {
                success: true,
                data: { order }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'UPDATE_FAILED'
            });
        }
    });
    // GET /api/v1/purchases/aria-queue
    fastify.get('/aria-queue', async (request, reply) => {
        const suggestions = await prisma.ariaReorderSuggestion.findMany({
            where: { status: 'PENDING' },
            orderBy: { createdAt: 'desc' }
        });
        return {
            success: true,
            data: { suggestions }
        };
    });
    // POST /api/v1/purchases/aria-queue/:id/approve
    fastify.post('/aria-queue/:id/approve', async (request, reply) => {
        const { id } = request.params;
        const { approvedById } = request.body;
        try {
            const suggestion = await prisma.ariaReorderSuggestion.update({
                where: { id },
                data: {
                    status: 'APPROVED',
                    resolvedAt: new Date()
                }
            });
            // Create purchase order from suggestion
            const order = await prisma.purchaseOrder.create({
                data: {
                    orderNo: `PO-${Date.now()}`,
                    supplierId: suggestion.supplierId,
                    status: 'RECEIVED',
                    totalAmount: 0,
                    isAriaGenerated: true,
                    ariaReasoning: suggestion.reasoning,
                    items: {
                        create: [{
                                productId: suggestion.productId,
                                quantity: suggestion.suggestedQty,
                                unitCost: 0,
                                lineTotal: 0
                            }]
                    }
                }
            });
            return {
                success: true,
                data: { suggestion, order }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'APPROVE_FAILED'
            });
        }
    });
    // POST /api/v1/purchases/aria-queue/:id/reject
    fastify.post('/aria-queue/:id/reject', async (request, reply) => {
        const { id } = request.params;
        try {
            const suggestion = await prisma.ariaReorderSuggestion.update({
                where: { id },
                data: {
                    status: 'REJECTED',
                    resolvedAt: new Date()
                }
            });
            return {
                success: true,
                data: { suggestion }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'REJECT_FAILED'
            });
        }
    });
}
