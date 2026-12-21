import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router, usePathname } from 'expo-router';
import type { NotificationResponse } from 'expo-notifications';
import { client } from './client';
import { showFeedback } from './feedback';
import { newestUnreadUpdates, updateDestination, updateKind, type Update } from './notifications';
import { service, useApp } from './state';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export function useNotificationRouting() {
  const { data, demo, session, refresh } = useApp();
  const userId = demo ? undefined : session?.user.id;
  const pathname = usePathname();
  const currentUser = useRef(userId);
  currentUser.current = userId;
  const latest = useRef<{ user: string; timestamp: string } | null>(null);
  const dismiss = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    return () => {
      dismiss.current?.();
      latest.current = null;
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || data?.profile.id !== userId) return;
    const updates = data.notifications;
    if (latest.current?.user !== userId) {
      const timestamp = updates.reduce(
        (current, item) => (item.created_at > current ? item.created_at : current),
        '',
      );
      latest.current = { user: userId, timestamp };
      return;
    }
    if (Platform.OS !== 'web' && AppState.currentState !== 'active') return;
    const fresh = newestUnreadUpdates(updates, latest.current.timestamp);
    if (!fresh.length) return;
    const [item] = fresh;
    latest.current.timestamp = item.created_at;
    if (pathname === '/notifications') return;
    // The preview waiting screen already opens its exact result.
    const visible = fresh.filter(
      (update) => !update.preview_id || pathname !== `/order/${update.order_id}/preview`,
    );
    if (!visible.length) return;
    const [newest] = visible;
    const destination = updateDestination(newest);
    dismiss.current = showFeedback(
      'notification',
      visible.length === 1 ? updateKind(newest.body).title : `${visible.length} new updates`,
      visible.length === 1 ? newest.body : 'Tap to open your updates.',
      () => {
        if (currentUser.current !== userId) return;
        if (visible.length === 1 && destination) {
          router.push(destination);
          void service
            .command('read_notification', { id: newest.id })
            .then(refresh)
            .catch(() => {});
        } else router.push('/notifications');
      },
    );
  }, [userId, data, pathname, refresh]);

  useEffect(() => {
    if (Platform.OS === 'web' || !userId) return;
    let disposed = false;
    let lastRequest: string | undefined;
    let unsubscribe = () => {};
    void import('expo-notifications')
      .then(async (notifications) => {
        if (disposed) return;
        notifications.setNotificationHandler({
          handleNotification: async () => ({
            shouldPlaySound: false,
            shouldSetBadge: false,
            shouldShowBanner: false,
            shouldShowList: false,
          }),
        });
        const route = async (response: NotificationResponse | null) => {
          if (!response || disposed || currentUser.current !== userId) return;
          const request = response.notification.request;
          if (lastRequest === request.identifier) return;
          lastRequest = request.identifier;
          const payload = request.content.data;
          let item: Update | null = null;
          try {
            let query = client
              .from('notifications')
              .select('id, order_id, ticket_id, preview_id, body, created_at, read_at')
              .eq('user_id', userId);
            if (isId(payload?.notification_id)) query = query.eq('id', payload.notification_id);
            else if (isId(payload?.preview_id)) query = query.eq('preview_id', payload.preview_id);
            else if (isId(payload?.order_id)) query = query.eq('order_id', payload.order_id);
            else if (isId(payload?.ticket_id)) query = query.eq('ticket_id', payload.ticket_id);
            else {
              router.push('/notifications');
              return;
            }
            const result = await query
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            item = result.data;
          } finally {
            void notifications.clearLastNotificationResponseAsync().catch(() => {});
          }
          if (disposed || currentUser.current !== userId) return;
          router.push((item && updateDestination(item)) || '/notifications');
          if (item && !item.read_at && payload?.notification_id === item.id) {
            void service
              .command('read_notification', { id: item.id })
              .then(refresh)
              .catch(() => {});
          }
        };
        const onResponse = (response: NotificationResponse | null) => {
          void route(response).catch(() => {
            if (!disposed && currentUser.current === userId) router.push('/notifications');
          });
        };
        const tapped = notifications.addNotificationResponseReceivedListener(onResponse);
        const received = notifications.addNotificationReceivedListener(() => void refresh());
        unsubscribe = () => {
          tapped.remove();
          received.remove();
        };
        onResponse(await notifications.getLastNotificationResponseAsync());
      })
      .catch(() => {
        // The inbox can still refresh without the native module.
      });
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [userId, refresh]);
}
