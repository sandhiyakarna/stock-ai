"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = echoRoutes;
const axios_1 = __importDefault(require("axios"));
async function echoRoutes(fastify) {
    // POST /api/v1/echo/interpret
    fastify.post('/interpret', async (request, reply) => {
        const { text, userId } = request.body;
        try {
            // Forward to AI Engine for NLP parsing
            const aiEngineUrl = process.env.AI_ENGINE_URL || 'http://localhost:8000';
            const response = await axios_1.default.post(`${aiEngineUrl}/echo/parse`, {
                text,
                userId
            });
            const { intent, entities, confidence, confirmationMessage, action, params: actionParams } = response.data;
            // Map intent to backend action
            let actionResult = null;
            switch (intent) {
                case 'DISPATCH_ORDER':
                    // Implementation would call sales order dispatch logic
                    actionResult = { message: 'Dispatch order action would be executed' };
                    break;
                case 'CREATE_PURCHASE_ORDER':
                    // Implementation would call PO creation logic
                    actionResult = { message: 'Purchase order creation would be executed' };
                    break;
                case 'START_WIP_BATCH':
                    // Implementation would call WIP start logic
                    actionResult = { message: 'WIP batch start would be executed' };
                    break;
                case 'QUERY_STOCKOUT':
                case 'QUERY_INVENTORY_VALUE':
                case 'QUERY_ORDERS':
                case 'CHECK_STOCK':
                    // Read-only queries execute immediately
                    actionResult = { message: 'Query executed successfully' };
                    break;
                default:
                    actionResult = { message: 'Unknown intent' };
            }
            return {
                success: true,
                data: {
                    intent,
                    entities,
                    confidence,
                    confirmationMessage,
                    action,
                    actionResult
                }
            };
        }
        catch (error) {
            return reply.code(500).send({
                success: false,
                error: error.response?.data?.message || error.message,
                code: 'NLP_FAILED'
            });
        }
    });
}
