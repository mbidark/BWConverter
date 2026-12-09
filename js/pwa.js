(() => {
  'use strict';

  const installButtons = [
    document.getElementById('installAppBtn'),
    document.getElementById('settingsInstallBtn'),
  ];
  const installHelp = document.getElementById('installHelp');
  const installInstructions = document.getElementById('installInstructions');
  let installPrompt = null;

  function setInstallButtonVisible(visible) {
    installButtons.forEach((button) => { button.hidden = !visible; });
  }

  async function installApp() {
    if (!installPrompt) return;
    try {
      installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      if (outcome === 'accepted') {
        window.MbiUI.toast('App installed successfully.');
      }
      installPrompt = null;
      setInstallButtonVisible(false);
    } catch (error) {
      console.error('App installation failed:', error);
      window.MbiUI.toast('Could not install the app. Try your browser’s Install option.', true);
    }
  }

  installButtons.forEach((button) => button.addEventListener('click', installApp));

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (isStandalone) {
    installHelp.textContent = 'MBI Dark is installed. Your images stay on this device and the app shell is available offline.';
    installInstructions.hidden = true;
  } else if (isIos) {
    installHelp.textContent = 'Add MBI Dark to your Home Screen for quick access and offline use. Your images stay on this device.';
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    setInstallButtonVisible(true);
  });

  window.addEventListener('appinstalled', () => {
    installPrompt = null;
    setInstallButtonVisible(false);
    installHelp.textContent = 'MBI Dark is installed. Your images stay on this device and the app shell is available offline.';
    installInstructions.hidden = true;
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js')
      .catch((error) => console.error('Service worker registration failed:', error));
  }
})();
