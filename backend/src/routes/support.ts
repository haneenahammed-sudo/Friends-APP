import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser, requireRole } from '../middleware/auth.js';
import { store } from '../store/platformStore.js';
import type { SupportMessage, SupportTicket } from '../types/index.js';

const CreateSupportTicketSchema = z.object({
  channel: z.enum(['TEXT', 'CALL']),
  subject: z.string().min(3).max(200),
  initialMessage: z.string().max(2000).optional(),
});

const SendMessageSchema = z.object({
  message: z.string().min(1).max(2000),
});

export async function supportRoutes(app: FastifyInstance) {
  // Normal, Celebrity, or Organisation user initiates a Support Call or Text ticket
  app.post(
    '/support/tickets',
    { preHandler: [authenticate, requireRole('NORMAL', 'CELEBRITY', 'ORGANISATION')] },
    async (request, reply) => {
      const user = await getAuthenticatedUser(request);
      const body = CreateSupportTicketSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: body.error.flatten() });
      }

      const roomName = body.data.channel === 'CALL' ? `support-${crypto.randomUUID()}` : undefined;
      const ticket: SupportTicket = {
        id: crypto.randomUUID(),
        requesterId: user.id,
        requesterRole: user.role,
        channel: body.data.channel,
        subject: body.data.subject,
        status: 'OPEN',
        roomName,
        createdAt: new Date().toISOString(),
      };
      const messages: SupportMessage[] = [];
      if (body.data.initialMessage) {
        messages.push({
          id: crypto.randomUUID(),
          ticketId: ticket.id,
          senderId: user.id,
          message: body.data.initialMessage,
          createdAt: new Date().toISOString(),
        });
      }
      await store.transaction(async (db) => {
        await db.supportTickets.put(ticket.id, ticket);
        for (const message of messages) await db.supportMessages.put(message.id, message);
      });

      return reply.code(201).send({
        ticket,
        ...(roomName ? { rtcToken: `dev-support-token-${roomName}` } : {}),
      });
    }
  );

  // View tickets (requesters see their own; Customer Care & Super Admin see all)
  app.get('/support/tickets', { preHandler: [authenticate] }, async (request) => {
    const user = await getAuthenticatedUser(request);
    const allTickets = await store.supportTickets.list();
    const tickets =
      user.role === 'CUSTOMER_CARE' || user.role === 'SUPER_ADMIN'
        ? allTickets
        : allTickets.filter((t) => t.requesterId === user.id);

    return { tickets };
  });

  // Get messages in a ticket
  app.get('/support/tickets/:ticketId/messages', { preHandler: [authenticate] }, async (request, reply) => {
    const user = await getAuthenticatedUser(request);
    const { ticketId } = request.params as { ticketId: string };
    const ticket = await store.supportTickets.get(ticketId);
    if (!ticket) return reply.code(404).send({ error: 'Ticket not found' });

    if (
      ticket.requesterId !== user.id &&
      user.role !== 'CUSTOMER_CARE' &&
      user.role !== 'SUPER_ADMIN'
    ) {
      return reply.code(403).send({ error: 'Forbidden' });
    }

    return {
      ticket,
      messages: (await store.supportMessages.list()).filter((m) => m.ticketId === ticketId),
    };
  });

  // Send a text message on a support ticket
  app.post('/support/tickets/:ticketId/messages', { preHandler: [authenticate] }, async (request, reply) => {
    const user = await getAuthenticatedUser(request);
    const { ticketId } = request.params as { ticketId: string };
    const ticket = await store.supportTickets.get(ticketId);
    if (!ticket) return reply.code(404).send({ error: 'Ticket not found' });

    if (
      ticket.requesterId !== user.id &&
      user.role !== 'CUSTOMER_CARE' &&
      user.role !== 'SUPER_ADMIN'
    ) {
      return reply.code(403).send({ error: 'Forbidden' });
    }

    const body = SendMessageSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.flatten() });

    const msg: SupportMessage = {
      id: crypto.randomUUID(),
      ticketId,
      senderId: user.id,
      message: body.data.message,
      createdAt: new Date().toISOString(),
    };
    await store.supportMessages.put(msg.id, msg);

    if (user.role === 'CUSTOMER_CARE' && ticket.status === 'OPEN') {
      ticket.status = 'IN_PROGRESS';
      ticket.agentId = user.id;
      await store.supportTickets.put(ticket.id, ticket);
    }

    return reply.code(201).send({ message: msg });
  });

  // Customer Care resolves a ticket
  app.patch(
    '/support/tickets/:ticketId/resolve',
    { preHandler: [authenticate, requireRole('CUSTOMER_CARE', 'SUPER_ADMIN')] },
    async (request, reply) => {
      const { ticketId } = request.params as { ticketId: string };
      const ticket = await store.supportTickets.get(ticketId);
      if (!ticket) return reply.code(404).send({ error: 'Ticket not found' });
      ticket.status = 'RESOLVED';
      await store.supportTickets.put(ticket.id, ticket);
      return { ticket };
    }
  );
}
