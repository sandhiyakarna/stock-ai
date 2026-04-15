"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = authenticate;
exports.authorize = authorize;
async function authenticate(request, reply) {
    try {
        await request.jwtVerify();
    }
    catch (err) {
        reply.code(401).send({
            success: false,
            error: 'Unauthorized - Invalid or expired token',
            code: 'UNAUTHORIZED'
        });
    }
}
function authorize(...allowedRoles) {
    return async (request, reply) => {
        const user = request.user;
        if (!user) {
            reply.code(401).send({
                success: false,
                error: 'Unauthorized',
                code: 'UNAUTHORIZED'
            });
            return;
        }
        if (!allowedRoles.includes(user.role)) {
            reply.code(403).send({
                success: false,
                error: 'Forbidden - Insufficient permissions',
                code: 'FORBIDDEN'
            });
            return;
        }
    };
}
