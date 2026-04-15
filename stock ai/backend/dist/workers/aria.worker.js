"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AriaWorker = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const client_1 = require("@prisma/client");
const aria_service_1 = require("../services/aria.service");
const index_1 = require("../websocket/index");
const prisma = new client_1.PrismaClient();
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
        node_cron_1.default.schedule('*/15 * * * *', async () => {
            console.log('[ARIA Worker] Checking for reorder needs...');
            try {
                const suggestions = await aria_service_1.ariaService.checkReorderNeeds();
                for (const { product, reason } of suggestions) {
                    // Find best supplier (simplified - in production use scoring)
                    const suppliers = await prisma.supplier.findMany({
                        orderBy: { overallScore: 'desc' },
                        take: 1
                    });
                    if (suppliers.length > 0) {
                        const supplier = suppliers[0];
                        const suggestion = await aria_service_1.ariaService.createReorderSuggestion(product.id, supplier.id, reason);
                        // Check if should auto-execute
                        if (await aria_service_1.ariaService.shouldAutoExecute(suggestion)) {
                            const order = await aria_service_1.ariaService.executeAutoReorder(suggestion.id);
                            console.log(`[ARIA Worker] Auto-executed PO ${order.orderNo} for ${product.name}`);
                            (0, index_1.emitEvent)('aria.alert', {
                                type: 'AUTO_EXECUTED',
                                product: product.name,
                                orderNo: order.orderNo
                            });
                        }
                        else {
                            console.log(`[ARIA Worker] Created pending suggestion for ${product.name}`);
                            (0, index_1.emitEvent)('aria.alert', {
                                type: 'PENDING_APPROVAL',
                                product: product.name,
                                suggestionId: suggestion.id
                            });
                        }
                    }
                }
                console.log(`[ARIA Worker] Processed ${suggestions.length} reorder needs`);
            }
            catch (error) {
                console.error('[ARIA Worker] Error:', error);
            }
        });
        console.log('[ARIA Worker] Started - checking every 15 minutes');
    }
}
exports.AriaWorker = AriaWorker;
// Start worker if this file is run directly
if (require.main === module) {
    new AriaWorker();
}
