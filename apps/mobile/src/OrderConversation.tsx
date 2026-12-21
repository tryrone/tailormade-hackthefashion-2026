import { brandColors } from '@tailormade/core';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Message } from '@tailormade/core';
import { FullscreenModal } from './FullscreenModal';
import { MessageArrival } from './MotionFeedback';
import { Icon } from './Icon';
import { fonts, textStyle } from './typography';
import { Txt, usePalette } from './ui';
import {
  conversationDay,
  conversationMessages,
  conversationSender,
  conversationTime,
} from './conversationModel';

export function OrderConversation({
  open,
  onClose,
  orderId,
  orderTitle,
  viewerId,
  customerId,
  tailorId,
  maker,
  messages,
  unread,
  body,
  onChangeBody,
  onSend,
  error,
  preview,
  sending,
}: {
  open: boolean;
  onClose: () => void;
  orderId: string;
  orderTitle: string;
  viewerId: string;
  customerId: string;
  tailorId: string | null;
  maker: boolean;
  messages: Message[];
  unread: boolean;
  body: string;
  onChangeBody: (body: string) => void;
  onSend: () => Promise<unknown>;
  error?: string;
  preview: boolean;
  sending: boolean;
}) {
  // Mount the measured fullscreen surface only when opened. The parent retains the draft.
  if (!open) return null;
  return (
    <FullscreenModal onRequestClose={onClose}>
      <ConversationContent
        {...{
          onClose,
          orderId,
          orderTitle,
          viewerId,
          customerId,
          tailorId,
          maker,
          messages,
          unread,
          body,
          onChangeBody,
          onSend,
          error,
          preview,
          sending,
        }}
      />
    </FullscreenModal>
  );
}

