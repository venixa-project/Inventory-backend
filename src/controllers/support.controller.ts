import { Response, NextFunction } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware.js';
import { SupportService } from '../services/support.service.js';

export class SupportController {
  public static async createTicket(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const ticket = await SupportService.createTicket(req.body, req.user);
      res.status(201).json({
        success: true,
        message: `Support ticket #${ticket.ticket_number} created successfully.`,
        data: ticket,
      });
    } catch (err) {
      next(err);
    }
  }

  public static async getTickets(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const tenantId = (req.query.tenantId as string) || req.user?.tenantId;
      const tickets = await SupportService.getTickets(tenantId);
      res.json({
        success: true,
        count: tickets.length,
        data: tickets,
      });
    } catch (err) {
      next(err);
    }
  }
}
