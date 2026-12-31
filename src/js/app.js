/**
 * Application bootstrap entry.
 *
 * Loads UI modules for their side effects (event bindings), then initialises
 * cross-cutting runtime services (service worker and URL hash state) once DOM is ready.
 */
import ready from './lib/ready.js';
import ServiceWorker from './lib/ServiceWorker.js';
import Hash from './ui/Hash.js';
import './ui/Theme.js';
// Import UI modules for side-effects
import './ui/About.js';
import './ui/Sections.js';
import './ui/Calls.js';
import './ui/ChooseOptions.js';
import './ui/SelectMethod.js';
import './ui/Tutor.js';

ready(function() {
    // Load service worker
    ServiceWorker.load();
    // Read data from the URL hash
    try {
        Hash.read();
    }
    finally {
        // Re-enable transitions and animations after initialization.
        document.body.classList.remove( 'initializing' );
    }
});
