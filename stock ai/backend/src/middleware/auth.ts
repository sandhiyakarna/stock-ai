import { FastifyReply } from 'fastify';

export interface AuthenticatedRequest {
  userId: string;
  email: string;
  role: string;
}

export async function authenticate(
  request: any,
  reply: FastifyReply
) {
  try {
    await request.jwtVerify();
  } catch (err) {
    reply.code(401).send({
      success: false,
      error: 'Unauthorized - Invalid or expired token',
      code: 'UNAUTHORIZED'
    });
  }
}

export function authorize(...allowedRoles: string[]) {
  return async (request: any, reply: FastifyReply) => {
    const user = request.user as AuthenticatedRequest | undefined;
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
