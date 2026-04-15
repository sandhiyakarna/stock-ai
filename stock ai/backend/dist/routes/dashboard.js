"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = dashboardRoutes;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
async function dashboardRoutes(fastify) {
    // GET /api/v1/dashboard/summary
    fastify.get('/summary', async (request, reply) => {
        try {
            // Get all products for calculations
            const products = await prisma.product.findMany({
                where: { isActive: true }
            });
            // Calculate total inventory value
            const totalInventoryValue = products.reduce((sum, p) => {
                return sum + Number(p.costPrice) * p.quantity;
            }, 0);
            // Get low stock products
            const lowStockProducts = products.filter((p) => p.quantity <= p.safetyStock);
            // Get pending orders
            const pendingSalesOrders = await prisma.salesOrder.count({
                where: { status: { in: ['QUOTATION', 'PACKING'] } }
            });
            const pendingPurchaseOrders = await prisma.purchaseOrder.count({
                where: { status: { in: ['RECEIVED', 'UNPAID'] } }
            });
            const activeWIPBatches = await prisma.wIPBatch.count({
                where: { status: 'IN_PROGRESS' }
            });
            const ariaAlerts = await prisma.ariaReorderSuggestion.count({
                where: { status: 'PENDING' }
            });
            // Get recent activity
            const recentActivity = await prisma.ledgerEntry.findMany({
                orderBy: { blockIndex: 'desc' },
                take: 10
            });
            // Get demand forecasts for chart (mock data for now)
            const forecasts = await prisma.demandForecast.findMany({
                orderBy: { createdAt: 'desc' },
                take: 10,
                include: { product: true }
            });
            // Generate forecast chart data (90 days)
            const today = new Date();
            const chartData = [];
            for (let i = 0; i < 90; i += 10) {
                const date = new Date(today);
                date.setDate(date.getDate() + i);
                // Use actual forecast data if available, otherwise generate mock
                const forecast = forecasts[0];
                const baseValue = forecast ? forecast.predicted30 / 30 : 100;
                const seasonalVariation = Math.sin(i / 30 * Math.PI) * baseValue * 0.2;
                chartData.push({
                    date: date.toISOString(),
                    predicted: Math.round(baseValue + seasonalVariation + (i * baseValue * 0.02)),
                    actual: i < 10 ? Math.round(baseValue + seasonalVariation * 0.8) : null
                });
            }
            // Calculate committed stock (items in PACKING + DISPATCHED orders)
            const packingOrders = await prisma.salesOrder.findMany({
                where: { status: { in: ['PACKING', 'DISPATCHED'] } },
                include: { items: true }
            });
            const committedStock = {};
            packingOrders.forEach((order) => {
                order.items.forEach((item) => {
                    committedStock[item.productId] = (committedStock[item.productId] || 0) + item.quantity;
                });
            });
            // Build FlowMap data
            const flowMapData = products.map((p) => ({
                productId: p.id,
                code: p.code,
                name: p.name,
                available: p.quantity,
                committed: committedStock[p.id] || 0,
                projected: p.quantity + (committedStock[p.id] || 0),
                safetyStock: p.safetyStock
            }));
            return {
                success: true,
                data: {
                    totalInventoryValue,
                    totalSKUs: products.length,
                    pendingSalesOrders,
                    pendingPurchaseOrders,
                    activeWIPBatches,
                    ariaAlerts,
                    lowStockProducts,
                    recentActivity,
                    flowMapData,
                    forecasts: chartData
                }
            };
        }
        catch (error) {
            return reply.code(500).send({
                success: false,
                error: error.message,
                code: 'FETCH_FAILED'
            });
        }
    });
}
