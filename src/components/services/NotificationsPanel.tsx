import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type { NotificationRecord } from '../../types/collegeServices';
import { isTableMissingError } from './ServiceShared';

export function NotificationsBell() {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);

  const load = useCallback(async () => {
    if (!supabase || !user) {
      setItems([]);
      return;
    }
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (isTableMissingError(error) || !data) return;
    setItems(data as NotificationRecord[]);
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user) return null;

  const unread = items.filter((n) => !n.is_read).length;

  const markAllRead = async () => {
    if (!supabase || unread === 0) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          void load();
        }}
        aria-label={`Notifications (${unread} unread)`}
        className="relative flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted transition hover:bg-sidebar-hover hover:text-ink"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute right-1.5 top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-11 left-0 z-40 w-72 overflow-hidden rounded-xl border border-border bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-xs font-semibold text-ink">Notifications</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex items-center gap-1 text-[10px] font-medium text-accent hover:underline"
              >
                <CheckCheck className="h-3 w-3" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-64 overflow-y-auto">
            {items.length === 0 ? (
              <p className="p-4 text-center text-xs text-ink-subtle">No notifications yet.</p>
            ) : (
              items.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    if (!n.is_read && supabase) {
                      await supabase
                        .from('notifications')
                        .update({ is_read: true })
                        .eq('id', n.id)
                        .eq('user_id', user.id);
                      setItems((prev) =>
                        prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)),
                      );
                    }
                    setOpen(false);
                    if (n.link_path) navigate(n.link_path);
                  }}
                  className={`block w-full border-b border-border/50 px-3 py-2.5 text-left text-xs transition hover:bg-surface-elevated ${
                    n.is_read ? 'opacity-75' : 'bg-accent-soft/30'
                  }`}
                >
                  <p className="font-semibold text-ink">{n.title}</p>
                  <p className="mt-0.5 text-ink-muted">{n.message}</p>
                  <p className="mt-1 text-[10px] text-ink-subtle">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
