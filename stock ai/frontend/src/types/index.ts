// NexaStock AI - Shared TypeScript Types

// User & Auth
export interface User {
  id: string
  email: string
  name: string
  role: 'ADMIN' | 'MANAGER' | 'OPERATOR'
  createdAt: string
  updatedAt: string
}

export interface AuthResponse {
  user: User
  accessToken: string
  refreshToken: string
}

// Product
export interface Product {
  id: string
  code: string
  name: string
  description?: string
  category: string
  unit: string
  weight?: number
  costPrice: number
  sellingPrice: number
  quantity: number
  safetyStock: number
  reorderPoint: number
  reorderQty: number
  hsnCode?: string
  gstRate: number
  barcodeValue?: string
  isActive: boolean
  createdAt: string
  updatedAt: string
  supplier?: Supplier
}

// Supplier
export interface Supplier {
  id: string
  code: string
  name: string
  contactPerson?: string
  email?: string
  phone?: string
  address?: string
  gstin?: string
  avgLeadDays: number
  overallScore: number
  onTimeDelivery: number
  qualityScore: number
  priceScore: number
  isActive: boolean
  createdAt: string
}

// Customer
export interface Customer {
  id: string
  code: string
  name: string
  email?: string
  phone?: string
  address?: string
  city?: string
  state?: string
  gstin?: string
  paymentTerms: number
  creditLimit: number
  isActive: boolean
  createdAt: string
}

// Sales Order
export type SalesStatus = 'QUOTATION' | 'PACKING' | 'DISPATCHED' | 'COMPLETED' | 'CANCELLED'

export interface SalesOrder {
  id: string
  orderNo: string
  customerId: string
  customer: Customer
  status: SalesStatus
  totalAmount: number
  gstAmount: number
  notes?: string
  dueDate?: string
  orderDate: string
  expectedDelivery?: string
  createdById: string
  createdBy: User
  createdAt: string
  updatedAt: string
  items: SalesOrderItem[]
}

export interface SalesOrderItem {
  id: string
  orderId: string
  productId: string
  product: Product
  quantity: number
  unitPrice: number
  gstRate: number
  lineTotal: number
}

// Purchase Order
export type PurchaseStatus = 'RECEIVED' | 'UNPAID' | 'PAID' | 'COMPLETED' | 'CANCELLED' | 'PENDING'

export interface PurchaseOrder {
  id: string
  orderNo: string
  supplierId: string
  supplier: Supplier
  status: PurchaseStatus
  totalAmount: number
  isAriaGenerated: boolean
  ariaReasoning?: string
  approvedById?: string
  expectedDate?: string
  orderDate: string
  createdAt: string
  updatedAt: string
  items: PurchaseOrderItem[]
}

export interface PurchaseOrderItem {
  id: string
  orderId: string
  productId: string
  product: Product
  quantity: number
  unitCost: number
  lineTotal: number
}

// WIP Batch
export type WIPStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'

export interface WIPBatch {
  id: string
  batchNo: string
  name: string
  status: WIPStatus
  startDate?: string
  expectedCompletion?: string
  actualCompletion?: string
  priority: 'LOW' | 'MEDIUM' | 'HIGH'
  expectedYield: number
  actualYield?: number
  notes?: string
  createdAt: string
  updatedAt: string
  inputs: WIPBatchInput[]
  outputs: WIPBatchOutput[]
}

export interface WIPBatchInput {
  id: string
  batchId: string
  productId: string
  product: Product
  plannedQuantity: number
  completedQuantity?: number
}

export interface WIPBatchOutput {
  id: string
  batchId: string
  productId: string
  product: Product
  plannedQuantity: number
  completedQuantity?: number
}

// Demand Forecast
export interface DemandForecast {
  id: string
  productId: string
  product: Product
  forecastDate: string
  predicted30: number
  predicted60: number
  predicted90: number
  confidence: number
  stockoutDate?: string
  safetyStock?: number
  reorderPoint?: number
  modelVersion: string
  createdAt: string
}

// Ledger Entry (PROOF Blockchain)
export type LedgerEventType = 
  | 'STOCK_ADD'
  | 'STOCK_DEDUCT'
  | 'STOCK_ADJUST'
  | 'ORDER_CREATED'
  | 'ORDER_STATUS_CHANGED'
  | 'PO_CREATED'
  | 'PO_APPROVED'
  | 'PO_COMPLETED'
  | 'WIP_STARTED'
  | 'WIP_COMPLETED'
  | 'PRICE_UPDATED'
  | 'PRODUCT_CREATED'
  | 'ARIA_REORDER'
  | 'USER_LOGIN'
  | 'MANUAL_OVERRIDE'
  | 'ANOMALY_DETECTED'

export interface LedgerEntry {
  id: string
  blockIndex: number
  eventType: LedgerEventType
  entityType: string
  entityId: string
  description: string
  quantityDelta?: number
  valueDelta?: number
  operatorId?: string
  ipAddress?: string
  deviceInfo?: string
  dataHash: string
  previousHash: string
  merkleRoot: string
  isVerified: boolean
  createdAt: string
  salesOrderId?: string
  purchaseOrderId?: string
  wipBatchId?: string
  productId?: string
}

// ARIA Reorder Suggestion
export type AriaStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'AUTO_EXECUTED'

export interface AriaReorderSuggestion {
  id: string
  productId: string
  product: Product
  supplierId: string
  supplier: Supplier
  suggestedQty: number
  estimatedCost?: number
  reasoning: string
  status: AriaStatus
  approvedById?: string
  createdAt: string
  resolvedAt?: string
}

// Inventory Snapshot
export interface InventorySnapshot {
  id: string
  productId: string
  quantity: number
  value: number
  recordedAt: string
}

// FlowMap
export interface FlowMapData {
  productId: string
  code: string
  name: string
  available: number
  committed: number
  projected: number
  safetyStock: number
  reorderPoint: number
  status: 'critical' | 'warning' | 'ok'
  aiPriorityScore?: number
}

// Dashboard Summary
export interface DashboardSummary {
  totalInventoryValue: number
  totalSKUs: number
  pendingSalesOrders: number
  pendingPurchaseOrders: number
  activeWIPBatches: number
  ariaAlerts: number
  lowStockProducts: Product[]
  topMovingProducts: Product[]
  recentActivity: LedgerEntry[]
  flowMapData: FlowMapData[]
}

// API Response Wrapper
export interface ApiResponse<T> {
  success: boolean
  data: T
  meta?: {
    page: number
    limit: number
    total: number
  }
  error?: {
    message: string
    code: string
  }
}

// WebSocket Events
export interface WSNotification {
  id: string
  type: string
  title: string
  message: string
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'
  entityId?: string
  entityType?: string
  timestamp: string
}

// Simulation
export interface SimulationRequest {
  scenario: 'LARGE_ORDER' | 'SUPPLIER_DELAY' | 'PRODUCTION_INCREASE' | 'DISCONTINUE_PRODUCT'
  params: {
    productCodes?: string[]
    quantityFactor?: number
    delayDays?: number
    orderQty?: Record<string, number>
  }
  currentInventory: {
    productCode: string
    quantity: number
    safetyStock: number
    dailyUsage: number
  }[]
  pendingOrders: {
    productCode: string
    qty: number
    expectedDate: string
  }[]
}

export interface SimulationResponse {
  projectedInventory: {
    productCode: string
    currentQty: number
    projectedQty: number
    daysToStockout?: number
    shortfallQty: number
    actionRequired: string
  }[]
  impactSummary: string
  criticalProducts: string[]
  recommendedActions: string[]
  timelineImpact: Record<string, string>
}
