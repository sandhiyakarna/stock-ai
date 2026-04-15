"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ForecastWorker = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const client_1 = require("@prisma/client");
const axios_1 = __importDefault(require("axios"));
const prisma = new client_1.PrismaClient();
/**
 * Forecast Trigger Worker
 * Runs every 6 hours to trigger AI demand forecasts
 */
class ForecastWorker {
    constructor() {
        this.start();
    }
    start() {
        // Run every 6 hours
        node_cron_1.default.schedule('0 */6 * * *', async () => {
            console.log('[Forecast Worker] Triggering AI forecasts...');
            try {
                const products = await prisma.product.findMany({
                    where: { isActive: true },
                    include: {
                        snapshots: {
                            orderBy: { recordedAt: 'desc' },
                            take: 90 // Last 90 days
                        }
                    }
                });
                const aiEngineUrl = process.env.AI_ENGINE_URL || 'http://localhost:8000';
                for (const product of products) {
                    if (product.snapshots.length < 14) {
                        console.log(`[Forecast Worker] Skipping ${product.code} - insufficient data`);
                        continue;
                    }
                    try {
                        const historicalData = product.snapshots.map((s) => ({
                            date: s.recordedAt.toISOString().split('T')[0],
                            quantity: s.quantity,
                            value: Number(s.value)
                        }));
                        const response = await axios_1.default.post(`${aiEngineUrl}/forecast/run`, {
                            productId: product.id,
                            historicalData
                        });
                        const forecast = response.data;
                        // Save forecast to database
                        await prisma.demandForecast.create({
                            data: {
                                productId: product.id,
                                forecastDate: new Date(),
                                predicted30: forecast.predicted30,
                                predicted60: forecast.predicted60,
                                predicted90: forecast.predicted90,
                                confidence: forecast.confidence,
                                stockoutDate: forecast.stockoutDate ? new Date(forecast.stockoutDate) : null,
                                modelVersion: forecast.modelVersion
                            }
                        });
                        // Update product safety stock and reorder point
                        await prisma.product.update({
                            where: { id: product.id },
                            data: {
                                safetyStock: forecast.safetyStock || product.safetyStock,
                                reorderPoint: forecast.reorderPoint || product.reorderPoint
                            }
                        });
                        // Check for imminent stockout
                        if (forecast.stockoutDate) {
                            const stockoutDate = new Date(forecast.stockoutDate);
                            const daysUntilStockout = Math.floor((stockoutDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                            if (daysUntilStockout <= 14) {
                                console.log(`[Forecast Worker] ALERT: ${product.code} may stockout in ${daysUntilStockout} days`);
                                // Would emit anomaly alert here
                            }
                        }
                        console.log(`[Forecast Worker] Forecast created for ${product.code}`);
                    }
                    catch (error) {
                        console.error(`[Forecast Worker] Error forecasting ${product.code}:`, error);
                    }
                }
                console.log(`[Forecast Worker] Completed forecasts for ${products.length} products`);
            }
            catch (error) {
                console.error('[Forecast Worker] Error:', error);
            }
        });
        console.log('[Forecast Worker] Started - running every 6 hours');
    }
}
exports.ForecastWorker = ForecastWorker;
// Start worker if this file is run directly
if (require.main === module) {
    new ForecastWorker();
}
