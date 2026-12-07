import { SupportService } from '../services/support.service.js';
export class SupportController {
    static async createTicket(req, res, next) {
        try {
            const ticket = await SupportService.createTicket(req.body, req.user);
            res.status(201).json({
                success: true,
                message: `Support ticket #${ticket.ticket_number} created successfully.`,
                data: ticket,
            });
        }
        catch (err) {
            next(err);
        }
    }
    static async getTickets(req, res, next) {
        try {
            const tenantId = req.query.tenantId || req.user?.tenantId;
            const tickets = await SupportService.getTickets(tenantId);
            res.json({
                success: true,
                count: tickets.length,
                data: tickets,
            });
        }
        catch (err) {
            next(err);
        }
    }
}
