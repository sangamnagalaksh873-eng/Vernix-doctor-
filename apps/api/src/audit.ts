import { Router } from 'express';
import { asyncRoute } from './asyncRoute.js';
import { authenticate, requireRole } from './auth.js';
import { verifyAuditChain } from './auditChain.js';

export const auditRouter = Router();

auditRouter.get(
  '/verify',
  authenticate,
  requireRole('ADMIN'),
  asyncRoute(async (_request, response) => {
    response.set('Cache-Control', 'no-store, private');
    response.json(await verifyAuditChain());
  }),
);
