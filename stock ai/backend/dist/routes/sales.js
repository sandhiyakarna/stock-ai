"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = salesRoutes;
const client_1 = require("@prisma/client");
const auth_1 = require("../middleware/auth");
const prisma = new client_1.PrismaClient();
async function salesRoutes(fastify) {
    // GET /api/v1/sales
    fastify.get('/', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const { page = 1, limit = 20, status } = request.query;
        const skip = (page - 1) * limit;
        const where = {};
        if (status) {
            where.status = status;
        }
        const [orders, total] = await Promise.all([
            prisma.salesOrder.findMany({
                where,
                skip,
                take: limit,
                include: {
                    customer: true,
                    items: {
                        include: { product: true }
                    }
                },
                orderBy: { createdAt: 'desc' }
            }),
            prisma.salesOrder.count({ where })
        ]);
        return {
            success: true,
            data: { orders },
            meta: { page, limit, total }
        };
    });
    // POST /api/v1/sales
    fastify.post('/', {
        preHandler: [auth_1.authenticate]
    }, async (request, reply) => {
        const data = request.body;
        console.log('[Sales] Creating order with data:', JSON.stringify(data, null, 2));
        console.log('[Sales] User from token:', request.user);
        try {
            // Get first available customer if none provided
            let customerId = data.customerId;
            if (!customerId) {
                console.log('[Sales] No customerId provided, fetching first customer...');
                const firstCustomer = await prisma.customer.findFirst();
                if (!firstCustomer) {
                    console.error('[Sales] No customers found in database');
                    return reply.code(400).send({
                        success: false,
                        error: 'No customers available. Please create a customer first.',
                        code: 'NO_CUSTOMER'
                    });
                }
                customerId = firstCustomer.id;
                console.log('[Sales] Using customer:', firstCustomer.name, '(', customerId, ')');
            }
            // Get user ID from JWT token (Fastify JWT stores it in request.user)
            const user = request.user;
            let createdById = user?.userId || user?.id || data.createdById;
            console.log('[Sales] User from token:', user);
            console.log('[Sales] Created by user ID from token:', createdById);
            // Fallback: get first admin user from database if no user in token
            if (!createdById) {
                console.log('[Sales] No user in token, fetching first user from database...');
                const firstUser = await prisma.user.findFirst();
                if (firstUser) {
                    createdById = firstUser.id;
                    console.log('[Sales] Using first user from DB:', firstUser.name, '(', createdById, ')');
                }
            }
            if (!createdById) {
                console.error('[Sales] No user ID found anywhere');
                return reply.code(400).send({
                    success: false,
                    error: 'User ID not found. Please login again or seed database.',
                    code: 'NO_USER_ID'
                });
            }
            // Validate required fields
            if (!data.totalAmount || data.totalAmount <= 0) {
                return reply.code(400).send({
                    success: false,
                    error: 'Total amount is required and must be greater than 0',
                    code: 'VALIDATION_ERROR'
                });
            }
            // Build order data
            const orderData = {
                orderNo: data.orderNo || `SO-${Date.now()}`,
                customerId: customerId,
                status: 'QUOTATION',
                totalAmount: Number(data.totalAmount),
                gstAmount: Number(data.gstAmount) || 0,
                notes: data.notes || null,
                dueDate: data.dueDate ? new Date(data.dueDate) : null,
                createdById: createdById,
                items: {
                    create: data.items?.length > 0 ? data.items.map((item) => ({
                        productId: item.productId,
                        quantity: Number(item.quantity),
                        unitPrice: Number(item.unitPrice),
                        gstRate: Number(item.gstRate) || 0,
                        lineTotal: Number(item.lineTotal)
                    })) : []
                }
            };
            console.log('[Sales] Final order data:', JSON.stringify(orderData, null, 2));
            // Create order
            const order = await prisma.salesOrder.create({
                data: orderData,
                include: {
                    customer: true,
                    items: { include: { product: true } }
                }
            });
            console.log('[Sales] Order created successfully:', order.id);
            return {
                success: true,
                data: { order }
            };
        }
        catch (error) {
            console.error('[Sales] Order creation error:', error.message);
            console.error('[Sales] Error stack:', error.stack);
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'CREATE_FAILED'
            });
        }
    });
    // GET /api/v1/sales/:id
    fastify.get('/:id', async (request, reply) => {
        const { id } = request.params;
        const order = await prisma.salesOrder.findUnique({
            where: { id },
            include: {
                customer: true,
                items: { include: { product: true } },
                createdBy: true,
                ledgerEntries: {
                    orderBy: { blockIndex: 'desc' },
                    take: 10
                }
            }
        });
        if (!order) {
            return reply.code(404).send({
                success: false,
                error: 'Order not found',
                code: 'NOT_FOUND'
            });
        }
        return {
            success: true,
            data: { order }
        };
    });
    // PUT /api/v1/sales/:id/status
    fastify.put('/:id/status', async (request, reply) => {
        const { id } = request.params;
        const { status } = request.body;
        try {
            const order = await prisma.salesOrder.update({
                where: { id },
                data: { status },
                include: { items: true }
            });
            // If status is DISPATCHED, deduct inventory
            if (status === 'DISPATCHED') {
                for (const item of order.items) {
                    await prisma.product.update({
                        where: { id: item.productId },
                        data: {
                            quantity: {
                                decrement: item.quantity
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
}
