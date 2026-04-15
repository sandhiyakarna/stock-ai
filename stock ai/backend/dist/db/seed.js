"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma = new client_1.PrismaClient();
async function main() {
    console.log('🌱 Starting seed...');
    // Clean existing data (order matters for foreign key constraints)
    await prisma.ledgerEntry.deleteMany();
    await prisma.demandForecast.deleteMany();
    await prisma.ariaReorderSuggestion.deleteMany();
    await prisma.wIPBatchInput.deleteMany();
    await prisma.wIPBatchOutput.deleteMany();
    await prisma.wIPBatch.deleteMany();
    await prisma.purchaseOrderItem.deleteMany();
    await prisma.purchaseOrder.deleteMany();
    await prisma.salesOrderItem.deleteMany();
    await prisma.salesOrder.deleteMany();
    await prisma.inventorySnapshot.deleteMany();
    await prisma.product.deleteMany();
    await prisma.supplier.deleteMany();
    await prisma.customer.deleteMany();
    await prisma.user.deleteMany();
    await prisma.auditLog.deleteMany();
    console.log('✅ Cleaned existing data');
    // Create Users
    const hashedPassword = await bcryptjs_1.default.hash('admin123', 10);
    const adminUser = await prisma.user.create({
        data: {
            email: 'admin@nexastock.in',
            name: 'Rajesh Kumar',
            passwordHash: hashedPassword,
            role: 'ADMIN'
        }
    });
    const managerUser = await prisma.user.create({
        data: {
            email: 'manager@nexastock.in',
            name: 'Priya Sharma',
            passwordHash: hashedPassword,
            role: 'MANAGER'
        }
    });
    console.log('✅ Created users');
    // Create Suppliers (Indian SME context)
    const suppliers = await Promise.all([
        prisma.supplier.create({
            data: {
                name: 'Mumbai Textile Mills',
                code: 'SUP-001',
                contactPerson: 'Amit Patel',
                email: 'amit@mumbaitextiles.com',
                phone: '+91 22 2345 6789',
                address: '123 Industrial Area, Andheri East, Mumbai 400069',
                overallScore: 85,
                onTimeDelivery: 88,
                qualityScore: 90,
                priceScore: 78,
                isActive: true
            }
        }),
        prisma.supplier.create({
            data: {
                name: 'Delhi Electronics Hub',
                code: 'SUP-002',
                contactPerson: 'Suresh Gupta',
                email: 'suresh@delhielectronics.com',
                phone: '+91 11 4567 8901',
                address: '456 Nehru Place, New Delhi 110019',
                overallScore: 78,
                onTimeDelivery: 75,
                qualityScore: 82,
                priceScore: 80,
                isActive: true
            }
        }),
        prisma.supplier.create({
            data: {
                name: 'Chennai Auto Parts Ltd',
                code: 'SUP-003',
                contactPerson: 'Karthik Rajan',
                email: 'karthik@chennaiautoparts.com',
                phone: '+91 44 5678 9012',
                address: '789 Ambattur Industrial Estate, Chennai 600058',
                overallScore: 92,
                onTimeDelivery: 95,
                qualityScore: 90,
                priceScore: 88,
                isActive: true
            }
        }),
        prisma.supplier.create({
            data: {
                name: 'Bangalore Plastics Industries',
                code: 'SUP-004',
                contactPerson: 'Divya Nair',
                email: 'divya@bangaloreplastics.com',
                phone: '+91 80 6789 0123',
                address: '321 Peenya Industrial Area, Bangalore 560058',
                overallScore: 82,
                onTimeDelivery: 80,
                qualityScore: 85,
                priceScore: 82,
                isActive: true
            }
        })
    ]);
    console.log('✅ Created suppliers');
    // Create Customers
    const customers = await Promise.all([
        prisma.customer.create({
            data: {
                name: 'Reliance Retail',
                code: 'CUST-001',
                email: 'vikram@relianceretail.com',
                phone: '+91 22 3456 7890',
                address: 'Reliance Corporate Park, Mumbai',
                creditLimit: 5000000,
                isActive: true
            }
        }),
        prisma.customer.create({
            data: {
                name: 'Future Group',
                code: 'CUST-002',
                email: 'neha@futuregroup.com',
                phone: '+91 11 2345 6789',
                address: 'Future Towers, Gurgaon',
                creditLimit: 3000000,
                isActive: true
            }
        }),
        prisma.customer.create({
            data: {
                name: 'Tata Croma',
                code: 'CUST-003',
                email: 'rahul@tatacroma.com',
                phone: '+91 80 2345 6789',
                address: 'Croma HQ, Bangalore',
                creditLimit: 4000000,
                isActive: true
            }
        })
    ]);
    console.log('✅ Created customers');
    // Create Products (Indian SME context)
    const products = await Promise.all([
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-001',
                name: 'Cotton T-Shirt (Men)',
                category: 'Apparel',
                description: '100% Cotton T-Shirt, Size L, Blue',
                quantity: 500,
                safetyStock: 100,
                reorderPoint: 150,
                costPrice: 250,
                sellingPrice: 599,
                supplierId: suppliers[0].id,
                barcodeValue: '8901234567890',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-002',
                name: 'Cotton T-Shirt (Women)',
                category: 'Apparel',
                description: '100% Cotton T-Shirt, Size M, Red',
                quantity: 350,
                safetyStock: 80,
                reorderPoint: 120,
                costPrice: 220,
                sellingPrice: 549,
                supplierId: suppliers[0].id,
                barcodeValue: '8901234567891',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-003',
                name: 'Wireless Bluetooth Earbuds',
                category: 'Electronics',
                description: 'True Wireless Earbuds, Noise Cancellation',
                quantity: 200,
                safetyStock: 50,
                reorderPoint: 75,
                costPrice: 800,
                sellingPrice: 1999,
                supplierId: suppliers[1].id,
                barcodeValue: '8901234567892',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-004',
                name: 'USB-C Power Bank 20000mAh',
                category: 'Electronics',
                description: 'Fast Charging Power Bank, LED Display',
                quantity: 150,
                safetyStock: 40,
                reorderPoint: 60,
                costPrice: 650,
                sellingPrice: 1499,
                supplierId: suppliers[1].id,
                barcodeValue: '8901234567893',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-005',
                name: 'Car Brake Pads (Front)',
                category: 'Automotive',
                description: 'Ceramic Brake Pads, Universal Fit',
                quantity: 300,
                safetyStock: 75,
                reorderPoint: 100,
                costPrice: 450,
                sellingPrice: 1200,
                supplierId: suppliers[2].id,
                barcodeValue: '8901234567894',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-006',
                name: 'Car Air Filter',
                category: 'Automotive',
                description: 'High Flow Air Filter, Washable',
                quantity: 400,
                safetyStock: 80,
                reorderPoint: 120,
                costPrice: 200,
                sellingPrice: 599,
                supplierId: suppliers[2].id,
                barcodeValue: '8901234567895',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-007',
                name: 'Plastic Storage Box (5L)',
                category: 'Household',
                description: 'Food Grade Plastic Container, Airtight',
                quantity: 600,
                safetyStock: 150,
                reorderPoint: 200,
                costPrice: 80,
                sellingPrice: 199,
                supplierId: suppliers[3].id,
                barcodeValue: '8901234567896',
                isActive: true
            }
        }),
        prisma.product.create({
            data: {
                unit: 'pcs',
                code: 'PROD-008',
                name: 'Plastic Water Bottle (1L)',
                category: 'Household',
                description: 'BPA Free Water Bottle, Stainless Steel Cap',
                quantity: 800,
                safetyStock: 200,
                reorderPoint: 300,
                costPrice: 60,
                sellingPrice: 149,
                supplierId: suppliers[3].id,
                barcodeValue: '8901234567897',
                isActive: true
            }
        })
    ]);
    console.log('✅ Created products');
    // Create Inventory Snapshots (for forecast data)
    const today = new Date();
    for (let i = 0; i < 30; i++) {
        const date = new Date(today);
        date.setDate(date.getDate() - i);
        for (const product of products) {
            const randomVariation = Math.floor(Math.random() * 50) - 25;
            const quantity = Math.max(0, product.quantity + randomVariation);
            const value = quantity * product.costPrice;
            await prisma.inventorySnapshot.create({
                data: {
                    productId: product.id,
                    quantity,
                    value,
                    recordedAt: date
                }
            });
        }
    }
    console.log('✅ Created inventory snapshots');
    // Create Sales Orders
    const salesOrders = await Promise.all([
        prisma.salesOrder.create({
            data: {
                createdById: adminUser.id,
                orderNo: 'SO-2024-001',
                customerId: customers[0].id,
                status: 'PACKING',
                orderDate: new Date(),
                expectedDelivery: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                totalAmount: 1198,
                items: {
                    create: [
                        {
                            productId: products[0].id,
                            quantity: 2,
                            unitPrice: 599,
                            gstRate: 18,
                            lineTotal: 1198
                        }
                    ]
                }
            }
        }),
        prisma.salesOrder.create({
            data: {
                createdById: adminUser.id,
                orderNo: 'SO-2024-002',
                customerId: customers[1].id,
                status: 'QUOTATION',
                orderDate: new Date(),
                expectedDelivery: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
                totalAmount: 2998,
                items: {
                    create: [
                        {
                            productId: products[2].id,
                            quantity: 1,
                            unitPrice: 1999,
                            gstRate: 18,
                            lineTotal: 1999
                        },
                        {
                            productId: products[3].id,
                            quantity: 1,
                            unitPrice: 999,
                            gstRate: 18,
                            lineTotal: 999
                        }
                    ]
                }
            }
        }),
        prisma.salesOrder.create({
            data: {
                createdById: adminUser.id,
                orderNo: 'SO-2024-003',
                customerId: customers[2].id,
                status: 'DISPATCHED',
                orderDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
                expectedDelivery: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                totalAmount: 2400,
                items: {
                    create: [
                        {
                            productId: products[4].id,
                            quantity: 2,
                            unitPrice: 1200,
                            gstRate: 18,
                            lineTotal: 2400
                        }
                    ]
                }
            }
        })
    ]);
    console.log('✅ Created sales orders');
    // Create Purchase Orders
    const purchaseOrders = await Promise.all([
        prisma.purchaseOrder.create({
            data: {
                orderNo: 'PO-2024-001',
                supplierId: suppliers[0].id,
                status: 'RECEIVED',
                orderDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
                expectedDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                totalAmount: 25000,
                items: {
                    create: [
                        {
                            productId: products[0].id,
                            quantity: 50,
                            unitCost: 250,
                            lineTotal: 12500
                        },
                        {
                            productId: products[1].id,
                            quantity: 50,
                            unitCost: 250,
                            lineTotal: 12500
                        }
                    ]
                }
            }
        }),
        prisma.purchaseOrder.create({
            data: {
                orderNo: 'PO-2024-002',
                supplierId: suppliers[2].id,
                status: 'UNPAID',
                orderDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
                expectedDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                totalAmount: 18000,
                items: {
                    create: [
                        {
                            productId: products[4].id,
                            quantity: 30,
                            unitCost: 450,
                            lineTotal: 13500
                        },
                        {
                            productId: products[5].id,
                            quantity: 20,
                            unitCost: 225,
                            lineTotal: 4500
                        }
                    ]
                }
            }
        }),
        prisma.purchaseOrder.create({
            data: {
                orderNo: 'PO-2024-003',
                supplierId: suppliers[3].id,
                status: 'PENDING',
                orderDate: new Date(),
                expectedDate: new Date(Date.now() + 10 * 24 * 60 * 60 * 1000),
                totalAmount: 12000,
                items: {
                    create: [
                        {
                            productId: products[6].id,
                            quantity: 100,
                            unitCost: 80,
                            lineTotal: 8000
                        },
                        {
                            productId: products[7].id,
                            quantity: 80,
                            unitCost: 50,
                            lineTotal: 4000
                        }
                    ]
                }
            }
        })
    ]);
    console.log('✅ Created purchase orders');
    // Create WIP Batches
    const wipBatches = await Promise.all([
        prisma.wIPBatch.create({
            data: {
                name: 'Assembly Batch',
                batchNo: 'WIP-2024-001',
                status: 'IN_PROGRESS',
                startDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
                expectedCompletion: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
                priority: 'HIGH',
                inputs: {
                    create: [
                        {
                            productId: products[0].id,
                            plannedQuantity: 100,
                            completedQuantity: 60
                        }
                    ]
                }
            }
        }),
        prisma.wIPBatch.create({
            data: {
                name: 'Packaging Batch',
                batchNo: 'WIP-2024-002',
                status: 'PENDING',
                startDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000),
                expectedCompletion: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
                priority: 'MEDIUM',
                inputs: {
                    create: [
                        {
                            productId: products[1].id,
                            plannedQuantity: 80,
                            completedQuantity: 0
                        }
                    ]
                }
            }
        })
    ]);
    console.log('✅ Created WIP batches');
    // Create ARIA Reorder Suggestions
    const ariaSuggestions = await Promise.all([
        prisma.ariaReorderSuggestion.create({
            data: {
                productId: products[2].id,
                supplierId: suppliers[1].id,
                suggestedQty: 50,
                reasoning: 'Stock below reorder point (75)',
                status: 'PENDING',
                createdAt: new Date()
            }
        }),
        prisma.ariaReorderSuggestion.create({
            data: {
                productId: products[3].id,
                supplierId: suppliers[1].id,
                suggestedQty: 40,
                reasoning: 'Projected stockout in 14 days',
                status: 'PENDING',
                createdAt: new Date()
            }
        })
    ]);
    console.log('✅ Created ARIA suggestions');
    // Create Demand Forecasts
    const forecasts = await Promise.all([
        prisma.demandForecast.create({
            data: {
                productId: products[0].id,
                forecastDate: new Date(),
                predicted30: 120,
                predicted60: 250,
                predicted90: 380,
                confidence: 0.85,
                safetyStock: 100,
                reorderPoint: 150,
                modelVersion: 'v1.0'
            }
        }),
        prisma.demandForecast.create({
            data: {
                productId: products[2].id,
                forecastDate: new Date(),
                predicted30: 80,
                predicted60: 160,
                predicted90: 240,
                confidence: 0.78,
                safetyStock: 50,
                reorderPoint: 75,
                stockoutDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000),
                modelVersion: 'v1.0'
            }
        })
    ]);
    console.log('✅ Created demand forecasts');
    // Create Initial Blockchain Ledger Entries
    const crypto = require('crypto');
    let blockIndex = 0;
    let previousHash = 'GENESIS';
    const ledgerEvents = [
        { type: 'PRODUCT_CREATED', entity: 'Product', entityId: products[0].id, desc: 'Initial product creation' },
        { type: 'PRODUCT_CREATED', entity: 'Product', entityId: products[2].id, desc: 'Initial product creation' },
        { type: 'SALES_ORDER_CREATED', entity: 'SalesOrder', entityId: salesOrders[0].id, desc: 'Sales order created' },
        { type: 'PURCHASE_ORDER_RECEIVED', entity: 'PurchaseOrder', entityId: purchaseOrders[0].id, desc: 'Purchase order received' },
        { type: 'INVENTORY_ADJUSTED', entity: 'Product', entityId: products[0].id, desc: 'Stock adjustment after receipt' }
    ];
    for (const event of ledgerEvents) {
        const dataPayload = JSON.stringify({
            blockIndex,
            eventType: event.type,
            entityType: event.entity,
            entityId: event.entityId,
            description: event.desc,
            timestamp: new Date().toISOString()
        });
        const dataHash = crypto.createHash('sha256').update(dataPayload).digest('hex');
        const merkleRoot = crypto.createHash('sha256').update(dataHash + previousHash).digest('hex');
        await prisma.ledgerEntry.create({
            data: {
                blockIndex,
                eventType: event.type,
                entityType: event.entity,
                entityId: event.entityId,
                description: event.desc,
                dataHash,
                previousHash,
                merkleRoot,
                isVerified: true
            }
        });
        previousHash = dataHash;
        blockIndex++;
    }
    console.log('✅ Created blockchain ledger entries');
    console.log('🎉 Seed completed successfully!');
    console.log('');
    console.log('📊 Summary:');
    console.log(`  - Users: 2`);
    console.log(`  - Suppliers: 4`);
    console.log(`  - Customers: 3`);
    console.log(`  - Products: 8`);
    console.log(`  - Sales Orders: 3`);
    console.log(`  - Purchase Orders: 3`);
    console.log(`  - WIP Batches: 2`);
    console.log(`  - ARIA Suggestions: 2`);
    console.log(`  - Demand Forecasts: 2`);
    console.log(`  - Ledger Entries: 5`);
    console.log(`  - Inventory Snapshots: 240`);
}
main()
    .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
