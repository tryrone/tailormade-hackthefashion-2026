import { fonts } from '../src/typography';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, {
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { router } from 'expo-router';
import { Gate } from '../src/Gate';
import { useApp } from '../src/state';
import {
  BackButton,
  Button,
  Eyebrow,
  Heading,
  Notice,
  Page,
  PreviewNote,
  Txt,
  light as c,
} from '../src/ui';
import { Icon } from '../src/Icon';
import { Sheet } from '../src/Sheet';
import {
  groupedUpdates,
  updateDestination,
  updateKind,
  updateTime,
  type Update,
} from '../src/notifications';
export default function Updates() {
  const { data, command, refresh, demo, loading, error, loadNotifications } = useApp();
  const [filter, setFilter] = useState('All'),
    [selected, setSelected] = useState<Update | null>(null),
    [options, setOptions] = useState(false),
    [busy, setBusy] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [message, setMessage] = useState('');
  const [width, setWidth] = useState(0),
    x = useSharedValue(0);
  const unread = data?.notifications.filter((n) => !n.read_at).length || 0;
  useEffect(() => {
    x.value = withTiming(filter === 'Unread' ? width / 2 : 0, {
      duration: 280,
      reduceMotion: ReduceMotion.System,
    });
  }, [filter, width, x]);
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  async function reload() {
    setRefreshing(true);
    setMessage('');
    try {
      await refresh();
    } catch {
      setMessage('Could not refresh your updates. Please try again.');
    } finally {
      setRefreshing(false);
    }
  }
  async function read(item: Update) {
    if (item.read_at || demo) return;
    await command('read_notification', { id: item.id });
  }
  async function open(item: Update) {
    if (busy) return;
    setMessage('');
    setBusy(true);
    try {
      await read(item);
    } catch {
      setMessage('This update could not be marked read. You can retry from its options.');
    } finally {
      setBusy(false);
    }
    const destination = updateDestination(item);
    if (destination) router.push(destination);
    else {
      setSelected(item);
      setOptions(false);
    }
  }
  async function mark(all = false) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (all) {
        const cutoff = data?.notifications.reduce(
          (latest, n) => (+new Date(n.created_at) > +new Date(latest || 0) ? n.created_at : latest),
          '',
        );
        await command('read_all_notifications', { before: cutoff });
      } else if (selected) {
        await command('read_notification', { id: selected.id });
        setSelected(null);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not update read status. Try again.');
    } finally {
      setBusy(false);
    }
  }
  const groups = groupedUpdates(data?.notifications || [], filter === 'Unread');
  const current = selected
    ? data?.notifications.find((n) => n.id === selected.id) || selected
    : null;
  return (
    <Gate>
      <Page editorial refreshing={refreshing} onRefresh={() => void reload()}>
        <BackButton
          showLabel
          label="Back from updates"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 24,
          }}
        >
          <Txt
            accessibilityRole="header"
            variant="title"
            style={{ fontFamily: fonts.display, fontWeight: '600', flex: 1, marginLeft: 8 }}
          >
            Your updates
          </Txt>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh updates"
            disabled={refreshing}
            onPress={() => void reload()}
            style={circle}
          >
            {refreshing ? (
              <ActivityIndicator color={c.ink} />
            ) : (
              <Icon name="refresh" size={20} color={c.ink} />
            )}
          </Pressable>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 12,
            marginBottom: 16,
          }}
        >
          <Txt variant="supporting" muted style={{ flex: 1 }}>
            {unread
              ? `${unread} unread ${unread === 1 ? 'update' : 'updates'}`
              : 'You’re all caught up.'}
          </Txt>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Mark all as read"
            disabled={!unread || busy}
            onPress={() => void mark(true)}
            style={{ minHeight: 44, justifyContent: 'center', opacity: !unread || busy ? 0.45 : 1 }}
          >
            <Txt variant="caption" style={{ color: c.accent, fontWeight: '600' }}>
              Mark all as read
            </Txt>
          </Pressable>
        </View>
        {Boolean(message || error) && (
          <View style={{ marginBottom: 16 }}>
            <Notice error>{message || error}</Notice>
          </View>
        )}
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}
          style={{
            flexDirection: 'row',
            backgroundColor: c.soft,
            padding: 4,
            borderRadius: 15,
            marginBottom: 24,
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                top: 4,
                bottom: 4,
                left: 4,
                width: width / 2,
                backgroundColor: c.surface,
                borderRadius: 11,
              },
              indicator,
            ]}
          />
          {['All', 'Unread'].map((f) => (
            <Pressable
              key={f}
              accessibilityRole="radio"
              accessibilityLabel={`Updates filter: ${f}`}
              accessibilityState={{ checked: f === filter }}
              onPress={() => setFilter(f)}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                minHeight: 48,
                padding: 8,
              }}
            >
              <Txt variant="supporting" style={{ fontWeight: f === filter ? '600' : '400' }}>
                {f}
              </Txt>
              <View
                style={{
                  minWidth: 25,
                  minHeight: 25,
                  paddingHorizontal: 5,
                  borderRadius: 99,
                  backgroundColor: f === filter ? c.ink : '#E0DCD3',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt variant="caption" style={{ color: f === filter ? c.bg : c.ink }}>
                  {f === 'All' ? data?.notifications.length || 0 : unread}
                </Txt>
              </View>
            </Pressable>
          ))}
        </View>
        {loading && !data?.notifications.length ? (
          <View accessibilityLabel="Loading updates" style={{ gap: 12 }}>
            {[0, 1, 2].map((n) => (
              <View key={n} style={{ height: 112, borderRadius: 18, backgroundColor: c.soft }} />
            ))}
          </View>
        ) : !groups.length ? (
          <View
            style={{ alignItems: 'center', paddingVertical: 42, paddingHorizontal: 18, gap: 14 }}
          >
            <View
              style={{
                ...circle,
                width: 64,
                height: 64,
                borderRadius: 22,
                backgroundColor: c.soft,
              }}
            >
              <Icon name="notification" size={28} color={c.muted} />
            </View>
            <Txt variant="section" style={{ fontWeight: '600' }}>
              {filter === 'Unread' ? 'All caught up.' : 'A quiet moment.'}
            </Txt>
            <Txt muted variant="supporting" style={{ textAlign: 'center' }}>
              {filter === 'Unread'
                ? 'You’ve read your recent updates. Your order history is still here.'
                : 'Order news and opted-in measurement reminders will appear here.'}
            </Txt>
            {filter === 'Unread' && (
              <Button secondary title="View all updates" onPress={() => setFilter('All')} />
            )}
          </View>
        ) : (
          <Animated.View
            key={filter}
            entering={FadeInDown.duration(180).reduceMotion(ReduceMotion.System)}
          >
            {groups.map((group) => (
              <View key={group.label} style={{ marginBottom: 24 }}>
                <Txt variant="caption" muted style={{ fontWeight: '600', marginBottom: 12 }}>
                  {group.label.toUpperCase()}
                </Txt>
                <View
                  style={{
                    borderWidth: 1,
                    borderColor: c.line,
                    borderRadius: 18,
                    overflow: 'hidden',
                    backgroundColor: c.surface,
                  }}
                >
                  {group.items.map((n, i) => {
                    const kind = updateKind(n.body),
                      order = data?.orders.find((o) => o.id === n.order_id);
                    return (
                      <View
                        key={n.id}
                        style={{
                          flexDirection: 'row',
                          backgroundColor: n.read_at ? c.surface : '#F6F3EC',
                          borderTopWidth: i ? 1 : 0,
                          borderColor: c.line,
                        }}
                      >
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`${n.read_at ? 'Read' : 'Unread'}: ${kind.title}. ${n.body}`}
                          disabled={busy}
                          onPress={() => void open(n)}
                          style={({ pressed }) => ({
                            flex: 1,
                            flexDirection: 'row',
                            gap: 12,
                            padding: 16,
                            paddingRight: 0,
                            opacity: pressed ? 0.65 : 1,
                          })}
                        >
                          <View
                            style={{
                              width: 40,
                              height: 40,
                              borderRadius: 14,
                              backgroundColor: kind.bg,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Icon name={kind.icon} size={20} color={kind.color} />
                          </View>
                          <View style={{ flex: 1, gap: 6 }}>
                            <Txt
                              variant="supporting"
                              style={{ fontWeight: n.read_at ? '500' : '700' }}
                            >
                              {kind.title}
                            </Txt>
                            <Txt variant="supporting" muted>
                              {n.body}
                            </Txt>
                            {order && (
                              <Txt variant="caption" style={{ color: c.accent }}>
                                {order.title}
                              </Txt>
                            )}
                            <Txt variant="caption" muted>
                              {updateTime(n.created_at)}
                            </Txt>
                          </View>
                        </Pressable>
                        <View
                          style={{ paddingTop: 16, paddingRight: 8, alignItems: 'center', gap: 3 }}
                        >
                          {!n.read_at && (
                            <View
                              accessibilityLabel="Unread update"
                              style={{
                                width: 6,
                                height: 6,
                                borderRadius: 3,
                                backgroundColor: c.accent,
                                marginBottom: 2,
                              }}
                            />
                          )}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`Options for update: ${n.body}`}
                            onPress={() => {
                              setSelected(n);
                              setOptions(true);
                            }}
                            style={{
                              minHeight: 44,
                              minWidth: 36,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Icon name="more" size={18} color={c.muted} />
                          </Pressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </Animated.View>
        )}
        <Txt variant="caption" muted>
          Showing your latest {data?.notifications.length || 0} updates. Read status doesn’t change
          an order’s progress.
        </Txt>
        {demo && <PreviewNote role={data?.role || 'customer'} />}
        <Sheet
          open={!!selected}
          title={current ? updateKind(current.body).title : 'Update'}
          onClose={() => setSelected(null)}
        >
          {current && (
            <>
              {Boolean(message) && <Notice error>{message}</Notice>}
              <Txt variant="body">{current.body}</Txt>
              <Txt variant="caption" muted>
                {new Date(current.created_at).toLocaleString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Txt>
              <Txt variant="caption" muted>
                {current.read_at ? 'Read' : 'Unread'}
                {options ? ' · Update options' : ''}
              </Txt>
              {current.order_id && data?.orders.some((o) => o.id === current.order_id) && (
                <Button
                  title="Open order"
                  onPress={() => {
                    setSelected(null);
                    void open(current);
                  }}
                />
              )}
              {!current.read_at && (
                <Button
                  secondary
                  title="Mark as read"
                  disabled={busy}
                  onPress={() => void mark()}
                />
              )}
              <Button secondary title="Done" onPress={() => setSelected(null)} />
            </>
          )}
        </Sheet>
        {!demo && !!data?.notifications.length && (
          <Button
            secondary
            title="Load earlier updates"
            onPress={() => {
              void loadNotifications().catch(() =>
                setMessage('Could not load earlier updates. Please retry.'),
              );
            }}
          />
        )}
      </Page>
    </Gate>
  );
}
const circle = {
  width: 48,
  height: 48,
  borderRadius: 24,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};
