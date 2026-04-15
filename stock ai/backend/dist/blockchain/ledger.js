"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.writeToLedger = writeToLedger;
exports.verifyChain = verifyChain;
exports.getEntityHistory = getEntityHistory;
exports.getLedgerByDateRange = getLedgerByDateRange;
const client_1 = require("@prisma/client");
const merkle_1 = require("./merkle");
const crypto_1 = __importDefault(require("crypto"));
const prisma = new client_1.PrismaClient();
/**
 * Write an event to the PROOF blockchain ledger
 * This is async and should be queued via BullMQ
 */
async function writeToLedger(event) {
    try {
        // Get last entry to maintain chain continuity
        const lastEntry = await prisma.ledgerEntry.findFirst({
            orderBy: { blockIndex: 'desc' }
        });
        const newBlockIndex = (lastEntry?.blockIndex ?? -1) + 1;
        const previousHash = lastEntry?.dataHash ?? 'GENESIS';
        // Create data payload for hashing
        const dataPayload = JSON.stringify({
            blockIndex: newBlockIndex,
            eventType: event.eventType,
            entityType: event.entityType,
            entityId: event.entityId,
            description: event.description,
            quantityDelta: event.quantityDelta,
            valueDelta: event.valueDelta,
            operatorId: event.operatorId,
            timestamp: new Date().toISOString()
        });
        // Compute data hash
        const dataHash = crypto_1.default.createHash('sha256').update(dataPayload).digest('hex');
        // Build Merkle tree with current data hash and previous hash
        const merkleTree = new merkle_1.MerkleTree([dataHash, previousHash]);
        merkleTree.buildTree();
        const merkleRoot = merkleTree.getRoot();
        // Write to database
        const ledgerEntry = await prisma.ledgerEntry.create({
            data: {
                blockIndex: newBlockIndex,
                eventType: event.eventType,
                entityType: event.entityType,
                entityId: event.entityId,
                description: event.description,
                quantityDelta: event.quantityDelta,
                valueDelta: event.valueDelta ?? null,
                operatorId: event.operatorId,
                ipAddress: event.ipAddress,
                deviceInfo: event.deviceInfo,
                dataHash,
                previousHash,
                merkleRoot,
                isVerified: true
            }
        });
        return ledgerEntry;
    }
    catch (error) {
        console.error('Error writing to PROOF ledger:', error);
        throw error;
    }
}
/**
 * Verify entire blockchain chain integrity
 * Recomputes all hashes and checks chain continuity
 */
async function verifyChain() {
    try {
        const entries = await prisma.ledgerEntry.findMany({
            orderBy: { blockIndex: 'asc' }
        });
        if (entries.length === 0) {
            return { isValid: true, totalBlocks: 0 };
        }
        let previousHash = 'GENESIS';
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            // Verify block index continuity
            if (entry.blockIndex !== i) {
                return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
            }
            // Verify previous hash chain
            if (entry.previousHash !== previousHash) {
                return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
            }
            // Recompute data hash
            const dataPayload = JSON.stringify({
                blockIndex: entry.blockIndex,
                eventType: entry.eventType,
                entityType: entry.entityType,
                entityId: entry.entityId,
                description: entry.description,
                quantityDelta: entry.quantityDelta,
                valueDelta: entry.valueDelta,
                operatorId: entry.operatorId,
                timestamp: entry.createdAt.toISOString()
            });
            const computedHash = crypto_1.default.createHash('sha256').update(dataPayload).digest('hex');
            if (computedHash !== entry.dataHash) {
                return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
            }
            // Verify Merkle root
            const merkleTree = new merkle_1.MerkleTree([entry.dataHash, entry.previousHash]);
            merkleTree.buildTree();
            const computedMerkleRoot = merkleTree.getRoot();
            if (computedMerkleRoot !== entry.merkleRoot) {
                return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
            }
            previousHash = entry.dataHash;
        }
        return { isValid: true, totalBlocks: entries.length };
    }
    catch (error) {
        console.error('Error verifying PROOF chain:', error);
        throw error;
    }
}
/**
 * Get ledger entries for a specific entity (product, order, etc.)
 */
async function getEntityHistory(entityType, entityId, limit = 50) {
    return prisma.ledgerEntry.findMany({
        where: {
            entityType,
            entityId
        },
        orderBy: { blockIndex: 'desc' },
        take: limit
    });
}
/**
 * Get ledger entries by date range
 */
async function getLedgerByDateRange(startDate, endDate, eventType) {
    const where = {
        createdAt: {
            gte: startDate,
            lte: endDate
        }
    };
    if (eventType) {
        where.eventType = eventType;
    }
    return prisma.ledgerEntry.findMany({
        where,
        orderBy: { blockIndex: 'desc' }
    });
}
