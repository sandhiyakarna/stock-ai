import { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { verifyChain, getLedgerByDateRange } from '../blockchain/ledger';

const prisma = new PrismaClient();

export default async function auditRoutes(fastify: FastifyInstance) {
  // GET /api/v1/audit/ledger
  fastify.get('/ledger', async (request: any, reply) => {
    const { page = 1, limit = 20, startDate, endDate, eventType, productId } = request.query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (startDate && endDate) {
      where.createdAt = {
        gte: new Date(startDate),
        lte: new Date(endDate)
      };
    }
    if (eventType) where.eventType = eventType;
    if (productId) where.productId = productId;

    const [entries, total] = await Promise.all([
      prisma.ledgerEntry.findMany({
        where,
        skip,
        take: limit,
        orderBy: { blockIndex: 'desc' }
      }),
      prisma.ledgerEntry.count({ where })
    ]);

    return {
      success: true,
      data: { entries },
      meta: { page, limit, total }
    };
  });

  // GET /api/v1/audit/verify
  fastify.get('/verify', async (request, reply) => {
    try {
      const result = await verifyChain();
      return {
        success: true,
        data: result
      };
    } catch (error: any) {
      return reply.code(500).send({
        success: false,
        error: error.message,
        code: 'VERIFY_FAILED'
      });
    }
  });

  // GET /api/v1/audit/product/:id
  fastify.get('/product/:id', async (request: any, reply) => {
    const { id } = request.params;

    const entries = await prisma.ledgerEntry.findMany({
      where: {
        productId: id
      },
      orderBy: { blockIndex: 'desc' }
    });

    return {
      success: true,
      data: { entries }
    };
  });
}
