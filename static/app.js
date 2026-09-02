/**
 * Quantum Chess — Frontend Logic
 * Multiplayer room integration, Supabase auth, SBMM matching, ELO calculations,
 * rotated black perspective, and animated coin flip synchronization.
 */

(function () {
    'use strict';

    // ── State ──────────────────────────────────────────────────
    let state = null;
    let selected = null;       // selected square (algebraic)
    let splitMode = false;     // true when user clicked "Split" and is picking a target

    // Client Room State
    let gameId = 'local';
    let myColor = null;        // 'white', 'black', or null (for local play)
    let sessionToken = null;   // JWT token for supabase auth
    let myEmail = null;
    let myElo = 1200;
    let lastAnimatedMoveIndex = 0;

    // Supabase
    let supabaseClient = null;
    let isSupabaseConfigured = false;

    // Timers
    let gamePollInterval = null;
    let matchmakingPollInterval = null;
    let matchmakingStartTime = 0;

    // ── DOM refs ───────────────────────────────────────────────
    const boardEl = document.getElementById('chessboard');
    const turnLabel = document.getElementById('turn-label');
    const statusDot = document.getElementById('status-dot');
    const statusMsg = document.getElementById('status-message');
    const capturedWhite = document.getElementById('captured-white');
    const capturedBlack = document.getElementById('captured-black');
    const historyEl = document.getElementById('move-history');
    const overlayEl = document.getElementById('game-over-overlay');
    const gameOverTitle = document.getElementById('game-over-title');
    const gameOverSub = document.getElementById('game-over-subtitle');
    const gameOverIcon = document.getElementById('game-over-icon');
    const resetBtn = document.getElementById('reset-btn');
    const gameOverReset = document.getElementById('game-over-reset');

    // Quantum UI
    const quantumPanel = document.getElementById('quantum-panel');
    const splitBtn = document.getElementById('split-btn');
    const quantumHint = document.getElementById('quantum-hint');

    // Coin flip
    const coinOverlay = document.getElementById('coin-flip-overlay');
    const coinEl = document.getElementById('coin');
    const coinDesc = document.getElementById('coin-flip-desc');
    const coinResultText = document.getElementById('coin-result-text');
    const coinFlipBtn = document.getElementById('coin-flip-btn');

    // Lobby / Auth Panels
    const lobbyOverlay = document.getElementById('lobby-overlay');
    const authPanel = document.getElementById('auth-panel');
    const menuPanel = document.getElementById('menu-panel');
    const matchmakePanel = document.getElementById('matchmake-panel');
    const authForm = document.getElementById('auth-form');
    const authEmail = document.getElementById('auth-email');
    const authPassword = document.getElementById('auth-password');
    const tabLogin = document.getElementById('tab-login');
    const tabSignup = document.getElementById('tab-signup');
    const btnAuthSubmit = document.getElementById('btn-auth-submit');
    const authErrorMsg = document.getElementById('auth-error-msg');
    const btnLocalPlayGuest = document.getElementById('btn-local-play-guest');

    // Logged In badge
    const userEmailDisplay = document.getElementById('user-email-display');
    const userEloDisplay = document.getElementById('user-elo-display');
    const btnLogout = document.getElementById('btn-logout');

    // Lobby Menu Actions
    const btnLocalPlay = document.getElementById('btn-local-play');
    const btnMatchmake = document.getElementById('btn-matchmake');
    const btnCreateRoom = document.getElementById('btn-create-room');
    const roomCodeInput = document.getElementById('room-code-input');
    const btnJoinRoom = document.getElementById('btn-join-room');
    const colorButtons = document.querySelectorAll('.btn-color');

    // Matchmaking elements
    const btnCancelMatchmake = document.getElementById('btn-cancel-matchmake');
    const queueMyElo = document.getElementById('queue-my-elo');
    const queueEloRange = document.getElementById('queue-elo-range');
    const queueTimer = document.getElementById('queue-timer');

    // Header updates
    const roomInfo = document.getElementById('room-info');
    const roomCode = document.getElementById('room-code');
    const copyRoomBtn = document.getElementById('copy-room-btn');
    const roomColorLabel = document.getElementById('room-color-label');
    const lobbyBtn = document.getElementById('lobby-btn');

    // Players Info labels
    const playersInfo = document.getElementById('players-info');
    const playerEmailWhite = document.getElementById('player-email-white');
    const playerEloWhite = document.getElementById('player-elo-white');
    const playerEmailBlack = document.getElementById('player-email-black');
    const playerEloBlack = document.getElementById('player-elo-black');
    const playerCardWhite = document.getElementById('player-card-white');
    const playerCardBlack = document.getElementById('player-card-black');

    let selectedCreateColor = 'random';
    let currentAuthTab = 'login';

    // ── Board sizing ───────────────────────────────────────────
    function setBoardSize() {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        let size;
        if (vw <= 600) {
            size = Math.min(vw - 48, vh - 240);
        } else {
            size = Math.min(520, vh - 240, vw - 520);
        }
        size = Math.max(320, Math.floor(size / 8) * 8);
        document.documentElement.style.setProperty('--board-size', size + 'px');
    }
    setBoardSize();
    window.addEventListener('resize', setBoardSize);

    // ── API helper headers ─────────────────────────────────────
    function getHeaders() {
        const headers = {
            'Content-Type': 'application/json',
            'X-Game-ID': gameId
        };
        if (sessionToken) {
            headers['Authorization'] = `Bearer ${sessionToken}`;
        }
        return headers;
    }

    // ── API helpers ────────────────────────────────────────────
    async function fetchState() {
        try {
            const res = await fetch('/api/state', { headers: getHeaders() });
            if (res.status === 404) {
                // Game not found
                leaveRoom();
                return;
            }
            const data = await res.json();
            
            // Check if there is an unanimated coin flip from the opponent
            if (data.latest_flip_result && (!lastAnimatedMoveIndex || data.latest_flip_result.move_index > lastAnimatedMoveIndex)) {
                lastAnimatedMoveIndex = data.latest_flip_result.move_index;
                triggerCoinFlipAnimation(data.latest_flip_result, data);
            } else {
                state = data;
                render();
            }
        } catch (e) {
            console.error("Error fetching game state:", e);
        }
    }

    async function sendMove(from, to) {
        const res = await fetch('/api/move', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ from, to }),
        });
        if (res.ok) {
            state = await res.json();
            selected = null;
            splitMode = false;
            render();

            if (state.pending_quantum_capture) {
                showCoinFlip();
            }
        } else {
            const err = await res.json();
            alert(err.error || "Illegal move");
        }
    }

    async function sendSplit(square, target) {
        const res = await fetch('/api/split', {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ square, target }),
        });
        if (res.ok) {
            state = await res.json();
            selected = null;
            splitMode = false;
            render();
        } else {
            const err = await res.json();
            alert(err.error || "Cannot split piece");
        }
    }

    async function sendCoinFlip() {
        const res = await fetch('/api/coin_flip', {
            method: 'POST',
            headers: getHeaders()
        });
        if (res.ok) {
            const data = await res.json();
            if (data.coin_flip_result) {
                lastAnimatedMoveIndex = data.coin_flip_result.move_index;
                triggerCoinFlipAnimation(data.coin_flip_result, data);
            }
        }
    }

    async function resetGame() {
        const res = await fetch('/api/reset', {
            method: 'POST',
            headers: getHeaders()
        });
        if (res.ok) {
            state = await res.json();
            selected = null;
            splitMode = false;
            overlayEl.classList.add('hidden');
            coinOverlay.classList.add('hidden');
            render();
        }
    }

    // ── Polling loops ──────────────────────────────────────────
    function startPollingGame() {
        stopPollingGame();
        if (gameId === 'local') return;
        gamePollInterval = setInterval(() => {
            // Only poll if coin overlay is not visible to prevent overriding animations
            if (coinOverlay.classList.contains('hidden')) {
                fetchState();
            }
        }, 1500);
    }

    function stopPollingGame() {
        if (gamePollInterval) {
            clearInterval(gamePollInterval);
            gamePollInterval = null;
        }
    }

    // ── Render Chessboard & Perspective ────────────────────────
    function renderBoard() {
        boardEl.innerHTML = '';
        const isBlack = (myColor === 'black');

        // Dynamically adjust labels
        const ranks = isBlack ? ['1','2','3','4','5','6','7','8'] : ['8','7','6','5','4','3','2','1'];
        const files = isBlack ? ['h','g','f','e','d','c','b','a'] : ['a','b','c','d','e','f','g','h'];
        
        document.querySelectorAll('.rank-labels').forEach(el => {
            el.innerHTML = ranks.map(r => `<span>${r}</span>`).join('');
        });
        document.querySelectorAll('.file-labels-inner').forEach(el => {
            el.innerHTML = files.map(f => `<span>${f}</span>`).join('');
        });

        // Appending squares
        for (let ri = 0; ri < 8; ri++) {
            for (let ci = 0; ci < 8; ci++) {
                const r = isBlack ? 7 - ri : ri;
                const c = isBlack ? 7 - ci : ci;
                const cell = state.board[r][c];
                const sq = cell.square;
                const isLight = (r + c) % 2 === 0;

                const div = document.createElement('div');
                div.className = 'square ' + (isLight ? 'light' : 'dark');
                div.dataset.square = sq;

                // Selected highlight
                if (selected === sq) {
                    div.classList.add('selected');
                }

                // Check highlight on king
                if (state.in_check && cell.piece &&
                    cell.piece.toUpperCase() === 'K' &&
                    cell.color === state.turn) {
                    div.classList.add('in-check');
                }

                // Piece
                if (cell.piece) {
                    const pieceSpan = document.createElement('span');
                    let cls = 'piece ';
                    cls += cell.color === 'white' ? 'white-piece' : 'black-piece';
                    if (cell.is_quantum) {
                        cls += ' quantum';
                    }
                    pieceSpan.className = cls;
                    const svgMarkup = (window.ChessPieces && window.ChessPieces.getSvg)
                        ? window.ChessPieces.getSvg(cell.piece, cell.color)
                        : cell.symbol;
                    pieceSpan.innerHTML = svgMarkup;
                    div.appendChild(pieceSpan);

                    if (cell.is_quantum) {
                        const badge = document.createElement('span');
                        badge.className = 'quantum-badge';
                        badge.textContent = '½';
                        div.appendChild(badge);
                    }
                }

                // Legal-move dots (normal mode)
                if (!splitMode && selected && state.legal_moves[selected]) {
                    const targets = state.legal_moves[selected];
                    const match = targets.find(m => m.target === sq);
                    if (match) {
                        const dot = document.createElement('div');
                        dot.className = 'legal-dot' + (cell.piece ? ' capture' : '');
                        div.appendChild(dot);
                    }
                }

                // Split-move dots (split mode)
                if (splitMode && selected && state.split_moves[selected]) {
                    const targets = state.split_moves[selected];
                    if (targets.includes(sq)) {
                        const dot = document.createElement('div');
                        dot.className = 'split-dot';
                        div.appendChild(dot);
                    }
                }

                div.addEventListener('click', () => onSquareClick(sq, cell));
                boardEl.appendChild(div);
            }
        }

        // Render quantum connection lines
        renderQuantumLinks();
    }

    function renderQuantumLinks() {
        const existing = boardEl.querySelector('.quantum-link-svg');
        if (existing) existing.remove();

        if (!state.quantum_pairs || state.quantum_pairs.length === 0) return;

        const boardRect = boardEl.getBoundingClientRect();
        const sqSize = boardRect.width / 8;

        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.classList.add('quantum-link-svg');
        svg.setAttribute('viewBox', `0 0 ${boardRect.width} ${boardRect.height}`);

        for (const [sqA, sqB] of state.quantum_pairs) {
            const posA = squareToPixel(sqA, sqSize);
            const posB = squareToPixel(sqB, sqSize);

            const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
            line.classList.add('quantum-link-line');
            line.setAttribute('x1', posA.x);
            line.setAttribute('y1', posA.y);
            line.setAttribute('x2', posB.x);
            line.setAttribute('y2', posB.y);
            svg.appendChild(line);
        }

        boardEl.appendChild(svg);
    }

    function squareToPixel(sq, sqSize) {
        let col = sq.charCodeAt(0) - 'a'.charCodeAt(0);
        let row = 8 - parseInt(sq[1]);
        if (myColor === 'black') {
            col = 7 - col;
            row = 7 - row;
        }
        return {
            x: col * sqSize + sqSize / 2,
            y: row * sqSize + sqSize / 2,
        };
    }

    // ── Main UI Rendering ──────────────────────────────────────
    function render() {
        if (!state) return;
        renderBoard();
        renderStatus();
        renderHistory();
        renderCaptured();
        renderQuantumPanel();
        renderHeaderInfo();
        renderPlayersELOBar();

        if (state.winner || state.is_checkmate || state.is_stalemate) {
            showGameOver();
        } else {
            overlayEl.classList.add('hidden');
        }
    }

    function renderStatus() {
        const turn = state.turn;
        const name = turn.charAt(0).toUpperCase() + turn.slice(1);
        
        if (gameId !== 'local' && myColor) {
            const isMyTurn = (turn === myColor);
            turnLabel.textContent = isMyTurn ? 'Your turn to move' : `${name}'s turn (Waiting...)`;
        } else {
            turnLabel.textContent = name + ' to move';
        }
        statusDot.className = 'status-dot' + (turn === 'black' ? ' black' : '');

        if (state.winner) {
            const winner = state.winner.charAt(0).toUpperCase() + state.winner.slice(1);
            statusMsg.textContent = (state.is_checkmate ? 'Checkmate — ' : 'King Captured — ') + winner + ' wins!';
            statusMsg.className = 'status-message check';
        } else if (state.is_stalemate) {
            statusMsg.textContent = 'Stalemate — Draw';
            statusMsg.className = 'status-message';
        } else if (state.in_check) {
            statusMsg.textContent = '⚠ ' + name + ' is in check!';
            statusMsg.className = 'status-message check';
        } else if (splitMode) {
            statusMsg.textContent = '⚛ Pick a target for the split half';
            statusMsg.className = 'status-message';
        } else {
            statusMsg.textContent = '';
            statusMsg.className = 'status-message';
        }
    }

    function renderHistory() {
        historyEl.innerHTML = '';
        if (state.history.length === 0) {
            historyEl.innerHTML = '<div class="history-empty">No moves yet</div>';
            return;
        }

        let currentGroup = null;
        state.history.forEach(h => {
            if (h.color === 'white') {
                currentGroup = document.createElement('div');
                currentGroup.className = 'history-row';
                
                const num = document.createElement('span');
                num.className = 'history-num';
                num.textContent = h.move_number + '.';
                currentGroup.appendChild(num);

                const wMove = document.createElement('span');
                wMove.className = 'history-move';
                wMove.textContent = h.text;
                currentGroup.appendChild(wMove);

                historyEl.appendChild(currentGroup);
            } else {
                if (currentGroup) {
                    const bMove = document.createElement('span');
                    bMove.className = 'history-move';
                    bMove.textContent = h.text;
                    currentGroup.appendChild(bMove);
                }
            }
        });

        // Scroll to bottom
        historyEl.scrollTop = historyEl.scrollHeight;
    }

    function renderCaptured() {
        const whiteCaptured = [];
        const blackCaptured = [];
        const counts = { 'P': 8, 'N': 2, 'B': 2, 'R': 2, 'Q': 1, 'K': 1 };

        // Count active pieces on the board
        const active = { 'white': {}, 'black': {} };
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                const piece = state.board[r][c].piece;
                const color = state.board[r][c].color;
                if (piece) {
                    const type = piece.toUpperCase();
                    active[color][type] = (active[color][type] || 0) + 1;
                }
            }
        }

        // Compute captured pieces
        for (const type of Object.keys(counts)) {
            const total = counts[type];
            
            // Captured from White
            const wActive = active['white'][type] || 0;
            const wCaptured = Math.max(0, total - wActive);
            for (let i = 0; i < wCaptured; i++) {
                blackCaptured.push({ type: type, color: 'white' });
            }

            // Captured from Black
            const bActive = active['black'][type] || 0;
            const bCaptured = Math.max(0, total - bActive);
            for (let i = 0; i < bCaptured; i++) {
                whiteCaptured.push({ type: type, color: 'black' });
            }
        }

        capturedWhite.innerHTML = '';
        if (whiteCaptured.length === 0) {
            capturedWhite.innerHTML = '<span class="history-empty">—</span>';
        } else {
            for (const item of whiteCaptured) {
                const span = document.createElement('span');
                span.className = 'captured-item';
                span.innerHTML = (window.ChessPieces && window.ChessPieces.getSvg)
                    ? window.ChessPieces.getSvg(item.type, item.color)
                    : WEB_PIECES[item.type.toLowerCase()];
                capturedWhite.appendChild(span);
            }
        }

        capturedBlack.innerHTML = '';
        if (blackCaptured.length === 0) {
            capturedBlack.innerHTML = '<span class="history-empty">—</span>';
        } else {
            for (const item of blackCaptured) {
                const span = document.createElement('span');
                span.className = 'captured-item';
                span.innerHTML = (window.ChessPieces && window.ChessPieces.getSvg)
                    ? window.ChessPieces.getSvg(item.type, item.color)
                    : WEB_PIECES[item.type.toUpperCase()];
                capturedBlack.appendChild(span);
            }
        }
    }

    function renderQuantumPanel() {
        quantumPanel.style.display = 'block';

        if (state.pending_quantum_capture || state.winner || state.is_stalemate) {
            splitBtn.disabled = true;
            quantumHint.textContent = '';
            return;
        }

        if (gameId !== 'local' && myColor && state.turn !== myColor) {
            // Disabled if it is not my turn
            splitBtn.disabled = true;
            quantumHint.textContent = "Waiting for opponent's turn...";
            return;
        }

        if (splitMode) {
            splitBtn.disabled = true;
            quantumHint.textContent = 'Click a purple dot to place the split half (Esc to cancel)';
            return;
        }

        if (selected && state.split_moves[selected] && state.split_moves[selected].length > 0) {
            splitBtn.disabled = false;
            quantumHint.textContent = 'Split this piece into two quantum halves';
        } else if (selected) {
            splitBtn.disabled = true;
            const cell = getCellBySquare(selected);
            if (cell && cell.is_quantum) {
                quantumHint.textContent = 'Already a quantum piece';
            } else {
                quantumHint.textContent = 'This piece cannot split right now';
            }
        } else {
            splitBtn.disabled = true;
            quantumHint.textContent = 'Select a piece to split';
        }
    }

    function renderHeaderInfo() {
        if (gameId === 'local') {
            roomInfo.classList.add('hidden');
            resetBtn.classList.remove('hidden');
        } else {
            roomInfo.classList.remove('hidden');
            roomCode.textContent = gameId;
            
            let colorStr = "Spectator";
            if (myColor === 'white') colorStr = "White";
            if (myColor === 'black') colorStr = "Black";
            roomColorLabel.textContent = colorStr;

            // Reset is disabled for spectators
            if (myColor === 'spectator') {
                resetBtn.classList.add('hidden');
            } else {
                resetBtn.classList.remove('hidden');
            }
        }
    }

    function renderPlayersELOBar() {
        if (gameId === 'local' || !state.players) {
            playersInfo.classList.add('hidden');
            return;
        }

        playersInfo.classList.remove('hidden');

        const whiteUser = state.players.white;
        const blackUser = state.players.black;

        if (whiteUser) {
            playerEmailWhite.textContent = whiteUser.email.split('@')[0];
            playerEloWhite.textContent = `(${whiteUser.elo})`;
        } else {
            playerEmailWhite.textContent = "Waiting...";
            playerEloWhite.textContent = "";
        }

        if (blackUser) {
            playerEmailBlack.textContent = blackUser.email.split('@')[0];
            playerEloBlack.textContent = `(${blackUser.elo})`;
        } else {
            playerEmailBlack.textContent = "Waiting...";
            playerEloBlack.textContent = "";
        }

        playerCardWhite.classList.toggle('active', state.turn === 'white');
        playerCardBlack.classList.toggle('active', state.turn === 'black');
    }

    function getCellBySquare(sq) {
        for (let r = 0; r < 8; r++) {
            for (let c = 0; c < 8; c++) {
                if (state.board[r][c].square === sq) {
                    return state.board[r][c];
                }
            }
        }
        return null;
    }

    // ── Interaction ────────────────────────────────────────────
    function onSquareClick(sq, cell) {
        if (state.winner || state.is_stalemate) return;
        if (state.pending_quantum_capture) return;

        // If online mode, only allow clicks on own turn
        if (gameId !== 'local' && myColor && state.turn !== myColor) return;

        // Split mode: clicking a split target
        if (splitMode && selected) {
            if (state.split_moves[selected] && state.split_moves[selected].includes(sq)) {
                sendSplit(selected, sq);
                return;
            }
            splitMode = false;
            selected = null;
            render();
            return;
        }

        // Normal mode: selected piece and clicked a legal target → move
        if (selected && state.legal_moves[selected]) {
            const targets = state.legal_moves[selected];
            const match = targets.find(m => m.target === sq);
            if (match) {
                sendMove(selected, sq);
                return;
            }
        }

        // If clicked own piece → select it
        if (cell.piece && cell.color === state.turn) {
            selected = sq;
            splitMode = false;
            render();
            return;
        }

        selected = null;
        splitMode = false;
        render();
    }

    splitBtn.addEventListener('click', () => {
        if (!selected || !state.split_moves[selected]) return;
        splitMode = true;
        render();
    });

    // ── Quantum Measurement & State Collapse ───────────────────
    function showCoinFlip() {
        const pc = state.pending_quantum_capture;
        if (!pc) return;

        coinOverlay.classList.remove('hidden');
        coinEl.className = 'coin measurement-reticle';
        coinResultText.textContent = '';
        coinFlipBtn.disabled = false;
        coinFlipBtn.textContent = 'Measure Quantum State';
        coinFlipBtn.classList.remove('hidden');

        // Disable button if not my turn in online play
        if (gameId !== 'local' && myColor && state.turn !== myColor) {
            coinFlipBtn.disabled = true;
            coinFlipBtn.textContent = "Awaiting Opponent Measurement...";
            coinFlipBtn.classList.add('hidden');
        }

        let desc = '';
        if (pc.attacker_quantum && pc.defender_quantum) {
             desc = `Entangled superposition: Quantum ${pc.attacker_piece} engages quantum ${pc.defender_piece}. Resolving joint probability...`;
        } else if (pc.defender_quantum) {
            desc = `Measurement required: ${pc.attacker_piece} targets quantum ${pc.defender_piece} in superposition.`;
        } else if (pc.attacker_quantum) {
            desc = `Measurement required: Quantum ${pc.attacker_piece} attempts capture on ${pc.defender_piece}.`;
        }
        coinDesc.textContent = desc;
    }

    coinFlipBtn.addEventListener('click', () => {
        sendCoinFlip();
    });

    function triggerCoinFlipAnimation(flipResult, finalState) {
        coinOverlay.classList.remove('hidden');
        coinEl.className = 'coin measurement-reticle';
        coinResultText.textContent = 'Measuring quantum state probability...';
        coinFlipBtn.disabled = true;
        coinFlipBtn.classList.add('hidden');

        coinDesc.textContent = `Resolving wavefunction state collapse...`;

        // Start measurement oscillate animation
        coinEl.className = 'coin measurement-reticle flipping';

        setTimeout(() => {
            const playFlip = (flipIndex) => {
                const flip = flipResult.flips[flipIndex];
                const isHeads = flip.coin === 'heads';
                coinEl.className = 'coin measurement-reticle ' + (isHeads ? 'result-heads' : 'result-tails');
                
                let roleStr = flip.actor === 'attacker' ? 'Attacker' : 'Defender';
                if (isHeads) {
                    coinResultText.textContent = `|1⟩ COLLAPSED — ${roleStr} measured TRUE (Piece Confirmed)`;
                } else {
                    coinResultText.textContent = `|0⟩ COLLAPSED — ${roleStr} measured FALSE (Wavefunction Decayed)`;
                }

                if (flipIndex < flipResult.flips.length - 1) {
                     // Second flip follows
                     setTimeout(() => {
                         coinEl.className = 'coin measurement-reticle';
                         coinResultText.textContent += ' Resolving defender state...';
                         setTimeout(() => {
                             coinEl.className = 'coin measurement-reticle flipping';
                             setTimeout(() => playFlip(flipIndex + 1), 1200);
                         }, 600);
                     }, 1800);
                } else {
                     // Final results
                     if (flipResult.capture_succeeded) {
                         coinResultText.textContent += ' — Capture confirmed.';
                     } else if (flipResult.recombined_at) {
                         coinResultText.textContent += ' — Recombines with entangled partner.';
                     } else {
                         coinResultText.textContent += ' — Capture aborted.';
                     }

                     setTimeout(() => {
                        coinOverlay.classList.add('hidden');
                        state = finalState;
                        render();
                     }, 2400);
                }
            };
            
            playFlip(0);
        }, 1200);
    }

    // ── Game Over ──────────────────────────────────────────────
    function showGameOver() {
        if (state.winner) {
            const winner = state.winner.charAt(0).toUpperCase() + state.winner.slice(1);
            gameOverIcon.innerHTML = (window.ChessPieces && window.ChessPieces.getSvg)
                ? window.ChessPieces.getSvg('K', state.winner)
                : (winner === 'White' ? '♔' : '♚');
            gameOverTitle.textContent = state.is_checkmate ? 'Checkmate' : 'King Captured';
            
            let subtitle = winner + ' wins the game';
            // Show ELO adjustments if available
            if (state.latest_flip_result && state.latest_flip_result.elo_changes) {
                const elos = state.latest_flip_result.elo_changes;
                subtitle += ` | Updated ELO: White: ${elos.white}, Black: ${elos.black}`;
            }
            gameOverSub.textContent = subtitle;
        } else if (state.is_stalemate) {
            gameOverIcon.innerHTML = '<span style=\"font-family: monospace; font-size: 24px; font-weight: 700; color: var(--text-muted);\">½ - ½</span>';
            gameOverTitle.textContent = 'Stalemate';
            gameOverSub.textContent = 'Game concluded in a draw';
        }
        
        // Hide reset button for spectators
        if (myColor === 'spectator') {
            gameOverReset.classList.add('hidden');
        } else {
            gameOverReset.classList.remove('hidden');
        }

        overlayEl.classList.remove('hidden');
    }

    // ── Matchmaking Logic ──────────────────────────────────────
    async function startMatchmaking() {
        try {
            const res = await fetch('/api/matchmake/join', {
                method: 'POST',
                headers: getHeaders()
            });
            if (res.ok) {
                isSearchingMatch = true;
                matchmakeStartTime = Date.now();
                
                authPanel.classList.add('hidden');
                menuPanel.classList.add('hidden');
                matchmakePanel.classList.remove('hidden');
                
                queueMyElo.textContent = myElo;
                queueEloRange.textContent = '±100';
                queueTimer.textContent = '0s';
                
                startMatchmakingPolling();
            }
        } catch (e) {
            console.error("Matchmaking join error:", e);
        }
    }

    async function cancelMatchmaking() {
        try {
            await fetch('/api/matchmake/cancel', {
                method: 'POST',
                headers: getHeaders()
            });
        } catch (e) {}
        
        stopMatchmakingPolling();
        isSearchingMatch = false;
        
        matchmakePanel.classList.add('hidden');
        menuPanel.classList.remove('hidden');
    }

    function startMatchmakingPolling() {
        stopMatchmakingPolling();
        matchmakingPollInterval = setInterval(async () => {
            try {
                const res = await fetch('/api/matchmake/status', { headers: getHeaders() });
                const data = await res.json();
                
                if (data.status === 'matched') {
                    stopMatchmakingPolling();
                    isSearchingMatch = false;
                    
                    // Enter the room
                    gameId = data.game_id;
                    myColor = data.color;
                    
                    // Save to local storage for reconnect
                    localStorage.setItem('quantum_chess_game_id', gameId);
                    localStorage.setItem('quantum_chess_my_color', myColor);
                    
                    matchmakePanel.classList.add('hidden');
                    lobbyOverlay.classList.add('hidden');
                    
                    lastAnimatedMoveIndex = 0;
                    
                    await fetchState();
                    startPollingGame();
                } else if (data.status === 'searching') {
                    const elapsed = Math.floor((Date.now() - matchmakingStartTime) / 1000);
                    queueTimer.textContent = `${elapsed}s`;
                    queueEloRange.textContent = `±${data.allowed_diff}`;
                } else if (data.status === 'timeout') {
                    stopMatchmakingPolling();
                    isSearchingMatch = false;
                    alert("Matchmaking timed out. No opponent found. Please try again.");
                    cancelMatchmaking();
                }
            } catch (e) {
                console.error("Error polling matchmaking:", e);
            }
        }, 1000);
    }

    function stopMatchmakingPolling() {
        if (matchmakingPollInterval) {
            clearInterval(matchmakingPollInterval);
            matchmakingPollInterval = null;
        }
    }

    // ── Room Setup & Connection Actions ────────────────────────
    async function createRoom() {
        try {
            const res = await fetch('/api/online/create', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ color: selectedCreateColor })
            });
            if (res.ok) {
                const data = await res.json();
                gameId = data.game_id;
                myColor = data.color;
                
                localStorage.setItem('quantum_chess_game_id', gameId);
                localStorage.setItem('quantum_chess_my_color', myColor);
                
                lobbyOverlay.classList.add('hidden');
                
                lastAnimatedMoveIndex = 0;
                await fetchState();
                startPollingGame();
            } else {
                const err = await res.json();
                alert(err.error || "Failed to create room");
            }
        } catch (e) {
            console.error("Room creation error:", e);
        }
    }

    async function joinRoom(code) {
        code = code.trim().toUpperCase();
        if (code.length !== 4) {
            alert("Room Code must be exactly 4 letters");
            return;
        }
        
        try {
            const res = await fetch('/api/online/join', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ game_id: code })
            });
            if (res.ok) {
                const data = await res.json();
                gameId = data.game_id;
                myColor = data.color;
                
                localStorage.setItem('quantum_chess_game_id', gameId);
                localStorage.setItem('quantum_chess_my_color', myColor);
                
                lobbyOverlay.classList.add('hidden');
                
                lastAnimatedMoveIndex = 0;
                await fetchState();
                startPollingGame();
            } else {
                const err = await res.json();
                alert(err.error || "Room not found");
            }
        } catch (e) {
            console.error("Room join error:", e);
        }
    }

    function leaveRoom() {
        stopPollingGame();
        localStorage.removeItem('quantum_chess_game_id');
        localStorage.removeItem('quantum_chess_my_color');
        
        gameId = 'local';
        myColor = null;
        
        lobbyOverlay.classList.remove('hidden');
        if (sessionToken) {
            menuPanel.classList.remove('hidden');
            authPanel.classList.add('hidden');
        } else {
            authPanel.classList.remove('hidden');
            menuPanel.classList.add('hidden');
        }
        
        resetGame();
    }

    // ── Supabase & Authentication Handlers ──────────────────────
    async function initSupabase() {
        try {
            const res = await fetch('/api/config');
            const conf = await res.json();
            
            isSupabaseConfigured = conf.is_configured;
            
            if (isSupabaseConfigured) {
                supabaseClient = supabase.createClient(conf.supabase_url, conf.supabase_anon_key);
                
                // Read current session
                const { data: { session } } = await supabaseClient.auth.getSession();
                handleSession(session);
                
                // Listen to auth state updates
                supabaseClient.auth.onAuthStateChange((event, session) => {
                    handleSession(session);
                });
            } else {
                console.log("[Auth] Supabase not configured in .env. Running in mock/guest local auth mode.");
                // Load local session if stored
                const storedToken = localStorage.getItem('quantum_chess_mock_token');
                const storedEmail = localStorage.getItem('quantum_chess_mock_email');
                if (storedToken && storedEmail) {
                    sessionToken = storedToken;
                    myEmail = storedEmail;
                    myElo = 1200;
                    
                    userEmailDisplay.textContent = myEmail;
                    userEloDisplay.textContent = `${myElo} ELO`;
                    
                    authPanel.classList.add('hidden');
                    menuPanel.classList.remove('hidden');
                }
            }
        } catch (e) {
            console.error("Failed to initialize Supabase auth:", e);
        }
    }

    async function handleSession(session) {
        if (session) {
            sessionToken = session.access_token;
            myEmail = session.user.email;
            
            userEmailDisplay.textContent = myEmail;
            
            // Retrieve ELO
            try {
                const res = await fetch('/api/state', { headers: getHeaders() });
                const data = await res.json();
                // Since ELO is returned in user context if authenticated
                // Actually, let's look up using supabase profiles directly to be reactive
                const profileRes = await supabaseClient.table('profiles').select('elo').eq('id', session.user.id).single();
                if (profileRes.data) {
                    myElo = profileRes.data.elo;
                } else {
                    myElo = 1200;
                }
            } catch (e) {
                myElo = 1200;
            }
            
            userEloDisplay.textContent = `${myElo} ELO`;
            
            authPanel.classList.add('hidden');
            menuPanel.classList.remove('hidden');
        } else {
            sessionToken = null;
            myEmail = null;
            myElo = 1200;
            
            authPanel.classList.remove('hidden');
            menuPanel.classList.add('hidden');
            
            leaveRoom();
        }
    }

    // ── Local Mock Auth handlers ───────────────────────────────
    function triggerMockLogin() {
        const email = authEmail.value.trim();
        if (!email) {
            alert("Email required");
            return;
        }
        
        sessionToken = email === 'black@test.com' ? 'black-token' : 'white-token';
        myEmail = email;
        myElo = 1200;
        
        localStorage.setItem('quantum_chess_mock_token', sessionToken);
        localStorage.setItem('quantum_chess_mock_email', myEmail);
        
        userEmailDisplay.textContent = myEmail;
        userEloDisplay.textContent = `${myElo} ELO`;
        
        authPanel.classList.add('hidden');
        menuPanel.classList.remove('hidden');
    }

    function triggerMockLogout() {
        localStorage.removeItem('quantum_chess_mock_token');
        localStorage.removeItem('quantum_chess_mock_email');
        sessionToken = null;
        myEmail = null;
        myElo = 1200;
        
        authPanel.classList.remove('hidden');
        menuPanel.classList.add('hidden');
        leaveRoom();
    }

    // ── DOM Event Listeners ────────────────────────────────────
    resetBtn.addEventListener('click', resetGame);
    gameOverReset.addEventListener('click', resetGame);
    lobbyBtn.addEventListener('click', leaveRoom);

    // Custom Room Color Selection
    colorButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            colorButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedCreateColor = btn.dataset.color;
        });
    });

    btnCreateRoom.addEventListener('click', createRoom);
    btnJoinRoom.addEventListener('click', () => {
        joinRoom(roomCodeInput.value);
    });

    btnMatchmake.addEventListener('click', startMatchmaking);
    btnCancelMatchmake.addEventListener('click', cancelMatchmaking);

    // Copy Room Code
    copyRoomBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(gameId).then(() => {
            const svg = copyRoomBtn.querySelector('svg');
            copyRoomBtn.innerHTML = '✔';
            setTimeout(() => {
                copyRoomBtn.innerHTML = '';
                copyRoomBtn.appendChild(svg);
            }, 1500);
        });
    });

    // Esc to cancel split
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            selected = null;
            splitMode = false;
            render();
        }
    });

    // Local / Pass & Play buttons
    btnLocalPlay.addEventListener('click', () => {
        lobbyOverlay.classList.add('hidden');
        gameId = 'local';
        myColor = null;
        resetGame();
    });

    btnLocalPlayGuest.addEventListener('click', () => {
        lobbyOverlay.classList.add('hidden');
        gameId = 'local';
        myColor = null;
        resetGame();
    });

    // Auth Form Toggle & Submit
    tabLogin.addEventListener('click', () => {
        tabLogin.classList.add('active');
        tabSignup.classList.remove('active');
        currentAuthTab = 'login';
        btnAuthSubmit.textContent = 'Log In';
    });

    tabSignup.addEventListener('click', () => {
        tabSignup.classList.add('active');
        tabLogin.classList.remove('active');
        currentAuthTab = 'signup';
        btnAuthSubmit.textContent = 'Sign Up';
    });

    authForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = authEmail.value.trim();
        const password = authPassword.value.trim();
        
        authErrorMsg.classList.add('hidden');
        btnAuthSubmit.disabled = true;
        btnAuthSubmit.textContent = currentAuthTab === 'login' ? 'Logging in...' : 'Signing up...';

        if (!isSupabaseConfigured) {
            // Mock Login
            setTimeout(() => {
                triggerMockLogin();
                btnAuthSubmit.disabled = false;
            }, 500);
            return;
        }

        try {
            if (currentAuthTab === 'login') {
                const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
                if (error) throw error;
            } else {
                const { error } = await supabaseClient.auth.signUp({ email, password });
                if (error) throw error;
                alert("Sign up successful! You can now log in.");
                tabLogin.click();
            }
        } catch (err) {
            authErrorMsg.textContent = err.message || "Authentication failed.";
            authErrorMsg.classList.remove('hidden');
        } finally {
            btnAuthSubmit.disabled = false;
            btnAuthSubmit.textContent = currentAuthTab === 'login' ? 'Log In' : 'Sign Up';
        }
    });

    btnLogout.addEventListener('click', () => {
        if (isSupabaseConfigured) {
            supabaseClient.auth.signOut();
        } else {
            triggerMockLogout();
        }
    });

    // ── Init ───────────────────────────────────────────────────
    initSupabase().then(() => {
        // Retrieve active game session from local storage to reconnect
        const savedRoomId = localStorage.getItem('quantum_chess_game_id');
        const savedMyColor = localStorage.getItem('quantum_chess_my_color');
        
        if (savedRoomId && savedMyColor) {
            gameId = savedRoomId;
            myColor = savedMyColor;
            
            lobbyOverlay.classList.add('hidden');
            
            lastAnimatedMoveIndex = 0;
            fetchState();
            startPollingGame();
        } else {
            // Load local game first in the background
            resetGame();
        }
    });

})();
