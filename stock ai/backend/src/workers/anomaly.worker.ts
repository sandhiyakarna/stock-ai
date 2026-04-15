import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import axios from 'axios';

const prisma = new PrismaClient();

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
    cron.schedule('0 2 * * *', async () => {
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
          .filter((p: any) => p.snapshots.length >= 14)
          .map((product: any) => ({
            productId: product.id,
            productCode: product.code,
            productName: product.name,
            dailyUsage: product.snapshots.map((s: any) => {
              const prevSnapshot = product.snapshots.find(
                (snap: any, idx: number) => idx < product.snapshots.length - 1 && snap.recordedAt < s.recordedAt
              );
              const prevQty = prevSnapshot ? prevSnapshot.quantity : s.quantity;
              return Math.abs(s.quantity - prevQty);
            })
          }));

        if (inventoryData.length === 0) {
          console.log('[Anomaly Worker] No products with sufficient data');
          return;
        }

        // Send to AI engine
        const response = await axios.post(`${aiEngineUrl}/anomaly/detect`, {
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
      } catch (error) {
        console.error('[Anomaly Worker] Error:', error);
      }
    });

    console.log('[Anomaly Worker] Started - running daily at 2 AM');
  }
}

// Start worker if this file is run directly
if (require.main === module) {
  new AnomalyWorker();
}

export { AnomalyWorker };
