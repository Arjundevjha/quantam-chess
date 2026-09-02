/**
 * Quantum Chess — Staunton Vector SVG Piece Set
 * High-precision vector paths rendered with crisp strokes and fills.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const g = root || (typeof globalThis !== 'undefined' ? globalThis : window);
        g.ChessPieces = factory();
    }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : this)), function () {
    'use strict';

    const PIECES = {
        white: {
            P: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            N: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-3.1 3.03-5.9 6-6.5 0 0 1.5 2.5 1.5 3.5s1.5 1.5 1.5 1.5"/><circle cx="15.5" cy="15.5" r="1.2" fill="#0f172a"/></g></svg>',
            B: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.46 3-2 3-2z"/><path d="M12 36c-.57-4-1.04-8.3 1-17 1.93-1.53 5.06-2.5 9.5-2.5s7.57.97 9.5 2.5c2.04 8.7 1.57 13 1 17"/><path d="M11 14c0-5 4-9 11.5-9s11.5 4 11.5 9c0 2.5-2 4-2 4-1.93-1.5-5.06-2.5-9.5-2.5s-7.57 1-9.5 2.5c0 0-2-1.5-2-4z"/><circle cx="22.5" cy="4" r="1.5"/><path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5"/></g></svg>',
            R: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3M31 17v12.5H14V17M11 14h23M14 29.5l-2 2.5h21l-2-2.5"/></g></svg>',
            Q: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2"/><circle cx="14" cy="8.5" r="2"/><circle cx="22.5" cy="7.5" r="2"/><circle cx="31" cy="8.5" r="2"/><circle cx="39" cy="12" r="2"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11-8.5-15L14 25l-7-11 2 12z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5h23s2-1 1-2.5c0 0 0-1.5-1.5-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/></g></svg>',
            K: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6M20 8h5"/><path d="M22.5 25s4.5-7.5 3-10.5c-1.5-3-4.5-3-5.5-1-1 2 2.5 11.5 2.5 11.5z"/><path d="M11.5 37c5.5 3.5 16.5 3.5 22 0 .5-1 .5-3 0-3.5-1.5-1.5-3.5-2-5-2s-3 0-6 1.5c-3-1.5-4.5-1.5-6-1.5s-3.5.5-5 2c-.5.5-.5 2.5 0 3.5z"/><path d="M11.5 30c3-2.5 5-3 7-3s2.5.5 4 2c1.5-1.5 2-2 4-2s4 .5 7 3c.5 1 .5 2 0 2.5-1.5 1.5-3.5 2-5 2s-3 0-6-1.5c-3 1.5-4.5 1.5-6 1.5s-3.5-.5-5-2c-.5-.5-.5-1.5 0-2.5z"/><path d="M22.5 25s-4.5-7.5-3-10.5c1.5-3 4.5-3 5.5-1 1 2-2.5 11.5-2.5 11.5z"/><path d="M12.5 31.5h20M11.5 34.5h22M10.5 37.5h24"/></g></svg>'
        },
        black: {
            P: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
            N: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-3.1 3.03-5.9 6-6.5 0 0 1.5 2.5 1.5 3.5s1.5 1.5 1.5 1.5"/><circle cx="15.5" cy="15.5" r="1.2" fill="#38bdf8"/></g></svg>',
            B: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.46 3-2 3-2z"/><path d="M12 36c-.57-4-1.04-8.3 1-17 1.93-1.53 5.06-2.5 9.5-2.5s7.57.97 9.5 2.5c2.04 8.7 1.57 13 1 17"/><path d="M11 14c0-5 4-9 11.5-9s11.5 4 11.5 9c0 2.5-2 4-2 4-1.93-1.5-5.06-2.5-9.5-2.5s-7.57 1-9.5 2.5c0 0-2-1.5-2-4z"/><circle cx="22.5" cy="4" r="1.5"/><path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5"/></g></svg>',
            R: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3M31 17v12.5H14V17M11 14h23M14 29.5l-2 2.5h21l-2-2.5"/></g></svg>',
            Q: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2"/><circle cx="14" cy="8.5" r="2"/><circle cx="22.5" cy="7.5" r="2"/><circle cx="31" cy="8.5" r="2"/><circle cx="39" cy="12" r="2"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11-8.5-15L14 25l-7-11 2 12z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5h23s2-1 1-2.5c0 0 0-1.5-1.5-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"/></g></svg>',
            K: '<svg viewBox="0 0 45 45" class="svg-chess-piece"><g fill="#1e293b" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M22.5 11.63V6M20 8h5"/><path d="M22.5 25s4.5-7.5 3-10.5c-1.5-3-4.5-3-5.5-1-1 2 2.5 11.5 2.5 11.5z"/><path d="M11.5 37c5.5 3.5 16.5 3.5 22 0 .5-1 .5-3 0-3.5-1.5-1.5-3.5-2-5-2s-3 0-6 1.5c-3-1.5-4.5-1.5-6-1.5s-3.5.5-5 2c-.5.5-.5 2.5 0 3.5z"/><path d="M11.5 30c3-2.5 5-3 7-3s2.5.5 4 2c1.5-1.5 2-2 4-2s4 .5 7 3c.5 1 .5 2 0 2.5-1.5 1.5-3.5 2-5 2s-3 0-6-1.5c-3 1.5-4.5 1.5-6 1.5s-3.5-.5-5-2c-.5-.5-.5-1.5 0-2.5z"/><path d="M22.5 25s-4.5-7.5-3-10.5c1.5-3 4.5-3 5.5-1 1 2-2.5 11.5-2.5 11.5z"/><path d="M12.5 31.5h20M11.5 34.5h22M10.5 37.5h24"/></g></svg>'
        }
    };

    return {
        getSvg: function (pieceType, color) {
            if (!pieceType) return '';
            const key = pieceType.toUpperCase();
            const side = (color || 'white').toLowerCase();
            const group = PIECES[side] || PIECES.white;
            return group[key] || '';
        }
    };
}));

export default (typeof ChessPieces !== 'undefined' ? ChessPieces : {});
export const getPieceSvg = (typeof ChessPieces !== 'undefined' ? ChessPieces.getSvg : () => '');
