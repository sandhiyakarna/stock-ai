import { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { AuthenticatedRequest } from './auth';
import { logSecurityEvent } from '../utils/secureLogger';
import { logger } from '../utils/secureLogger';

const prisma = new PrismaClient();

// Resource type definitions
export type ResourceType = 'product' | 'salesOrder' | 'purchaseOrder' | 'customer' | 'supplier' | 'wIPBatch';

// Ownership check options
interface OwnershipCheckOptions {
  resourceType: ResourceType;
  idParam?: string;
  ownerField?: string;
  allowRoles?: string[];
}

// IDOR Protection middleware factory
export function checkOwnership(options: OwnershipCheckOptions) {
  const { 
    resourceType, 
    idParam = 'id', 
    ownerField = 'createdById',
    allowRoles = ['ADMIN']
  } = options;
  
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user as AuthenticatedRequest | undefined;
    const resourceId = (request.params as any)[idParam];
    
    if (!user || !user.userId) {
      logSecurityEvent({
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
      const resource = await (prisma[resourceType] as any).findUnique({
        where: { id: resourceId },
        select: { 
          id: true, 
          [ownerField]: true,
        } as any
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
      if ((resource as any)[ownerField] !== user.userId) {
        logSecurityEvent({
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
            actualOwner: (resource as any)[ownerField],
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
    } catch (error) {
      logger.error({ error, resourceType, resourceId }, 'Ownership check failed');
      return reply.code(500).send({
        success: false,
        error: 'Failed to verify resource ownership',
        code: 'OWNERSHIP_CHECK_FAILED',
      });
    }
  };
}

// Row-level security helper class
export class RowLevelSecurity {
  static async filterByUser(
    userId: string,
    role: string,
    baseWhere: any,
    allowRoles: string[] = ['ADMIN']
  ): Promise<any> {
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
  
  static async canModifyResource(
    userId: string,
    role: string,
    resourceOwnerId: string | null,
    allowRoles: string[] = ['ADMIN']
  ): Promise<boolean> {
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
  
  static async verifyResourceAccess(
    resourceType: ResourceType,
    resourceId: string,
    userId: string,
    role: string,
    allowRoles: string[] = ['ADMIN'],
    ownerField: string = 'createdById'
  ): Promise<{ hasAccess: boolean; resource: any | null }> {
    try {
      const resource = await (prisma[resourceType] as any).findUnique({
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
      if ((resource as any)[ownerField] === userId) {
        return { hasAccess: true, resource };
      }
      
      return { hasAccess: false, resource };
    } catch (error) {
      logger.error({ error, resourceType, resourceId }, 'Resource access verification failed');
      return { hasAccess: false, resource: null };
    }
  }
}

// Tenant isolation middleware for multi-tenant applications
export function checkTenantAccess() {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const user = (request as any).user as (AuthenticatedRequest & { tenantId?: string }) | undefined;
    const requestedTenantId = (request.params as any).tenantId || 
                             (request.query as any).tenantId ||
                             (request.body as any)?.tenantId;
    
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
      logSecurityEvent({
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
    (request as any).tenantId = user.tenantId;
  };
}

// Ownership-aware query builder
export async function buildSecureQuery(
  resourceType: ResourceType,
  baseQuery: any,
  user: AuthenticatedRequest,
  allowRoles: string[] = ['ADMIN']
): Promise<any> {
  const where = await RowLevelSecurity.filterByUser(
    user.userId,
    user.role,
    baseQuery.where || {},
    allowRoles
  );
  
  return {
    ...baseQuery,
    where,
  };
}

// Secure field selection based on role
export function getSecureFields(role: string, resourceType: ResourceType): any {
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
export async function verifyResourceOwnership(
  resourceType: ResourceType,
  resourceId: string,
  userId: string
): Promise<boolean> {
  const resource = await (prisma[resourceType] as any).findUnique({
    where: { id: resourceId },
    select: { createdById: true },
  });
  
  return resource?.createdById === userId;
}

export async function getResourceOwner(
  resourceType: ResourceType,
  resourceId: string
): Promise<string | null> {
  const resource = await (prisma[resourceType] as any).findUnique({
    where: { id: resourceId },
    select: { createdById: true },
  });
  
  return resource?.createdById || null;
}
