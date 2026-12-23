export type UserRole =
  | 'NORMAL'
  | 'CELEBRITY'
  | 'ORGANISATION'
  | 'CUSTOMER_CARE'
  | 'SUPER_ADMIN';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'BANNED';

export type VerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface UserRestrictions {
  can_random_call: boolean;
  can_call_celebrities: boolean;
  can_book_events: boolean;
  can_create_events: boolean;
  can_upload_media: boolean;
}

export interface User {
  id: string;
  phoneNumber: string;
  email?: string;
  emailVerifiedAt?: string;
  firebaseUid?: string;
  username?: string;
  passwordHash?: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  restrictions: UserRestrictions;
  isPremium: boolean;
  premiumExpiresAt?: string;
  createdAt: string;
}

export interface CelebrityProfile {
  userId: string;
  stageName: string;
  bio: string;
  avatarUrl?: string;
  verifiedStatus: VerificationStatus;
  isAvailableForCalls: boolean;
}

export interface CelebrityMedia {
  id: string;
  celebrityId: string;
  mediaType: 'PHOTO' | 'VIDEO';
  mediaUrl: string;
  thumbnailUrl?: string;
  caption?: string;
  createdAt: string;
}

export interface OrganisationProfile {
  userId: string;
  companyName: string;
  description: string;
  verifiedStatus: VerificationStatus;
}

export interface EventTicketTier {
  id: string;
  name: string;
  priceCents: number;
  currency: string;
  totalQuantity: number;
  remainingQuantity: number;
}

export interface AppEvent {
  id: string;
  organisationId: string;
  title: string;
  description: string;
  venueName: string;
  city: string;
  latitude: number;
  longitude: number;
  startAt: string;
  endAt: string;
  ticketTiers: EventTicketTier[];
  createdAt: string;
}

export interface TicketBooking {
  id: string;
  eventId: string;
  tierId: string;
  userId: string;
  quantity: number;
  totalCents: number;
  qrCodeHash: string;
  createdAt: string;
}

export interface CallSession {
  id: string;
  callType: 'RANDOM_FRIEND' | 'CELEBRITY_AUDIO' | 'CELEBRITY_VIDEO' | 'SUPPORT';
  roomName: string;
  callerId: string;
  calleeId: string;
  startedAt: string;
  endedAt?: string;
}

export interface SupportTicket {
  id: string;
  requesterId: string;
  requesterRole: UserRole;
  agentId?: string;
  channel: 'TEXT' | 'CALL';
  subject: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
  roomName?: string;
  createdAt: string;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderId: string;
  message: string;
  createdAt: string;
}

export interface AdminAuditLog {
  id: string;
  adminId: string;
  targetUserId: string;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
}
