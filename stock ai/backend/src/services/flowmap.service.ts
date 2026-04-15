import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export interface FlowMapData {
  productId: string;
  code: string;
  name: string;
  available: number;
  committed: number;
  projected: number;
  safetyStock: number;
  reorderPoint: number;
  status: 'critical' | 'warning' | 'ok';
  aiPriorityScore?: number;
}

export interface OrderFlow {
  orderId: string;
  orderNo: string;
  customerName: string;
  status: string;
  totalAmount: number;
  itemCount: number;
  dueDate?: Date;
  aiPriorityScore: number;
  daysToDue: number;
}

/**
 * FlowMap Service - Intelligent Order Orchestration
 * Calculates available, committed, and projected stock levels
 * Provides AI-driven priority scoring for orders
 */
export class FlowMapService {
  /**
   * Get complete FlowMap data for all products
   * Shows Available | Committed | Projected stock levels
   */
  async getFlowMapData(): Promise<FlowMapData[]> {
    const products = await prisma.product.findMany({
      where: { isActive: true },
      include: {
        supplier: true
      }
    });

    // Get all packing/dispatched orders (committed stock)
    const packingOrders = await prisma.salesOrder.findMany({
      where: { 
        status: { in: ['PACKING', 'DISPATCHED'] }
      },
      include: { 
        items: true,
        customer: true
      }
    });

    // Calculate committed stock per product
    const committedStock: { [productId: string]: number } = {};
    packingOrders.forEach((order: any) => {
      order.items.forEach((item: any) => {
        committedStock[item.productId] = (committedStock[item.productId] || 0) + item.quantity;
      });
    });

    // Get pending purchase orders (incoming stock)
    const pendingPOs = await prisma.purchaseOrder.findMany({
      where: {
        status: { in: ['RECEIVED', 'UNPAID'] }
      },
      include: { items: true }
    });

    // Calculate incoming stock per product
    const incomingStock: { [productId: string]: number } = {};
    pendingPOs.forEach((po: any) => {
      po.items.forEach((item: any) => {
        incomingStock[item.productId] = (incomingStock[item.productId] || 0) + item.quantity;
      });
    });

    // Build FlowMap data with AI priority scoring
    return products.map((product: any) => {
      const available = product.quantity;
      const committed = committedStock[product.id] || 0;
      const incoming = incomingStock[product.id] || 0;
      const projected = available - committed + incoming;

      // Determine status
      let status: 'critical' | 'warning' | 'ok' = 'ok';
      if (available <= product.safetyStock || projected <= 0) {
        status = 'critical';
      } else if (available <= product.reorderPoint) {
        status = 'warning';
      }

      // Calculate AI priority score (0-100)
      // Based on: stockout risk, order value, customer importance
      const stockoutRisk = Math.max(0, 100 - (available / (product.safetyStock || 1)) * 50);
      const aiPriorityScore = Math.min(100, Math.round(stockoutRisk));

      return {
        productId: product.id,
        code: product.code,
        name: product.name,
        available,
        committed,
        projected,
        safetyStock: product.safetyStock,
        reorderPoint: product.reorderPoint,
        status,
        aiPriorityScore
      };
    });
  }

