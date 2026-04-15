"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = manufacturingRoutes;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function manufacturingRoutes(fastify) {
    // GET /api/v1/manufacturing
    fastify.get('/', async (request, reply) => {
        const { status } = request.query;
        const where = {};
        if (status)
            where.status = status;
        const batches = await prisma.wIPBatch.findMany({
            where,
            include: {
                inputs: { include: { product: true } },
                outputs: { include: { product: true } }
            },
            orderBy: { createdAt: 'desc' }
        });
        return {
            success: true,
            data: { batches }
        };
    });
    // POST /api/v1/manufacturing
    fastify.post('/', async (request, reply) => {
        const data = request.body;
        try {
            const batch = await prisma.wIPBatch.create({
                data: {
                    batchNo: data.batchNo,
                    name: data.name,
                    status: 'PENDING',
                    expectedCompletion: data.expectedEndDate ? new Date(data.expectedEndDate) : null,
                    expectedYield: data.expectedYield || 1.0,
                    notes: data.notes,
                    inputs: {
                        create: data.inputs.map((input) => ({
                            productId: input.productId,
                            plannedQuantity: input.quantity,
                            completedQuantity: 0
                        }))
                    },
                    outputs: {
                        create: data.outputs.map((output) => ({
                            productId: output.productId,
                            plannedQuantity: output.expectedQty,
                            completedQuantity: 0
                        }))
                    }
                },
                include: {
                    inputs: { include: { product: true } },
                    outputs: { include: { product: true } }
                }
            });
            return {
                success: true,
                data: { batch }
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
    // PUT /api/v1/manufacturing/:id/start
    fastify.put('/:id/start', async (request, reply) => {
        const { id } = request.params;
        try {
            const batch = await prisma.wIPBatch.update({
                where: { id },
                data: {
                    status: 'IN_PROGRESS',
                    startDate: new Date()
                },
                include: { inputs: true }
            });
            // Deduct input materials
            for (const input of batch.inputs) {
                await prisma.product.update({
                    where: { id: input.productId },
                    data: {
                        quantity: {
                            decrement: input.plannedQuantity
                        }
                    }
                });
            }
            return {
                success: true,
                data: { batch }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'START_FAILED'
            });
        }
    });
    // PUT /api/v1/manufacturing/:id/complete
    fastify.put('/:id/complete', async (request, reply) => {
        const { id } = request.params;
        const { actualYield, outputs } = request.body;
        try {
            const batch = await prisma.wIPBatch.update({
                where: { id },
                data: {
                    status: 'COMPLETED',
                    actualYield
                }
            });
            // Add output products to inventory
            for (const output of outputs) {
                await prisma.product.update({
                    where: { id: output.productId },
                    data: {
                        quantity: {
                            increment: output.completedQuantity || output.actualQty
                        }
                    }
                });
                await prisma.wIPBatchOutput.update({
                    where: { id: output.id },
                    data: { completedQuantity: output.completedQuantity || output.actualQty }
                });
            }
            return {
                success: true,
                data: { batch }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'COMPLETE_FAILED'
            });
        }
    });
    // DELETE /api/v1/manufacturing/:id/cancel
    fastify.delete('/:id/cancel', async (request, reply) => {
        const { id } = request.params;
        try {
            const batch = await prisma.wIPBatch.update({
                where: { id },
                data: { status: 'CANCELLED' },
                include: { inputs: true }
            });
            // Restore input materials if already deducted
            if (batch.status === 'IN_PROGRESS') {
                for (const input of batch.inputs) {
                    await prisma.product.update({
                        where: { id: input.productId },
                        data: {
                            quantity: {
                                increment: input.plannedQuantity
                            }
                        }
                    });
                }
            }
            return {
                success: true,
                data: { message: 'Batch cancelled' }
            };
        }
        catch (error) {
            return reply.code(400).send({
                success: false,
                error: error.message,
                code: 'CANCEL_FAILED'
            });
        }
    });
}