function ConversationContent({
  onClose,
  orderId,
  orderTitle,
  viewerId,
  customerId,
  tailorId,
  maker,
  messages,
  unread,
  body,
  onChangeBody,
  onSend,
  error,
  preview,
  sending,
}: Omit<React.ComponentProps<typeof OrderConversation>, 'open'>) {
  const c = usePalette();
  const scroll = useRef<ScrollView>(null);
  const nearEnd = useRef(true);
  const sendLock = useRef(false);
  const [inputHeight, setInputHeight] = useState(48);
  const [newMessages, setNewMessages] = useState(false);
  const visible = useMemo(() => conversationMessages(messages, orderId), [messages, orderId]);
  const initialMessageIds = useRef(new Set(visible.map((message) => message.id)));
  const lastId = useRef(visible.at(-1)?.id);
  const goToLatest = () => {
    nearEnd.current = true;
    setNewMessages(false);
    scroll.current?.scrollToEnd({ animated: false });
  };
  useEffect(() => {
    if (!body) setInputHeight(48);
  }, [body]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  useEffect(() => {
    const keyboard = Keyboard.addListener('keyboardDidShow', () => {
      if (nearEnd.current) scroll.current?.scrollToEnd({ animated: false });
    });
    return () => keyboard.remove();
  }, []);
  useEffect(() => {
    const latest = visible.at(-1);
    if (latest?.id !== lastId.current) {
      if (latest?.sender_id === viewerId) nearEnd.current = true;
      else if (!nearEnd.current) setNewMessages(true);
      lastId.current = latest?.id;
    }
  }, [visible, viewerId]);
  async function send() {
    if (!body.trim() || sending || sendLock.current) return;
    sendLock.current = true;
    try {
      await onSend();
    } finally {
      sendLock.current = false;
    }
  }
  const visibility = maker
    ? 'Visible to the customer and authorised order participants. For a private question, use Ask Studio.'
    : 'Visible to you, the assigned tailor and authorised Studio staff.';
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.screen}
      >
        <View testID="order-conversation" style={styles.conversation}>
          <View style={[styles.header, { borderColor: c.line }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close messages"
              onPress={onClose}
              style={styles.iconButton}
            >
              <Icon name="back" color={c.ink} size={24} />
            </Pressable>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Txt
                accessibilityRole="header"
                variant="section"
                style={{ fontFamily: fonts.display }}
              >
                Messages
              </Txt>
              <Text
                numberOfLines={1}
                style={textStyle({ color: c.muted, fontSize: 12, lineHeight: 17 })}
              >
                {orderTitle}
              </Text>
            </View>
            <View style={[styles.headerIcon, { backgroundColor: c.soft }]} accessible={false}>
              <Icon name="message" color={c.accent} size={21} />
            </View>
          </View>
          <ScrollView
            ref={scroll}
            testID="conversation-history"
            accessibilityLabel="Order conversation history"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            scrollEventThrottle={32}
            onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
              nearEnd.current =
                contentSize.height - layoutMeasurement.height - contentOffset.y < 80;
              if (nearEnd.current) setNewMessages(false);
            }}
            onLayout={() => {
              if (nearEnd.current) scroll.current?.scrollToEnd({ animated: false });
            }}
            onContentSizeChange={() => {
              if (nearEnd.current) scroll.current?.scrollToEnd({ animated: false });
            }}
            style={{ flex: 1 }}
            contentContainerStyle={styles.history}
          >
            <View style={[styles.visibility, { backgroundColor: c.soft }]}>
              <Icon name="shield" color={c.muted} size={16} />
              <View style={{ flex: 1, gap: 3 }}>
                <Txt variant="caption" style={{ fontWeight: '600' }}>
                  Order conversation
                </Txt>
                <Txt variant="caption" muted>
                  {visibility}
                </Txt>
              </View>
            </View>
            {unread && (
              <Txt variant="caption" muted style={{ textAlign: 'center' }}>
                Unread order messages
              </Txt>
            )}
            {visible.length === 0 ? (
              <View style={styles.empty}>
                <View style={[styles.emptyIcon, { backgroundColor: c.soft }]}>
                  <Icon name="message" color={c.accent} size={30} />
                </View>
                <Txt variant="section" style={{ fontWeight: '600', textAlign: 'center' }}>
                  Start the conversation
                </Txt>
                <Txt muted variant="supporting" style={{ textAlign: 'center' }}>
                  Ask a question or share an update about this outfit. Messages stay together here.
                </Txt>
              </View>
            ) : (
              visible.map((message, index) => {
                const own = message.sender_id === viewerId;
                const sender = conversationSender(
                  message.sender_id,
                  viewerId,
                  customerId,
                  tailorId,
                );
                const day = conversationDay(message.created_at);
                const time = conversationTime(message.created_at);
                return (
                  <React.Fragment key={message.id}>
                    {(index === 0 || conversationDay(visible[index - 1].created_at) !== day) && (
                      <View style={styles.day}>
                        <View style={[styles.dayLine, { backgroundColor: c.line }]} />
                        <Txt muted variant="caption">
                          {day}
                        </Txt>
                        <View style={[styles.dayLine, { backgroundColor: c.line }]} />
                      </View>
                    )}
                    <MessageArrival
                      own={own}
                      animate={!initialMessageIds.current.has(message.id)}
                      testID={own ? 'message-outgoing' : 'message-incoming'}
                      style={[styles.message, { alignSelf: own ? 'flex-end' : 'flex-start' }]}
                    >
                      <Txt
                        variant="caption"
                        muted
                        style={{ marginHorizontal: 4, fontWeight: '600' }}
                      >
                        {sender}
                      </Txt>
                      <View
                        style={[
                          styles.bubble,
                          own
                            ? {
                                backgroundColor: c.ink,
                                borderColor: c.ink,
                                borderBottomRightRadius: 5,
                              }
                            : {
                                backgroundColor: c.surface,
                                borderColor: c.line,
                                borderBottomLeftRadius: 5,
                              },
                        ]}
                      >
                        <Text
                          selectable
                          style={textStyle({
                            color: own ? brandColors.surface : c.ink,
                            fontSize: 16,
                            lineHeight: 23,
                          })}
                        >
                          {message.body}
                        </Text>
                      </View>
                      <Txt
                        variant="caption"
                        muted
                        style={{ alignSelf: own ? 'flex-end' : 'flex-start', marginHorizontal: 4 }}
                      >
                        {time}
                      </Txt>
                    </MessageArrival>
                  </React.Fragment>
                );
              })
            )}
          </ScrollView>
          {newMessages && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go to latest messages"
              onPress={goToLatest}
              style={[styles.latest, { backgroundColor: c.soft }]}
            >
              <Txt variant="supporting" style={{ fontWeight: '600' }}>
                New messages
              </Txt>
              <Icon name="expand" color={c.ink} size={18} />
            </Pressable>
          )}
          <View
            testID="conversation-composer"
            style={[styles.composer, { borderColor: c.line, backgroundColor: c.surface }]}
          >
            <Txt variant="caption" muted>
              {preview
                ? 'Sample preview · no real messages are sent'
                : maker
                  ? 'Reply to the order conversation · customer can see this'
                  : 'Reply to the order conversation'}
            </Txt>
            {error && (
              <Text
                accessibilityRole="alert"
                style={textStyle({ color: c.danger, fontSize: 14, lineHeight: 20 })}
              >
                {error}
              </Text>
            )}
            <View style={styles.composerRow}>
              <TextInput
                accessibilityLabel={
                  maker ? 'Message visible to customer' : 'Message about this order'
                }
                placeholder="Write a message…"
                placeholderTextColor={c.muted}
                value={body}
                onChangeText={onChangeBody}
                multiline
                textAlignVertical="top"
                onContentSizeChange={({ nativeEvent }) =>
                  setInputHeight(Math.max(48, Math.min(120, nativeEvent.contentSize.height + 20)))
                }
                style={[
                  styles.input,
                  textStyle({ fontSize: 16, lineHeight: 23, color: c.ink }),
                  { height: inputHeight, backgroundColor: c.bg, borderColor: c.line },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={maker ? 'Send to order conversation' : 'Send message'}
                accessibilityState={{ disabled: !body.trim() || sending, busy: sending }}
                disabled={!body.trim() || sending}
                onPress={() => void send()}
                style={({ pressed }) => [
                  styles.send,
                  {
                    backgroundColor: !body.trim() || sending ? c.soft : c.ink,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                {sending ? (
                  <ActivityIndicator color={c.ink} />
                ) : (
                  <Icon name="forward" size={23} color={body.trim() ? c.surface : c.muted} />
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  conversation: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  history: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 24, gap: 16, flexGrow: 1 },
  visibility: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    marginBottom: 2,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginVertical: 4,
  },
  dayLine: { flex: 1, height: 1 },
  message: { maxWidth: '86%', gap: 5, minWidth: 64 },
  bubble: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 15, paddingVertical: 11 },
  composer: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  latest: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
});
