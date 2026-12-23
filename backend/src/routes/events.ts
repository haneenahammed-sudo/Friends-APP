import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, getAuthenticatedUser, requireRestriction, requireRole } from '../middleware/auth.js';
import { store } from '../store/platformStore.js';
import type { AppEvent, TicketBooking } from '../types/index.js';

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const CreateEventSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().min(10),
  venueName: z.string().min(2).max(200),
  city: z.string().min(2).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  startAt: z.string(),
  endAt: z.string(),
  ticketTiers: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        priceCents: z.number().int().min(0),
        currency: z.string().default('USD'),
        totalQuantity: z.number().int().positive(),
      })
    )
    .min(1),
});

const BookTicketSchema = z.object({
  tierId: z.string(),
  quantity: z.number().int().min(1).max(10),
});

export async function eventsRoutes(app: FastifyInstance) {
  // Location-based event discovery
  app.get('/events', { preHandler: [authenticate] }, async (request) => {
    const query = request.query as {
      lat?: string;
      lng?: string;
      radiusKm?: string;
      city?: string;
    };

    const lat = query.lat ? Number(query.lat) : undefined;
    const lng = query.lng ? Number(query.lng) : undefined;
    const radiusKm = query.radiusKm ? Number(query.radiusKm) : 50;

    let results = (await store.events.list()).map((event) => {
      const distanceKm =
        lat !== undefined && lng !== undefined && !Number.isNaN(lat) && !Number.isNaN(lng)
          ? Number(haversineKm(lat, lng, event.latitude, event.longitude).toFixed(2))
          : null;
      return { ...event, distanceKm };
    });

    if (query.city) {
      const cityLower = query.city.toLowerCase();
      results = results.filter((e) => e.city.toLowerCase().includes(cityLower));
    }

    if (lat !== undefined && lng !== undefined) {
      results = results
        .filter((e) => e.distanceKm !== null && e.distanceKm <= radiusKm)
        .sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
    }

    return { events: results };
  });

  // Organisation creates an event
  app.post(
    '/events',
    { preHandler: [authenticate, requireRole('ORGANISATION'), requireRestriction('can_create_events')] },
    async (request, reply) => {
      const user = await getAuthenticatedUser(request);
      const org = await store.organisations.get(user.id);
      if (!org || org.verifiedStatus !== 'APPROVED') {
        return reply.code(403).send({
          error: 'Organisation account must be approved by Super Admin before listing events',
        });
      }

      const body = CreateEventSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: body.error.flatten() });
      }

      const newEvent: AppEvent = {
        id: crypto.randomUUID(),
        organisationId: user.id,
        title: body.data.title,
        description: body.data.description,
        venueName: body.data.venueName,
        city: body.data.city,
        latitude: body.data.latitude,
        longitude: body.data.longitude,
        startAt: body.data.startAt,
        endAt: body.data.endAt,
        ticketTiers: body.data.ticketTiers.map((t) => ({
          id: crypto.randomUUID(),
          name: t.name,
          priceCents: t.priceCents,
          currency: t.currency,
          totalQuantity: t.totalQuantity,
          remainingQuantity: t.totalQuantity,
        })),
        createdAt: new Date().toISOString(),
      };

      await store.events.put(newEvent.id, newEvent);
      return reply.code(201).send({ event: newEvent });
    }
  );

  // Normal User books tickets for an event
  app.post(
    '/events/:eventId/book',
    { preHandler: [authenticate, requireRole('NORMAL'), requireRestriction('can_book_events')] },
    async (request, reply) => {
      const user = await getAuthenticatedUser(request);
      const { eventId } = request.params as { eventId: string };
      const body = BookTicketSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ error: body.error.flatten() });
      const result = await store.transaction(async (db) => {
        const event = await db.events.get(eventId, true);
        if (!event) return { error: 'Event not found', status: 404 } as const;
        const tier = event.ticketTiers.find((t) => t.id === body.data.tierId);
        if (!tier) return { error: 'Ticket tier not found', status: 404 } as const;
        if (tier.remainingQuantity < body.data.quantity) return { error: 'Not enough tickets remaining', status: 409 } as const;
        tier.remainingQuantity -= body.data.quantity;
        const booking: TicketBooking = {
          id: crypto.randomUUID(), eventId: event.id, tierId: tier.id, userId: user.id,
          quantity: body.data.quantity, totalCents: tier.priceCents * body.data.quantity,
          qrCodeHash: crypto.randomBytes(16).toString('hex'), createdAt: new Date().toISOString(),
        };
        await db.events.put(event.id, event);
        await db.bookings.put(booking.id, booking);
        return { booking, eventTitle: event.title, tierName: tier.name };
      });
      if ('error' in result) return reply.code(result.status!).send({ error: result.error });

      return reply.code(201).send(result);
    }
  );

  app.get('/events/my-bookings', { preHandler: [authenticate] }, async (request) => {
    const user = await getAuthenticatedUser(request);
    const bookings = (await store.bookings.list()).filter((b) => b.userId === user.id);
    return { bookings };
  });
}
