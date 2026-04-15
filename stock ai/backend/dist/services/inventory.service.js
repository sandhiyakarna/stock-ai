"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inventoryService = exports.InventoryService = void 0;
const client_1 = require("@prisma/client");
const ledger_1 = require("../blockchain/ledger");
const prisma = new client_1.PrismaClient();
/**
 * Inventory Service
 * Handles all inventory mutations with PROOF ledger integration
 */
class InventoryService {
    /**
     * Add stock to a product
     */
    async addStock(productId, quantity, reason, operatorId) {
        const product = await prisma.product.update({
            where: { id: productId },
            data: {
                quantity: { increment: quantity }
            }
        });
        // Create inventory snapshot
        await this.createSnapshot(productId);
        // Write to PROOF ledger
        await (0, ledger_1.writeToLedger)({
            eventType: 'STOCK_ADD',
            entityType: 'Product',
            entityId: productId,
            description: reason,
            quantityDelta: quantity,
            valueDelta: Number(product.costPrice) * quantity,
            operatorId
        });
        return product;
    }
    /**
     * Deduct stock from a product
     */
    async deductStock(productId, quantity, reason, operatorId) {
        const product = await prisma.product.findUnique({
            where: { id: productId }
        });
        if (!product) {
            throw new Error('Product not found');
        }
        if (product.quantity < quantity) {
            throw new Error(`Insufficient stock. Available: ${product.quantity}, Requested: ${quantity}`);
        }
        const updated = await prisma.product.update({
            where: { id: productId },
            data: {
                quantity: { decrement: quantity }
            }
        });
        // Create inventory snapshot
        await this.createSnapshot(productId);
        // Write to PROOF ledger
        await (0, ledger_1.writeToLedger)({
            eventType: 'STOCK_DEDUCT',
            entityType: 'Product',
            entityId: productId,
            description: reason,
            quantityDelta: -quantity,
            valueDelta: -Number(product.costPrice) * quantity,
            operatorId
        });
        return updated;
    }
    /**
     * Adjust stock (correction)
     */
    async adjustStock(productId, newQuantity, reason, operatorId) {
        const product = await prisma.product.findUnique({
            where: { id: productId }
        });
        if (!product) {
            throw new Error('Product not found');
        }
        const delta = newQuantity - product.quantity;
        const updated = await prisma.product.update({
            where: { id: productId },
            data: { quantity: newQuantity }
        });
        // Create inventory snapshot
        await this.createSnapshot(productId);
        // Write to PROOF ledger
        await (0, ledger_1.writeToLedger)({
            eventType: 'STOCK_ADJUST',
            entityType: 'Product',
            entityId: productId,
            description: reason,
            quantityDelta: delta,
            valueDelta: Number(product.costPrice) * delta,
            operatorId
        });
        return updated;
    }
    /**
     * Create inventory snapshot for time-series tracking
     */
    async createSnapshot(productId) {
        const product = await prisma.product.findUnique({
            where: { id: productId }
        });
        if (!product)
            return;
        await prisma.inventorySnapshot.create({
            data: {
                productId,
                quantity: product.quantity,
                value: Number(product.costPrice) * product.quantity
            }
        });
    }
    /**
     * Get committed stock (reserved for open orders)
     */
    async getCommittedStock(productId) {
        const packingOrders = await prisma.salesOrder.findMany({
            where: { status: { in: ['PACKING', 'DISPATCHED'] } },
            include: { items: true }
        });
        let committed = 0;
        for (const order of packingOrders) {
            for (const item of order.items) {
                if (item.productId === productId) {
                    committed += item.quantity;
                }
            }
        }
        return committed;
    }
}
exports.InventoryService = InventoryService;
exports.inventoryService = new InventoryService();
