import ready from '../lib/ready.js';
import $document_on from '../lib/$document_on.js';
import { applyMethodFields, methodState } from './Calls.js';

/**
 * URL hash synchronisation for method form state.
 *
 * Reads startup values from `location.hash`, propagates them into form fields,
 * and writes updates back so links/bookmarks reproduce current selections.
 */
var fieldMap, reading = false;

var parseCurrentHash = function() {
    var queryString = window.location.hash,
        query = {},
        pairs = (queryString[0] === '#' ? queryString.substring( 1 ) : queryString).split( '&' ),
        decode = function( value ) { return decodeURIComponent( value.replace( /\+/g, ' ' ) ); };
    for( var i = 0; i < pairs.length; i++ ) {
        var pair = pairs[i],
            separator = pair.indexOf( '=' );
        query[decode( separator === -1 ? pair : pair.substring( 0, separator ) )] =
            decode( separator === -1 ? '' : pair.substring( separator + 1 ) );
    }
    return query;
};

var Hash = {
    read: function() {
        var currentHash = parseCurrentHash(),
            fields = {},
            completeMethod = typeof currentHash.title !== 'undefined' && typeof currentHash.notation !== 'undefined' && typeof currentHash.stage !== 'undefined';
        // A complete method link resets omitted touch settings to their defaults.
        if( completeMethod ) {
            currentHash.calls = currentHash.calls || '';
            currentHash.length = currentHash.length || 'course';
            currentHash.touchMode = currentHash.touchMode || 'random';
            currentHash.touchSequence = currentHash.touchSequence || '';
        }
        Object.keys( fieldMap ).forEach( function( field ) {
            if( typeof currentHash[field] !== 'undefined' ) { fields[fieldMap[field].id] = currentHash[field]; }
        } );
        // Restore all fields without writing partial state back to the URL or animating.
        document.body.classList.add( 'no-transition' );
        try {
            reading = true;
            try {
                document.dispatchEvent( new Event( 'hashrestore' ) );
                applyMethodFields( fields );
            }
            finally { reading = false; }
            // If the method has been fully populated via the hash then move onto options instantly
            // Otherwise, move back to the method selection step
            if( completeMethod ) {
                methodState.restoring = true;
                try {
                    document.querySelector( '#selectMethod .next_button button' ).dispatchEvent( new Event( 'click', { bubbles: true } ) );
                }
                finally { methodState.restoring = false; }
            }
            else {
                document.querySelector( '#chooseOptions .prev_button button' ).dispatchEvent( new Event( 'click', { bubbles: true } ) );
            }
            // Commit the restored layout and indicators before transitions resume.
            document.body.getBoundingClientRect();
            document.dispatchEvent( new Event( 'layoutchange' ) );
            document.body.getBoundingClientRect();
        }
        finally {
            document.body.classList.remove( 'no-transition' );
        }
    },
    update: function( e ) {
        if( reading ) { return; }
        if( e.target.classList.contains( 'theme_switch' ) ) { return; }
        var currentHash = parseCurrentHash(),
            hashString,
            field;
        // Read values in the fields into the hash if they are different or if the field is the one that changed
        for( field in fieldMap ) {
            if( fieldMap[field].id === e.target.id || typeof currentHash[field] !== 'undefined' ) {
                currentHash[field] = fieldMap[field].value;
            }
        }
        // Filter out empty options
        var filteredCurrentHash = Object.entries( currentHash ).filter( function( e ) { return e[1]; } );
        // Combine the fields back into a string
        hashString = Object.keys( Object.fromEntries( filteredCurrentHash ) ).map( function( key ) { return key+'='+encodeURIComponent( currentHash[key] ); } ).join( '&' );
        // Replace the hash
        history.replaceState( undefined, undefined, '#'+hashString )
    }
};

ready( function() {
    $document_on( 'change', 'select, input', Hash.update );
    window.addEventListener( 'hashchange', Hash.read );
    fieldMap = {
        'title': document.getElementById( 'practice_chooser_name' ),
        'stage': document.getElementById( 'practice_chooser_stage' ),
        'notation': document.getElementById( 'practice_chooser_notation' ),
        'ruleoffs': document.getElementById( 'practice_chooser_ruleOffs' ),
        'calls': document.getElementById( 'practice_chooser_calls' ),
        'length': document.getElementById( 'practice_chooser_length' ),
        'touchMode': document.getElementById( 'practice_chooser_touchMode' ),
        'touchSequence': document.getElementById( 'practice_chooser_touchSequence' ),
        'allowMethodSelection': document.getElementById( 'practice_chooser_allowMethodSelection' ),
        'stopAtMidTouchRounds': document.getElementById( 'practice_chooser_stopAtMidTouchRounds' )
    };
} );

export default Hash;
