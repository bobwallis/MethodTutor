import ready from '../lib/ready.js';
import LocalStorage from '../lib/LocalStorage.js';

/**
 * Keep the site theme and its controls in sync with the saved or system preference.
 */
var systemTheme = window.matchMedia( '(prefers-color-scheme: dark)' );
var preference = LocalStorage.getSetting( 'theme', null );
if( preference !== 'light' && preference !== 'dark' ) { preference = null; }

var applyTheme = function() {
    var theme = preference || (systemTheme.matches? 'dark' : 'light');
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll( '.theme_switch' ).forEach( function( input ) {
        input.checked = theme === 'dark';
    } );
    document.querySelector( 'label[for="header_theme"]' ).title = theme === 'dark'? 'Switch to light mode' : 'Switch to dark mode';
    var themeColor = document.getElementById( 'themeColor' );
    if( themeColor ) { themeColor.content = theme === 'dark'? '#000000' : '#F3F3F3'; }
    document.dispatchEvent( new Event( 'themechange' ) );
};

systemTheme.addEventListener( 'change', function() {
    if( preference === null ) { applyTheme(); }
} );
window.addEventListener( 'storage', function( event ) {
    if( event.key === 'mt_setting_theme' || event.key === null ) {
        preference = LocalStorage.getSetting( 'theme', null );
        if( preference !== 'light' && preference !== 'dark' ) { preference = null; }
        applyTheme();
    }
} );
ready( function() {
    document.querySelectorAll( '.theme_switch' ).forEach( function( input ) {
        input.addEventListener( 'change', function() {
            preference = input.checked? 'dark' : 'light';
            LocalStorage.setSetting( 'theme', preference );
            applyTheme();
        } );
    } );
    applyTheme();
} );
