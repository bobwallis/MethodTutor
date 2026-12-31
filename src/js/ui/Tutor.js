import ready from '../lib/ready.js';
import RingingPractice from '../lib/RingingPractice.js';
import PlaceNotation from '../lib/PlaceNotation.js';
import { parseCalls, parseSequence } from '../lib/Calls.js';

/**
 * Tutor runtime launcher.
 *
 * Reads configured form options when the user starts practice, derives bell-line
 * highlighting metadata, and instantiates `RingingPractice` for the active touch.
 */
ready(function() {
    var practice;
    var destroyPractice = function() {
        if( practice ) {
            practice.destroy();
            practice = null;
        }
    };
    document.querySelector( '#tutor .prev_button button' ).addEventListener( 'click', destroyPractice );

    // Listen for clicks to the Go button, and destroy then re-create the practice interface
    document.getElementById( 'go' ).addEventListener( 'click', function( e ) {
        var i;
        // Validate touch settings before replacing the current practice.
        var length = document.getElementById( 'practice_chooser_length' ).value,
            touch;
        try {
            if( !['lead', 'course', 'touch'].includes( length ) ) { throw new Error( 'Select a valid practice length.' ); }
            if( length === 'touch' ) {
                var callsField = document.getElementById( 'practice_chooser_calls' ),
                    calls = parseCalls( callsField.value, parseInt( document.getElementById( 'practice_chooser_stage' ).value, 10 ) ),
                    mode = document.getElementById( 'practice_chooser_touchMode' ).value,
                    sequence = document.getElementById( 'practice_chooser_touchSequence' ).value;
                if( callsField.dataset.error ) { throw new Error( callsField.dataset.error ); }
                if( !calls.length ) { throw new Error( 'Define calls before practicing a touch.' ); }
                if( !['sequence', 'random'].includes( mode ) ) { throw new Error( 'Select Sequence or Random.' ); }
                if( mode === 'sequence' ) { parseSequence( sequence, calls ); }
                else {
                    // Only pass enabled calls to random practice; plain is separate.
                    var selected = Array.from( document.getElementById( 'touch_random_calls' ).querySelectorAll( 'input:checked' ) ),
                        names = new Set( selected.map( function( input ) { return input.value; } ) ),
                        plain = names.has( 'Plain' );
                    calls = calls.filter( function( call ) { return names.has( call.name ); } );
                    if( !plain && !calls.length ) { throw new Error( 'Select Plain or at least one call for random touches.' ); }
                }
                touch = { calls: calls, mode: mode, sequence: sequence, plain: plain };
            }
        }
        catch( error ) {
            document.getElementById( 'touch_error' ).textContent = error.message;
            document.getElementById( 'go' ).disabled = true;
            e.stopPropagation();
            return;
        }
        destroyPractice();

        // Clear the existing interface
        var practice_container = document.getElementById( 'practice_container' );
        practice_container.innerHTML = '';
        practice_container.replaceWith( practice_container.cloneNode(true) );

        // Read some options into variables
        var option_title = document.getElementById( 'practice_chooser_name' ).value,
            option_leadOrCourse = document.querySelector( '#practice_chooser_leadOrCourse li.active input' ).value,
            option_stage = parseInt( document.getElementById( 'practice_chooser_stage' ).value, 10 ),
            option_notation = PlaceNotation.parse( PlaceNotation.expand( document.getElementById( 'practice_chooser_notation' ).value, option_stage ), option_stage ),
            option_following = parseInt( document.getElementById( 'practice_chooser_bell' ).querySelector( 'li.active input' ).value, 10 ) - 1,
            option_stopAtMidTouchRounds = document.getElementById( 'practice_chooser_stopAtMidTouchRounds_checkbox' ).checked,
            option_showHints = document.getElementById( 'practice_chooser_showHints' ).checked;

        // Read off rule offs
        var option_ruleOffs = {};
        try {
            option_ruleOffs = JSON.parse( document.getElementById( 'practice_chooser_ruleOffs' ).value );
        }
        catch(e) {
            var option_ruleOffs = { from: 0, every: option_notation.length };
        }

        // Work out which bells to draw lines through
        var option_lines = new Array( option_stage ),
            huntBells = PlaceNotation.huntBells( option_notation, option_stage );
        for( i = 0; i < option_stage; ++i ) {
            if( huntBells.indexOf( i ) !== -1 ) {
                option_lines[i] = { color: '#D11', darkColor: '#ff7070', width: 2 };
            }
            else {
                option_lines[i] = null
            }
        }
        option_lines[option_following] = (huntBells.indexOf( option_following ) !== -1)?
            { color: '#D11', darkColor: '#ff7070', width: 4 } :
            { color: '#11D', darkColor: '#80b3ff', width: 4 };

        // Work out how many changes make up a full course (rounds at a lead boundary).
        var option_finishRow = option_notation.length;
        if( option_leadOrCourse === 'course' ) {
            // Replay from rounds (row 0) so each row is actually computed before being checked,
            // rather than assuming a lead has already elapsed before the first check.
            var courseRow = PlaceNotation.rounds( option_stage ),
                startRow = courseRow.slice( 0 ),
                maxCourseRows = 10000;
            option_finishRow = 0;
            do {
                courseRow = PlaceNotation.apply( option_notation[option_finishRow % option_notation.length], courseRow );
                ++option_finishRow;
            } while( option_finishRow < maxCourseRows && !(PlaceNotation.rowsEqual( courseRow, startRow ) && option_finishRow % option_notation.length === 0) );
        }
        // If rounds occurs before the natural end of the lead/course, stop there instead of
        // running the full block; never extend past the originally computed finish row.
        if( option_stopAtMidTouchRounds && !touch ) {
            var roundsRow = PlaceNotation.rounds( option_stage ),
                checkRow = roundsRow.slice( 0 );
            for( var r = 1; r <= option_finishRow; ++r ) {
                checkRow = PlaceNotation.apply( option_notation[(r - 1) % option_notation.length], checkRow );
                if( PlaceNotation.rowsEqual( checkRow, roundsRow ) ) {
                    option_finishRow = r;
                    break;
                }
            }
        }

        // Create a new ringing practice interface
        practice = new RingingPractice( {
            container: 'practice_container',
            title: option_title,
            stage: option_stage,
            notation: option_notation,
            touch: touch,
            following: option_following,
            lines: option_lines,
            ruleOffs: option_ruleOffs,
            introduction: true,
            score: true,
            showHints: option_showHints,
            reducedMotion: window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches,
            thatsAll: (option_leadOrCourse === 'course' || touch)? "That's all!" : ' ',
            finishRow: option_finishRow,
            placeStarts: { from: 0, every: option_notation.length },
            autostart: true,
            buttons: [{text: 'Exit', className: 'plain', callback: function() { document.querySelector( '#tutor .prev_button button' ).dispatchEvent( new Event( 'click', { bubbles: true } ) ); }}]
        } );
    } );
});
