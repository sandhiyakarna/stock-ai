"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ariaService = exports.AriaService = void 0;
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
/**
 * ARIA - Autonomous Reorder Intelligence Agent
 * Analyzes inventory and creates autonomous purchase order suggestions
 */
class AriaService {
    /**
     * Check all products for reorder conditions
     * Returns list of products that need reordering
     */
    async checkReorderNeeds() {
        const products = await prisma.product.findMany({
            where: { isActive: true },
            include: {
                forecasts: {
                    orderBy: { createdAt: 'desc' },
                    take: 1
                }
            }
        });
        const reorderSuggestions = [];
        for (const product of products) {
            // Check if quantity is at or below reorder point
            if (product.quantity <= product.reorderPoint) {
                // Check if there's already a pending PO for this product
                const pendingPO = await prisma.purchaseOrder.findFirst({
                    where: {
                        status: { in: ['RECEIVED', 'UNPAID'] },
                        items: {
                            some: { productId: product.id }
                        }
                    }
                });
                if (!pendingPO) {
                    reorderSuggestions.push({
                        product,
                        reason: `Quantity (${product.quantity}) below reorder point (${product.reorderPoint})`
                    });
                }
            }
        }
        return reorderSuggestions;
    }
    /**
     * Create a reorder suggestion for a product
     */
    async createReorderSuggestion(productId, supplierId, reasoning) {
        const product = await prisma.product.findUnique({
            where: { id: productId }
        });
        if (!product) {
            throw new Error('Product not found');
        }
        const suggestedQty = product.reorderQty || Math.max(product.safetyStock * 2, 100);
        const estimatedCost = Number(product.costPrice) * suggestedQty;
        const suggestion = await prisma.ariaReorderSuggestion.create({
            data: {
                productId,
                supplierId,
                suggestedQty,
                reasoning: `${reasoning} | Estimated cost: ₹${estimatedCost.toFixed(2)}`,
                status: 'PENDING'
            }
        });
        // Attach estimatedCost to the returned object for use in shouldAutoExecute
        return { ...suggestion, estimatedCost };
    }
    /**
     * Auto-execute reorder if below threshold
     */
    async shouldAutoExecute(suggestion) {
        const threshold = parseFloat(process.env.ARIA_AUTO_APPROVE_LIMIT || '50000');
        return Number(suggestion.estimatedCost) <= threshold;
    }
    /**
     * Execute auto-approved reorder
     */
    async executeAutoReorder(suggestionId) {
        const suggestion = await prisma.ariaReorderSuggestion.findUnique({
            where: { id: suggestionId }
        });
        if (!suggestion) {
            throw new Error('Suggestion not found');
        }
        const product = await prisma.product.findUnique({
            where: { id: suggestion.productId }
        });
        if (!product) {
            throw new Error('Product not found for suggestion');
        }
        const estimatedCost = Number(product.costPrice) * suggestion.suggestedQty;
        // Create purchase order
        const order = await prisma.purchaseOrder.create({
            data: {
                orderNo: `PO-ARIA-${Date.now()}`,
                supplierId: suggestion.supplierId,
                status: 'RECEIVED',
                totalAmount: estimatedCost,
                isAriaGenerated: true,
                ariaReasoning: suggestion.reasoning,
                items: {
                    create: [{
                            productId: suggestion.productId,
                            quantity: suggestion.suggestedQty,
                            unitCost: Number(product.costPrice),
                            lineTotal: estimatedCost
                        }]
                }
            }
        });
        // Mark suggestion as auto-executed
        await prisma.ariaReorderSuggestion.update({
            where: { id: suggestionId },
            data: {
                status: 'AUTO_EXECUTED',
                resolvedAt: new Date()
            }
        });
        return order;
    }
}
exports.AriaService = AriaService;
exports.ariaService = new AriaService();
