import { isPostgresActive, getPostgresPool } from '../models/postgres.js';
import { db } from '../models/db.js';
export class SupportService {
    static async createTicket(input, user) {
        const tenantId = input.tenantId || user?.tenantId || 'CLI-1001';
        let tenantName = input.tenantName || user?.tenantName || '';
        // If tenant name not provided, query client_tenants
        if (!tenantName && isPostgresActive()) {
            try {
                const pool = getPostgresPool();
                const tRes = await pool.query(`SELECT business_name FROM client_tenants WHERE id = $1 LIMIT 1`, [tenantId]);
                if (tRes.rows.length > 0) {
                    tenantName = tRes.rows[0].business_name;
                }
            }
            catch {
                // fallback
            }
        }
        if (!tenantName)
            tenantName = 'Inventory Store Client';
        const rand = Math.floor(1000 + Math.random() * 9000);
        const id = `TCK-INV-${rand}`;
        const ticketNumber = id;
        const priorityNorm = (input.priority || 'medium').toLowerCase();
        // Calculate SLA due timestamp based on priority
        const hours = priorityNorm === 'urgent' ? 2 : priorityNorm === 'high' ? 4 : priorityNorm === 'medium' ? 24 : 48;
        const slaDueAt = new Date(Date.now() + hours * 60 * 60 * 1000);
        const ticketRecord = {
            id,
            ticket_number: ticketNumber,
            tenant_id: tenantId,
            tenant_name: tenantName,
            product_type: 'inventory',
            client_name: input.name || user?.name || 'Store Owner',
            client_email: input.email || user?.email || '',
            client_phone: input.phone || user?.phone || '',
            role_name: input.role || user?.roleName || 'Store Owner',
            category: input.category || 'General Operations',
            functionality: input.functionality || '',
            specific_issue: input.specificIssue || '',
            related_id: input.relatedId || '',
            subject: input.subject || 'Support Ticket',
            description: input.description || '',
            priority: priorityNorm,
            status: 'Open',
            assigned_to: 'Vikram Patel',
            assigned_role: 'Support Agent (Hardware Tier 2)',
            assignment_notes: 'Auto-routed to Tier 2 Hardware & POS Store Engineering',
            sla_due_at: slaDueAt.toISOString(),
            screenshot_url: input.screenshotName || null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
        };
        if (isPostgresActive()) {
            try {
                const pool = getPostgresPool();
                await pool.query(`INSERT INTO support_tickets (
            id, ticket_number, tenant_id, tenant_name, product_type,
            client_name, client_email, client_phone, role_name,
            category, functionality, specific_issue, related_id,
            subject, description, priority, status,
            assigned_to, assigned_role, assignment_notes,
            sla_due_at, screenshot_url, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5,
            $6, $7, $8, $9,
            $10, $11, $12, $13,
            $14, $15, $16, $17,
            $18, $19, $20,
            $21, $22, NOW(), NOW()
          )`, [
                    ticketRecord.id,
                    ticketRecord.ticket_number,
                    ticketRecord.tenant_id,
                    ticketRecord.tenant_name,
                    ticketRecord.product_type,
                    ticketRecord.client_name,
                    ticketRecord.client_email,
                    ticketRecord.client_phone,
                    ticketRecord.role_name,
                    ticketRecord.category,
                    ticketRecord.functionality,
                    ticketRecord.specific_issue,
                    ticketRecord.related_id,
                    ticketRecord.subject,
                    ticketRecord.description,
                    ticketRecord.priority,
                    ticketRecord.status,
                    ticketRecord.assigned_to,
                    ticketRecord.assigned_role,
                    ticketRecord.assignment_notes,
                    ticketRecord.sla_due_at,
                    ticketRecord.screenshot_url,
                ]);
            }
            catch (err) {
                console.warn('[SupportService.createTicket Postgres Error]:', err.message);
            }
        }
        // In-memory record sync
        const tickets = db.get('support_tickets') || [];
        tickets.unshift(ticketRecord);
        db.set('support_tickets', tickets);
        return ticketRecord;
    }
    static async getTickets(tenantId) {
        if (isPostgresActive()) {
            try {
                const pool = getPostgresPool();
                const query = tenantId && tenantId !== 'all'
                    ? `SELECT * FROM support_tickets WHERE tenant_id = $1 ORDER BY created_at DESC`
                    : `SELECT * FROM support_tickets ORDER BY created_at DESC`;
                const params = tenantId && tenantId !== 'all' ? [tenantId] : [];
                const res = await pool.query(query, params);
                return res.rows;
            }
            catch (err) {
                console.warn('[SupportService.getTickets Postgres Error]:', err.message);
            }
        }
        const tickets = db.get('support_tickets') || [];
        if (tenantId && tenantId !== 'all') {
            return tickets.filter((t) => t.tenant_id === tenantId);
        }
        return tickets;
    }
}
