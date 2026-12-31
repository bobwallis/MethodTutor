/**
 * Service worker registration wrapper.
 *
 * Checks for updates at startup and refreshes this page only if the user has
 * not interacted with a control. Updates otherwise wait for a later visit.
 */
const ServiceWorker = {
    load() {
        if ('serviceWorker' in navigator) {
            var interacted = false,
                updating = false,
                reloading = false,
                controlled = !!navigator.serviceWorker.controller,
                controls = 'input, select, textarea, button, label, [contenteditable="true"], #searchResults li',
                interactions = new AbortController();

            // Ignore empty-space clicks and synthetic events used to restore form state.
            ['pointerdown', 'click', 'keydown', 'input', 'change'].forEach(function(type) {
                document.addEventListener(type, function(event) {
                    if (event.isTrusted && event.target instanceof Element && event.target.closest(controls)) {
                        interacted = true;
                        interactions.abort();
                    }
                }, { capture: true, signal: interactions.signal });
            });

            navigator.serviceWorker.addEventListener('controllerchange', function() {
                // Only the page requesting activation reloads, never other open tabs.
                if (updating && !interacted && !reloading) {
                    reloading = true;
                    window.location.reload();
                }
            });

            // Registration checks for updates at startup, bypassing the HTTP cache.
            navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' })
                .then(function(registration) {
                    var activateUpdate = function() {
                        // A first install needs no refresh; an update must wait once interaction starts.
                        if (controlled && registration.waiting && !interacted && !updating) {
                            updating = true;
                            registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                        }
                    };
                    var watchInstalling = function() {
                        var worker = registration.installing;
                        if (worker) {
                            worker.addEventListener('statechange', function() {
                                if (worker.state === 'installed') { activateUpdate(); }
                                if (worker.state === 'redundant') {
                                    console.warn('Service worker installation did not complete.');
                                }
                            });
                        }
                    };
                    // Handle both an update already waiting and one still downloading.
                    registration.addEventListener('updatefound', watchInstalling);
                    watchInstalling();
                    activateUpdate();
                    // Stop observing once this startup check finishes, not later checks from other tabs.
                    return registration.update().finally(function() {
                        registration.removeEventListener('updatefound', watchInstalling);
                    });
                })
                .catch(function(error) {
                    console.warn('Could not register or update the service worker:', error);
                });
        }
    }
};
export default ServiceWorker;
