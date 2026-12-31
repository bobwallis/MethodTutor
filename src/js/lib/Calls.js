import PlaceNotation from './PlaceNotation.js';

/** Parse and validate call definitions and touch sequences. */

// Keep negative call offsets in the same range as positive change numbers.
var modulo = function( value, period ) {
    var remainder = value % period;
    return remainder < 0 ? remainder + period : remainder;
};

/**
 * Validate and expand call notation into changes.
 * @param {string} notation Call place notation.
 * @param {number} stage Number of bells.
 * @param {string} name Call name for validation errors.
 * @returns {number[][]} Parsed changes.
 */
var parseCallNotation = function( notation, stage, name ) {
    if( !Number.isInteger( stage ) || stage < 3 || stage > 16 ) {
        throw new Error( 'Choose a stage from 3 to 16 before defining calls.' );
    }
    if( typeof notation !== 'string' || !notation.trim() ||
        !/^[0-9A-WYZa-wyzxX.\s,+&()[\]-]+$/.test( notation ) ) {
        throw new Error( (name || 'Call') + ': enter valid place notation.' );
    }
    // Check symbols before expansion, which can otherwise discard invalid input.
    var raw = notation.toUpperCase().replace( /X/g, 'x' ),
        characters = raw.match( /[0-9A-Z]/g ) || [];
    if( characters.some( function( character ) {
        var bell = PlaceNotation.charToBell( character );
        return bell === null || bell >= stage;
    } ) || raw.split( ',' ).some( function( block ) {
        return !/^[&+]?(?:[0-9A-Zx.\s-]|\([0-9A-Z]{2}\)|\[[0-9A-Z]+\])+$/.test( block.trim() );
    } ) ||
        /(^|[.,])\s*[.,]|[.,]\s*$/.test( raw ) ) {
        throw new Error( (name || 'Call') + ': notation must use valid places for this stage and balanced jump brackets.' );
    }
    var changes = PlaceNotation.parse( PlaceNotation.expand( notation, stage ), stage );
    if( !changes.length || changes.some( function( change ) {
        return change.length !== stage || new Set( change ).size !== stage ||
            Array.from( change ).some( function( place ) { return !Number.isInteger( place ) || place < 0 || place >= stage; } );
    } ) ) {
        throw new Error( (name || 'Call') + ': notation must expand to valid changes.' );
    }
    return changes;
};

/**
 * Validate call metadata from search, the editor, or a URL.
 * Keeps the first definition for each symbol in input order. Offsets identify
 * the first replaced change, using positive change numbers.
 * @param {string|Object|Array} value Call definitions keyed by name or an ordered array of named calls.
 * @param {number} stage Number of bells.
 * @returns {Object[]} Validated definitions including parsed permutations.
 * @throws {Error} If definitions are invalid.
 */
var parseCalls = function( value, stage ) {
    var data = typeof value === 'string' ? (value.trim() ? JSON.parse( value ) : {}) : value;
    if( data === undefined || (Array.isArray( data ) && data.length === 0) ) { return []; }
    if( !data || typeof data !== 'object' ) {
        throw new Error( 'Calls must be an object keyed by call name or an array of named calls.' );
    }
    // Accept both ordered editor entries and objects from method metadata.
    var entries = Array.isArray( data ) ?
        data.map( function( call ) { return [call && typeof call.name === 'string' ? call.name : '', call]; } ) :
        Object.entries( data );
    if( !entries.length ) { return []; }
    if( !Number.isInteger( stage ) || stage < 3 || stage > 16 ) {
        throw new Error( 'Choose a stage from 3 to 16 before defining calls.' );
    }
    var symbols = new Set(),
        names = new Set(),
        calls = [];
    entries.forEach( function( entry ) {
        var name = typeof entry[0] === 'string' ? entry[0].trim() : '',
            call = entry[1];
        if( !call || typeof call !== 'object' || Array.isArray( call ) ) {
            throw new Error( (name || 'Call') + ': enter a call definition.' );
        }
        if( name.toLowerCase() === 'plain' ) {
            throw new Error( 'Plain is reserved; choose a different call name.' );
        }
        if( typeof call.symbol !== 'string' || Array.from( call.symbol ).length !== 1 ||
            /\s/.test( call.symbol ) || call.symbol === 'p' ) {
            throw new Error( (name || 'Call') + ': use a one-character symbol other than p or whitespace.' );
        }
        // The first definition of a symbol takes precedence, even if later ones differ.
        if( symbols.has( call.symbol ) ) { return; }
        symbols.add( call.symbol );
        if( !name || names.has( name ) ) { throw new Error( 'Call names must be nonempty and unique.' ); }
        names.add( name );
        if( !Number.isSafeInteger( call.from ) || !Number.isSafeInteger( call.every ) || call.every < 1 ) {
            throw new Error( name + ': from must be an integer and every must be a positive integer.' );
        }
        // Cover is always derived, including for imported calls with a legacy cover field.
        var changes = parseCallNotation( call.notation, stage, name );
        calls.push( { name: name, symbol: call.symbol, notation: call.notation.trim(),
            from: call.from, every: call.every, cover: changes.length, changes: changes } );
    } );
    return calls;
};

/** Serialize only the public call fields, without runtime permutations. */
var serializeCalls = function( calls ) {
    return JSON.stringify( Object.fromEntries( calls.map( function( call ) {
        return [call.name, { symbol: call.symbol, notation: call.notation,
            from: call.from, every: call.every, cover: call.cover }];
    } ) ) );
};

/** Validate a sequence, ignoring whitespace but preserving configured symbol case. */
var parseSequence = function( value, calls ) {
    var sequence = Array.from( value.replace( /\s/g, '' ) ),
        symbols = new Set( calls.map( function( call ) { return call.symbol; } ) );
    if( !sequence.length ) { throw new Error( 'Enter a touch sequence, or choose Random.' ); }
    sequence.forEach( function( symbol ) {
        if( symbol !== 'p' && !symbols.has( symbol ) ) {
            throw new Error( 'Unknown touch symbol "' + symbol + '". Use a defined call symbol.' );
        }
    } );
    return sequence;
};

export { parseCallNotation, parseCalls, serializeCalls, parseSequence, modulo };
