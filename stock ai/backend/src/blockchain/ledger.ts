import { PrismaClient } from '@prisma/client';
import { MerkleTree } from './merkle';
import crypto from 'crypto';

const prisma = new PrismaClient();

export interface LedgerEventPayload {
  eventType: string;
  entityType: string;
  entityId: string;
  description: string;
  quantityDelta?: number;
  valueDelta?: number;
  operatorId?: string;
  ipAddress?: string;
  deviceInfo?: string;
}

/**
 * Write an event to the PROOF blockchain ledger
 * This is async and should be queued via BullMQ
 */
export async function writeToLedger(event: LedgerEventPayload): Promise<any> {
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
    const dataHash = crypto.createHash('sha256').update(dataPayload).digest('hex');

    // Build Merkle tree with current data hash and previous hash
    const merkleTree = new MerkleTree([dataHash, previousHash]);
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
  } catch (error) {
    console.error('Error writing to PROOF ledger:', error);
    throw error;
  }
}

/**
 * Verify entire blockchain chain integrity
 * Recomputes all hashes and checks chain continuity
 */
export async function verifyChain(): Promise<{ isValid: boolean; brokenAt?: number; totalBlocks: number }> {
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

      const computedHash = crypto.createHash('sha256').update(dataPayload).digest('hex');

      if (computedHash !== entry.dataHash) {
        return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
      }

      // Verify Merkle root
      const merkleTree = new MerkleTree([entry.dataHash, entry.previousHash]);
      merkleTree.buildTree();
      const computedMerkleRoot = merkleTree.getRoot();

      if (computedMerkleRoot !== entry.merkleRoot) {
        return { isValid: false, brokenAt: entry.blockIndex, totalBlocks: entries.length };
      }

      previousHash = entry.dataHash;
    }

    return { isValid: true, totalBlocks: entries.length };
  } catch (error) {
    console.error('Error verifying PROOF chain:', error);
    throw error;
  }
}

/**
 * Get ledger entries for a specific entity (product, order, etc.)
 */
export async function getEntityHistory(
  entityType: string,
  entityId: string,
  limit: number = 50
): Promise<any[]> {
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
export async function getLedgerByDateRange(
  startDate: Date,
  endDate: Date,
  eventType?: string
): Promise<any[]> {
  const where: any = {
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
