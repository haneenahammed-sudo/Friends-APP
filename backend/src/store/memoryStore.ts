import crypto from 'node:crypto';
import type {
  AdminAuditLog,
  AppEvent,
  CallSession,
  CelebrityMedia,
  CelebrityProfile,
  OrganisationProfile,
  SupportMessage,
  SupportTicket,
  TicketBooking,
  User,
  UserRestrictions,
} from '../types/index.js';

export function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export const DEFAULT_RESTRICTIONS: UserRestrictions = {
  can_random_call: true,
  can_call_celebrities: true,
  can_book_events: true,
  can_create_events: true,
  can_upload_media: true,
};

export interface OtpEntry {
  code: string;
  expiresAt: number;
}

class MemoryStore {
  users = new Map<string, User>();
  otps = new Map<string, OtpEntry>();
  celebrities = new Map<string, CelebrityProfile>();
  celebrityMedia = new Map<string, CelebrityMedia[]>();
  organisations = new Map<string, OrganisationProfile>();
  events = new Map<string, AppEvent>();
  bookings = new Map<string, TicketBooking>();
  callSessions = new Map<string, CallSession>();
  blocks = new Map<string, Set<string>>();
  matchQueue: Array<{ userId: string; enqueuedAt: number }> = [];
  supportTickets = new Map<string, SupportTicket>();
  supportMessages = new Map<string, SupportMessage[]>();
  auditLogs: AdminAuditLog[] = [];

  constructor() {
    // Demo identities must never exist in a production process.
    if (process.env.NODE_ENV !== 'production') this.seed();
  }

  private seed() {
    const now = new Date().toISOString();

    const normalId = '11111111-1111-1111-1111-111111111111';
    const celebId = '22222222-2222-2222-2222-222222222222';
    const orgId = '33333333-3333-3333-3333-333333333333';
    const careId = '44444444-4444-4444-4444-444444444444';
    const adminId = '55555555-5555-5555-5555-555555555555';

    this.users.set(normalId, {
      id: normalId,
      phoneNumber: '+15550000001',
      username: 'alex',
      passwordHash: hashPassword('Friends@123'),
      displayName: 'Alex (Normal User)',
      role: 'NORMAL',
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: false,
      createdAt: now,
    });

    this.users.set(celebId, {
      id: celebId,
      phoneNumber: '+15550000002',
      username: 'maya_star',
      passwordHash: hashPassword('Friends@123'),
      displayName: 'Maya Star',
      role: 'CELEBRITY',
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: true,
      createdAt: now,
    });

    this.celebrities.set(celebId, {
      userId: celebId,
      stageName: 'Maya Star',
      bio: 'Music artist & live creator. Available for Premium fan calls.',
      verifiedStatus: 'APPROVED',
      isAvailableForCalls: true,
    });

    this.celebrityMedia.set(celebId, [
      {
        id: crypto.randomUUID(),
        celebrityId: celebId,
        mediaType: 'PHOTO',
        mediaUrl: 'https://picsum.photos/seed/maya1/800/800',
        caption: 'Backstage before tonight’s show!',
        createdAt: now,
      },
      {
        id: crypto.randomUUID(),
        celebrityId: celebId,
        mediaType: 'VIDEO',
        mediaUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        thumbnailUrl: 'https://picsum.photos/seed/maya2/800/450',
        caption: 'Rehearsal clip for fans',
        createdAt: now,
      },
    ]);

    this.users.set(orgId, {
      id: orgId,
      phoneNumber: '+15550000003',
      username: 'horizon_events',
      passwordHash: hashPassword('Friends@123'),
      displayName: 'Horizon Events Co.',
      role: 'ORGANISATION',
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: false,
      createdAt: now,
    });

    this.organisations.set(orgId, {
      userId: orgId,
      companyName: 'Horizon Events Co.',
      description: 'Live concerts, comedy nights, and community festivals.',
      verifiedStatus: 'APPROVED',
    });

    const eventId = '66666666-6666-6666-6666-666666666666';
    this.events.set(eventId, {
      id: eventId,
      organisationId: orgId,
      title: 'Sunset Music & Friends Fest',
      description: 'An open-air evening of indie music, food trucks, and live meetups.',
      venueName: 'Bayfront Amphitheater',
      city: 'San Francisco',
      latitude: 37.7749,
      longitude: -122.4194,
      startAt: new Date(Date.now() + 86400000 * 7).toISOString(),
      endAt: new Date(Date.now() + 86400000 * 7 + 14400000).toISOString(),
      ticketTiers: [
        {
          id: '77777777-7777-7777-7777-777777777771',
          name: 'General Admission',
          priceCents: 2500,
          currency: 'USD',
          totalQuantity: 200,
          remainingQuantity: 200,
        },
        {
          id: '77777777-7777-7777-7777-777777777772',
          name: 'VIP Lounge',
          priceCents: 7500,
          currency: 'USD',
          totalQuantity: 50,
          remainingQuantity: 50,
        },
      ],
      createdAt: now,
    });

    this.users.set(careId, {
      id: careId,
      phoneNumber: '+15550000004',
      username: 'sam_care',
      passwordHash: hashPassword('Care@12345'),
      displayName: 'Sam (Customer Care)',
      role: 'CUSTOMER_CARE',
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: false,
      createdAt: now,
    });

    this.users.set(adminId, {
      id: adminId,
      phoneNumber: '+15550000005',
      username: 'superadmin',
      passwordHash: hashPassword('Admin@12345'),
      displayName: 'Super Admin',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      restrictions: { ...DEFAULT_RESTRICTIONS },
      isPremium: true,
      createdAt: now,
    });
  }

  findUserByPhone(phoneNumber: string): User | undefined {
    for (const user of this.users.values()) {
      if (user.phoneNumber === phoneNumber) return user;
    }
    return undefined;
  }

  findUserByUsername(username: string): User | undefined {
    const normalized = username.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.username?.toLowerCase() === normalized) return user;
    }
    return undefined;
  }

  isBlocked(userA: string, userB: string): boolean {
    return (
      Boolean(this.blocks.get(userA)?.has(userB)) ||
      Boolean(this.blocks.get(userB)?.has(userA))
    );
  }
}

export const store = new MemoryStore();
