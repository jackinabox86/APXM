/**
 * Main-world WebSocket interceptor script
 *
 * Thin orchestrator: wires shared library components to install proxies and
 * emit decoded messages to the content script bridge. The content script owns
 * script blocking: it runs synchronously at document_start, earlier than this
 * injected script can.
 */

import { installWebSocketProxy, installXHRProxy, setMessageCallback } from '@prun/link/socket-io';
import { emitMessage } from '@prun/link/message-bus/main-world';
import { installMainWorldRestorer } from '@prun/link/script-control';
import type { ProcessedMessage } from '@prun/link';
import { installFiberBridge } from '../lib/act/fiber-bridge-main';
import { installInputBridge } from '../lib/act/input-bridge-main';
import { log, logMessage } from '../lib/debug/logger';

/**
 * Handle processed messages
 */
function handleMessage(message: ProcessedMessage): void {
  logMessage(message);
  emitMessage(message);
}

export default defineUnlistedScript(() => {
  log('Installing interceptor...');

  // Detect a competing @prun/link interceptor (Helm extension, rprun, or
  // another APXM-family tool). They all set the same shared readiness
  // attribute, so if it is already present before we install, one ran first
  // — and @prun/link has no idempotency guard, so a second proxy wraps the
  // first and can starve it. This catches the "APXM injected second"
  // ordering; the reverse is caught by the honest "no data" overlay.
  const competingInterceptor =
    document.documentElement.dataset.prunLinkInterceptor === 'ready';

  // 1. Set up message callback
  setMessageCallback(handleMessage);

  // 2. Install WebSocket proxy (a no-op when the inline proxy is already in)
  installWebSocketProxy();

  // 3. Install XHR proxy (for polling fallback)
  installXHRProxy();

  // 4. Re-insert APEX's scripts when the content script asks (Chrome MV3)
  installMainWorldRestorer();

  // 5. Fiber bridge responder — answers content-script probes for React
  // fiber props (page-world expandos the isolated world can't see), used by
  // the ship-refuel target selection.
  installFiberBridge();

  // 6. Input bridge responder — performs typing/key/click sequences in the
  // main world; content-world synthetic events update input values but do
  // not drive APEX's React (send-ship destination selection).
  installInputBridge();

  if (competingInterceptor) {
    document.documentElement.dataset.prunLinkConflict = 'true';
    log('Competing @prun/link interceptor detected — APXM may be starved');
  }

  // Shared readiness signal for any external @prun/link consumer.
  document.documentElement.dataset.prunLinkInterceptor = 'ready';
  // APXM's own completion signal. The content script gates on THIS, not the
  // shared attribute, so it waits for our interceptor specifically (a shared
  // 'ready' could be another extension's) and reads the conflict flag, set
  // above, without racing.
  document.documentElement.dataset.apxmInterceptor = 'ready';

  log('Interceptor ready');
});
