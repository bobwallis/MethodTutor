import ready from '../lib/ready.js';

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
