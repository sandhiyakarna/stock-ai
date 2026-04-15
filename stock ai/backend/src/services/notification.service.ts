import { PrismaClient } from '@prisma/client';
import { emitEvent } from '../websocket/index';

const prisma = new PrismaClient();

export interface NotificationPayload {
  type: 'ARIA_ALERT' | 'ANOMALY_DETECTED' | 'STOCKOUT_WARNING' | 'ORDER_STATUS' | 'WIP_STATUS' | 'SYSTEM';
  title: string;
  message: string;
  entityId?: string;
  entityType?: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  metadata?: Record<string, any>;
}

export interface Notification {
  id: string;
  userId?: string;
  type: string;
  title: string;
  message: string;
  severity: string;
  isRead: boolean;
  entityId?: string;
  entityType?: string;
  createdAt: Date;
}

/**
 * Notification Service
 * Handles system notifications, alerts, and real-time events
 */
export class NotificationService {
  /**
   * Create and send a notification
   */
  async createNotification(payload: NotificationPayload): Promise<Notification> {
    // Store notification in database
    const notification = await prisma.auditLog.create({
      data: {
        action: 'NOTIFICATION_CREATED',
        resource: payload.entityType || 'System',
        resourceId: payload.entityId,
        userId: payload.metadata?.userId || 'system',
        ipAddress: payload.metadata?.ipAddress,
        userAgent: payload.metadata?.userAgent
      }
    }) as any;

    // Emit real-time event via WebSocket
    emitEvent('notification', {
      id: notification.id,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      severity: payload.severity,
      entityId: payload.entityId,
      entityType: payload.entityType,
      timestamp: new Date().toISOString()
    });

    // Log to console for development
    console.log(`[Notification] ${payload.severity}: ${payload.title} - ${payload.message}`);

    return {
      id: notification.id,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      severity: payload.severity,
      isRead: false,
      entityId: payload.entityId,
      entityType: payload.entityType,
      createdAt: new Date()
    };
  }

  /**
   * Send ARIA reorder alert
   */
  async sendAriaAlert(
    productName: string,
    suggestedQty: number,
    supplierName: string,
    reasoning: string,
    autoExecuted: boolean = false
  ): Promise<void> {
    await this.createNotification({
      type: 'ARIA_ALERT',
      title: autoExecuted ? 'ARIA Auto-Executed Reorder' : 'ARIA Reorder Suggestion',
      message: autoExecuted
        ? `ARIA automatically ordered ${suggestedQty} units of ${productName} from ${supplierName}. ${reasoning}`
        : `ARIA suggests ordering ${suggestedQty} units of ${productName} from ${supplierName}. ${reasoning}`,
      severity: autoExecuted ? 'MEDIUM' : 'HIGH',
      metadata: {
        productName,
        suggestedQty,
        supplierName,
        autoExecuted
      }
    });
  }

  /**
   * Send stockout warning
   */
  async sendStockoutWarning(
    productCode: string,
    productName: string,
    currentQty: number,
    daysToStockout: number
  ): Promise<void> {
    await this.createNotification({
      type: 'STOCKOUT_WARNING',
      title: 'Stockout Risk Detected',
      message: `${productName} (${productCode}) has ${currentQty} units remaining. ` +
               `Projected stockout in ${Math.floor(daysToStockout)} days.`,
      severity: daysToStockout < 7 ? 'CRITICAL' : 'HIGH',
      metadata: {
        productCode,
        productName,
        currentQty,
        daysToStockout
      }
    });
  }

  /**
   * Send anomaly detection alert
   */
  async sendAnomalyAlert(
    productCode: string,
    anomalyType: string,
    severity: string,
    description: string
  ): Promise<void> {
    await this.createNotification({
      type: 'ANOMALY_DETECTED',
      title: `Inventory Anomaly: ${anomalyType}`,
      message: `${productCode}: ${description}`,
      severity: severity === 'HIGH' ? 'CRITICAL' : severity === 'MEDIUM' ? 'HIGH' : 'MEDIUM',
      metadata: {
        productCode,
        anomalyType,
        description
      }
    });
  }

  /**
   * Send order status update
   */
  async sendOrderStatusNotification(
    orderNo: string,
    oldStatus: string,
    newStatus: string,
    customerName: string
  ): Promise<void> {
    await this.createNotification({
      type: 'ORDER_STATUS',
      title: `Order ${orderNo} Status Changed`,
      message: `Order ${orderNo} for ${customerName} moved from ${oldStatus} to ${newStatus}.`,
      severity: 'LOW',
      metadata: {
        orderNo,
        oldStatus,
        newStatus,
        customerName
      }
    });
  }

  /**
   * Send WIP batch status update
   */
  async sendWipStatusNotification(
    batchNo: string,
    batchName: string,
    status: string,
    yieldValue?: number
  ): Promise<void> {
    const yieldMessage = yieldValue ? ` Actual yield: ${(yieldValue * 100).toFixed(1)}%.` : '';
    
    await this.createNotification({
      type: 'WIP_STATUS',
      title: `WIP Batch ${batchNo} ${status}`,
      message: `Batch "${batchName}" (${batchNo}) is now ${status}.${yieldMessage}`,
      severity: status === 'COMPLETED' ? 'MEDIUM' : 'LOW',
      metadata: {
        batchNo,
        batchName,
        status,
        yieldValue
      }
    });
  }

  /**
   * Get unread notifications count for a user
   */
  async getUnreadCount(userId?: string): Promise<number> {
    // For now, count pending ARIA suggestions as "unread"
    const ariaCount = await prisma.ariaReorderSuggestion.count({
      where: { status: 'PENDING' }
    });

    return ariaCount;
  }

  /**
   * Get recent notifications
   */
  async getRecentNotifications(limit: number = 20): Promise<Notification[]> {
    // Get recent ledger entries as notifications
    const entries = await prisma.ledgerEntry.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit
    });

    return entries.map((entry: any) => ({
      id: entry.id,
      type: this.mapEventTypeToNotificationType(entry.eventType),
      title: entry.eventType.replace(/_/g, ' '),
      message: entry.description,
      severity: this.mapEventTypeToSeverity(entry.eventType),
      isRead: false,
      entityId: entry.entityId,
      entityType: entry.entityType,
      createdAt: entry.createdAt
    }));
  }

  private mapEventTypeToNotificationType(eventType: string): string {
    const typeMap: Record<string, string> = {
      'ARIA_REORDER': 'ARIA_ALERT',
      'ANOMALY_DETECTED': 'ANOMALY_DETECTED',
      'STOCK_DEDUCT': 'STOCKOUT_WARNING',
      'ORDER_STATUS_CHANGED': 'ORDER_STATUS',
      'WIP_STARTED': 'WIP_STATUS',
      'WIP_COMPLETED': 'WIP_STATUS'
    };
    return typeMap[eventType] || 'SYSTEM';
  }

  private mapEventTypeToSeverity(eventType: string): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    const severityMap: Record<string, 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'> = {
      'ARIA_REORDER': 'MEDIUM',
      'ANOMALY_DETECTED': 'HIGH',
      'STOCK_DEDUCT': 'LOW',
      'STOCK_ADD': 'LOW',
      'ORDER_STATUS_CHANGED': 'LOW',
      'WIP_STARTED': 'LOW',
      'WIP_COMPLETED': 'MEDIUM',
      'PO_COMPLETED': 'MEDIUM',
      'USER_LOGIN': 'LOW'
    };
    return severityMap[eventType] || 'LOW';
  }
}

export const notificationService = new NotificationService();
