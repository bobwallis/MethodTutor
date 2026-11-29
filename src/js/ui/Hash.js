import ready from '../lib/ready.js';
import $document_on from '../lib/$document_on.js';

/**
 * URL hash synchronisation for method form state.
 *
 * Reads startup values from `location.hash`, propagates them into form fields,
 * and writes updates back so links/bookmarks reproduce current selections.
 */
var fieldMap;

var parseCurrentHash = function() {
    var queryString = window.location.hash,
        query = {},
        pairs = (queryString[0] === '#' ? queryString.substring( 1 ) : queryString).split( '&' );
    for( var i = 0; i < pairs.length; i++ ) {
        var pair = pairs[i].split( '=' );
        query[decodeURIComponent( pair[0] )] = decodeURIComponent( pair[1] || '' );
    }
    return query;
};

var Hash = {
    read: function() {
        var currentHash = parseCurrentHash(),
            field;
        // Push the values in the hash into the relevant form fields
        for( field in fieldMap ) {
            if( typeof currentHash[field] !== 'undefined' && currentHash[field] !== '' ) {
                fieldMap[field].value = currentHash[field];
            }
        }
        // Trigger change events
        for( field in fieldMap ) {
            if( typeof currentHash[field] !== 'undefined' && currentHash[field] !== '' ) {
                fieldMap[field].dispatchEvent( new Event( 'change', { bubbles: true } ) );
            }
        }
        // If the method has been fully populated via the hash then move onto options instantly
        // Otherwise, move back to the method selection step
        document.body.classList.add( 'no-transition' );
        if( typeof currentHash.title !== 'undefined' && typeof currentHash.notation !== 'undefined' && typeof currentHash.stage !== 'undefined' ) {
            document.querySelector( '#selectMethod .next_button button' ).dispatchEvent( new Event( 'click', { bubbles: true } ) );
        }
        else {
            document.querySelector( '#chooseOptions .prev_button button' ).dispatchEvent( new Event( 'click', { bubbles: true } ) );
        }
        setTimeout( function() {
            document.body.classList.remove( 'no-transition' );
        }, 500 );
    },
    update: function( e ) {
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
        'allowMethodSelection': document.getElementById( 'practice_chooser_allowMethodSelection' ),
        'stopAtMidTouchRounds': document.getElementById( 'practice_chooser_stopAtMidTouchRounds' )
    };
} );

export default Hash;
