"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AnomalyWorker = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const client_1 = require("@prisma/client");
const axios_1 = __importDefault(require("axios"));
const prisma = new client_1.PrismaClient();
/**
 * Anomaly Detection Worker
 * Runs daily at 2 AM to detect inventory anomalies
 */
class AnomalyWorker {
    constructor() {
        this.start();
    }
    start() {
        // Run daily at 2 AM
        node_cron_1.default.schedule('0 2 * * *', async () => {
            console.log('[Anomaly Worker] Running anomaly detection...');
            try {
                const products = await prisma.product.findMany({
                    where: { isActive: true },
                    include: {
                        snapshots: {
                            orderBy: { recordedAt: 'desc' },
                            take: 30 // Last 30 days
                        }
                    }
                });
                const aiEngineUrl = process.env.AI_ENGINE_URL || 'http://localhost:8000';
                // Prepare data for AI engine
                const inventoryData = products
                    .filter((p) => p.snapshots.length >= 14)
                    .map((product) => ({
                    productId: product.id,
                    productCode: product.code,
                    productName: product.name,
                    dailyUsage: product.snapshots.map((s) => {
                        const prevSnapshot = product.snapshots.find((snap, idx) => idx < product.snapshots.length - 1 && snap.recordedAt < s.recordedAt);
                        const prevQty = prevSnapshot ? prevSnapshot.quantity : s.quantity;
                        return Math.abs(s.quantity - prevQty);
                    })
                }));
                if (inventoryData.length === 0) {
                    console.log('[Anomaly Worker] No products with sufficient data');
                    return;
                }
                // Send to AI engine
                const response = await axios_1.default.post(`${aiEngineUrl}/anomaly/detect`, {
                    inventoryData
                });
                const anomalies = response.data.anomalies || [];
                // Process anomalies
                for (const anomaly of anomalies) {
                    console.log(`[Anomaly Worker] Anomaly detected: ${anomaly.productCode} - ${anomaly.type}`);
                    // Create ledger entry for anomaly
                    await prisma.ledgerEntry.create({
                        data: {
                            blockIndex: 0, // Will be set by proper ledger write
                            eventType: 'ANOMALY_DETECTED',
                            entityType: 'Product',
                            entityId: anomaly.productId,
                            description: `${anomaly.type}: ${anomaly.description}`,
                            dataHash: 'pending',
                            previousHash: 'pending',
                            merkleRoot: 'pending'
                        }
                    });
                    // Would emit WebSocket event here
                }
                console.log(`[Anomaly Worker] Detected ${anomalies.length} anomalies`);
            }
            catch (error) {
                console.error('[Anomaly Worker] Error:', error);
            }
        });
        console.log('[Anomaly Worker] Started - running daily at 2 AM');
    }
}
exports.AnomalyWorker = AnomalyWorker;
// Start worker if this file is run directly
if (require.main === module) {
    new AnomalyWorker();
}
