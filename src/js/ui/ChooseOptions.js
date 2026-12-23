import ready from '../lib/ready.js';

/**
 * Option selection interactions for the second setup screen.
 *
 * Keeps tab-group state classes in sync with selected radios, adapts
 * place-bell availability when stage changes, and controls the options panel.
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

    // Keep selection styling in sync for both pointer and native keyboard input.
    var radios = document.querySelectorAll( 'ul.tab_group input[type=radio]' );
    for( var i = 0; i < radios.length; i++ ) {
        radios[i].addEventListener( 'change', function( e ) {
            e.target.parentElement.parentElement.querySelectorAll( 'li' ).forEach( function( node ) {
                node.classList.remove( 'active' );
            } );
            e.target.parentElement.classList.add( 'active' );
        } );
    }

    // Listen for changes to the stage and adjust the place bell selector
    var practice_chooser_bell = document.getElementById( 'practice_chooser_bell' );
    document.getElementById( 'practice_chooser_stage' ).addEventListener( 'change', function( e ) {
        var newStage = parseInt( e.target.value, 10 ),
            currentPlaceBell = parseInt( practice_chooser_bell.querySelector( 'li.active input' ).value, 10 );
        // Change the selector to the current stage
        practice_chooser_bell.className = 'tab_group _'+newStage;
        // If the currently selected place bell has fallen off the end then reset to the heaviest bell available
        if( newStage < currentPlaceBell ) {
            practice_chooser_bell.querySelector( 'input#practice_chooser_bell_'+newStage ).click();
        }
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
} );
