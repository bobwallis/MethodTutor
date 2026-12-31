import PlaceNotation from './PlaceNotation.js';
import { modulo, parseSequence } from './Calls.js';

/**
 * Incremental called rows with bounded history and committed random decisions.
 * Row numbers and method phase remain absolute when old rows are released.
 * @param {{stage: number, notation: number[][], calls: Object[], mode: string,
 * sequence?: string, plain?: boolean, random?: function(): number}} options Validated configuration.
 */
var Touch = function( options ) {
    if( options.mode !== 'sequence' && options.mode !== 'random' ) { throw new Error( 'Select Sequence or Random for touch practice.' ); }
    var notation = options.notation, calls = options.calls,
        stage = options.stage, random = options.random || Math.random, plain = options.plain !== false,
        sequence = options.mode === 'random' ? null : parseSequence( options.sequence, calls ),
        sequenceIndex = 0, changes = 0, active = null,
        rounds = PlaceNotation.rounds( stage ),
        rows = [rounds], base = 0, events = [],
        decisions = new Map(), finishedAt = null;
    if( !notation.length || (sequence && !calls.length) ) { throw new Error( 'Touch practice requires a method and defined calls.' ); }
    if( !sequence && !calls.length && !plain ) { throw new Error( 'Select Plain or at least one call for random touches.' ); }

    // Commit each decision once, including choices made ahead for announcements.
    var decide = function( change ) {
        if( decisions.has( change ) ) { return; }
        var eligible = calls.filter( function( call ) {
            return modulo( change, call.every ) === modulo( call.from, call.every );
        } );
        if( !eligible.length ) { return; }
        var chosen = null;
        if( sequence ) {
            var symbol = sequence[sequenceIndex];
            chosen = eligible.find( function( call ) { return call.symbol === symbol; } ) || null;
            // A call waits for its own opportunity; plain uses any opportunity.
            if( symbol === 'p' || chosen ) { sequenceIndex = (sequenceIndex + 1) % sequence.length; }
        }
        else {
            var choice = random();
            if( !Number.isFinite( choice ) || choice < 0 || choice >= 1 ) { throw new Error( 'Random choices must be numbers from 0 up to, but not including, 1.' ); }
            // Reserve the first choice for plain when it is enabled.
            chosen = eligible[Math.floor( choice * (eligible.length + (plain ? 1 : 0)) ) - (plain ? 1 : 0)] || null;
        }
        decisions.set( change, chosen );
        if( chosen ) {
            // A later call replaces the earlier call and ends its announcement.
            events.forEach( function( event ) {
                event.to = Math.min( event.to, change - 1 );
            } );
            events.push( { from: Math.max( 0, change - 2 ), to: change + chosen.cover - 1, name: chosen.name } );
        }
    };
    // Apply the active call, or the method change at the same absolute phase.
    var generate = function() {
        var change = changes + 1;
        decide( change );
        if( decisions.get( change ) ) {
            active = { call: decisions.get( change ), index: 0 };
        }
        var permutation = active ? active.call.changes[active.index++] : notation[changes % notation.length],
            row = PlaceNotation.apply( permutation, rows[rows.length - 1] );
        rows.push( row );
        ++changes;
        if( active && active.index === active.call.cover ) { active = null; }
        decisions.delete( change );
        if( sequence && PlaceNotation.rowsEqual( row, rounds ) ) { finishedAt = changes; }
    };

    /** Generate through an absolute row and commit the next announcement decisions. */
    this.ensure = function( row ) {
        while( changes < row && finishedAt === null ) { generate(); }
        if( finishedAt === null ) {
            decide( changes + 1 );
            decide( changes + 2 );
        }
    };
    // Rows keep their absolute numbers even when the start of the buffer is released.
    this.row = function( index ) { return rows[index - base]; };
    this.messages = function( index ) {
        return events.filter( function( event ) { return index >= event.from && index <= event.to; } )
            .map( function( event ) { return event.name; } );
    };
    /** Return announcements that have appeared and are still in retained history. */
    this.announcements = function( index ) {
        return events.filter( function( event ) { return event.from <= index; } );
    };
    /** Discard old history while retaining the latest row needed to continue. */
    this.releaseBefore = function( index ) {
        var count = Math.min( Math.max( 0, index - base ), rows.length - 1 );
        rows.splice( 0, count );
        base += count;
        events = events.filter( function( event ) { return event.to >= base; } );
    };
    this.end = function() { return finishedAt; };
    this.base = function() { return base; };
    this.last = function() { return changes; };
    this.storage = function() { return { rows: rows.length, events: events.length, decisions: decisions.size }; };
    this.ensure( 2 );
};

export default Touch;
