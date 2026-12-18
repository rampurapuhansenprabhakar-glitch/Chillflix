import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Ban,
  Bell,
  Check,
  Flag,
  LogOut,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, ApiClientError } from '../lib/api';
import { useAccountStore } from '../store/account-store';
import { useUiStore } from '../store/ui-store';
import { Avatar } from './ui/Avatar';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { Input } from './ui/Input';

export function SocialModal({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const pushToast = useUiStore((s) => s.pushToast);

  const {
    token,
    user,
    friends,
    notifications,
    blockedUsers,
    register,
    login,
    logout,
    updateProfile,
    sendFriendRequest,
    respondFriendRequest,
    markAllNotificationsRead,
    blockUser,
    unblockUser,
  } = useAccountStore();

  const [authMode, setAuthMode] = React.useState<'login' | 'register'>('register');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [displayName, setDisplayName] = React.useState('');
  const [handle, setHandle] = React.useState('');
  const [authErr, setAuthErr] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [tab, setTab] = React.useState<'friends' | 'notifications' | 'profile'>('friends');
  const [friendQuery, setFriendQuery] = React.useState('');
  const [bioInput, setBioInput] = React.useState(user?.bio ?? '');
  const [reportText, setReportText] = React.useState('');

  React.useEffect(() => {
    setBioInput(user?.bio ?? '');
  }, [user?.bio]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setSubmitting(true);
    try {
      if (authMode === 'register') {
        await register({ email, password, displayName, handle });
        pushToast({ title: 'ADDA account created', variant: 'success' });
      } else {
        await login(email, password);
        pushToast({ title: 'Welcome back!', variant: 'success' });
      }
    } catch (err) {
      setAuthErr(err instanceof ApiClientError ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Account, Friends, and Safety"
    >
      <Card className="max-w-lg w-full max-h-[86vh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <Users className="h-5 w-5 text-accent" />
            {user ? `@${user.handle}` : 'ADDA Accounts & Friends (Optional)'}
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {!user ? (
          <div className="space-y-4">
            <p className="text-xs text-ink-muted">
              Guest rooms never require an account. Sign in or create an account to keep a
              friends list, presence status, direct room invites, and block/report controls.
            </p>

            <div className="flex gap-2">
              <Button
                size="sm"
                variant={authMode === 'register' ? 'primary' : 'outline'}
                onClick={() => setAuthMode('register')}
              >
                Create Account
              </Button>
              <Button
                size="sm"
                variant={authMode === 'login' ? 'primary' : 'outline'}
                onClick={() => setAuthMode('login')}
              >
                Sign In
              </Button>
            </div>

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              {authMode === 'register' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Display name"
                    placeholder="e.g., Arjun"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                  />
                  <Input
                    label="Handle"
                    placeholder="arjun_99"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    required
                  />
                </div>
              )}
              <Input
                label="Email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <Input
                label="Password"
                type="password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {authErr && <p className="text-xs text-status-poor">{authErr}</p>}
              <Button type="submit" className="w-full" loading={submitting}>
                {authMode === 'register' ? 'Create Account' : 'Sign In'}
              </Button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={tab === 'friends' ? 'primary' : 'outline'}
                onClick={() => setTab('friends')}
              >
                Friends ({friends.length})
              </Button>
              <Button
                size="sm"
                variant={tab === 'notifications' ? 'primary' : 'outline'}
                onClick={() => {
                  setTab('notifications');
                  void markAllNotificationsRead();
                }}
              >
                <Bell className="h-3.5 w-3.5" />
                Alerts ({notifications.filter((n) => !n.read).length})
              </Button>
              <Button
                size="sm"
                variant={tab === 'profile' ? 'primary' : 'outline'}
                onClick={() => setTab('profile')}
              >
                Profile &amp; Safety
              </Button>
            </div>

            {tab === 'friends' && (
              <div className="space-y-3">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!friendQuery.trim()) return;
                    try {
                      await sendFriendRequest(friendQuery.trim());
                      setFriendQuery('');
                      pushToast({ title: 'Friend request sent', variant: 'success' });
                    } catch (err) {
                      pushToast({
                        title: err instanceof ApiClientError ? err.message : 'Request failed',
                        variant: 'error',
                      });
                    }
                  }}
                  className="flex gap-2"
                >
                  <Input
                    placeholder="Add friend by @handle or email"
                    value={friendQuery}
                    onChange={(e) => setFriendQuery(e.target.value)}
                    className="flex-1"
                  />
                  <Button type="submit" size="md">
                    <UserPlus className="h-4 w-4" />
                  </Button>
                </form>

                {friends.length === 0 ? (
                  <p className="text-xs text-ink-subtle py-2">
                    No friends added yet. Search by handle to connect!
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {friends.map((f) => (
                      <li
                        key={f.friendshipId}
                        className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-elevated/60 p-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={f.user.displayName} avatar={f.user.avatar} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink truncate">
                              {f.user.displayName}{' '}
                              <span className="text-ink-subtle">@{f.user.handle}</span>
                            </p>
                            <p className="text-[10px] text-ink-subtle">
                              {f.status === 'accepted'
                                ? `Presence: ${f.user.effectivePresence}`
                                : f.status === 'pending_incoming'
                                  ? 'Incoming request'
                                  : 'Pending'}
                            </p>
                          </div>
                        </div>

                        {f.status === 'pending_incoming' ? (
                          <div className="flex gap-1">
                            <Button
                              size="sm"
                              onClick={() => void respondFriendRequest(f.friendshipId, 'accept')}
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void respondFriendRequest(f.friendshipId, 'decline')}
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Block user"
                            onClick={() => void blockUser(f.user.id)}
                          >
                            <Ban className="h-3.5 w-3.5 text-status-poor" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-2">
                {notifications.length === 0 ? (
                  <p className="text-xs text-ink-subtle py-4 text-center">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-2xl border border-border bg-elevated/60 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-ink">{n.title}</p>
                        {!n.read && <Badge tone="accent">New</Badge>}
                      </div>
                      <p className="text-xs text-ink-muted">{n.body}</p>
                      {n.roomCode && (
                        <Button
                          size="sm"
                          onClick={() => {
                            onClose();
                            navigate(`/room/${n.roomCode}`);
                          }}
                        >
                          Join Room {n.roomCode}
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'profile' && (
              <div className="space-y-4">
                <div className="space-y-2 rounded-2xl border border-border bg-elevated/50 p-3">
                  <Input
                    label="Bio"
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    placeholder="Movie buff, trivia fan..."
                  />
                  <label className="block text-xs text-ink-muted">
                    Presence privacy:
                    <select
                      value={user.presenceStatus}
                      onChange={(e) =>
                        void updateProfile({
                          presenceStatus: e.target.value as 'online' | 'away' | 'invisible',
                        })
                      }
                      className="mt-1 h-9 w-full rounded-xl border border-border bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="online">Online (visible to friends)</option>
                      <option value="away">Away</option>
                      <option value="invisible">Invisible (appear offline)</option>
                    </select>
                  </label>
                  <Button
                    size="sm"
                    onClick={async () => {
                      await updateProfile({ bio: bioInput });
                      pushToast({ title: 'Profile updated', variant: 'success' });
                    }}
                  >
                    <Check className="h-3.5 w-3.5" /> Save Profile
                  </Button>
                </div>

                {blockedUsers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-ink">Blocked Users</p>
                    {blockedUsers.map((b) => (
                      <div
                        key={b.id}
                        className="flex items-center justify-between rounded-xl bg-elevated/60 px-3 py-1.5 text-xs"
                      >
                        <span>
                          {b.displayName} (@{b.handle})
                        </span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void unblockUser(b.id)}
                        >
                          Unblock
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!token || !reportText.trim()) return;
                    await api.fileReport(token, {
                      reason: 'other',
                      details: reportText.trim(),
                    });
                    setReportText('');
                    pushToast({ title: 'Safety report submitted', variant: 'info' });
                  }}
                  className="space-y-2 rounded-2xl border border-border bg-elevated/50 p-3"
                >
                  <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-status-fair" />
                    Report an issue
                  </p>
                  <Input
                    placeholder="Describe user handle, room code, and issue..."
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="outline">
                    <Flag className="h-3.5 w-3.5" /> Submit Report
                  </Button>
                </form>

                <Button variant="danger" size="sm" onClick={logout}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
