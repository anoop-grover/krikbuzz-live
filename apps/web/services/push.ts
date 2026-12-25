import type { Api } from './api';

export const canPush = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export const hasPushSubscription = async (): Promise<boolean> =>
  canPush() && Notification.permission === 'granted' && (await currentSubscription()) !== null;

/** Asks the person for permission. Must be called from a click. */
export async function turnOnPush(
  api: Api,
  matchId: string,
  token: string,
  publicKey: string,
): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Allow notifications for this site in your browser to get wicket alerts.');
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  try {
    await api.subscribePush(matchId, token, subscription.toJSON());
  } catch (error) {
    // Otherwise the button would say alerts are on while the server knows nothing of them.
    await subscription.unsubscribe();
    throw error;
  }
}

export async function turnOffPush(api: Api, matchId: string, token: string): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await subscription.unsubscribe();
  await api.unsubscribePush(matchId, token, subscription.endpoint);
}
