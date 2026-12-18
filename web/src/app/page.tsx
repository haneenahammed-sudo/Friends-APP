'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import {
  PhoneCall,
  Calendar,
  Star,
  Headphones,
  ShieldAlert,
  Crown,
  MapPin,
  Video,
  LogOut,
  Plus,
  CheckCircle2,
  Ban,
} from 'lucide-react';

type UserRole = 'NORMAL' | 'CELEBRITY' | 'ORGANISATION' | 'CUSTOMER_CARE' | 'SUPER_ADMIN';

interface User {
  id: string;
  phoneNumber: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED' | 'BANNED';
  isPremium: boolean;
  restrictions: Record<string, boolean>;
}

const DEMO_ACCOUNTS: Array<{ label: string; phone: string; role: UserRole }> = [
  { label: 'Normal User', phone: '+15550000001', role: 'NORMAL' },
  { label: 'Celebrity', phone: '+15550000002', role: 'CELEBRITY' },
  { label: 'Organisation', phone: '+15550000003', role: 'ORGANISATION' },
  { label: 'Customer Care', phone: '+15550000004', role: 'CUSTOMER_CARE' },
  { label: 'Super Admin', phone: '+15550000005', role: 'SUPER_ADMIN' },
];

export default function FriendsAppWeb() {
  const [token, setToken] = useState<string>('');
  const [user, setUser] = useState<User | null>(null);
  const [phoneNumber, setPhoneNumber] = useState('+15550000001');
  const [otpCode, setOtpCode] = useState('123456');
  const [otpSent, setOtpSent] = useState(false);
  const [registerRole, setRegisterRole] = useState<'NORMAL' | 'CELEBRITY' | 'ORGANISATION'>('NORMAL');
  const [displayName, setDisplayName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [activeTab, setActiveTab] = useState<'friends' | 'events' | 'celebrities' | 'support' | 'admin'>('friends');

  // Feature states
  const [matchState, setMatchState] = useState<'IDLE' | 'WAITING' | 'MATCHED'>('IDLE');
  const [matchPartner, setMatchPartner] = useState('');
  const [events, setEvents] = useState<any[]>([]);
  const [celebrities, setCelebrities] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);

  async function handleRequestOtp() {
    setStatusMsg('');
    try {
      const res = await apiFetch<{ devOtp?: string }>('/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber }),
      });
      setOtpSent(true);
      setStatusMsg(`OTP sent! ${res.devOtp ? `(Dev OTP: ${res.devOtp})` : ''}`);
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleQuickLogin(phone: string) {
    setStatusMsg('');
    try {
      await apiFetch('/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: phone }),
      });
      const res = await apiFetch<{ token: string; user: User }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: phone, otpCode: '123456' }),
      });
      setToken(res.token);
      setUser(res.user);
      if (res.user.role === 'SUPER_ADMIN') setActiveTab('admin');
      else if (res.user.role === 'CUSTOMER_CARE') setActiveTab('support');
      else if (res.user.role === 'ORGANISATION') setActiveTab('events');
      else if (res.user.role === 'CELEBRITY') setActiveTab('celebrities');
      else setActiveTab('friends');
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleVerifyOtp() {
    setStatusMsg('');
    try {
      const res = await apiFetch<{ token: string; user: User }>('/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber,
          otpCode,
          role: registerRole,
          displayName: displayName || undefined,
        }),
      });
      setToken(res.token);
      setUser(res.user);
      if (res.user.role === 'SUPER_ADMIN') setActiveTab('admin');
      else if (res.user.role === 'CUSTOMER_CARE') setActiveTab('support');
      else if (res.user.role === 'ORGANISATION') setActiveTab('events');
      else if (res.user.role === 'CELEBRITY') setActiveTab('celebrities');
      else setActiveTab('friends');
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function refreshData() {
    if (!token || !user) return;
    try {
      const [ev, cel, sup] = await Promise.all([
        apiFetch<{ events: any[] }>('/events?lat=37.7749&lng=-122.4194&radiusKm=100', {}, token),
        apiFetch<{ celebrities: any[] }>('/celebrities', {}, token),
        apiFetch<{ tickets: any[] }>('/support/tickets', {}, token),
      ]);
      setEvents(ev.events);
      setCelebrities(cel.celebrities);
      setTickets(sup.tickets);

      if (user.role === 'SUPER_ADMIN') {
        const adm = await apiFetch<{ users: User[] }>('/admin/users', {}, token);
        setAdminUsers(adm.users);
      }
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  useEffect(() => {
    refreshData();
  }, [token]);

  async function handleRandomConnect() {
    try {
      const res = await apiFetch<any>('/matchmaking/join', { method: 'POST' }, token);
      if (res.status === 'MATCHED') {
        setMatchState('MATCHED');
        setMatchPartner(res.partnerDisplayName);
      } else {
        setMatchState('WAITING');
      }
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleUpgradePremium() {
    const res = await apiFetch<{ user: User }>('/auth/upgrade-premium', { method: 'POST' }, token);
    setUser(res.user);
    setStatusMsg('Upgraded to Premium! You can now Audio & Video call Celebrities.');
  }

  async function handleCallCelebrity(celebId: string, mode: 'AUDIO' | 'VIDEO') {
    try {
      const res = await apiFetch<any>(
        `/celebrities/${celebId}/call`,
        { method: 'POST', body: JSON.stringify({ mode }) },
        token
      );
      setStatusMsg(`Connected ${mode} call in room: ${res.session.roomName}`);
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleBookEvent(eventId: string, tierId: string) {
    try {
      const res = await apiFetch<any>(
        `/events/${eventId}/book`,
        { method: 'POST', body: JSON.stringify({ tierId, quantity: 1 }) },
        token
      );
      setStatusMsg(`Ticket booked! QR Hash: ${res.booking.qrCodeHash}`);
      refreshData();
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleCreateSupport(channel: 'CALL' | 'TEXT') {
    try {
      const res = await apiFetch<any>(
        '/support/tickets',
        {
          method: 'POST',
          body: JSON.stringify({
            channel,
            subject: `${channel} Support Request`,
            initialMessage: 'Hello Customer Care, I need assistance.',
          }),
        },
        token
      );
      setStatusMsg(
        channel === 'CALL'
          ? `Support call room ready: ${res.ticket.roomName}`
          : `Support chat ticket #${res.ticket.id.slice(0, 8)} created`
      );
      refreshData();
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleBanUser(targetId: string, status: 'ACTIVE' | 'BANNED') {
    await apiFetch(
      `/admin/users/${targetId}/status`,
      { method: 'PATCH', body: JSON.stringify({ status, reason: 'Admin moderation' }) },
      token
    );
    refreshData();
  }

  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <h1 className="text-2xl font-bold text-white">Friends App</h1>
          <p className="mt-1 text-sm text-slate-400">
            Click any role below for instant dummy login (or use Phone + OTP below)
          </p>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.phone}
                onClick={() => handleQuickLogin(acc.phone)}
                className="rounded-lg border border-indigo-500/40 bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-600 hover:text-white transition"
              >
                {acc.label} →
              </button>
            ))}
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <label className="block text-xs text-slate-400">Mobile Number</label>
              <input
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            {otpSent && (
              <>
                <div>
                  <label className="block text-xs text-slate-400">OTP Code</label>
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400">New Account Role</label>
                    <select
                      value={registerRole}
                      onChange={(e) => setRegisterRole(e.target.value as any)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    >
                      <option value="NORMAL">Normal User</option>
                      <option value="CELEBRITY">Celebrity</option>
                      <option value="ORGANISATION">Organisation</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400">Display Name</label>
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Optional"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex gap-3">
              <button
                onClick={handleRequestOtp}
                className="flex-1 rounded-lg bg-slate-800 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
              >
                Send OTP
              </button>
              <button
                onClick={handleVerifyOtp}
                className="flex-1 rounded-lg bg-indigo-600 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
              >
                Verify & Login
              </button>
            </div>
            {statusMsg && <p className="text-xs text-amber-400">{statusMsg}</p>}
          </div>
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/70 px-6 py-4">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div>
            <h1 className="text-lg font-bold">Friends App</h1>
            <p className="text-xs text-slate-400">
              {user.displayName} • Role: <span className="text-indigo-400">{user.role}</span>
              {user.isPremium && <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">PREMIUM</span>}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {user.role === 'NORMAL' && !user.isPremium && (
              <button
                onClick={handleUpgradePremium}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                <Crown className="h-3.5 w-3.5" /> Upgrade Premium
              </button>
            )}
            <button
              onClick={() => {
                setUser(null);
                setToken('');
              }}
              className="flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <nav className="mx-auto flex max-w-6xl gap-2 px-6 pt-4">
        {user.role === 'NORMAL' && (
          <button onClick={() => setActiveTab('friends')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${activeTab === 'friends' ? 'bg-indigo-600' : 'bg-slate-900'}`}>
            <PhoneCall className="h-4 w-4" /> Random Friends
          </button>
        )}
        <button onClick={() => setActiveTab('events')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${activeTab === 'events' ? 'bg-indigo-600' : 'bg-slate-900'}`}>
          <Calendar className="h-4 w-4" /> Location Events
        </button>
        <button onClick={() => setActiveTab('celebrities')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${activeTab === 'celebrities' ? 'bg-indigo-600' : 'bg-slate-900'}`}>
          <Star className="h-4 w-4" /> Celebrities
        </button>
        <button onClick={() => setActiveTab('support')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${activeTab === 'support' ? 'bg-indigo-600' : 'bg-slate-900'}`}>
          <Headphones className="h-4 w-4" /> Customer Care
        </button>
        {user.role === 'SUPER_ADMIN' && (
          <button onClick={() => setActiveTab('admin')} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ${activeTab === 'admin' ? 'bg-indigo-600' : 'bg-slate-900'}`}>
            <ShieldAlert className="h-4 w-4" /> Super Admin
          </button>
        )}
      </nav>

      <main className="mx-auto max-w-6xl p-6">
        {statusMsg && (
          <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
            {statusMsg}
          </div>
        )}

        {activeTab === 'friends' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Randomly Connect Friends (Audio Call)</h2>
            <p className="mt-1 text-sm text-slate-400">
              Click below to join the waiting queue and connect with an available friend via live audio.
            </p>
            <div className="mt-6 flex items-center gap-4">
              <button
                onClick={handleRandomConnect}
                className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold hover:bg-emerald-500"
              >
                {matchState === 'WAITING' ? 'Waiting for a friend...' : 'Randomly Connect Friends'}
              </button>
              {matchState === 'MATCHED' && (
                <span className="text-sm text-emerald-400">
                  Connected via Audio with {matchPartner}!
                </span>
              )}
            </div>
          </section>
        )}

        {activeTab === 'events' && (
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Location-Based Events</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {events.map((ev) => (
                <div key={ev.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                  <div className="flex items-start justify-between">
                    <h3 className="text-lg font-semibold">{ev.title}</h3>
                    {ev.distanceKm !== null && (
                      <span className="flex items-center gap-1 text-xs text-indigo-400">
                        <MapPin className="h-3.5 w-3.5" /> {ev.distanceKm} km away
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-slate-400">{ev.description}</p>
                  <p className="mt-2 text-xs text-slate-500">
                    {ev.venueName}, {ev.city}
                  </p>
                  <div className="mt-4 space-y-2">
                    {ev.ticketTiers.map((tier: any) => (
                      <div key={tier.id} className="flex items-center justify-between rounded-lg bg-slate-950 p-2.5 text-sm">
                        <span>
                          {tier.name} — ${(tier.priceCents / 100).toFixed(2)} ({tier.remainingQuantity} left)
                        </span>
                        {user.role === 'NORMAL' && (
                          <button
                            onClick={() => handleBookEvent(ev.id, tier.id)}
                            className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium hover:bg-indigo-500"
                          >
                            Book Ticket
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'celebrities' && (
          <section className="space-y-4">
            <h2 className="text-xl font-semibold">Celebrities (Photos, Videos & Premium Calls)</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {celebrities.map((cel) => (
                <div key={cel.userId} className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-semibold">{cel.stageName}</h3>
                      <p className="text-xs text-slate-400">{cel.bio}</p>
                    </div>
                    <span className={`rounded px-2 py-0.5 text-xs ${cel.isAvailableForCalls ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                      {cel.isAvailableForCalls ? 'Online for Calls' : 'Offline'}
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {cel.media?.map((m: any) => (
                      <div key={m.id} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs">
                        <span className="font-semibold text-indigo-400">{m.mediaType}</span>
                        <p className="mt-1 truncate text-slate-400">{m.caption || m.mediaUrl}</p>
                      </div>
                    ))}
                  </div>
                  {user.role === 'NORMAL' && (
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => handleCallCelebrity(cel.userId, 'AUDIO')}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-2 text-xs font-semibold"
                      >
                        <PhoneCall className="h-3.5 w-3.5" /> Audio Call (Premium)
                      </button>
                      <button
                        onClick={() => handleCallCelebrity(cel.userId, 'VIDEO')}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-purple-600 py-2 text-xs font-semibold"
                      >
                        <Video className="h-3.5 w-3.5" /> Video Call (Premium)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'support' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Customer Care (Call & Text Support)</h2>
            {user.role !== 'CUSTOMER_CARE' && (
              <div className="mt-4 flex gap-3">
                <button
                  onClick={() => handleCreateSupport('CALL')}
                  className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium"
                >
                  <PhoneCall className="h-4 w-4" /> Call Customer Care
                </button>
                <button
                  onClick={() => handleCreateSupport('TEXT')}
                  className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium"
                >
                  <Plus className="h-4 w-4" /> Text Customer Care
                </button>
              </div>
            )}
            <div className="mt-6 space-y-2">
              {tickets.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg bg-slate-950 p-3 text-sm">
                  <div>
                    <span className="font-medium">{t.subject}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      [{t.channel}] • Role: {t.requesterRole}
                    </span>
                  </div>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-xs">{t.status}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'admin' && user.role === 'SUPER_ADMIN' && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Super Admin — Platform Control & Restrictions</h2>
            <div className="mt-4 space-y-2">
              {adminUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between rounded-lg bg-slate-950 p-3 text-sm">
                  <div>
                    <span className="font-medium">{u.displayName}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      {u.phoneNumber} • {u.role} • Status: {u.status}
                    </span>
                  </div>
                  {u.role !== 'SUPER_ADMIN' && (
                    <div className="flex gap-2">
                      {u.status === 'ACTIVE' ? (
                        <button
                          onClick={() => handleBanUser(u.id, 'BANNED')}
                          className="flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-xs"
                        >
                          <Ban className="h-3 w-3" /> Block User
                        </button>
                      ) : (
                        <button
                          onClick={() => handleBanUser(u.id, 'ACTIVE')}
                          className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Unblock
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
