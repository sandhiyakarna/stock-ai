import { PrismaClient } from '@prisma/client';
import { writeToLedger } from '../blockchain/ledger';

const prisma = new PrismaClient();

/**
 * Inventory Service
 * Handles all inventory mutations with PROOF ledger integration
 */
export class InventoryService {
  /**
   * Add stock to a product
   */
  async addStock(productId: string, quantity: number, reason: string, operatorId?: string) {
    const product = await prisma.product.update({
      where: { id: productId },
      data: {
        quantity: { increment: quantity }
      }
    });

    // Create inventory snapshot
    await this.createSnapshot(productId);

    // Write to PROOF ledger
    await writeToLedger({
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
  async deductStock(productId: string, quantity: number, reason: string, operatorId?: string) {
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
    await writeToLedger({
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
  async adjustStock(productId: string, newQuantity: number, reason: string, operatorId?: string) {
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
    await writeToLedger({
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
  async createSnapshot(productId: string) {
    const product = await prisma.product.findUnique({
      where: { id: productId }
    });

    if (!product) return;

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
  async getCommittedStock(productId: string): Promise<number> {
    const packingOrders = await prisma.salesOrder.findMany({
      where: { status: { in: ['PACKING', 'DISPATCHED'] } },
      include: { items: true }
    });

    let committed = 0;
    for (const order of packingOrders) {
      for (const item of order.items as any) {
        if (item.productId === productId) {
          committed += item.quantity;
        }
      }
    }

    return committed;
  }
}

export const inventoryService = new InventoryService();
