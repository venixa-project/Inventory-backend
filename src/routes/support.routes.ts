import { Router } from 'express';
import { SupportController } from '../controllers/support.controller.js';
import { authenticateToken } from '../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticateToken);

router.post('/tickets', SupportController.createTicket);
router.get('/tickets', SupportController.getTickets);

export default router;
