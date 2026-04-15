"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notificationService = exports.NotificationService = void 0;
const client_1 = require("@prisma/client");
const index_1 = require("../websocket/index");
const prisma = new client_1.PrismaClient();
/**
 * Notification Service
 * Handles system notifications, alerts, and real-time events
 */
class NotificationService {
    /**
     * Create and send a notification
     */
    async createNotification(payload) {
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
        });
        // Emit real-time event via WebSocket
        (0, index_1.emitEvent)('notification', {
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
    async sendAriaAlert(productName, suggestedQty, supplierName, reasoning, autoExecuted = false) {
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
    async sendStockoutWarning(productCode, productName, currentQty, daysToStockout) {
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
    async sendAnomalyAlert(productCode, anomalyType, severity, description) {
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
    async sendOrderStatusNotification(orderNo, oldStatus, newStatus, customerName) {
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
    async sendWipStatusNotification(batchNo, batchName, status, yieldValue) {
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
    async getUnreadCount(userId) {
        // For now, count pending ARIA suggestions as "unread"
        const ariaCount = await prisma.ariaReorderSuggestion.count({
            where: { status: 'PENDING' }
        });
        return ariaCount;
    }
    /**
     * Get recent notifications
     */
    async getRecentNotifications(limit = 20) {
        // Get recent ledger entries as notifications
        const entries = await prisma.ledgerEntry.findMany({
            orderBy: { createdAt: 'desc' },
            take: limit
        });
        return entries.map((entry) => ({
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
    mapEventTypeToNotificationType(eventType) {
        const typeMap = {
            'ARIA_REORDER': 'ARIA_ALERT',
            'ANOMALY_DETECTED': 'ANOMALY_DETECTED',
            'STOCK_DEDUCT': 'STOCKOUT_WARNING',
            'ORDER_STATUS_CHANGED': 'ORDER_STATUS',
            'WIP_STARTED': 'WIP_STATUS',
            'WIP_COMPLETED': 'WIP_STATUS'
        };
        return typeMap[eventType] || 'SYSTEM';
    }
    mapEventTypeToSeverity(eventType) {
        const severityMap = {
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
exports.NotificationService = NotificationService;
exports.notificationService = new NotificationService();
