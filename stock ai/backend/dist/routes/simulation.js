"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = simulationRoutes;
const axios_1 = __importDefault(require("axios"));
async function simulationRoutes(fastify) {
    // POST /api/v1/simulation/run
    fastify.post('/run', async (request, reply) => {
        const { scenario, params, currentInventory, pendingOrders } = request.body;
        try {
            // Forward to AI Engine
            const aiEngineUrl = process.env.AI_ENGINE_URL || 'http://localhost:8000';
            const response = await axios_1.default.post(`${aiEngineUrl}/simulation/run`, {
                scenario,
                params,
                currentInventory,
                pendingOrders
            });
            return {
                success: true,
                simulationOnly: true,
                data: response.data
            };
        }
        catch (error) {
            return reply.code(500).send({
                success: false,
                error: error.response?.data?.message || error.message,
                code: 'SIMULATION_FAILED'
            });
        }
    });
}
