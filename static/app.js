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

    // Competitive Player Bars & Clocks
    const playerBarTop = document.getElementById('player-bar-top');
    const playerBarBottom = document.getElementById('player-bar-bottom');
    const topPlayerName = document.getElementById('top-player-name');
    const topPlayerTier = document.getElementById('top-player-tier');
    const topPlayerElo = document.getElementById('top-player-elo');
    const topColorPip = document.getElementById('top-color-pip');
    const clockTop = document.getElementById('clock-top');
    const clockTopDigits = document.getElementById('clock-top-digits');

    const bottomPlayerName = document.getElementById('bottom-player-name');
    const bottomPlayerTier = document.getElementById('bottom-player-tier');
    const bottomPlayerElo = document.getElementById('bottom-player-elo');
    const bottomColorPip = document.getElementById('bottom-color-pip');
    const clockBottom = document.getElementById('clock-bottom');
    const clockBottomDigits = document.getElementById('clock-bottom-digits');

    // In-game Actions
    const matchActionBar = document.getElementById('match-action-bar');
    const btnActionResign = document.getElementById('btn-action-resign');
    const btnActionDraw = document.getElementById('btn-action-draw');
    const btnActionChat = document.getElementById('btn-action-chat');
    const chatUnreadDot = document.getElementById('chat-unread-dot');

    // Tactical Chat
    const chatPanel = document.getElementById('chat-panel');
    const chatMessages = document.getElementById('chat-messages');
    const chatForm = document.getElementById('chat-form');
    const chatInput = document.getElementById('chat-input');
    const quickRemarks = document.querySelectorAll('.quick-remark-btn');

    // Game Over Competitive Modal Elements
    const eloDeltaContainer = document.getElementById('elo-delta-container');
    const eloDeltaWhite = document.getElementById('elo-delta-white');
    const eloDeltaBlack = document.getElementById('elo-delta-black');
    const eloTierWhite = document.getElementById('elo-tier-white');
    const eloTierBlack = document.getElementById('elo-tier-black');
    const gameOverReason = document.getElementById('game-over-reason');
    const btnRematchOffer = document.getElementById('btn-rematch-offer');

    // Lobby Navigation Tabs & Views
    const tabNavPlay = document.getElementById('tab-nav-play');
    const tabNavLeaderboard = document.getElementById('tab-nav-leaderboard');
    const tabNavProfile = document.getElementById('tab-nav-profile');
    const viewLobbyPlay = document.getElementById('view-lobby-play');
    const viewLobbyLeaderboard = document.getElementById('view-lobby-leaderboard');
    const viewLobbyProfile = document.getElementById('view-lobby-profile');
    const userTierBadge = document.getElementById('user-tier-badge');

    // Time Control selector
    const tcPills = document.querySelectorAll('.tc-pill');
    let selectedTimeControl = 'rapid';

    // Leaderboard elements
    const leaderboardTbody = document.getElementById('leaderboard-tbody');

    // Dossier elements
    const dossierTierIcon = document.getElementById('dossier-tier-icon');
    const dossierTierName = document.getElementById('dossier-tier-name');
    const dossierDivision = document.getElementById('dossier-division');
    const dossierRankPos = document.getElementById('dossier-rank-pos');
    const progressCurrElo = document.getElementById('progress-curr-elo');
    const progressNextTier = document.getElementById('progress-next-tier');
    const dossierProgressFill = document.getElementById('dossier-progress-fill');
    const dossierWinRate = document.getElementById('dossier-win-rate');
    const dossierPeakElo = document.getElementById('dossier-peak-elo');
    const dossierTotalGames = document.getElementById('dossier-total-games');
    const dossierWld = document.getElementById('dossier-wld');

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

            if (gameId !== 'local') {
                pollChat();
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

    // ── Competitive Ranking Tiers Helper ───────────────────────
    function getTierObject(elo) {
        if (elo >= 1800) return { name: "Singularity", division: "Grandmaster", class: "tier-singularity", icon: "◈" };
        if (elo >= 1600) return { name: "Quantum Master", division: "Master", class: "tier-master", icon: "◆" };
        if (elo >= 1400) return { name: "Interference", division: "Expert", class: "tier-expert", icon: "◇" };
        if (elo >= 1200) return { name: "Entangled", division: "Established", class: "tier-established", icon: "○" };
        if (elo >= 1000) return { name: "Superposition", division: "Developing", class: "tier-developing", icon: "◐" };
        return { name: "Classical State", division: "Novice", class: "tier-novice", icon: "●" };
    }

    // ── Digital Chess Clocks Loop ──────────────────────────────
    let serverWhiteClock = 600;
    let serverBlackClock = 600;
    let clockLastSync = Date.now();
    let clockInterval = null;

    function formatTime(seconds) {
        if (seconds == null || isNaN(seconds)) return '--:--';
        const s = Math.max(0, Math.floor(seconds));
        const mins = Math.floor(s / 60);
        const secs = s % 60;
        return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
    }

    function syncClocks(clocks) {
        if (!clocks || clocks.control === 'untimed') {
            clockTop.style.display = 'none';
            clockBottom.style.display = 'none';
            return;
        }
        clockTop.style.display = 'block';
        clockBottom.style.display = 'block';

        serverWhiteClock = clocks.white;
        serverBlackClock = clocks.black;
        clockLastSync = Date.now();

        if (!clockInterval) {
            clockInterval = setInterval(tickClocks, 100);
        }
        tickClocks();
    }

    function tickClocks() {
        if (!state || !state.clocks || state.clocks.control === 'untimed') return;
        if (state.winner || state.is_stalemate || state.is_checkmate) return;

        let wTime = serverWhiteClock;
        let bTime = serverBlackClock;

        if (state.clocks.active) {
            const elapsed = (Date.now() - clockLastSync) / 1000.0;
            if (state.turn === 'white') {
                wTime = Math.max(0, wTime - elapsed);
            } else if (state.turn === 'black') {
                bTime = Math.max(0, bTime - elapsed);
            }
        }

        const isFlipped = (myColor === 'black');
        const topTime = isFlipped ? wTime : bTime;
        const bottomTime = isFlipped ? bTime : wTime;
        const topColor = isFlipped ? 'white' : 'black';
        const bottomColor = isFlipped ? 'black' : 'white';

        clockTopDigits.textContent = formatTime(topTime);
        clockBottomDigits.textContent = formatTime(bottomTime);

        clockTop.classList.toggle('active', state.turn === topColor && state.clocks.active);
        clockBottom.classList.toggle('active', state.turn === bottomColor && state.clocks.active);

        clockTop.classList.toggle('low-time', topTime <= 30 && topTime > 10);
        clockTop.classList.toggle('critical-time', topTime <= 10);

        clockBottom.classList.toggle('low-time', bottomTime <= 30 && bottomTime > 10);
        clockBottom.classList.toggle('critical-time', bottomTime <= 10);
    }

    function renderPlayersELOBar() {
        const isFlipped = (myColor === 'black');
        const topColor = isFlipped ? 'white' : 'black';
        const bottomColor = isFlipped ? 'black' : 'white';

        topColorPip.className = `player-color-pip ${topColor}`;
        bottomColorPip.className = `player-color-pip ${bottomColor}`;

        if (gameId === 'local' || !state.players) {
            // Local Casual Play
            topPlayerName.textContent = topColor.charAt(0).toUpperCase() + topColor.slice(1);
            topPlayerTier.textContent = "● Classical";
            topPlayerTier.className = "player-tier-badge tier-novice";
            topPlayerElo.textContent = "";

            bottomPlayerName.textContent = bottomColor.charAt(0).toUpperCase() + bottomColor.slice(1);
            bottomPlayerTier.textContent = "○ Entangled";
            bottomPlayerTier.className = "player-tier-badge tier-established";
            bottomPlayerElo.textContent = "";

            clockTop.style.display = 'none';
            clockBottom.style.display = 'none';
            matchActionBar.style.display = 'none';
            chatPanel.style.display = 'none';
            return;
        }

        matchActionBar.style.display = 'flex';
        chatPanel.style.display = 'flex';

        const topUser = state.players[topColor];
        const bottomUser = state.players[bottomColor];

        if (topUser) {
            topPlayerName.textContent = topUser.email.split('@')[0];
            topPlayerElo.textContent = `(${topUser.elo})`;
            const tier = getTierObject(topUser.elo);
            topPlayerTier.textContent = `${tier.icon} ${tier.name}`;
            topPlayerTier.className = `player-tier-badge ${tier.class}`;
        } else {
            topPlayerName.textContent = "Waiting...";
            topPlayerElo.textContent = "";
            topPlayerTier.textContent = "● Queued";
            topPlayerTier.className = "player-tier-badge tier-novice";
        }

        if (bottomUser) {
            bottomPlayerName.textContent = bottomUser.email.split('@')[0];
            bottomPlayerElo.textContent = `(${bottomUser.elo})`;
            const tier = getTierObject(bottomUser.elo);
            bottomPlayerTier.textContent = `${tier.icon} ${tier.name}`;
            bottomPlayerTier.className = `player-tier-badge ${tier.class}`;
        } else {
            bottomPlayerName.textContent = "You";
            bottomPlayerElo.textContent = `(${myElo})`;
            const tier = getTierObject(myElo);
            bottomPlayerTier.textContent = `${tier.icon} ${tier.name}`;
            bottomPlayerTier.className = `player-tier-badge ${tier.class}`;
        }

        if (state.clocks) {
            syncClocks(state.clocks);
        }

        // Check for incoming draw offer
        if (state.draw_offer && myColor && state.draw_offer !== myColor) {
            const accept = confirm(`Opponent offers a mutual draw. Do you accept?`);
            if (accept) {
                sendDrawAction('accept');
            } else {
                sendDrawAction('decline');
            }
        }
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
            
            let subtitle = winner + ' is victorious.';
            if (state.win_reason) {
                gameOverReason.textContent = state.win_reason;
            } else {
                gameOverReason.textContent = 'Wavefunction collapse confirmed: ' + winner + ' victory';
            }
            gameOverSub.textContent = subtitle;

            // Show ELO adjustments if available
            if (state.latest_flip_result && state.latest_flip_result.elo_changes) {
                const elos = state.latest_flip_result.elo_changes;
                eloDeltaContainer.classList.remove('hidden');
                eloDeltaWhite.textContent = elos.white;
                eloDeltaBlack.textContent = elos.black;
                if (elos.white_tier) eloTierWhite.textContent = elos.white_tier.name;
                if (elos.black_tier) eloTierBlack.textContent = elos.black_tier.name;
            } else {
                eloDeltaContainer.classList.add('hidden');
            }
        } else if (state.is_stalemate) {
            gameOverIcon.innerHTML = '<span style="font-family: monospace; font-size: 24px; font-weight: 700; color: var(--text-muted);">½ - ½</span>';
            gameOverTitle.textContent = 'Draw';
            gameOverSub.textContent = 'Game concluded in a draw';
            gameOverReason.textContent = state.win_reason || 'Equilibrium reached by mutual agreement or stalemate';
            eloDeltaContainer.classList.add('hidden');
        }
        
        // Rematch button setup
        if (gameId !== 'local' && myColor && myColor !== 'spectator') {
            btnRematchOffer.classList.remove('hidden');
            if (state.rematch_offer && state.rematch_offer !== myColor) {
                btnRematchOffer.innerHTML = '<span>Accept Rematch</span>';
                btnRematchOffer.disabled = false;
            } else if (state.rematch_offer === myColor) {
                btnRematchOffer.innerHTML = '<span>Rematch Offered...</span>';
                btnRematchOffer.disabled = true;
            } else {
                btnRematchOffer.innerHTML = '<span>Request Rematch</span>';
                btnRematchOffer.disabled = false;
            }
        } else {
            btnRematchOffer.classList.add('hidden');
        }

        // Hide reset button for spectators
        if (myColor === 'spectator') {
            gameOverReset.classList.add('hidden');
        } else {
            gameOverReset.classList.remove('hidden');
        }

        overlayEl.classList.remove('hidden');
    }

    // ── Competitive Match Actions ──────────────────────────────
    let resignArmed = false;
    async function sendResign() {
        if (!resignArmed) {
            resignArmed = true;
            btnActionResign.innerHTML = '<span>Confirm Resign?</span>';
            btnActionResign.style.borderColor = '#ef4444';
            btnActionResign.style.color = '#ef4444';
            setTimeout(() => {
                resignArmed = false;
                btnActionResign.innerHTML = `
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/>
                        <line x1="4" y1="22" x2="4" y2="15"/>
                    </svg>
                    <span>Resign</span>
                `;
                btnActionResign.style.borderColor = '';
                btnActionResign.style.color = '';
            }, 3500);
            return;
        }

        resignArmed = false;
        try {
            const res = await fetch('/api/online/resign', {
                method: 'POST',
                headers: getHeaders()
            });
            if (res.ok) {
                state = await res.json();
                render();
            } else {
                const err = await res.json();
                alert(err.error || "Cannot resign right now.");
            }
        } catch (e) {
            console.error("Resign error:", e);
        }
    }

    async function sendDrawAction(action) {
        try {
            const res = await fetch('/api/online/draw', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ action })
            });
            if (res.ok) {
                const data = await res.json();
                if (action === 'offer') {
                    alert("Draw offer transmitted to opponent.");
                } else {
                    state = data;
                    render();
                }
            } else {
                const err = await res.json();
                alert(err.error || "Draw action failed.");
            }
        } catch (e) {
            console.error("Draw action error:", e);
        }
    }

    async function sendRematchAction(action) {
        try {
            const res = await fetch('/api/online/rematch', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ action })
            });
            if (res.ok) {
                const data = await res.json();
                if (action === 'offer') {
                    btnRematchOffer.innerHTML = '<span>Rematch Offered...</span>';
                    btnRematchOffer.disabled = true;
                } else {
                    state = data;
                    overlayEl.classList.add('hidden');
                    render();
                }
            } else {
                const err = await res.json();
                alert(err.error || "Rematch request failed.");
            }
        } catch (e) {
            console.error("Rematch error:", e);
        }
    }

    // ── Tactical Chat ──────────────────────────────────────────
    let lastChatCount = 0;
    async function pollChat() {
        if (gameId === 'local') return;
        try {
            const res = await fetch('/api/online/chat', { headers: getHeaders() });
            if (!res.ok) return;
            const data = await res.json();
            const msgs = data.chat || [];
            if (msgs.length !== lastChatCount) {
                lastChatCount = msgs.length;
                renderChat(msgs);
            }
        } catch (e) {
            console.error("Chat poll error:", e);
        }
    }

    function renderChat(msgs) {
        chatMessages.innerHTML = '';
        if (msgs.length === 0) {
            chatMessages.innerHTML = '<div class="chat-notice">Transmission online. Standard sportsmanship rules apply.</div>';
            return;
        }
        msgs.forEach(m => {
            const row = document.createElement('div');
            row.className = 'chat-msg-row';
            row.innerHTML = `
                <div class="chat-msg-meta">
                    <span class="chat-sender-name ${m.sender}">${escapeHtml(m.username)}</span>
                </div>
                <div class="chat-msg-text">${escapeHtml(m.text)}</div>
            `;
            chatMessages.appendChild(row);
        });
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    async function sendChatMessage(text) {
        text = text.trim();
        if (!text || gameId === 'local') return;
        try {
            const res = await fetch('/api/online/chat', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ text })
            });
            if (res.ok) {
                pollChat();
            }
        } catch (e) {
            console.error("Chat send error:", e);
        }
    }

    function escapeHtml(str) {
        if (!str) return '';
        return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // ── Leaderboard & Profile ──────────────────────────────────
    async function fetchLeaderboard() {
        try {
            leaderboardTbody.innerHTML = '<tr><td colspan="6" class="leaderboard-loading">Retrieving rankings...</td></tr>';
            const res = await fetch('/api/leaderboard');
            if (!res.ok) return;
            const data = await res.json();
            const list = data.leaderboard || [];
            if (list.length === 0) {
                leaderboardTbody.innerHTML = '<tr><td colspan="6" class="leaderboard-loading">No players ranked yet</td></tr>';
                return;
            }
            leaderboardTbody.innerHTML = '';
            list.forEach(p => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td class="rank-num">${p.rank}</td>
                    <td class="player-user">${escapeHtml(p.username)}</td>
                    <td><span class="player-tier-badge ${p.tier ? p.tier.class : ''}">${p.tier ? p.tier.icon + ' ' + p.tier.name : 'Ranked'}</span></td>
                    <td class="player-elo-val">${p.elo}</td>
                    <td>${p.win_rate}%</td>
                    <td>${p.wins}W - ${p.losses}L - ${p.draws}D</td>
                `;
                leaderboardTbody.appendChild(tr);
            });
        } catch (e) {
            console.error("Leaderboard fetch error:", e);
        }
    }

    async function fetchProfile() {
        try {
            const res = await fetch('/api/profile', { headers: getHeaders() });
            if (!res.ok) return;
            const data = await res.json();
            const p = data.profile;
            if (!p) return;

            const tier = p.tier || getTierObject(p.elo);
            dossierTierIcon.textContent = tier.icon || '◈';
            dossierTierName.textContent = tier.name;
            dossierDivision.textContent = tier.division || 'Competitor';
            dossierRankPos.textContent = `#${p.rank_position || 1}`;
            progressCurrElo.textContent = `${p.elo} ELO`;

            if (tier.max) {
                const range = tier.max - tier.min;
                const progress = Math.min(100, Math.max(0, Math.round(((p.elo - tier.min) / range) * 100)));
                dossierProgressFill.style.width = `${progress}%`;
                progressNextTier.textContent = `Next tier at ${tier.max + 1} ELO`;
            } else {
                dossierProgressFill.style.width = '100%';
                progressNextTier.textContent = 'Top Division Achieved';
            }

            dossierWinRate.textContent = `${p.win_rate || 0.0}%`;
            dossierPeakElo.textContent = p.peak_elo || p.elo;
            dossierTotalGames.textContent = p.games_played || 0;
            dossierWld.textContent = `${p.wins || 0} - ${p.losses || 0} - ${p.draws || 0}`;

            userTierBadge.textContent = `${tier.icon} ${tier.name}`;
            userTierBadge.className = `user-tier-pill ${tier.class}`;
        } catch (e) {
            console.error("Profile fetch error:", e);
        }
    }

    // ── Matchmaking Logic ──────────────────────────────────────
    async function startMatchmaking() {
        try {
            const res = await fetch('/api/matchmake/join', {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ time_control: selectedTimeControl })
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
                body: JSON.stringify({ color: selectedCreateColor, time_control: selectedTimeControl })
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
        if (clockInterval) {
            clearInterval(clockInterval);
            clockInterval = null;
        }
        localStorage.removeItem('quantum_chess_game_id');
        localStorage.removeItem('quantum_chess_my_color');
        
        gameId = 'local';
        myColor = null;
        
        lobbyOverlay.classList.remove('hidden');
        if (sessionToken) {
            menuPanel.classList.remove('hidden');
            authPanel.classList.add('hidden');
            fetchProfile();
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

    // In-Game Competitive Action Bar Listeners
    btnActionResign.addEventListener('click', sendResign);
    btnActionDraw.addEventListener('click', () => sendDrawAction('offer'));
    btnActionChat.addEventListener('click', () => {
        chatPanel.scrollIntoView({ behavior: 'smooth' });
        chatInput.focus();
    });

    // Rematch Offer / Accept Button
    btnRematchOffer.addEventListener('click', () => {
        if (state && state.rematch_offer && state.rematch_offer !== myColor) {
            sendRematchAction('accept');
        } else {
            sendRematchAction('offer');
        }
    });

    // Tactical Chat Form & Quick Remarks
    chatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = chatInput.value;
        if (!text) return;
        sendChatMessage(text);
        chatInput.value = '';
    });

    quickRemarks.forEach(btn => {
        btn.addEventListener('click', () => {
            const msg = btn.dataset.msg;
            if (msg) sendChatMessage(msg);
        });
    });

    // Time Control Selector Pills
    tcPills.forEach(pill => {
        pill.addEventListener('click', () => {
            tcPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            selectedTimeControl = pill.dataset.tc || 'rapid';
        });
    });

    // Competitive Lobby Top Navigation Tabs
    function switchLobbyTab(viewName) {
        tabNavPlay.classList.toggle('active', viewName === 'play');
        tabNavLeaderboard.classList.toggle('active', viewName === 'leaderboard');
        tabNavProfile.classList.toggle('active', viewName === 'profile');

        viewLobbyPlay.classList.toggle('hidden', viewName !== 'play');
        viewLobbyLeaderboard.classList.toggle('hidden', viewName !== 'leaderboard');
        viewLobbyProfile.classList.toggle('hidden', viewName !== 'profile');

        if (viewName === 'leaderboard') fetchLeaderboard();
        if (viewName === 'profile') fetchProfile();
    }

    tabNavPlay.addEventListener('click', () => switchLobbyTab('play'));
    tabNavLeaderboard.addEventListener('click', () => switchLobbyTab('leaderboard'));
    tabNavProfile.addEventListener('click', () => switchLobbyTab('profile'));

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
