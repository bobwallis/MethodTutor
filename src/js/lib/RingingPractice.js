import PlaceNotation from './PlaceNotation.js';
import Canvas from './Canvas.js';
import MeasureCanvasTextOffset from './MeasureCanvasTextOffset.js';
import Text from './Text.js';
import Touch from './Touch.js';

/**
 * Canvas-based ringing tutor runtime.
 *
 * Responsibilities:
 * - Normalise constructor options from UI input.
 * - Build and own all tutor DOM/canvas controls inside a container.
 * - Precompute finite practice or stream called rows with bounded history.
 * - Animate movement/scrolling on demand, sleeping while paused or settled.
 * - Track score/progress and input feedback while following a selected bell.
 * - Cache and display optional work hints after an idle period.
 * - Release animation and event handlers through destroy() when leaving the tutor.
 *
 * Finite practice is intentionally front-loaded: expensive parsing, row generation,
 * and text rendering are done once during setup so the animation loop mainly
 * interpolates positions and blits cached canvases. Resizing recentres the drawing
 * while retaining fixed bell spacing and the text caches.
 *
 * @param {Object} options Tutor configuration supplied by the UI.
 * @param {{calls: Object[], mode: string, sequence?: string}} [options.touch]
 * Incremental touch configuration; calls are validated with `parseCalls`.
 * @param {boolean} [options.reducedMotion=false] Snap row movement and scrolling
 * and show hints without fading.
 */
