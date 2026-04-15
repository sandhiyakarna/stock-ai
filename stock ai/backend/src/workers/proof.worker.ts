import { Queue, Worker } from 'bullmq';
import { PrismaClient } from '@prisma/client';
import { writeToLedger, LedgerEventPayload } from '../blockchain/ledger';

const prisma = new PrismaClient();

// Create queue for PROOF ledger writes
const proofQueue = new Queue('proof-ledger', {
  connection: {
    host: 'localhost',
    port: 6379
  }
});

/**
 * PROOF Blockchain Ledger Worker
 * Processes ledger writes asynchronously
 * Ensures all inventory mutations are recorded in the blockchain
 */
class ProofWorker {
  private worker: Worker;

  constructor() {
    this.worker = new Worker(
      'proof-ledger',
      async (job) => {
        const payload = job.data as LedgerEventPayload;
        
        console.log(`[PROOF Worker] Writing ledger entry for ${payload.eventType}`);
        
        let retries = 0;
        const maxRetries = 10;
        
        while (retries < maxRetries) {
          try {
            const entry = await writeToLedger(payload);
            console.log(`[PROOF Worker] Ledger entry written: block ${entry.blockIndex}`);
            return entry;
          } catch (error) {
            retries++;
            console.error(`[PROOF Worker] Error (attempt ${retries}/${maxRetries}):`, error);
            
            if (retries >= maxRetries) {
              // Persist to dead-letter table
              console.error('[PROOF Worker] Max retries reached, persisting to dead-letter');
              await prisma.$executeRaw`
                INSERT INTO proof_dead_letter (event_type, entity_type, entity_id, description, payload, error_message, created_at)
                VALUES (${payload.eventType}, ${payload.entityType}, ${payload.entityId}, ${payload.description}, ${JSON.stringify(payload)}, ${(error as any).message}, NOW())
              `;
              throw error;
            }
            
            // Exponential backoff
            await new Promise(resolve => setTimeout(resolve, Math.pow(2, retries) * 1000));
          }
        }
      },
      {
        connection: {
          host: 'localhost',
          port: 6379
        },
        concurrency: 5
      }
    );

    this.worker.on('completed', (job) => {
      console.log(`[PROOF Worker] Job ${job.id} completed`);
    });

    this.worker.on('failed', (job, err) => {
      console.error(`[PROOF Worker] Job ${job?.id} failed:`, err);
    });

    console.log('[PROOF Worker] Started');
  }

  /**
   * Add a ledger write job to the queue
   */
  static async addJob(payload: LedgerEventPayload) {
    await proofQueue.add('ledger-write', payload, {
      attempts: 10,
      backoff: {
        type: 'exponential',
        delay: 1000
      }
    });
  }
}

// Start worker if this file is run directly
if (require.main === module) {
  new ProofWorker();
}

export { ProofWorker };