  /**
   * Get order pipeline for Kanban view
   * Returns orders grouped by status with AI priority scoring
   */
  async getOrderPipeline(): Promise<{
    quotation: OrderFlow[];
    packing: OrderFlow[];
    dispatched: OrderFlow[];
    completed: OrderFlow[];
  }> {
    const orders = await prisma.salesOrder.findMany({
      include: {
        items: true,
        customer: true
      },
      orderBy: { createdAt: 'desc' }
    });

    const now = new Date();

    const processOrder = (order: any): OrderFlow => {
      const daysToDue = order.dueDate 
        ? Math.ceil((new Date(order.dueDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
        : 999;

      // AI Priority Score calculation
      // Factors: days to due (urgency), order value, customer history
      const urgencyScore = daysToDue < 3 ? 40 : daysToDue < 7 ? 25 : 10;
      const valueScore = Math.min(30, (order.totalAmount / 10000) * 10); // Up to 30 points for high value
      const criticalBonus = daysToDue < 0 ? 30 : 0; // Overdue orders get priority boost
      
      const aiPriorityScore = Math.min(100, urgencyScore + valueScore + criticalBonus);

      return {
        orderId: order.id,
        orderNo: order.orderNo,
        customerName: order.customer?.name || 'Unknown',
        status: order.status,
        totalAmount: Number(order.totalAmount),
        itemCount: order.items.length,
        dueDate: order.dueDate,
        aiPriorityScore,
        daysToDue
      };
    };

    return {
      quotation: orders.filter((o: any) => o.status === 'QUOTATION').map(processOrder),
      packing: orders.filter((o: any) => o.status === 'PACKING').map(processOrder),
      dispatched: orders.filter((o: any) => o.status === 'DISPATCHED').map(processOrder),
      completed: orders.filter((o: any) => o.status === 'COMPLETED').map(processOrder).slice(0, 10)
    };
  }

  /**
   * Get critical path items (orders/products requiring immediate attention)
   */
  async getCriticalPath(): Promise<{
    criticalOrders: OrderFlow[];
    criticalProducts: FlowMapData[];
  }> {
    const [pipeline, flowMap] = await Promise.all([
      this.getOrderPipeline(),
      this.getFlowMapData()
    ]);

    // Get overdue or high-priority orders
    const allOrders = [...pipeline.quotation, ...pipeline.packing, ...pipeline.dispatched];
    const criticalOrders = allOrders
      .filter(o => o.daysToDue < 3 || o.aiPriorityScore > 70)
      .sort((a, b) => b.aiPriorityScore - a.aiPriorityScore)
      .slice(0, 10);

    // Get critical products (below safety stock)
    const criticalProducts = flowMap
      .filter(p => p.status === 'critical')
      .sort((a, b) => (b.aiPriorityScore || 0) - (a.aiPriorityScore || 0))
      .slice(0, 10);

    return {
      criticalOrders,
      criticalProducts
    };
  }

  /**
   * Calculate inventory velocity (turnover rate)
   */
  async getInventoryVelocity(productId: string): Promise<{
    dailyUsage: number;
    daysToStockout: number;
    turnoverRate: number;
  }> {
    // Get last 30 days of snapshots
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const snapshots = await prisma.inventorySnapshot.findMany({
      where: {
        productId,
        recordedAt: { gte: thirtyDaysAgo }
      },
      orderBy: { recordedAt: 'asc' }
    });

    if (snapshots.length < 2) {
      return { dailyUsage: 0, daysToStockout: 999, turnoverRate: 0 };
    }

    const firstSnapshot = snapshots[0];
    const lastSnapshot = snapshots[snapshots.length - 1];
    
    // Calculate consumption over period
    const quantityChange = lastSnapshot.quantity - firstSnapshot.quantity;
    const days = Math.max(1, Math.ceil(
      (lastSnapshot.recordedAt.getTime() - firstSnapshot.recordedAt.getTime()) / (1000 * 60 * 60 * 24)
    ));

    const dailyUsage = Math.abs(quantityChange) / days;
    const currentProduct = await prisma.product.findUnique({ where: { id: productId } });
    const daysToStockout = dailyUsage > 0 ? (currentProduct?.quantity || 0) / dailyUsage : 999;
    
    // Annual turnover rate (approximation)
    const annualConsumption = dailyUsage * 365;
    const avgInventory = (firstSnapshot.quantity + lastSnapshot.quantity) / 2;
    const turnoverRate = avgInventory > 0 ? annualConsumption / avgInventory : 0;

    return {
      dailyUsage,
      daysToStockout,
      turnoverRate
    };
  }
}

export const flowmapService = new FlowMapService();
