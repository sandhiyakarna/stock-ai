import cron from 'node-cron';
import { PrismaClient } from '@prisma/client';
import { ariaService } from '../services/aria.service';
import { emitEvent } from '../websocket/index';

const prisma = new PrismaClient();

/**
 * ARIA Reorder Worker
 * Runs every 15 minutes to check for reorder needs
 * and create autonomous purchase order suggestions
 */
class AriaWorker {
  constructor() {
    this.start();
  }

  start() {
    // Run every 15 minutes
    cron.schedule('*/15 * * * *', async () => {
      console.log('[ARIA Worker] Checking for reorder needs...');
      
      try {
        const suggestions = await ariaService.checkReorderNeeds();
        
        for (const { product, reason } of suggestions) {
          // Find best supplier (simplified - in production use scoring)
          const suppliers = await prisma.supplier.findMany({
            orderBy: { overallScore: 'desc' },
            take: 1
          });
          
          if (suppliers.length > 0) {
            const supplier = suppliers[0];
            const suggestion = await ariaService.createReorderSuggestion(
              product.id,
              supplier.id,
              reason
            );

            // Check if should auto-execute
            if (await ariaService.shouldAutoExecute(suggestion)) {
              const order = await ariaService.executeAutoReorder(suggestion.id);
              console.log(`[ARIA Worker] Auto-executed PO ${order.orderNo} for ${product.name}`);
              
              emitEvent('aria.alert', {
                type: 'AUTO_EXECUTED',
                product: product.name,
                orderNo: order.orderNo
              });
            } else {
              console.log(`[ARIA Worker] Created pending suggestion for ${product.name}`);
              
              emitEvent('aria.alert', {
                type: 'PENDING_APPROVAL',
                product: product.name,
                suggestionId: suggestion.id
              });
            }
          }
        }
        
        console.log(`[ARIA Worker] Processed ${suggestions.length} reorder needs`);
      } catch (error) {
        console.error('[ARIA Worker] Error:', error);
      }
    });

    console.log('[ARIA Worker] Started - checking every 15 minutes');
  }
}

// Start worker if this file is run directly
if (require.main === module) {
  new AriaWorker();
}

export { AriaWorker };