var RingingPractice = function( options ) {
	// Settings
	var changeSpeed = 250;

	// Manage the practice sessions events
	var events = new AbortController();

	// Create and destroy the flash timers for visual feedback
	var flashTimers = new Map();
	var scheduleFlash = function( key, callback ) {
		window.clearTimeout( flashTimers.get( key ) );
		flashTimers.set( key, window.setTimeout( function() {
			flashTimers.delete( key );
			if( !events.signal.aborted ) { callback(); }
		}, 50 ) );
	};

	// Manage the animation frame
	var animationFrame;
	var stopAnimation = function() {
		window.cancelAnimationFrame( animationFrame );
		animationFrame = undefined;
		previousTimestamp = null;
	};

	// Normalise constructor input into runtime-friendly values.
	//
	// The UI can pass strings, parsed notation, explicit rows, or booleans in a few
	// different shapes. Everything is converted here so later code can assume a stable
	// representation.
	var container = (typeof options.container === 'string')? document.getElementById( options.container ) : options.container,
		stage     = parseInt( options.stage ),
		notation  = (typeof options.notation  === 'string')? PlaceNotation.parse( PlaceNotation.expand( options.notation, stage ), stage ) : options.notation,
		startRow  = (typeof options.startRow  === 'string')? options.startRow.split( '' ).map( PlaceNotation.charToBell ) : ((typeof options.startRow === 'object')? options.startRow.slice(0) : PlaceNotation.rounds( stage )),
		finishRow = ((typeof options.finishRow === 'string')? options.finishRow.split( '' ).map( PlaceNotation.charToBell ) :
					((typeof options.finishRow === 'object')? options.finishRow.slice(0) :
					((typeof options.finishRow === 'number'? Math.floor( options.finishRow ) :
					PlaceNotation.rounds( stage ) )))),
		following = options.following;
	if( typeof options.score !== 'boolean' ) {
		options.score = false;
	}
	if( typeof options.introduction !== 'boolean' ) {
		options.introduction = false;
	}
	if( typeof options.autostart !== 'boolean' ) {
		options.autostart = false;
	}
	if( typeof options.reducedMotion !== 'boolean' ) {
		options.reducedMotion = false;
	}
	if( Object.prototype.toString.call(options.buttons) !== '[object Array]' ) {
		options.buttons = [];
	}
	if( typeof options.thatsAll !== 'boolean' && typeof options.thatsAll !== 'string' ) {
		options.thatsAll = false;
	}
	if( typeof options.hbIndicator === 'boolean' ) {
		options.hbIndicator = options.hbIndicator | 0;
	}
	if( options.hbIndicator !== 1 && options.hbIndicator !== -1 ) {
		options.hbIndicator = 0;
	}
	var hasRuleOffs = typeof options.ruleOffs === 'object',
		hasPlaceStarts = typeof options.placeStarts === 'object',
		hasIntroduction = options.introduction,
		hasHBIndicator = options.hbIndicator !== 0;
	// Keep enough nearby rows to describe work around called changes.
	var touch, touchPositions = new Map(), callCanvases = new Map(), callAnchors = new Map(),
		hintContext = options.touch ? 2 * Math.max( notation.length,
			...options.touch.calls.map( function( call ) { return call.cover; } ) ) + 12 : 0;

	// Derive a drawing area that leaves room for the bottom control strip.
	var canvasWidth   = (typeof options.width == 'number')? options.width : container.offsetWidth,
		canvasHeight  = ((typeof options.height == 'number')? options.height : container.offsetHeight) - 30,
		bellWidth     = 20,
		rowHeight     = bellWidth,
		paddingForLeftMostPosition = (canvasWidth - ((stage-1)*bellWidth))/2;

	// Calling clearRect (to clear the canvas after each frame) is surprisingly resource intensive
	// so we only want to clear the part of the canvas we actually draw on. Calculate what that will be
	var clearLeft  = Math.floor(Math.max(0, paddingForLeftMostPosition - (bellWidth/3))),
		clearWidth = Math.floor(Math.min((stage-1)*bellWidth + (2*bellWidth/3) + 4, canvasWidth - clearLeft));

	// Clear the container
	container.innerHTML = '';

	// Create the canvas
	var canvas = new Canvas( {
		id: 'practice_canvas',
		width: canvasWidth,
		height: canvasHeight
	} );
	container.appendChild( canvas.element );

	// Lightweight UI widgets are created as closures so they can own private DOM state
	// while exposing only the operations the runtime actually needs.

	// Create the scoreboard
	var scoreboard = (function() {
		var scoreboard = document.createElement( 'div' );
		scoreboard.className = 'practice_scoreboard';
		container.appendChild( scoreboard );
		var rowCount   = 0,
			errorCount = 0;
		return {
			element: scoreboard,
			show: function() {
				if( options.score ) {
					scoreboard.className = 'practice_scoreboard visible';
				}
			},
			hide: function() {
				scoreboard.className = 'practice_scoreboard';
			},
			reset: function() {
				rowCount = errorCount = 0;
				scoreboard.innerHTML  = 'Changes: '+rowCount+'<br/>Errors: '+errorCount;
			},
			score: function() {
				return Math.max(0,rowCount-errorCount)+'/'+rowCount+' ('+Math.max(0, Math.round(10*(100 - ((errorCount*100)/rowCount)))/10)+'%)';
			},
			correct: function() {
				rowCount++;
				scoreboard.innerHTML = 'Changes: '+rowCount+'<br/>Errors: '+errorCount;
			},
			error: function() {
				errorCount++;
				scoreboard.innerHTML = 'Changes: '+rowCount+'<br/>Errors: '+errorCount;
			}
		};
	})();

	// Red error overlays in the background
	var errorFlash = (function() {
		var errorFlashes = {};
		['left', 'down', 'right'].forEach( function( e ) {
			errorFlashes[e] = document.createElement( 'div' );
			errorFlashes[e].className = 'practice_errorFlash_'+e;
			container.appendChild( errorFlashes[e] );
		} );

		return function( e ) {
			errorFlashes[e].className = 'practice_errorFlash_'+e;
			scheduleFlash( 'error-' + e, function() { errorFlashes[e].className = 'error practice_errorFlash_'+e; } );
		};
	})();

	// Pause button
	var pauseButton = (function() {
		var pause = document.createElement( 'div' );
		pause.className = 'practice_pause';
		container.appendChild( pause );
		var pauseFunction = function() {
			going = false;
			canvasPaused = true;
			stopAnimation();
			hideHint();
			buttons.show();
			pauseButton.hide();
			scoreboard.hide();
			controls.deactivate();
		};
		pause.addEventListener( 'click', pauseFunction, { signal: events.signal } );
		if( typeof document.hidden === 'boolean' ) {
			document.addEventListener( 'visibilitychange', function() {
				if( document.hidden === true && going ) {
					pauseFunction();
				}
			}, { signal: events.signal } );
		}
		return {
			element: pause,
			show: function() { pause.className = 'practice_pause visible'; },
			hide: function() { pause.className = 'practice_pause'; }
		};
	})();

	// Other buttons
	var buttons = (function() {
		var buttonsContainer = document.createElement( 'div' );
		buttonsContainer.className = 'practice_buttons visible';
		container.appendChild( buttonsContainer );

		if( typeof options.title === 'string' && options.title !== '' ) {
			var title = document.createElement( 'h1' );
			title.appendChild( document.createTextNode( options.title ) );
			buttonsContainer.appendChild( title );
		}
		else {
			buttonsContainer.style.height = '50px';
		}

		var resumeCallback = function() {
			if( !going ) {
				going = true;
				canvasPaused = false;
				buttons.hide();
				pauseButton.show();
				controls.activate();
				scoreboard.show();
				canvas.element.className = 'visible';
				draw();
				requestStep();
				scheduleHint();
			}
		};
		options.buttons.unshift( {
			text: 'Start',
			callback: function() {
				setup();
				resumeCallback();
			}
		} );
		options.buttons.unshift( {
			text: 'Resume',
			callback: resumeCallback
		} );

		var buttonElements = options.buttons.map( function( e ) {
			var button   = document.createElement( 'input' );
			button.value = e.text;
			button.type  = 'button';
			button.className = (typeof e.className === 'string')? e.className : '';
			buttonsContainer.appendChild( button );
			button.addEventListener( 'click', e.callback, { signal: events.signal } );
			return button;
		} );

		return {
			element: buttonsContainer,
			show: function() {
				// Treat the start and resume buttons specially
				if( targetRow > 0 ) {
					buttonElements[1].value = 'Restart';
					buttonElements[0].style.display = 'inline-block';
				}
				if( targetRow === 0 || finished ) {
					buttonElements[0].style.display = 'none';
				}
				buttonsContainer.className = 'practice_buttons visible';
			},
			hide: function() {
				buttonElements.forEach( function( e ) { e.blur(); } );
				buttonsContainer.className = 'practice_buttons';
			}
		};
	})();

	// Controls
	var controls = (function() {
		var controlsContainer = document.createElement( 'div' );
		controlsContainer.className = 'practice_controls';
		container.appendChild( controlsContainer );
		return {
			element: controlsContainer,
			deactivate: function() { controlsContainer.className = 'practice_controls'; },
			activate: function()   { controlsContainer.className = 'practice_controls active'; }
		};
	})();

	// Function that flashes the buttons
	var buttonFlash = (function() {
		var control_button = {};
		['left', 'down', 'right'].forEach( function( e ) {
			control_button[e] = document.createElement( 'div' );
			control_button[e].className = 'practice_controls_'+e;
			controls.element.appendChild( control_button[e] );
		} );

		return function( e, type ) {
			control_button[e].className = 'practice_controls_'+e;
			scheduleFlash( 'button-' + e, function() { control_button[e].className = type+' practice_controls_'+e; } );
		};
	})();


	var canvasColors;
	var readCanvasColors = function() {
		var style = getComputedStyle( document.documentElement );
		return {
			text: style.getPropertyValue( '--canvas-text' ).trim(),
			muted: style.getPropertyValue( '--canvas-muted' ).trim(),
			guide: style.getPropertyValue( '--canvas-guide' ).trim(),
			halo: style.getPropertyValue( '--canvas-halo' ).trim(),
			hintBackground: style.getPropertyValue( '--canvas-hint-background' ).trim(),
			hintMix: Number( style.getPropertyValue( '--canvas-hint-mix' ) ),
			accent: style.getPropertyValue( '--accent' ).trim()
		};
	};
	var lineColor = function( line ) {
		return document.documentElement.dataset.theme === 'dark' && line.darkColor? line.darkColor : line.color;
	};
	var fillTextCache_hIndicator, fillTextCache_bIndicator, fillTextCache_placeStarts,
		fillTextCache_guides, fillTextCache_introduction, fillTextCache_thatsAll,
		fillTextCache_thatsAllFinished, fillTextCache_messagesText, fillTextCache_overlayMessagesText,
		hasAdditionalText, introductionClearLeft, introductionClearRight, introductionClearWidth;

	// Rebuild color-dependent off-screen canvases only when the theme changes.
	var buildTextCaches = function() {
		if( hasHBIndicator ) {
			var fillTextCache_hbIndicator = function( char ) {
				var cacheCanvas = new Canvas( {
					id: 'cc'+char,
					width: 16,
					height: 16
				} );
				var context = cacheCanvas.context;
				var hMetrics = MeasureCanvasTextOffset( 16, '12px Roboto, sans-serif', char );
				context.fillStyle = canvasColors.muted;
				context.textAlign = 'center';
				context.textBaseline = 'middle';
				context.font = '12px Roboto, sans-serif';
				context.fillText( char, 8 + hMetrics.x, 8 + hMetrics.y );
				// Check if the clearance rectangle needs to be increase
				if( paddingForLeftMostPosition-bellWidth-8 < clearLeft ) {
					clearWidth = Math.floor( clearWidth + clearLeft - (paddingForLeftMostPosition-bellWidth-8) );
					clearLeft = Math.floor( Math.max( 0, paddingForLeftMostPosition-bellWidth-8 ) );
				}
				return cacheCanvas;
			};
			fillTextCache_hIndicator = fillTextCache_hbIndicator( 'H' );
			fillTextCache_bIndicator = fillTextCache_hbIndicator( 'B' );
		}
		if( hasPlaceStarts ) {
			fillTextCache_placeStarts = ( function() {
				var x, y;
				var cacheCanvas = new Canvas( {
					id: 'cc0',
					width: 22*stage,
					height: 22
				} );
				var context = cacheCanvas.context;
				var placeStartTextMetrics = MeasureCanvasTextOffset( 16, '12px Roboto, sans-serif', '0' );
				context.strokeStyle = lineColor( options.lines[following] );
				context.fillStyle   = canvasColors.text;
				context.lineWidth   = 1.5;
				context.setLineDash( [] );
				context.font = '12px Roboto, sans-serif';
				context.textAlign = 'center';
				context.textBaseline = 'middle';
				for( var i = 0; i < stage; ++i ) {
					x = (i+0.5)*22;
					y = 11;
					context.fillText( PlaceNotation.bellToChar( i ), x + placeStartTextMetrics.x, y + placeStartTextMetrics.y );
					context.beginPath();
					context.arc( x, y, 8, 0, Math.PI*2, true );
					context.closePath();
					context.stroke();
				}
				// Check if the clearance rectangle needs to be increase
				clearWidth = Math.floor( Math.max( clearWidth, paddingForLeftMostPosition + (stage*bellWidth) + 16 - clearLeft ) );
				return cacheCanvas;
			})();
		}
		fillTextCache_guides = (function() {
			var cacheCanvas = new Canvas( {
				id: 'cc1',
				width: canvasWidth,
				height: 22
			} );
			var context = cacheCanvas.context;
			context.fillStyle    = canvasColors.muted;
			context.textAlign    = 'center';
			context.textBaseline = 'middle';
			context.font         = '12px Roboto, sans-serif';
			for( var i = 0; i < stage; ++i ) {
				context.fillText( PlaceNotation.bellToChar( i ), paddingForLeftMostPosition + (i*bellWidth), 11 );
			}
			return cacheCanvas;
		})();
		var clearLeftWithoutIntroduction = clearLeft,
			clearWidthWithoutIntroduction = clearWidth;
		if( hasIntroduction ) {
			fillTextCache_introduction = (function() {
				// Create the canvas and set global options
				var cacheCanvas = new Canvas( {
					id: 'cc2',
					width: canvasWidth,
					height: 90
				} );
				var context = cacheCanvas.context;
				context.strokeStyle  = canvasColors.halo;
				context.lineWidth    = 6;
				context.textAlign    = 'center';
				context.textBaseline = 'middle';
				// Draw the tutor title
				if( typeof options.title === 'string' ) {
					context.font      = '14px Roboto, sans-serif';
					context.fillStyle = canvasColors.accent;
					context.strokeText( options.title.toUpperCase(), canvasWidth/2, -10+60/3 );
					context.fillText( options.title.toUpperCase(), canvasWidth/2, -10+60/3 );
				}
				// Then draw the instruction text
				context.font      = '13px Roboto, sans-serif';
				context.fillStyle = canvasColors.text;
				context.strokeText( 'Use the arrow keys or tap the', canvasWidth/2, 10+60*2/4 );
				context.strokeText( 'screen to navigate. Press \'Esc\'', canvasWidth/2, 10+60*3/4 );
				context.strokeText( 'or the \'×\' above ↗ to pause.', canvasWidth/2, 10+60 );
				context.fillText( 'Use the arrow keys or tap the', canvasWidth/2, 10+60*2/4 );
				context.fillText( 'screen to navigate. Press \'Esc\'', canvasWidth/2, 10+60*3/4 );
				context.fillText( 'or the \'×\' above ↗ to pause.', canvasWidth/2, 10+60 );
				// Check if the clearance rectangle needs to be increased
				// Calculate the width of what we just drew
				var width = context.measureText( 'screen to navigate. Press \'Esc\'' ).width;
				context.font = '14px Roboto, sans-serif';
				width = Math.max( width, context.measureText( options.title.toUpperCase() ).width );
				// Then increase the global clearance rectangle if needed
				if( Math.floor((canvasWidth - width)/2) < clearLeft ) {
					clearWidth = Math.max( width, clearWidth + clearLeft - Math.floor((canvasWidth - width)/2) );
					clearLeft = Math.floor( Math.max(0, (canvasWidth - width)/2));
				}
				clearWidth = Math.floor(Math.min(Math.max(clearWidth, canvasWidth - clearLeft - (canvasWidth-width)/2), canvasWidth - clearLeft));
				return cacheCanvas;
			})();
		}
		introductionClearLeft = clearLeft;
		introductionClearRight = clearLeft + clearWidth;
		clearLeft = clearLeftWithoutIntroduction;
		clearWidth = clearWidthWithoutIntroduction;
		if( options.thatsAll ) {
			fillTextCache_thatsAll = (function() {
				var cacheCanvas = new Canvas( {
					id: 'cc3',
					width: canvasWidth,
					height: 40
				} );
				var context = cacheCanvas.context;
				context.font         = 'bold 15px Roboto, sans-serif';
				context.strokeStyle  = canvasColors.halo;
				context.lineWidth    = 4;
				context.fillStyle    = canvasColors.text;
				context.textAlign    = 'center';
				context.textBaseline = 'top';
				var thatsAllString = (typeof options.thatsAll == 'string')? options.thatsAll : "That's all!";
				context.strokeText( thatsAllString, canvasWidth/2, 0 );
				context.fillText( thatsAllString, canvasWidth/2, 0 );
				return cacheCanvas;
			})();
			fillTextCache_thatsAllFinished = (options.score)? false : true; // We'll need to draw on the final score later
		}
		hasAdditionalText = hasHBIndicator || !!options.touch;
		// Cache call names for drawing on each frame and rebuild them for the current theme.
		callCanvases.clear();
		if( options.touch ) {
			options.touch.calls.forEach( function( call ) {
				var cache = new Canvas( { id: 'call', width: canvasWidth, height: 40 } ),
					context = cache.context;
				context.font = 'bold 18px Roboto, sans-serif';
				context.strokeStyle = canvasColors.halo;
				context.lineWidth = 6;
				context.fillStyle = canvasColors.text;
				context.textAlign = 'center';
				context.textBaseline = 'top';
				context.strokeText( call.name, canvasWidth/2, 0, canvasWidth - 16 );
				context.fillText( call.name, canvasWidth/2, 0, canvasWidth - 16 );
				callCanvases.set( call.name, cache );
			} );
			clearLeft = 0;
			clearWidth = canvasWidth;
		}
		fillTextCache_messagesText = (function() {
			var m = {
				byRow: [],
				canvases: []
			},
				i = 0, width,
				multiLineMatch = /^(\d+)\-(\d+)$/;
			for( var prop in options.messages) {
				hasAdditionalText = true;
				prop.split( ',' ).forEach( function( pos ) {
					var multiLineMatchResult = pos.match( multiLineMatch );
					if( multiLineMatchResult !== null ) {
						var x = parseInt( multiLineMatchResult[1] ),
							xLim = parseInt( multiLineMatchResult[2] );
						while( x <= xLim ) {
							m.byRow[x] = i;
							++x;
						}
					}
					else if( !isNaN( parseInt( pos ) ) ) {
						m.byRow[parseInt( pos )] = i;
					}
				} );
				m.canvases[i] = new Canvas( {
					id: 'ccm'+i,
					width: canvasWidth,
					height: 40
				} );
				var context = m.canvases[i].context;
				context.font         = 'bold 12px Roboto, sans-serif';
				context.strokeStyle  = canvasColors.halo;
				context.lineWidth    = 4;
				context.fillStyle    = canvasColors.text;
				context.textAlign    = 'center';
				context.textBaseline = 'top';
				context.strokeText( options.messages[prop], canvasWidth/2, 0 );
				context.fillText( options.messages[prop], canvasWidth/2, 0 );
				++i;
				// See if we need to increase the amount of the canvas to clear to make sure the text is covered
				width = context.measureText( options.messages[prop] ).width;
				if( Math.floor((canvasWidth - width)/2) < clearLeft ) {
					clearWidth = Math.max( width, clearWidth + clearLeft - Math.floor((canvasWidth - width)/2) );
					clearLeft = Math.floor( Math.max(0, (canvasWidth - width)/2));
				}
				clearWidth = Math.floor(Math.min(Math.max(clearWidth, canvasWidth - clearLeft - (canvasWidth-width)/2), canvasWidth - clearLeft));
			}
			return m;
		})();
		fillTextCache_overlayMessagesText = (function() {
			var m = [], width;
			for( var i in options.overlayMessages) {
				hasAdditionalText = true;
				m[i] = new Canvas( {
					id: 'ccom'+i,
					width: canvasWidth,
					height: rowHeight
				} );
				var context = m[i].context;
				context.font         = 'bold 12px Roboto, sans-serif';
				context.strokeStyle  = canvasColors.halo;
				context.lineWidth    = 4;
				context.fillStyle    = canvasColors.text;
				context.textAlign    = 'center';
				context.textBaseline = 'middle';
				context.strokeText( options.overlayMessages[i], canvasWidth/2, rowHeight/2 );
				context.fillText( options.overlayMessages[i], canvasWidth/2, rowHeight/2 );
				++i;
				// See if we need to increase the amount of the canvas to clear to make sure the text is covered
				width = context.measureText( options.overlayMessages[i] ).width;
				if( Math.floor((canvasWidth - width)/2) < clearLeft ) {
					clearWidth = Math.max( width, clearWidth + clearLeft - Math.floor((canvasWidth - width)/2) );
					clearLeft = Math.floor( Math.max(0, (canvasWidth - width)/2));
				}
				clearWidth = Math.floor(Math.min(Math.max(clearWidth, canvasWidth - clearLeft - (canvasWidth-width)/2), canvasWidth - clearLeft));
			}
			return m;
		})();
		introductionClearRight = Math.max( introductionClearRight, clearLeft + clearWidth );
		introductionClearLeft = Math.min( introductionClearLeft, clearLeft );
		introductionClearWidth = introductionClearRight - introductionClearLeft;
	};
	canvasColors = readCanvasColors();
	buildTextCaches();

	// Keep finite practice precomputed; Touch owns its rolling row window instead.
	var rows = [startRow.slice(0)];
	if( !options.touch ) { rows.push( PlaceNotation.apply( notation[0], rows[0] ) ); }
	if( !options.touch && typeof finishRow === 'number' ) {
		while( rows.length <= finishRow ) {
			rows.push( PlaceNotation.apply( notation[(rows.length-1) % notation.length], rows[rows.length-1] ) );
		}
	}
	else if( !options.touch ) {
		while( rows.length < 10000 && !PlaceNotation.rowsEqual( finishRow, rows[rows.length-1] ) ) {
			rows.push( PlaceNotation.apply( notation[(rows.length-1) % notation.length], rows[rows.length-1] ) );
		}
	}
	var bellPositions = rows.map( function( row ) {
		// Reverse the row representation so bell -> current place lookup is O(1) during drawing.
		var positions = new Array( stage );
		for( var bellIndex = 0; bellIndex < row.length; ++bellIndex ) {
			positions[row[bellIndex]] = bellIndex;
		}
		return positions;
	} );
	// Read rows from either finite practice or the touch's rolling window.
	var rowAt = function( index ) { return touch ? touch.row( index ) : rows[index]; };
	var positionsAt = function( index ) {
		if( !touch ) { return bellPositions[index]; }
		// Calculate bell positions only when a touch row is needed.
		if( !touchPositions.has( index ) ) {
			var row = rowAt( index );
			if( !row ) { return undefined; }
			var positions = new Array( stage );
			row.forEach( function( bell, place ) { positions[bell] = place; } );
			touchPositions.set( index, positions );
		}
		return touchPositions.get( index );
	};
	var historyRows = function() { return Math.ceil( canvasHeight / rowHeight ) + hintContext + 4; };
	var messagePadding = function() {
		return touch ? 26 + Math.max( 0, touch.messages( targetRow ).length - 1 ) * 22 :
			(fillTextCache_messagesText.byRow.length > 0 ? 20 : 0);
	};
	// Generate lookahead and release rows and positions that have scrolled out of use.
	var prepareTouch = function() {
		if( !touch ) { return; }
		touch.ensure( targetRow + (options.showHints ? hintContext : 2) );
		var before = Math.max( 0, Math.floor( currentRow ) - historyRows() );
		// Keep an even starting row so hint descriptions retain their stroke alignment.
		touch.releaseBefore( before - before % 2 );
		touchPositions.forEach( function( value, index ) {
			if( index < touch.base() ) { touchPositions.delete( index ); }
		} );
		callAnchors.forEach( function( value, event ) {
			if( event.to < touch.base() ) { callAnchors.delete( event ); }
		} );
	};
	// Describe the called rows near the current position rather than the plain method.
	var touchHint = function() {
		var start = Math.max( touch.base(), targetRow - hintContext );
		start += start % 2;
		var contextRows = [];
		for( var i = start; i <= Math.min( touch.last(), targetRow + hintContext ); ++i ) {
			contextRows.push( rowAt( i ) );
		}
		var descriptions = Text.fromRows( contextRows, following ).coreRows,
			text = descriptions[targetRow - start];
		// At a context boundary, show the next movement rather than an incomplete work description.
		if( !text || text === descriptions[0] || text === descriptions[descriptions.length - 1] ) {
			var movement = positionsAt( targetRow + 1 )[following] - positionsAt( targetRow )[following];
			text = movement < 0 ? 'Hunt down' : movement > 0 ? 'Hunt up' : 'Stay in place';
		}
		return text;
	};
	// Build an array of text hints for each row, if hints are enabled
	var hintRows = options.showHints ? (options.touch ? [] : Text.fromRows( rows, following ).coreRows) : null,
		hintCanvases = new Map(),
		hintTimer,
		hintActive = false,
		hintOpacity = 0,
		hintFadeStart = null,
		previousHintRect = null,
		hintLineColor;
	// Render each hint once and bound the cache during long random touches.
	var cacheHint = function( text ) {
		if( hintCanvases.has( text ) ) { return; }
		var width = Math.min( canvasWidth - 16, Math.ceil( canvas.context.measureText( text ).width ) + 16 ),
			hintCanvas = new Canvas( { id: 'hint', width: width, height: 24 } ),
			hintContext = hintCanvas.context;
		hintContext.fillStyle = canvasColors.hintBackground;
		hintContext.fillRect( 0, 0, width, 24 );
		hintContext.font = '14px Roboto, sans-serif';
		hintContext.fillStyle = canvasColors.accent;
		hintContext.textAlign = 'center';
		hintContext.textBaseline = 'middle';
		hintContext.fillText( text, width/2, 12, width - 16 );
		if( touch && hintCanvases.size >= 32 ) { hintCanvases.delete( hintCanvases.keys().next().value ); }
		hintCanvases.set( text, hintCanvas );
	};
	var activeHintText;
	var buildHintCaches = function() {
		if( !hintRows ) { return; }
		hintCanvases.clear();
		var colorCanvas = new Canvas( { id: 'hintColor', width: 1, height: 1, scale: 1 } );
		colorCanvas.context.fillStyle = lineColor( options.lines[following] );
		colorCanvas.context.fillRect( 0, 0, 1, 1 );
		hintLineColor = 'rgb(' + Array.from( colorCanvas.context.getImageData( 0, 0, 1, 1 ).data.slice( 0, 3 ), function( c ) {
			var strength = canvasColors.hintMix === 0? 0.65 : 0.2;
			return Math.round( canvasColors.hintMix + (c - canvasColors.hintMix)*strength );
		} ).join( ',' ) + ')';
		// Set the font on the main context so it can be used to measure hint widths
		canvas.context.font = '14px Roboto, sans-serif';
		hintRows.forEach( cacheHint );
		if( touch && activeHintText ) { cacheHint( activeHintText ); }
	};
	buildHintCaches();

	var hideHint = function() {
		window.clearTimeout( hintTimer );
		hintTimer = undefined;
		if( hintActive ) {
			hintActive = false;
			draw();
		}
	};
	var scheduleHint = function() {
		hideHint();
		if( hintRows && going && !finished ) {
			hintTimer = window.setTimeout( function() {
				hintTimer = undefined;
				if( touch ) {
					activeHintText = touchHint();
					cacheHint( activeHintText );
				}
				hintActive = true;
				hintOpacity = 0;
				hintFadeStart = null;
				requestStep();
			}, 2000 );
		}
	};

	// Mutable runtime state consumed by input handlers, step(), and draw().
	// `currentRow` is fractional while a move is being animated; `targetRow` advances only
	// when the user inputs the correct next action.
	var context      = canvas.context;
	var going        = false;
	var canvasPaused = false;
	var finished     = false;
	var previousIntroductionVisible = false;
	var currentPos, nextPos, currentRow, targetRow, dotY, previousTimestamp, currentRowAtTimeOfLastTargetRowSet;
	var snapToDevicePixel = function( value ) {
		return Math.round( value * canvas.scale ) / canvas.scale;
	};
	var drawCenteredText = function( cache, y ) {
		context.drawImage( cache.element, snapToDevicePixel((canvasWidth - cache.width)/2),
			snapToDevicePixel(y), cache.width, cache.height );
	};

	// Reset run state to the beginning of the selected touch.
	var setup = function() {
		stopAnimation();
		hideHint();
		currentRow = 0;
		targetRow  = 0;
		if( options.touch ) {
			// Restarting creates fresh touch decisions and clears the old row caches.
			touch = new Touch( { stage: stage, notation: notation, calls: options.touch.calls,
				mode: options.touch.mode, sequence: options.touch.sequence, plain: options.touch.plain } );
			touchPositions.clear();
			callAnchors.clear();
			hintCanvases.clear();
			activeHintText = null;
			prepareTouch();
		}
		currentPos = positionsAt( 0 )[following];
		nextPos    = positionsAt( 1 )[following];
		dotY       = canvasHeight/2;
		previousTimestamp = null;
		currentRowAtTimeOfLastTargetRowSet = 0;
		scoreboard.reset();
		fillTextCache_thatsAllFinished = false;
		finished = false;
	};
	setup();

	// Handle a successful input: advance progression and stop cleanly when the touch ends.
	var advance = function( direction ) {
		if( !going ) { return; }
		// Advance the various tracking variables
		currentPos = nextPos;
		targetRow++;
		if( touch && targetRow - currentRow > historyRows() * 2 ) {
			// Keep unusually fast input from retaining an unlimited animation backlog.
			currentRow = targetRow - historyRows();
			dotY = canvasHeight/2;
		}
		prepareTouch();
		currentRowAtTimeOfLastTargetRowSet = currentRow;
		if( options.score ) { scoreboard.correct(); }
		buttonFlash( direction, 'success' );
		// Stop if we're at the end
		if( touch ? touch.end() !== null && targetRow >= touch.end() : targetRow + 2 > rows.length ) {
			going    = false;
			finished = true;
			buttons.show();
			pauseButton.hide();
			scoreboard.hide();
			controls.deactivate();
		}
		else {
			nextPos = positionsAt( targetRow+1 )[following];
		}
		scheduleHint();
		requestStep();
	};

	// Handle an incorrect input: visual feedback, optional score update, optional vibration.
	var error = function( direction ) {
		buttonFlash( direction, 'error' );
		errorFlash( direction );
		if( options.score ) { scoreboard.error(); }
		if( typeof Android === 'object' ) { // JavascriptInterface added in Blueline Android app
			Android.buzz();
		}
	};

	// Animation stepper: update motion/scroll state and request redraw only when needed.
	// The dot moves within the precomputed row graph while the viewport scrolls upward
	// independently to keep the followed bell near the centre of the screen.
	var rowMoveDuration = changeSpeed;
	var requestStep = function() {
		if( options.reducedMotion && !canvasPaused && !events.signal.aborted ) {
			stopAnimation();
			currentRow = targetRow;
			dotY = canvasHeight/2;
			if( hintActive ) { hintOpacity = 1; }
			draw();
			return;
		}
		if( animationFrame === undefined && !canvasPaused && !events.signal.aborted &&
			(currentRow < targetRow || dotY > canvasHeight/2 || (hintActive && hintOpacity < 1)) ) {
			previousTimestamp = null;
			animationFrame = window.requestAnimationFrame( step );
		}
	};
	var step = function( timestamp ) {
		animationFrame = undefined;
		var redrawNeeded = false;
		if( previousTimestamp === null ) {
			previousTimestamp = timestamp;
			redrawNeeded = true;
		}
		if( !canvasPaused ) {
			// Animate the user's movement along the line
			if( currentRow < targetRow ) {
				var rowsToMove = Math.min( targetRow - currentRow, ((previousTimestamp - timestamp)/rowMoveDuration)*(((timestamp - previousTimestamp)/rowMoveDuration)-2) * (targetRow - currentRowAtTimeOfLastTargetRowSet) );
				currentRow = Math.min( targetRow, currentRow + rowsToMove );
				dotY  += rowsToMove*rowHeight;
				redrawNeeded = true;
			}
			// Scroll up the line even if the user isn't moving
			if( dotY > canvasHeight/2 ) {
				dotY   = Math.min( canvasHeight - 28 - messagePadding(), Math.max( canvasHeight/2, dotY - Math.max(0.05, (timestamp - previousTimestamp)*(canvasHeight/(rowMoveDuration*10))*Math.pow((dotY-(canvasHeight/2))/(canvasHeight/2), 2) ) ));
				redrawNeeded = true;
			}
			// Fade the hint in over 300ms once it becomes active
			if( hintActive && hintOpacity < 1 ) {
				if( hintFadeStart === null ) { hintFadeStart = timestamp; }
				hintOpacity = Math.min( 1, (timestamp - hintFadeStart) / 300 );
				redrawNeeded = true;
			}
			if( redrawNeeded ) { draw(); }
		}
		previousTimestamp = timestamp;
		if( !canvasPaused && (currentRow < targetRow || dotY > canvasHeight/2 || (hintActive && hintOpacity < 1)) ) {
			animationFrame = window.requestAnimationFrame( step );
		}
		else {
			previousTimestamp = null;
		}
	};

	// Draw one frame from current runtime state onto the main canvas.
	// Rendering order matters: guides/background first, then optional overlays/messages,
	// then the traced lines, and finally the followed bell marker on top.
	var draw = function() {
		var i, j,
			x, y,
			comingFromPosition, goingToPosition,
			currentRowCeil  = Math.ceil( currentRow ),
			currentRowFloor = Math.floor( currentRow ),
			currentRowFraction = currentRow%1,
			isCurrentRowInteger = currentRowFraction === 0,
			currentRowFloorPositions = positionsAt( currentRowFloor ),
			currentRowCeilPositions = positionsAt( currentRowCeil );

		// Clear
		var introductionVisible = hasIntroduction && dotY - currentRow*rowHeight > 0,
			clearIntroduction = introductionVisible || previousIntroductionVisible || hasAdditionalText || (finished && options.thatsAll);
		context.clearRect( clearIntroduction? introductionClearLeft : clearLeft, 0, clearIntroduction? introductionClearWidth : clearWidth, canvasHeight );
		// Hints can extend outside the normal line-clearing area.
		if( previousHintRect ) {
			context.clearRect( previousHintRect.x, previousHintRect.y, previousHintRect.width, previousHintRect.height );
			previousHintRect = null;
		}
		previousIntroductionVisible = introductionVisible;

		// Draw background guides
		context.strokeStyle = canvasColors.guide;
		context.lineWidth   = 0.5;
		context.setLineDash( [4,3] );
		context.lineCap     = 'butt';
		context.beginPath();
		for( i = 0; i < stage; ++i ) {
			// I checked and it wasn't worth caching these
			context.moveTo( paddingForLeftMostPosition + (i*bellWidth), (dotY-(currentRow*rowHeight))%7 );
			context.lineTo( paddingForLeftMostPosition + (i*bellWidth), canvasHeight - 22 );
		}
		context.stroke();

		// Draw place guides
		drawCenteredText( fillTextCache_guides, canvasHeight - 22 );

		// Draw rules offs
		if( hasRuleOffs ) {
			y = 1;
			var ruleOffLeftX = paddingForLeftMostPosition - (bellWidth/3),
				ruleOffRightX = paddingForLeftMostPosition + ((stage-1)*bellWidth) + (bellWidth/3),
				highlightRuleOffY = null;
			context.lineWidth = 1;
			context.setLineDash( [3,1] );
			context.strokeStyle = canvasColors.muted;
			context.beginPath();
			for( i = going? currentRowFloor+1 : currentRowFloor; y > 0 && i > 0; --i ) {
				y = dotY - (currentRowFloor-i+currentRowFraction+0.5)*rowHeight;
				if( (i-options.ruleOffs.from)%options.ruleOffs.every === 0 ) {
					if( i == (currentRowFloor+1) ) {
						highlightRuleOffY = y;
					}
					else {
						context.moveTo( ruleOffLeftX, y );
						context.lineTo( ruleOffRightX, y );
					}
				}
			}
			context.stroke();
			if( highlightRuleOffY !== null ) {
				context.strokeStyle = canvasColors.muted;
				context.globalAlpha = Math.round(currentRowFraction*10)/10;
				context.beginPath();
				context.moveTo( ruleOffLeftX, highlightRuleOffY );
				context.lineTo( ruleOffRightX, highlightRuleOffY );
				context.stroke();
				context.globalAlpha = 1;
			}
		}

		// Draw place starts
		if( hasPlaceStarts ) {
			x = paddingForLeftMostPosition + (stage*bellWidth) + 5;
			y = 1;
			for( i = going? currentRowCeil : currentRowCeil-(options.thatsAll?1:0); y > 0 && i >= (touch ? touch.base() : 0); --i ) {
				y = dotY - (currentRowFloor-i+currentRowFraction+0.5)*rowHeight;
				if( (i-options.placeStarts.from)%options.placeStarts.every === 0 ) {
					if( i == (currentRowFloor+1) ) { context.globalAlpha = currentRowFraction; }
					context.drawImage( fillTextCache_placeStarts.element, Math.floor(positionsAt( i )[following]*22*fillTextCache_placeStarts.scale), 0, Math.floor(22*fillTextCache_placeStarts.scale), Math.floor(22*fillTextCache_placeStarts.scale), snapToDevicePixel(x-11), snapToDevicePixel(y-11), 22, 22 );
					if( i == (currentRowFloor+1) ) { context.globalAlpha = 1; }
				}
			}
		}

		// Introduction message
		if( introductionVisible ) {
			drawCenteredText( fillTextCache_introduction, dotY - (currentRow*rowHeight) - 120 );
		}

		// That's all message
		if( finished && currentRow > 1 && options.thatsAll ) {
			// If we haven't drawn on the final score yet then do so
			if( !fillTextCache_thatsAllFinished && options.score ) {
				fillTextCache_thatsAll.context.clearRect( 0, ((options.thatsAll === ' ')? 0 : 15), fillTextCache_thatsAll.width, 15 );
				fillTextCache_thatsAll.context.font = '13px Roboto, sans-serif';
				fillTextCache_thatsAll.context.fillText( 'Score: '+scoreboard.score(), fillTextCache_thatsAll.width/2, ((options.thatsAll === ' ')? 5 : 20) );
				fillTextCache_thatsAllFinished = true;
			}
			// Otherwise just paste in the pre-rendered text
			y = dotY + (1 - (isCurrentRowInteger? 1 : currentRowFraction))*rowHeight + 20;
			context.globalAlpha = isCurrentRowInteger? 1 : currentRowFraction;
			drawCenteredText( fillTextCache_thatsAll, y );
			context.globalAlpha = 1;
		}

		// Handstroke/Backstroke indicator
		if( hasHBIndicator ) {
			var toI, fromI;
			var hbIndicatorX = snapToDevicePixel( paddingForLeftMostPosition-bellWidth-8 );
			var hbIndicatorY = snapToDevicePixel( dotY-8 );
			if( ( currentRowFloor%2 === 0 && options.hbIndicator === 1 ) || ( currentRowFloor%2 === 1 && options.hbIndicator === -1 ) ) {
				toI   = fillTextCache_hIndicator.element;
				fromI = fillTextCache_bIndicator.element;
			}
			else {
				fromI = fillTextCache_hIndicator.element;
				toI   = fillTextCache_bIndicator.element;
			}
			if( isCurrentRowInteger ) {
				context.drawImage( fromI, hbIndicatorX, hbIndicatorY, 16, 16 );
			}
			else if( currentRowFraction > 0.66 ) {
				context.drawImage( toI, hbIndicatorX, hbIndicatorY, 16, 16 );
			}
			else {
				context.globalAlpha = currentRowFraction/0.66;
				context.drawImage( toI, hbIndicatorX, hbIndicatorY, 16, 16 );
				context.globalAlpha = 1 - (currentRowFraction/0.66);
				context.drawImage( fromI, hbIndicatorX, hbIndicatorY, 16, 16 );
				context.globalAlpha = 1;
			}
		}

		// Draw historic line traces for every highlighted bell before drawing the active dot.
		if( currentRow > 0 ) {
			context.setLineDash( [] );
			context.lineCap  = 'round';
			context.lineJoin = 'round';
			for( i = 0; i < options.lines.length; ++i ) {
				if( options.lines[i] === null || typeof options.lines[i].color !== 'string' ) {
					continue;
				}
				comingFromPosition = currentRowFloorPositions[i];
				goingToPosition    = currentRowCeilPositions[i];
				x = paddingForLeftMostPosition + (bellWidth * ((currentRow == currentRowCeil)? goingToPosition : comingFromPosition + (currentRowFraction*(goingToPosition - comingFromPosition)) ));
				y = dotY;
				context.strokeStyle = lineColor( options.lines[i] );
				context.lineWidth   = options.lines[i].width;
				context.beginPath();
				context.moveTo( x, y );
				x  = paddingForLeftMostPosition + (bellWidth * ((currentRow == currentRowCeil)? goingToPosition : comingFromPosition ));
				y -= (currentRow - currentRowFloor)*rowHeight;
				context.lineTo( x, y );
				for( j = 1; rowAt( currentRowFloor-j ) && y > 0; j++ ) {
					x  = paddingForLeftMostPosition + (bellWidth * positionsAt( currentRowFloor-j )[i]);
					y -= rowHeight;
					context.lineTo( x, y );
				}
				context.stroke();
			}
		}

		// Draw the followed bell over the guide lines.
		comingFromPosition = currentRowFloorPositions[following];
		goingToPosition    = currentRowCeilPositions[following];
		x = paddingForLeftMostPosition + (bellWidth * ((currentRow == currentRowCeil)? goingToPosition : comingFromPosition + (currentRowFraction*(goingToPosition - comingFromPosition)) ));
		y = dotY;
		// While a hint is shown, draw a faint line halfway towards the next position
		if( hintActive && positionsAt( targetRow+1 ) ) {
			var hintLineX = paddingForLeftMostPosition + (bellWidth * positionsAt( targetRow+1 )[following]);
			context.setLineDash( [] );
			context.lineCap     = 'round';
			context.strokeStyle = hintLineColor;
			context.lineWidth   = options.lines[following].width;
			context.globalAlpha = hintOpacity;
			context.beginPath();
			context.moveTo( x, y );
			context.lineTo( x + (hintLineX - x)/2, y + rowHeight/2 );
			context.stroke();
			context.globalAlpha = 1;
		}
		context.fillStyle = lineColor( options.lines[following] );
		context.beginPath();
		context.arc( x, y, 4, 0, Math.PI*2, true );
		context.closePath();
		context.fill();
		var callMessages = touch && !finished ? touch.messages( targetRow ) : [];
		// Draw the cached hint below the dot, within the upper half of the space beneath it
		if( hintActive ) {
			var hintCanvas = hintCanvases.get( touch ? activeHintText : hintRows[targetRow] ),
				halfSpace = (canvasHeight - y) / 2,
				hintOffset = callMessages.length ? 20 + 22 * callMessages.length : 15;
			if( hintCanvas && hintCanvas.height + 6 + (callMessages.length ? hintOffset : 0) <= halfSpace ) {
				var hintX = Math.max( 0, Math.min( canvasWidth - hintCanvas.width, x - hintCanvas.width/2 ) ),
					hintY = Math.floor( (y + Math.min( hintOffset, halfSpace - hintCanvas.height )) * canvas.scale ) / canvas.scale;
				context.globalAlpha = hintOpacity;
				context.drawImage( hintCanvas.element, snapToDevicePixel(hintX), hintY, hintCanvas.width, hintCanvas.height );
				context.globalAlpha = 1;
				previousHintRect = { x: Math.floor(hintX), y: Math.floor(hintY), width: hintCanvas.width + 2, height: hintCanvas.height + 2 };
			}
		}

		// Anchor call titles to the row where they first appear so they scroll with the line.
		if( touch ) {
			var previousCallRow = -1, sameRowCalls = 0;
			touch.announcements( targetRow ).forEach( function( event ) {
				sameRowCalls = event.from === previousCallRow ? sameRowCalls + 1 : 0;
				previousCallRow = event.from;
				if( !callAnchors.has( event ) ) {
					callAnchors.set( event, currentRow - (targetRow - event.from) );
				}
				var callMessageY = dotY - (currentRow - callAnchors.get( event )) * rowHeight + 15 + sameRowCalls * 22;
				if( callMessageY < canvasHeight && callMessageY + 22 > 0 ) {
					drawCenteredText( callCanvases.get( event.name ), callMessageY );
				}
			} );
		}

		// Draw other messages
		if( fillTextCache_messagesText.byRow.length > 0 && (typeof fillTextCache_messagesText.byRow[currentRowFloor] !== 'undefined' || typeof fillTextCache_messagesText.byRow[currentRowCeil] !== 'undefined') ) {
			var messageY = dotY + (touch ? -40 : 15);
			if( fillTextCache_messagesText.byRow[currentRowCeil] === fillTextCache_messagesText.byRow[currentRowFloor] ) {
				drawCenteredText( fillTextCache_messagesText.canvases[fillTextCache_messagesText.byRow[currentRowFloor]], messageY );
			}
			else {
				if( typeof fillTextCache_messagesText.byRow[currentRowCeil] !== 'undefined' ) {
					context.globalAlpha = currentRowFraction;
					drawCenteredText( fillTextCache_messagesText.canvases[fillTextCache_messagesText.byRow[currentRowCeil]], messageY );
				}
				if( typeof fillTextCache_messagesText.byRow[currentRowFloor] !== 'undefined' ) {
					context.globalAlpha = 1 - currentRowFraction;
					drawCenteredText( fillTextCache_messagesText.canvases[fillTextCache_messagesText.byRow[currentRowFloor]], messageY );
				}
				context.globalAlpha = 1;
			}
		}

		// Draw overlay messages
		if( fillTextCache_overlayMessagesText.length > 0 ) {
			var minOverlayMessage = Math.max( 0, Math.floor( ((currentRow*rowHeight) - dotY)/rowHeight ) ),
				maxOverlayMessage = Math.ceil( Math.min( currentRow + 3,  ( (canvasHeight - dotY) + (currentRow*rowHeight))/rowHeight ) );
			for( i = minOverlayMessage; i < maxOverlayMessage; ++i ) {
				if( typeof fillTextCache_overlayMessagesText[i] !== 'undefined' ) {
					if( i + 1 >= maxOverlayMessage && currentRowFraction > 0  ) {
						context.globalAlpha = currentRowFraction;
						drawCenteredText( fillTextCache_overlayMessagesText[i], dotY - (3/2 + currentRow - i)*rowHeight );
						context.globalAlpha = 1;
					}
					else {
						drawCenteredText( fillTextCache_overlayMessagesText[i], dotY - (3/2 + currentRow - i)*rowHeight );
					}
				}
			}
		}
	};

	document.addEventListener( 'themechange', function() {
		canvasColors = readCanvasColors();
		buildTextCaches();
		buildHintCaches();
		context.clearRect( 0, 0, canvasWidth, canvasHeight );
		previousHintRect = null;
		draw();
	}, { signal: events.signal } );

	// Resize the <canvas> if required
	var pixelRatio = window.devicePixelRatio;
	var resize = function() {
		if( events.signal.aborted ) { return; }
		var width = (typeof options.width === 'number')? options.width : container.offsetWidth,
			height = ((typeof options.height === 'number')? options.height : container.offsetHeight) - 30,
			offset = (width - canvasWidth)/2;
		if( width <= 0 || height <= 0 ||
			(width === canvasWidth && height === canvasHeight && pixelRatio === window.devicePixelRatio) ) { return; }
		pixelRatio = window.devicePixelRatio;
		var resizedCanvas = new Canvas( { id: 'practice_canvas', width: width, height: height } );
		resizedCanvas.element.className = canvas.element.className;
		canvas.element.replaceWith( resizedCanvas.element );
		canvas = resizedCanvas;
		context = canvas.context;
		canvasWidth = width;
		canvasHeight = height;
		paddingForLeftMostPosition += offset;
		clearLeft += offset;
		introductionClearLeft += offset;
		previousHintRect = null;
		previousIntroductionVisible = false;
		dotY = Math.min( dotY, Math.max(4, canvasHeight - 28 - messagePadding()) );
		if( touch ) {
			buildTextCaches();
			buildHintCaches();
			prepareTouch();
		}
		draw();
	};
	var resizeObserver = new ResizeObserver( resize );
	resizeObserver.observe( container );
	window.addEventListener( 'resize', resize, { signal: events.signal } );

	// Input handlers collapse keyboard/touch/click controls onto the same three movement checks.
	var left = function() {
		if( going ) {
			if( nextPos - currentPos <= -1 ) { advance( 'left' ); }
			else                             { error( 'left' ); }
		}
	};
	var down = function() {
		if( going ) {
			if( nextPos - currentPos === 0 ) { advance( 'down' ); }
			else                             { error( 'down' ); }
		}
	};
	var right = function() {
		if( going ) {
			if( nextPos - currentPos >= 1 ) { advance( 'right' ); }
			else                            { error( 'right' ); }
		}
	};
	document.body.addEventListener( 'keydown', function( e ) {
		if( e.target.classList.contains( 'theme_switch' ) || e.target.id === 'aboutButton' || e.target.closest( 'dialog' ) ) { return; }
		if( going ) {
			switch( e.key ) {
				case 'ArrowLeft':
					e.preventDefault();
					left();
					break;
				case 'ArrowDown':
					e.preventDefault();
					down();
					break;
				case 'ArrowRight':
					e.preventDefault();
					right();
					break;
				case 'Shift':
					rowMoveDuration = changeSpeed*10;
					break;
				case 'Escape':
				case ' ':
					e.preventDefault();
					pauseButton.element.dispatchEvent( new Event( 'click' ) );
					break;
			}
		}
	}, { signal: events.signal } );
	document.body.addEventListener( 'keyup', function( e ) {
		if( going ) {
			switch( e.key ) {
				case 'Shift':
					rowMoveDuration = changeSpeed;
					break;
			}
		}
	}, { signal: events.signal } );
	container.addEventListener( 'touchstart', function( e ) {
		var touch = e.touches[0],
			containerRect = container.getBoundingClientRect(),
			posX = (touch.clientX - containerRect.left) / containerRect.width;
		if( going && touch.pageY - containerRect.top > 30 ) {
			e.preventDefault(); // This prevents click emulation, so the click event below won't fire as well
			if( posX <= 0.33 )      { left(); }
			else if( posX >= 0.66 ) { right(); }
			else                    { down(); }
		}
	}, { signal: events.signal } );
	container.addEventListener( 'click', function( e ) {
		var classes = e.target.className.split( /\s+/ );
		if( classes.indexOf( 'practice_controls_left' ) !== -1 )       { left(); }
		else if( classes.indexOf( 'practice_controls_down' ) !== -1 )  { down(); }
		else if( classes.indexOf( 'practice_controls_right' ) !== -1 ) { right(); }
	}, { signal: events.signal } );

	/**
	 * Stop this runtime before its container is removed or reused.
	 * Calling destroy more than once is safe.
	 */
	this.destroy = function() {
		resizeObserver.disconnect();
		going = false;
		canvasPaused = true;
		stopAnimation();
		hideHint();
		events.abort();
		flashTimers.forEach( function( timer ) { window.clearTimeout( timer ); } );
		flashTimers.clear();
		touch = null;
		touchPositions.clear();
		callAnchors.clear();
		hintCanvases.clear();
		callCanvases.clear();
	};

	// Autostart
	if( options.autostart && !going ) {
		going = true;
		canvasPaused = false;
		buttons.hide();
		pauseButton.show();
		controls.activate();
		scoreboard.show();
		canvas.element.className = 'visible';
		scheduleHint();
	}
	draw();
};

export default RingingPractice;
