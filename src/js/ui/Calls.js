import ready from '../lib/ready.js';
import { parseCallNotation, parseCalls, serializeCalls } from '../lib/Calls.js';
import PlaceNotation from '../lib/PlaceNotation.js';

/** Edit call definitions and apply method metadata from search or links. */

// Batch method fields so stage/notation events cannot clear newly installed calls.
var methodState = { applying: false, restoring: false };

/** Apply search/hash method metadata together, then notify its field consumers. */
var applyMethodFields = function( fields ) {
    var incoming = fields.practice_chooser_calls, calls;
    // Convert imported bob symbols and their sequence together.
    if( typeof incoming === 'string' && incoming.trim() ) {
        try {
            calls = JSON.parse( incoming );
        }
        catch( error ) {
            if( !(error instanceof SyntaxError) ) { throw error; }
            // The editor's validation reports malformed call metadata.
        }
        if( calls && typeof calls === 'object' ) {
            var converted = false;
            Object.values( calls ).forEach( function( call ) {
                if( call && typeof call === 'object' && !Array.isArray( call ) && call.symbol === '-' ) {
                    call.symbol = 'b';
                    converted = true;
                }
            } );
            if( converted ) {
                fields = Object.assign( {}, fields, { practice_chooser_calls: JSON.stringify( calls ) } );
                if( typeof fields.practice_chooser_touchSequence === 'string' ) {
                    fields.practice_chooser_touchSequence = fields.practice_chooser_touchSequence.replace( /-/g, 'b' );
                }
            }
        }
    }
    // Set every value before emitting changes so listeners see one complete method.
    methodState.applying = true;
    try {
        Object.entries( fields ).forEach( function( entry ) {
            document.getElementById( entry[0] ).value = entry[1];
        } );
        Object.keys( fields ).forEach( function( id ) {
            document.getElementById( id ).dispatchEvent( new Event( 'change', { bubbles: true } ) );
        } );
    }
    finally {
        methodState.applying = false;
    }
};

