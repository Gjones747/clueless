import * as Haptics from 'expo-haptics';

export function buzz(kind: 'success' | 'error' | 'light' | 'heavy' | 'tick') {
  const run = kind === 'success' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : kind === 'error' ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
      : kind === 'tick' ? Haptics.selectionAsync()
        : Haptics.impactAsync(kind === 'heavy' ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light);
  run.catch(() => {});
}
