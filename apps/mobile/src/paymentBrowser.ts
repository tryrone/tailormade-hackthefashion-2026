import { AppState } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { activity } from './activity';
// Android resolves openBrowserAsync on opening. Keep OTA restarts blocked until return.
export async function openPaymentBrowser(url: string) {
  return activity.run(async () => {
    let left = AppState.currentState !== 'active';
    let finish: (() => void) | undefined;
    const returned = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') left = true;
      else if (left) finish?.();
    });
    try {
      const result = await WebBrowser.openBrowserAsync(url);
      if (result.type === 'opened') await returned;
    } finally {
      listener.remove();
    }
  });
}
