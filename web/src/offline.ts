/**
 * Lets the app open without a network. A new version is fetched in the background, and is there the
 * next time that the page is loaded or all objects are shown. What the user makes is stored elsewhere.
 */
export function keepOffline(): void {
  if (!('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  let hasOne = serviceWorker.controller !== null;
  let isOld = false;
  serviceWorker.addEventListener('controllerchange', () => {
    // The first one brings the version that is open already.
    isOld = hasOne;
    hasOne = true;
  });
  window.addEventListener('hashchange', () => {
    if (isOld && location.hash === '#/') location.reload();
  });
  serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).then(
    (registration) => {
      // On a phone a page can stay open for weeks.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {});
      });
    },
    // Without it the app works as long as there is a network.
    () => {},
  );
}
