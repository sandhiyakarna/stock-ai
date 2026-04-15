"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RowLevelSecurity = void 0;
exports.checkOwnership = checkOwnership;
exports.checkTenantAccess = checkTenantAccess;
exports.buildSecureQuery = buildSecureQuery;
exports.getSecureFields = getSecureFields;
exports.verifyResourceOwnership = verifyResourceOwnership;
exports.getResourceOwner = getResourceOwner;
const client_1 = require("@prisma/client");
const secureLogger_1 = require("../utils/secureLogger");
const secureLogger_2 = require("../utils/secureLogger");
const prisma = new client_1.PrismaClient();
// IDOR Protection middleware factory
function checkOwnership(options) {
    const { resourceType, idParam = 'id', ownerField = 'createdById', allowRoles = ['ADMIN'] } = options;
    return async (request, reply) => {
        const user = request.user;
        const resourceId = request.params[idParam];
        if (!user || !user.userId) {
            (0, secureLogger_1.logSecurityEvent)({
                type: 'UNAUTHORIZED_ACCESS',
                ip: request.ip || 'unknown',
                userAgent: request.headers['user-agent'],
                path: request.url,
                method: request.method,
                details: {
                    resourceType,
                    resourceId,
                    reason: 'No authenticated user',
                },
                severity: 'medium',
            });
            return reply.code(401).send({
                success: false,
                error: 'Unauthorized',
                code: 'UNAUTHORIZED',
            });
        }
        // Admin can access all resources
        if (allowRoles.includes(user.role)) {
            return;
        }
        try {
            // Check resource ownership
            const resource = await prisma[resourceType].findUnique({
                where: { id: resourceId },
                select: {
                    id: true,
                    [ownerField]: true,
                }
            });
            if (!resource) {
                // Return 404 to prevent IDOR enumeration
                return reply.code(404).send({
                    success: false,
                    error: `${resourceType} not found`,
                    code: 'NOT_FOUND',
                });
            }
            // Check ownership
            if (resource[ownerField] !== user.userId) {
                (0, secureLogger_1.logSecurityEvent)({
                    type: 'UNAUTHORIZED_ACCESS',
                    userId: user.userId,
                    ip: request.ip || 'unknown',
                    userAgent: request.headers['user-agent'],
                    path: request.url,
                    method: request.method,
                    details: {
                        resourceType,
                        resourceId,
                        attemptedBy: user.userId,
                        actualOwner: resource[ownerField],
                    },
                    severity: 'high',
                });
                // Return 404 to avoid leaking existence
                return reply.code(404).send({
                    success: false,
                    error: `${resourceType} not found`,
                    code: 'NOT_FOUND',
                });
            }
        }
        catch (error) {
            secureLogger_2.logger.error({ error, resourceType, resourceId }, 'Ownership check failed');
            return reply.code(500).send({
                success: false,
                error: 'Failed to verify resource ownership',
                code: 'OWNERSHIP_CHECK_FAILED',
            });
        }
    };
}
// Row-level security helper class
class RowLevelSecurity {
    static async filterByUser(userId, role, baseWhere, allowRoles = ['ADMIN']) {
        // Admins can see everything
        if (allowRoles.includes(role)) {
            return baseWhere;
        }
        // Regular users see only their own data
        return {
            ...baseWhere,
            createdById: userId,
        };
    }
    static async canModifyResource(userId, role, resourceOwnerId, allowRoles = ['ADMIN']) {
        // Admins can modify anything
        if (allowRoles.includes(role)) {
            return true;
        }
        // Managers can modify resources in their department (extend as needed)
        if (role === 'MANAGER') {
            // Additional logic for department-level access could go here
            return userId === resourceOwnerId;
        }
        // Regular users can only modify their own resources
        return userId === resourceOwnerId;
    }
    static async verifyResourceAccess(resourceType, resourceId, userId, role, allowRoles = ['ADMIN'], ownerField = 'createdById') {
        try {
            const resource = await prisma[resourceType].findUnique({
                where: { id: resourceId },
            });
            if (!resource) {
                return { hasAccess: false, resource: null };
            }
            // Check admin access
            if (allowRoles.includes(role)) {
                return { hasAccess: true, resource };
            }
            // Check ownership
            if (resource[ownerField] === userId) {
                return { hasAccess: true, resource };
            }
            return { hasAccess: false, resource };
        }
        catch (error) {
            secureLogger_2.logger.error({ error, resourceType, resourceId }, 'Resource access verification failed');
            return { hasAccess: false, resource: null };
        }
    }
}
exports.RowLevelSecurity = RowLevelSecurity;
// Tenant isolation middleware for multi-tenant applications
function checkTenantAccess() {
    return async (request, reply) => {
        const user = request.user;
        const requestedTenantId = request.params.tenantId ||
            request.query.tenantId ||
            request.body?.tenantId;
        if (!user) {
            return reply.code(401).send({
                success: false,
                error: 'Unauthorized',
                code: 'UNAUTHORIZED',
            });
        }
        if (!user.tenantId) {
            return reply.code(403).send({
                success: false,
                error: 'User not associated with any tenant',
                code: 'NO_TENANT',
            });
        }
        if (requestedTenantId && requestedTenantId !== user.tenantId) {
            (0, secureLogger_1.logSecurityEvent)({
                type: 'UNAUTHORIZED_ACCESS',
                userId: user.userId,
                ip: request.ip || 'unknown',
                userAgent: request.headers['user-agent'],
                path: request.url,
                method: request.method,
                details: {
                    userTenant: user.tenantId,
                    requestedTenant: requestedTenantId,
                },
                severity: 'high',
            });
            return reply.code(403).send({
                success: false,
                error: 'Access denied to requested tenant',
                code: 'TENANT_ACCESS_DENIED',
            });
        }
        // Add tenantId to request for downstream use
        request.tenantId = user.tenantId;
    };
}
// Ownership-aware query builder
async function buildSecureQuery(resourceType, baseQuery, user, allowRoles = ['ADMIN']) {
    const where = await RowLevelSecurity.filterByUser(user.userId, user.role, baseQuery.where || {}, allowRoles);
    return {
        ...baseQuery,
        where,
    };
}
// Secure field selection based on role
function getSecureFields(role, resourceType) {
    const baseFields = {
        id: true,
        createdAt: true,
        updatedAt: true,
    };
    switch (resourceType) {
        case 'product':
            if (role === 'ADMIN') {
                return {
                    ...baseFields,
                    code: true,
                    name: true,
                    description: true,
                    category: true,
                    unit: true,
                    weight: true,
                    costPrice: true,
                    sellingPrice: true,
                    quantity: true,
                    safetyStock: true,
                    reorderPoint: true,
                    reorderQty: true,
                    hsnCode: true,
                    gstRate: true,
                    barcodeValue: true,
                    isActive: true,
                    supplierId: true,
                    createdById: true,
                };
            }
            // Non-admins don't see costPrice
            return {
                ...baseFields,
                code: true,
                name: true,
                description: true,
                category: true,
                unit: true,
                weight: true,
                sellingPrice: true,
                quantity: true,
                safetyStock: true,
                reorderPoint: true,
                reorderQty: true,
                hsnCode: true,
                gstRate: true,
                barcodeValue: true,
                isActive: true,
                supplierId: true,
            };
        case 'wIPBatch':
            return {
                ...baseFields,
                batchNo: true,
                name: true,
                status: true,
                startDate: true,
                expectedCompletion: true,
                priority: true,
                expectedYield: true,
                actualYield: true,
                notes: true,
                createdById: true,
            };
        case 'salesOrder':
            return {
                ...baseFields,
                orderNo: true,
                customerId: true,
                status: true,
                totalAmount: true,
                gstAmount: true,
                notes: true,
                dueDate: true,
                orderDate: true,
                expectedDelivery: true,
                createdById: true,
                items: true,
            };
        case 'purchaseOrder':
            return {
                ...baseFields,
                orderNo: true,
                supplierId: true,
                status: true,
                totalAmount: true,
                isAriaGenerated: role === 'ADMIN',
                ariaReasoning: role === 'ADMIN',
                approvedById: true,
                expectedDate: true,
                orderDate: true,
                items: true,
            };
        default:
            return baseFields;
    }
}
// Export utility functions
async function verifyResourceOwnership(resourceType, resourceId, userId) {
    const resource = await prisma[resourceType].findUnique({
        where: { id: resourceId },
        select: { createdById: true },
    });
    return resource?.createdById === userId;
}
async function getResourceOwner(resourceType, resourceId) {
    const resource = await prisma[resourceType].findUnique({
        where: { id: resourceId },
        select: { createdById: true },
    });
    return resource?.createdById || null;
}
