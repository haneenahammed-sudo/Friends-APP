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
  Lock,
} from 'lucide-react';

type UserRole = 'NORMAL' | 'CELEBRITY' | 'ORGANISATION' | 'CUSTOMER_CARE' | 'SUPER_ADMIN';

interface User {
  id: string;
  phoneNumber: string;
  username?: string;
  displayName: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED' | 'BANNED';
  isPremium: boolean;
  restrictions: Record<string, boolean>;
}

export default function FriendsAppWeb() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  // Auth form states
  const [authMode, setAuthMode] = useState<'PASSWORD' | 'REGISTER' | 'VERIFY' | 'RESET'>('PASSWORD');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [signupRequestId, setSignupRequestId] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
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

  function setDefaultTabForRole(role: UserRole) {
    if (role === 'SUPER_ADMIN') setActiveTab('admin');
    else if (role === 'CUSTOMER_CARE') setActiveTab('support');
    else if (role === 'ORGANISATION') setActiveTab('events');
    else if (role === 'CELEBRITY') setActiveTab('celebrities');
    else setActiveTab('friends');
  }

  // Restore session from HttpOnly cookie on page load / refresh / back navigation
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<{ user: User }>('/auth/me');
        if (active && res.user) {
          setUser(res.user);
          setDefaultTabForRole(res.user.role);
        }
      } catch {
        // Not signed in yet
      } finally {
        if (active) setCheckingSession(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function refreshData(currentUser: User) {
    try {
      const [ev, cel, sup] = await Promise.all([
        apiFetch<{ events: any[] }>('/events?lat=37.7749&lng=-122.4194&radiusKm=100'),
        apiFetch<{ celebrities: any[] }>('/celebrities'),
        apiFetch<{ tickets: any[] }>('/support/tickets'),
      ]);
      setEvents(ev.events);
      setCelebrities(cel.celebrities);
      setTickets(sup.tickets);

      if (currentUser.role === 'SUPER_ADMIN') {
        const adm = await apiFetch<{ users: User[] }>('/admin/users');
        setAdminUsers(adm.users);
      }
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  useEffect(() => {
    if (user) {
      refreshData(user);
    }
  }, [user]);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/auth/login-password', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setUser(res.user);
      setDefaultTabForRole(res.user.role);
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      const res = await apiFetch<{ user: User }>('/auth/verify-email', {
        method: 'POST', body: JSON.stringify({ email, code: otpCode, requestId: signupRequestId }),
      });
      setUser(res.user);
      setPassword('');
      setDefaultTabForRole(res.user.role);
    } catch (err: any) { setStatusMsg(err.message); }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      if (!resetSent) {
        await apiFetch('/auth/request-reset', { method: 'POST', body: JSON.stringify({ email }) });
        setResetSent(true);
        setStatusMsg('If the account exists, a code has been sent.');
      } else {
        await apiFetch('/auth/reset-password', {
          method: 'POST', body: JSON.stringify({ email, code: otpCode, password }),
        });
        setPassword('');
        setAuthMode('PASSWORD');
        setStatusMsg('Password changed. Sign in again.');
      }
    } catch (err: any) { setStatusMsg(err.message); }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    try {
      const response = await apiFetch<{ requestId?: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, password, email, displayName, role: registerRole }),
      });
      setSignupRequestId(response.requestId ?? '');
      setPassword('');
      setOtpCode('');
      setAuthMode('VERIFY');
      setStatusMsg('Enter the verification code sent to your email.');
    } catch (err: any) { setStatusMsg(err.message); }
  }

  async function handleSignOut() {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      setUser(null);
      setEvents([]);
      setCelebrities([]);
      setTickets([]);
      setAdminUsers([]);
      setMatchState('IDLE');
      setStatusMsg('Signed out successfully.');
    }
  }

  async function handleRandomConnect() {
    try {
      const res = await apiFetch<any>('/matchmaking/join', { method: 'POST' });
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
    const res = await apiFetch<{ user: User }>('/auth/upgrade-premium', { method: 'POST' });
    setUser(res.user);
    setStatusMsg('Upgraded to Premium! You can now Audio & Video call Celebrities.');
  }

  async function handleCallCelebrity(celebId: string, mode: 'AUDIO' | 'VIDEO') {
    try {
      const res = await apiFetch<any>(`/celebrities/${celebId}/call`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      setStatusMsg(`Connected ${mode} call in room: ${res.session.roomName}`);
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleBookEvent(eventId: string, tierId: string) {
    try {
      const res = await apiFetch<any>(`/events/${eventId}/book`, {
        method: 'POST',
        body: JSON.stringify({ tierId, quantity: 1 }),
      });
      setStatusMsg(`Ticket booked! QR Hash: ${res.booking.qrCodeHash}`);
      if (user) refreshData(user);
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleCreateSupport(channel: 'CALL' | 'TEXT') {
    try {
      const res = await apiFetch<any>('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          channel,
          subject: `${channel} Support Request`,
          initialMessage: 'Hello Customer Care, I need assistance.',
        }),
      });
      setStatusMsg(
        channel === 'CALL'
          ? `Support call room ready: ${res.ticket.roomName}`
          : `Support chat ticket #${res.ticket.id.slice(0, 8)} created`
      );
      if (user) refreshData(user);
    } catch (e: any) {
      setStatusMsg(e.message);
    }
  }

  async function handleBanUser(targetId: string, status: 'ACTIVE' | 'BANNED') {
    await apiFetch(`/admin/users/${targetId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason: 'Admin moderation' }),
    });
    if (user) refreshData(user);
  }

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <p className="text-sm">Checking session...</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-8 shadow-2xl">
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-indigo-400" />
            <h1 className="text-2xl font-bold text-white">Friends App</h1>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Secure session login — sign in with your account credentials
          </p>

          <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-slate-950 p-1 text-xs">
            <button type="button" onClick={() => { setAuthMode('PASSWORD'); setStatusMsg(''); }}
              className={`rounded-md py-2 font-medium ${authMode === 'PASSWORD' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>Sign In</button>
            <button type="button" onClick={() => { setAuthMode('REGISTER'); setStatusMsg(''); }}
              className={`rounded-md py-2 font-medium ${authMode === 'REGISTER' ? 'bg-indigo-600 text-white' : 'text-slate-400'}`}>Register</button>
          </div>

          {authMode === 'PASSWORD' && (
            <form onSubmit={handlePasswordLogin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs text-slate-400">Username or email</label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username or email"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
              >
                Sign In
              </button>
              <button type="button" onClick={() => { setAuthMode('RESET'); setResetSent(false); setOtpCode(''); setStatusMsg(''); }}
                className="text-xs text-indigo-400">Forgot password?</button>
            </form>
          )}

          {(authMode === 'VERIFY' || authMode === 'RESET') && (
            <form onSubmit={authMode === 'VERIFY' ? handleVerifyEmail : handleReset} className="mt-5 space-y-3">
              <label className="block text-xs text-slate-400">Email
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              </label>
              {(authMode === 'VERIFY' || resetSent) && (
                <label className="block text-xs text-slate-400">Verification code
                  <input required inputMode="numeric" autoComplete="one-time-code" value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)} placeholder="6-digit code"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                </label>
              )}
              {authMode === 'RESET' && resetSent && (
                <label className="block text-xs text-slate-400">New password
                  <input required type="password" minLength={12} autoComplete="new-password" value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
                </label>
              )}
              <button type="submit" className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white">
                {authMode === 'VERIFY' ? 'Verify Email' : resetSent ? 'Reset Password' : 'Send Reset Code'}
              </button>
            </form>
          )}

          {authMode === 'REGISTER' && (
            <form onSubmit={handleRegister} className="mt-5 space-y-3">
              <div>
                <label className="block text-xs text-slate-400">Account Type</label>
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
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your full or stage name"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Username</label>
                <input
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Choose a username"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Email</label>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
              </div>
              <div>
                <label className="block text-xs text-slate-400">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="Minimum 12 characters"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Create Account
              </button>
            </form>
          )}

          {statusMsg && <p className="mt-4 text-xs text-amber-400">{statusMsg}</p>}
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
              onClick={handleSignOut}
              className="flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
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
