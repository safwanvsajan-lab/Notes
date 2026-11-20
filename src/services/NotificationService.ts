import notifee, { AndroidImportance } from '@notifee/react-native';

const SINGLE_MESSAGE_NOTIFICATION_ID = 'folio_coalesced_message_card';
const TYPING_INDICATOR_NOTIFICATION_ID = 'folio_ephemeral_typing_card';

export class NotificationService {
  static async configureChannels(): Promise<void> {
    await notifee.createChannel({
      id: 'folio_silent_updates',
      name: 'Folio Sync',
      importance: AndroidImportance.DEFAULT,
    });
  }

  static async displayCoalescedNewMessageCard(): Promise<void> {
    await notifee.displayNotification({
      id: SINGLE_MESSAGE_NOTIFICATION_ID,
      title: 'Folio',
      body: 'You have a new message',
      android: {
        channelId: 'folio_silent_updates',
        tag: SINGLE_MESSAGE_NOTIFICATION_ID,
        onlyAlertOnce: true,
      },
      ios: {
        threadId: 'folio-main-thread',
      },
    });
  }

  static async setRemoteTypingIndicatorVisible(isTyping: boolean): Promise<void> {
    if (!isTyping) {
      await notifee.cancelNotification(TYPING_INDICATOR_NOTIFICATION_ID);
      return;
    }

    await notifee.displayNotification({
      id: TYPING_INDICATOR_NOTIFICATION_ID,
      title: '👀',
      body: 'Active in workspace',
      android: {
        channelId: 'folio_silent_updates',
        tag: TYPING_INDICATOR_NOTIFICATION_ID,
        ongoing: true,
        onlyAlertOnce: true,
      },
    });
  }
}
