import ready from '../lib/ready.js';
import PlaceNotation from '../lib/PlaceNotation.js';
import { parseCalls, parseSequence } from '../lib/Calls.js';

/**
 * Option selection interactions for the second setup screen.
 *
 * Keeps tab-group state and indicators in sync with selected radios, lays out
 * available place bells in a responsive grid, and controls the options panel.
 */
ready(function() {
    var otherOptions = document.querySelector( '.other_options' ),
        otherOptionsButton = otherOptions.querySelector( 'button' ),
        otherOptionsPanel = document.getElementById( 'other_options_panel' );
    otherOptionsButton.addEventListener( 'click', function() {
        var expanded = otherOptionsButton.getAttribute( 'aria-expanded' ) !== 'true';
        otherOptionsButton.setAttribute( 'aria-expanded', String( expanded ) );
        otherOptionsPanel.inert = !expanded;
        otherOptions.classList.toggle( 'open', expanded );
    } );

    // Balance the rows without shrinking bell targets below 40px.
    var updateBellLayout = function( group ) {
        var bells = group.querySelectorAll( 'li:not([hidden])' ),
            capacity = Math.max( 1, Math.floor( group.clientWidth / 40 ) ),
            rows = Math.max( 1, Math.ceil( bells.length / capacity ) ),
            columns = Math.max( 1, Math.ceil( bells.length / rows ) );
        group.style.setProperty( '--bell-columns', columns );
        bells.forEach( function( bell, index ) {
            bell.classList.toggle( 'row_start', index % columns === 0 );
            bell.classList.toggle( 'first_row', index < columns );
        } );
    };
    var updateIndicator = function( group ) {
        if( group.id === 'practice_chooser_bell' ) {
            updateBellLayout( group );
        }
        var selected = group.querySelector( 'li.active' ),
            width = selected.offsetWidth;
        if( !width ) {
            group.removeAttribute( 'data-indicator-ready' );
            return;
        }
        group.style.setProperty( '--indicator-position', (selected.offsetLeft + width / 2)+'px' );
        group.style.setProperty( '--indicator-top', (selected.offsetTop + selected.offsetHeight - 4)+'px' );
        group.style.setProperty( '--indicator-width', Math.min( width / 2, 32 )+'px' );
        if( !group.hasAttribute( 'data-indicator-ready' ) ) {
            // Commit the initial position before enabling the sliding transition.
            group.getBoundingClientRect();
        }
        group.setAttribute( 'data-indicator-ready', '' );
    };
    var groupObserver = new ResizeObserver( function( entries ) {
        entries.forEach( function( entry ) { updateIndicator( entry.target ); } );
    } );
    document.querySelectorAll( 'ul.tab_group' ).forEach( function( group ) {
        updateIndicator( group );
        groupObserver.observe( group );
    } );
    document.addEventListener( 'layoutchange', function() {
        document.querySelectorAll( 'ul.tab_group' ).forEach( updateIndicator );
    } );

    // Keep selection styling in sync for both pointer and native keyboard input.
    var radios = document.querySelectorAll( 'ul.tab_group input[type=radio]' );
    for( var i = 0; i < radios.length; i++ ) {
        radios[i].addEventListener( 'change', function( e ) {
            var group = e.target.parentElement.parentElement;
            group.querySelectorAll( 'li' ).forEach( function( node ) {
                node.classList.remove( 'active' );
            } );
            e.target.parentElement.classList.add( 'active' );
            updateIndicator( group );
        } );
    }

    // Listen for changes to the stage and adjust the place bell selector
    var practice_chooser_bell = document.getElementById( 'practice_chooser_bell' );
    document.getElementById( 'practice_chooser_stage' ).addEventListener( 'change', function( e ) {
        var newStage = parseInt( e.target.value, 10 ),
            currentPlaceBell = parseInt( practice_chooser_bell.querySelector( 'li.active input' ).value, 10 );
        practice_chooser_bell.querySelectorAll( 'li' ).forEach( function( bell ) {
            bell.hidden = !(parseInt( bell.querySelector( 'input' ).value, 10 ) <= newStage);
        } );
        // If the currently selected place bell has fallen off the end then reset to the heaviest bell available
        if( newStage < currentPlaceBell ) {
            practice_chooser_bell.querySelector( 'input#practice_chooser_bell_'+newStage ).click();
        }
        updateIndicator( practice_chooser_bell );
    } );

    // Listen for changes to the method and update the default place bell accordingly
    var previousMethod;
    document.querySelector( '#selectMethod .next_button button' ).addEventListener( 'click', function() {
        var title = document.getElementById( 'practice_chooser_name' ).value,
            notation = document.getElementById( 'practice_chooser_notation' ).value,
            stage = Number( document.getElementById( 'practice_chooser_stage' ).value ),
            method = JSON.stringify( [title, stage, notation] );
        // Keep the user's choice when returning to the same method.
        if( method === previousMethod ) { return; }
        if( !Number.isInteger( stage ) || stage < 3 || stage > 16 || !notation.trim() ) {
            console.warn( 'Cannot choose a default place bell without a valid stage and place notation.' );
            return;
        }
        var changes = PlaceNotation.parse( PlaceNotation.expand( notation, stage ), stage );
        if( !changes.length ) {
            console.warn( 'Cannot choose a default place bell from invalid place notation.' );
            return;
        }
        // Choose the first non-hunt bell, or bell 2 if all are hunt bells.
        var hunts = PlaceNotation.huntBells( changes, stage ), bell = 0;
        while( bell < stage && hunts.includes( bell ) ) { ++bell; }
        var selected = practice_chooser_bell.querySelector( 'input#practice_chooser_bell_' + (bell === stage ? 2 : bell + 1) );
        if( !selected.checked ) { selected.click(); }
        previousMethod = method;
    } );

    // Listen for changes to the method name and set the title
    var sectionTitle = document.querySelector( '#chooseOptions h3' );
    document.getElementById( 'practice_chooser_name' ).addEventListener( 'change', function( e ) {
            sectionTitle.innerText = e.target.value;
    });

    // Keep the visible stop-at-mid-touch checkbox in sync with the hidden hash-backed field.
    var stopAtMidTouchRounds = document.getElementById( 'practice_chooser_stopAtMidTouchRounds_checkbox' ),
        stopAtMidTouchRoundsField = document.getElementById( 'practice_chooser_stopAtMidTouchRounds' );

    var syncStopAtMidTouchRoundsField = function() {
        stopAtMidTouchRoundsField.value = stopAtMidTouchRounds.checked? '1' : '';
        stopAtMidTouchRoundsField.dispatchEvent( new Event( 'change', { bubbles: true } ) );
    };

    stopAtMidTouchRounds.addEventListener( 'change', syncStopAtMidTouchRoundsField );
    stopAtMidTouchRoundsField.addEventListener( 'change', function() {
        stopAtMidTouchRounds.checked = !!stopAtMidTouchRoundsField.value;
    } );

    // Keep touch controls, their hash-backed fields and validation in sync.
    var callsField = document.getElementById( 'practice_chooser_calls' ),
        lengthField = document.getElementById( 'practice_chooser_length' ),
        modeField = document.getElementById( 'practice_chooser_touchMode' ),
        sequenceField = document.getElementById( 'practice_chooser_touchSequence' ),
        touchRadio = document.getElementById( 'practice_chooser_leadOrCourse_touch' ),
        touchPanel = document.getElementById( 'touch_options' ),
        randomOptions = document.getElementById( 'touch_random_options' ),
        randomCalls = document.getElementById( 'touch_random_calls' ),
        availability = document.getElementById( 'touch_availability' ),
        touchError = document.getElementById( 'touch_error' ),
        go = document.getElementById( 'go' ),
        randomCallsSignature, randomMethodSignature,
        randomPreferences = new Map();

    var setField = function( field, value ) {
        if( field.value !== value ) {
            field.value = value;
            field.dispatchEvent( new Event( 'change', { bubbles: true } ) );
        }
    };
    var restoreRadio = function( group, value ) {
        var radio = Array.from( group.querySelectorAll( 'input' ) ).find( function( input ) { return input.value === value; } );
        if( radio && !radio.disabled ) {
            radio.checked = true;
            radio.dispatchEvent( new Event( 'change', { bubbles: true } ) );
        }
    };
    // Refresh the available calls, active panel and Go-button validation.
    var updateTouch = function() {
        var calls = [], error = callsField.dataset.error || '';
        if( !error ) {
            try { calls = parseCalls( callsField.value, parseInt( document.getElementById( 'practice_chooser_stage' ).value, 10 ) ); }
            catch( problem ) { error = problem.message; }
        }
        // Remember switch choices across editor rebuilds, but not across methods.
        var methodSignature = JSON.stringify( [
            document.getElementById( 'practice_chooser_stage' ).value,
            document.getElementById( 'practice_chooser_notation' ).value
        ] );
        if( methodSignature !== randomMethodSignature ) {
            randomMethodSignature = methodSignature;
            randomPreferences.clear();
        }
        var signature = JSON.stringify( [
            methodSignature,
            calls.map( function( call ) { return [call.name, call.symbol, call.notation, call.from, call.every, call.cover]; } )
        ] );
        if( signature !== randomCallsSignature ) {
            randomCallsSignature = signature;
            randomCalls.replaceChildren();
            if( !error ) {
                // Invalid intermediate edits must not discard existing preferences.
                var callNames = new Set( calls.map( function( call ) { return call.name; } ) );
                randomPreferences.forEach( function( value, name ) {
                    if( name !== 'Plain' && !callNames.has( name ) ) { randomPreferences.delete( name ); }
                } );
            }
            [{ name: 'Plain' }].concat( calls ).forEach( function( call ) {
                var label = document.createElement( 'label' ),
                    input = document.createElement( 'input' ),
                    name = document.createElement( 'span' );
                label.className = 'random_call_option';
                input.type = 'checkbox';
                input.value = call.name;
                input.checked = randomPreferences.get( call.name ) !== false;
                name.textContent = call.name;
                input.addEventListener( 'change', function( event ) {
                    event.stopPropagation();
                    randomPreferences.set( call.name, input.checked );
                    updateTouch();
                } );
                label.appendChild( input );
                label.appendChild( name );
                randomCalls.appendChild( label );
            } );
        }
        // Disable touch if calls are unavailable; fall back to plain course if selected.
        touchRadio.disabled = !calls.length || !!error;
        touchRadio.parentElement.classList.toggle( 'disabled', touchRadio.disabled );
        availability.textContent = error ? 'Touch unavailable: ' + error :
            (calls.length ? '' : 'Define calls to enable Touch.');
        availability.hidden = !availability.textContent;
        if( touchRadio.disabled && lengthField.value === 'touch' ) {
            setField( lengthField, 'course' );
        }
        var touching = lengthField.value === 'touch',
            random = modeField.value === 'random',
            lengthValid = ['lead', 'course', 'touch'].includes( lengthField.value ),
            modeValid = ['sequence', 'random'].includes( modeField.value );
        touchPanel.classList.toggle( 'open', touching );
        touchPanel.inert = !touching;
        var sequenceOptions = document.getElementById( 'touch_sequence_options' );
        sequenceOptions.classList.toggle( 'open', !random );
        sequenceOptions.inert = random;
        randomOptions.classList.toggle( 'open', random );
        randomOptions.inert = !random;
        document.getElementById( 'touch_symbols' ).textContent = 'p = Plain' + calls.map( function( call ) {
            return '; ' + call.symbol + ' = ' + call.name;
        } ).join( '' );
        // Validate only the settings used by the selected practice mode.
        error = lengthValid ? '' : 'Invalid practice length in the URL. Select a length.';
        if( touching ) {
            if( !modeValid ) { error = 'Invalid touch mode in the URL. Select Sequence or Random.'; }
            else if( random && !randomCalls.querySelector( 'input:checked' ) ) {
                error = 'Select Plain or at least one call for random touches.';
            }
            else if( !random ) {
                try { parseSequence( sequenceField.value, calls ); }
                catch( problem ) { error = problem.message; }
            }
        }
        touchError.textContent = error;
        sequenceField.setAttribute( 'aria-invalid', String( touching && !random && !!error ) );
        go.disabled = !!error;
        stopAtMidTouchRounds.disabled = touching;
        var roundsGuidance = document.getElementById( 'touch_rounds_guidance' );
        roundsGuidance.hidden = !touching;
        roundsGuidance.textContent = random ? 'Random touches do not stop at rounds.' : 'Configured touches always stop at the first return to rounds.';
        if( touching ) { updateIndicator( document.getElementById( 'practice_chooser_touchType' ) ); }
    };
    // Synchronise radio selections with the hidden fields used by links.
    var lengthGroup = document.getElementById( 'practice_chooser_leadOrCourse' ),
        modeGroup = document.getElementById( 'practice_chooser_touchType' );
    lengthGroup.addEventListener( 'change', function( event ) {
        setField( lengthField, event.target.value );
        updateTouch();
    } );
    modeGroup.addEventListener( 'change', function( event ) {
        setField( modeField, event.target.value );
        updateTouch();
    } );
    lengthField.addEventListener( 'change', function() {
        restoreRadio( lengthGroup, lengthField.value );
        updateTouch();
    } );
    modeField.addEventListener( 'change', function() {
        restoreRadio( modeGroup, modeField.value );
        updateTouch();
    } );
    callsField.addEventListener( 'change', updateTouch );
    document.addEventListener( 'methodchange', function() {
        randomPreferences.clear();
        randomCallsSignature = undefined;
        if( lengthField.value === 'touch' ) { setField( lengthField, 'course' ); }
        setField( modeField, 'random' );
        setField( sequenceField, '' );
        updateTouch();
    } );
    document.addEventListener( 'hashrestore', function() {
        // Random switch choices are session-only, not part of a link.
        randomPreferences.clear();
        randomCallsSignature = undefined;
        updateTouch();
    } );
    sequenceField.addEventListener( 'input', function() {
        updateTouch();
        sequenceField.dispatchEvent( new Event( 'change', { bubbles: true } ) );
    } );
    sequenceField.addEventListener( 'change', updateTouch );
    updateTouch();
} );