ready( function() {
    var field = document.getElementById( 'practice_chooser_calls' ),
        stage = document.getElementById( 'practice_chooser_stage' ),
        notation = document.getElementById( 'practice_chooser_notation' ),
        editor = document.getElementById( 'call_editor_rows' ),
        status = document.getElementById( 'call_editor_status' ),
        writing = false, importError = '', previousStage = stage.value, previousNotation = notation.value;

    var methodName = document.getElementById( 'practice_chooser_name' ),
        previousName = methodName.value,
        toggle = document.getElementById( 'call_editor_toggle' ),
        panel = document.getElementById( 'call_editor_panel' );
    // Keep the editor's visibility, focus and keyboard access in sync.
    var setExpanded = function( expanded ) {
        if( !expanded && panel.contains( document.activeElement ) ) { toggle.focus(); }
        toggle.setAttribute( 'aria-expanded', String( expanded ) );
        panel.inert = !expanded;
        toggle.closest( '.call_editor' ).classList.toggle( 'open', expanded );
    };
    toggle.addEventListener( 'click', function() {
        setExpanded( toggle.getAttribute( 'aria-expanded' ) !== 'true' );
    } );
    var closeWhenCleared = function() {
        if( methodName.value === '' && toggle.getAttribute( 'aria-expanded' ) === 'true' ) {
            setExpanded( false );
        }
    };
    methodName.addEventListener( 'input', closeWhenCleared );
    methodName.addEventListener( 'change', closeWhenCleared );

    // Build an editable card for one call definition.
    var addRow = function( name, call, animate ) {
        var wrapper = document.createElement( 'div' ),
            content = document.createElement( 'div' ),
            row = document.createElement( 'fieldset' );
        wrapper.className = animate ? 'call_row call_row_new' : 'call_row';
        row.setAttribute( 'aria-label', 'Call' );
        var values = { name: name, symbol: call.symbol, notation: call.notation,
            from: call.from, every: call.every, cover: call.cover };
        Object.entries( values ).forEach( function( entry ) {
            var label = document.createElement( 'label' ),
                input = document.createElement( 'input' );
            label.textContent = entry[0].charAt( 0 ).toUpperCase() + entry[0].slice( 1 );
            input.dataset.field = entry[0];
            input.value = entry[1] === undefined ? '' : entry[1];
            input.type = ['from', 'every', 'cover'].includes( entry[0] ) ? 'number' : 'text';
            if( entry[0] === 'cover' ) {
                label.textContent = 'Cover (calculated)';
                input.readOnly = true;
                input.title = 'Calculated from call notation';
            }
            if( input.type === 'number' ) {
                input.step = '1';
                if( entry[0] !== 'from' ) { input.min = '1'; }
            }
            input.autocomplete = 'off';
            if( input.type === 'text' ) { input.autocapitalize = 'none'; }
            label.appendChild( input );
            row.appendChild( label );
        } );
        var remove = document.createElement( 'button' );
        remove.type = 'button';
        remove.className = 'call_action call_remove';
        remove.textContent = 'Remove call';
        var icon = document.createElement( 'span' );
        icon.setAttribute( 'aria-hidden', 'true' );
        icon.textContent = '−';
        remove.appendChild( icon );
        remove.addEventListener( 'click', function() {
            document.getElementById( 'call_editor_add' ).focus();
            if( window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches ) {
                wrapper.remove();
            }
            else {
                // Exclude the card from saved calls while its removal animates.
                wrapper.inert = true;
                var finishRemoval = function( event ) {
                    if( event.target === wrapper && event.animationName === 'call_row_close' ) {
                        wrapper.remove();
                    }
                };
                wrapper.addEventListener( 'animationend', finishRemoval );
                wrapper.addEventListener( 'animationcancel', finishRemoval );
                wrapper.classList.remove( 'call_row_new' );
                wrapper.classList.add( 'call_row_removing' );
            }
            validateDraft();
        } );
        row.appendChild( remove );
        content.appendChild( row );
        wrapper.appendChild( content );
        editor.appendChild( wrapper );
        return row;
    };
    // Validate the editable cards without changing the committed calls.
    var validateDraft = function() {
        if( importError ) {
            status.textContent = importError;
            return null;
        }
        var entries = [], names = new Set(), symbols = new Set(), error = '', notationError = '';
        editor.querySelectorAll( 'fieldset' ).forEach( function( row ) {
            if( row.parentElement.parentElement.inert ) { return; }
            var values = {}, coverInput;
            row.querySelectorAll( 'input' ).forEach( function( input ) {
                if( input.dataset.field === 'cover' ) { coverInput = input; return; }
                values[input.dataset.field] = input.type === 'number' ?
                    (input.value.trim() === '' ? null : Number( input.value )) : input.value;
            } );
            var name = values.name.trim();
            delete values.name;
            if( !name || names.has( name ) ) { error = 'Call names must be nonempty and unique.'; }
            names.add( name );
            if( values.symbol && symbols.has( values.symbol ) && !error ) {
                error = 'Call symbols must be unique.';
            }
            symbols.add( values.symbol );
            // Update cover even while other fields in the card are incomplete.
            try { values.cover = parseCallNotation( values.notation, parseInt( stage.value, 10 ), name ).length; }
            catch( problem ) {
                values.cover = null;
                if( !notationError ) { notationError = problem.message; }
            }
            coverInput.value = values.cover === null ? '' : values.cover;
            entries.push( Object.assign( { name: name }, values ) );
        } );
        if( error ) {
            status.textContent = error;
            return null;
        }
        try {
            var calls = parseCalls( entries, parseInt( stage.value, 10 ) );
            status.textContent = '';
            return calls;
        }
        catch( problem ) {
            status.textContent = notationError || problem.message;
            return null;
        }
    };
    editor.addEventListener( 'input', validateDraft );
    editor.addEventListener( 'change', function( event ) { event.stopPropagation(); } );
    document.getElementById( 'call_editor_add' ).addEventListener( 'click', function() {
        var stageNumber = Number( stage.value ),
            leadLength = Number.isInteger( stageNumber ) && stageNumber >= 3 && stageNumber <= 16 && notation.value.trim() ?
                PlaceNotation.explode( PlaceNotation.expand( notation.value, stageNumber ) ).length : 0,
            row = addRow( '', { symbol: '', notation: '', from: 0, every: leadLength || '', cover: '' }, true );
        validateDraft();
        if( !leadLength ) { status.textContent += ' Select a stage and enter valid place notation to calculate Every.'; }
        row.querySelector( 'input' ).focus();
    } );
    // Rebuild the editor when calls arrive from search or a link.
    field.addEventListener( 'change', function() {
        if( writing ) { return; }
        editor.replaceChildren();
        var calls;
        try {
            calls = parseCalls( field.value, parseInt( stage.value, 10 ) );
        }
        catch( error ) {
            importError = error.message;
            field.dataset.error = importError;
            status.textContent = importError;
            // Keep malformed URL metadata visible and correctable rather than dropping it.
            var repair = document.createElement( 'button' );
            repair.type = 'button';
            repair.textContent = 'Clear invalid calls';
            repair.addEventListener( 'click', function() {
                repair.remove();
                importError = '';
                validateDraft();
            } );
            editor.appendChild( repair );
            return;
        }
        importError = '';
        delete field.dataset.error;
        status.textContent = '';
        calls.forEach( function( call ) { addRow( call.name, call ); } );
        field.value = calls.length ? serializeCalls( calls ) : '';
    } );
    // Commit a valid draft before the section navigator handles Next.
    document.querySelector( '#selectMethod .next_button button' ).addEventListener( 'click', function( event ) {
        if( methodState.restoring ) { return; }
        var calls = validateDraft();
        if( !calls ) {
            event.preventDefault();
            event.stopImmediatePropagation();
            setExpanded( true );
            var firstInput = editor.querySelector( 'input' ) || editor.querySelector( 'button' );
            if( firstInput ) { firstInput.focus(); }
            return;
        }
        var value = calls.length ? serializeCalls( calls ) : '';
        if( value !== field.value || field.dataset.error ) {
            field.value = value;
            delete field.dataset.error;
            writing = true;
            try { field.dispatchEvent( new Event( 'change', { bubbles: true } ) ); }
            finally { writing = false; }
        }
    } );
    // Manual method changes reset touch settings and invalidate call definitions.
    var methodChanged = function() {
        var changed = stage.value !== previousStage || notation.value !== previousNotation;
        previousStage = stage.value;
        previousNotation = notation.value;
        if( changed && !methodState.applying ) {
            document.dispatchEvent( new Event( 'methodchange' ) );
            if( field.value || editor.children.length ) {
                field.value = '';
                field.dispatchEvent( new Event( 'change', { bubbles: true } ) );
                status.textContent = 'Calls cleared because the stage or method notation changed.';
            }
        }
    };
    stage.addEventListener( 'change', methodChanged );
    notation.addEventListener( 'input', methodChanged );
    notation.addEventListener( 'change', methodChanged );
    methodName.addEventListener( 'change', function() {
        var changed = methodName.value !== previousName;
        previousName = methodName.value;
        if( changed && !methodState.applying ) {
            document.dispatchEvent( new Event( 'methodchange' ) );
        }
    } );
} );

export { applyMethodFields, methodState };
