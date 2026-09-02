import { Board } from "./engine.js";
import { getPieceSvg } from "./pieces.js";

const board = new Board();

let state = board.getBoardState();
let selected = null;
let splitMode = false;

const boardEl = document.getElementById("chessboard");
const turnLabel = document.getElementById("turn-label");
const statusDot = document.getElementById("status-dot");
const statusMsg = document.getElementById("status-message");
const capturedWhite = document.getElementById("captured-white");
const capturedBlack = document.getElementById("captured-black");
const historyEl = document.getElementById("move-history");
const overlayEl = document.getElementById("game-over-overlay");
const gameOverTitle = document.getElementById("game-over-title");
const gameOverSub = document.getElementById("game-over-subtitle");
const gameOverIcon = document.getElementById("game-over-icon");
const resetBtn = document.getElementById("reset-btn");
const gameOverReset = document.getElementById("game-over-reset");
const quantumPanel = document.getElementById("quantum-panel");
const splitBtn = document.getElementById("split-btn");
const quantumHint = document.getElementById("quantum-hint");
const coinOverlay = document.getElementById("coin-flip-overlay");
const coinEl = document.getElementById("coin");
const coinDesc = document.getElementById("coin-flip-desc");
const coinResultText = document.getElementById("coin-result-text");
const coinFlipBtn = document.getElementById("coin-flip-btn");

const clockTop = document.getElementById("clock-top");
const clockTopDigits = document.getElementById("clock-top-digits");
const clockBottom = document.getElementById("clock-bottom");
const clockBottomDigits = document.getElementById("clock-bottom-digits");

let whiteTime = 600;
let blackTime = 600;
let clockRunning = false;
let clockInterval = null;

function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function tickLocalClock() {
    if (!clockRunning) return;
    if (state.winner || state.is_stalemate || state.is_checkmate) return;

    if (state.turn === "white") {
        whiteTime = Math.max(0, whiteTime - 1);
        if (whiteTime === 0) {
            clockRunning = false;
            state.winner = "black";
            showGameOver();
        }
    } else {
        blackTime = Math.max(0, blackTime - 1);
        if (blackTime === 0) {
            clockRunning = false;
            state.winner = "white";
            showGameOver();
        }
    }

    renderClocks();
}

function renderClocks() {
    if (clockTopDigits) clockTopDigits.textContent = formatTime(blackTime);
    if (clockBottomDigits) clockBottomDigits.textContent = formatTime(whiteTime);

    if (clockTop) {
        clockTop.classList.toggle("active", clockRunning && state.turn === "black");
        clockTop.classList.toggle("low-time", blackTime <= 30 && blackTime > 10);
        clockTop.classList.toggle("critical-time", blackTime <= 10);
    }
    if (clockBottom) {
        clockBottom.classList.toggle("active", clockRunning && state.turn === "white");
        clockBottom.classList.toggle("low-time", whiteTime <= 30 && whiteTime > 10);
        clockBottom.classList.toggle("critical-time", whiteTime <= 10);
    }
}

function setBoardSize() {
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    let size;

    if (viewportWidth <= 600) {
        size = Math.min(viewportWidth - 48, viewportHeight - 200);
    } else {
        size = Math.min(560, viewportHeight - 200, viewportWidth - 560);
    }

    size = Math.max(320, Math.floor(size / 8) * 8);
    document.documentElement.style.setProperty("--board-size", `${size}px`);
}

function refreshState() {
    state = board.getBoardState();
}

function render() {
    refreshState();
    renderBoard();
    renderStatus();
    renderHistory();
    renderCaptured();
    renderQuantumPanel();
    renderClocks();

    if (state.winner || state.is_checkmate || state.is_stalemate) {
        showGameOver();
    }
}

function renderBoard() {
    boardEl.innerHTML = "";

    for (let row = 0; row < 8; row += 1) {
        for (let col = 0; col < 8; col += 1) {
            const cell = state.board[row][col];
            const square = cell.square;
            const isLight = (row + col) % 2 === 0;
            const squareEl = document.createElement("button");
            squareEl.type = "button";
            squareEl.className = `square ${isLight ? "light" : "dark"}`;
            squareEl.dataset.square = square;
            squareEl.setAttribute("aria-label", square);

            if (selected === square) {
                squareEl.classList.add("selected");
            }

            if (state.in_check && cell.piece && cell.piece.toUpperCase() === "K" && cell.color === state.turn) {
                squareEl.classList.add("in-check");
            }

            if (cell.piece) {
                const pieceEl = document.createElement("span");
                pieceEl.className = `piece ${cell.color === "white" ? "white-piece" : "black-piece"}${cell.is_quantum ? " quantum" : ""}`;
                pieceEl.innerHTML = getPieceSvg(cell.piece, cell.color) || cell.symbol;
                squareEl.appendChild(pieceEl);

                if (cell.is_quantum) {
                    const badge = document.createElement("span");
                    badge.className = "quantum-badge";
                    badge.textContent = "½";
                    squareEl.appendChild(badge);
                }
            }

            if (!splitMode && selected && state.legal_moves[selected]) {
                const legalMove = state.legal_moves[selected].find((move) => move.target === square);
                if (legalMove) {
                    const dot = document.createElement("span");
                    dot.className = `legal-dot${cell.piece ? " capture" : ""}`;
                    squareEl.appendChild(dot);
                }
            }

            if (splitMode && selected && state.split_moves[selected] && state.split_moves[selected].includes(square)) {
                const dot = document.createElement("span");
                dot.className = "split-dot";
                squareEl.appendChild(dot);
            }

            squareEl.addEventListener("click", () => onSquareClick(square, cell));
            boardEl.appendChild(squareEl);
        }
    }

    renderQuantumLinks();
}

function renderQuantumLinks() {
    const existing = boardEl.querySelector(".quantum-link-svg");
    if (existing) {
        existing.remove();
    }
    if (!state.quantum_pairs || state.quantum_pairs.length === 0) {
        return;
    }

    const rect = boardEl.getBoundingClientRect();
    const squareSize = rect.width / 8;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.classList.add("quantum-link-svg");
    svg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);

    for (const [squareA, squareB] of state.quantum_pairs) {
        const posA = squareToPixel(squareA, squareSize);
        const posB = squareToPixel(squareB, squareSize);
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.classList.add("quantum-link-line");
        line.setAttribute("x1", String(posA.x));
        line.setAttribute("y1", String(posA.y));
        line.setAttribute("x2", String(posB.x));
        line.setAttribute("y2", String(posB.y));
        svg.appendChild(line);
    }

    boardEl.appendChild(svg);
}

function squareToPixel(square, squareSize) {
    const col = square.charCodeAt(0) - "a".charCodeAt(0);
    const row = 8 - Number.parseInt(square[1], 10);
    return {
        x: (col * squareSize) + (squareSize / 2),
        y: (row * squareSize) + (squareSize / 2),
    };
}

function renderStatus() {
    const turnName = `${state.turn.charAt(0).toUpperCase()}${state.turn.slice(1)}`;
    turnLabel.textContent = `${turnName} to move`;
    statusDot.className = `status-dot${state.turn === "black" ? " black" : ""}`;

    if (state.winner) {
        const winnerName = `${state.winner.charAt(0).toUpperCase()}${state.winner.slice(1)}`;
        statusMsg.textContent = `${state.is_checkmate ? "Checkmate" : "King captured"} - ${winnerName} wins`;
        statusMsg.className = "status-message check";
    } else if (state.is_stalemate) {
        statusMsg.textContent = "Stalemate - draw";
        statusMsg.className = "status-message";
    } else if (state.in_check) {
        statusMsg.textContent = `${turnName} is in check.`;
        statusMsg.className = "status-message check";
    } else if (splitMode) {
        statusMsg.textContent = "Choose a destination for the split half.";
        statusMsg.className = "status-message";
    } else {
        statusMsg.textContent = "";
        statusMsg.className = "status-message";
    }
}

function renderHistory() {
    if (state.history.length === 0) {
        historyEl.innerHTML = '<div class="history-empty">No moves yet.</div>';
        return;
    }

    const totalMoves = state.history.length;
    let html = "";
    for (let index = 0; index < totalMoves; index += 2) {
        const whiteMove = state.history[index];
        const blackMove = state.history[index + 1] || null;
        const whiteClass = index === totalMoves - 1 ? "history-move latest" : "history-move";
        const blackClass = index + 1 === totalMoves - 1 ? "history-move latest" : "history-move";
        html += `<div class="history-row"><span class="history-num">${whiteMove.move_number}.</span><span class="${whiteClass}">${whiteMove.text}</span><span class="${blackClass}">${blackMove ? blackMove.text : ""}</span></div>`;
    }
    historyEl.innerHTML = html;
    historyEl.scrollTop = historyEl.scrollHeight;
}

function renderCaptured() {
    const whiteCaptured = [];
    const blackCaptured = [];
    const typeMap = { '♟': 'P', '♞': 'N', '♝': 'B', '♜': 'R', '♛': 'Q', '♚': 'K' };

    for (const move of state.history) {
        const match = move.text.match(/[×x](.)/u);
        if (!match) {
            continue;
        }
        const sym = match[1];
        const pieceType = typeMap[sym] || 'P';
        if (move.color === "white") {
            whiteCaptured.push({ type: pieceType, color: "black" });
        } else {
            blackCaptured.push({ type: pieceType, color: "white" });
        }
    }

    capturedWhite.innerHTML = "";
    if (whiteCaptured.length === 0) {
        capturedWhite.innerHTML = '<span class="history-empty">—</span>';
    } else {
        for (const item of whiteCaptured) {
            const span = document.createElement("span");
            span.className = "captured-item";
            span.innerHTML = getPieceSvg(item.type, item.color);
            capturedWhite.appendChild(span);
        }
    }

    capturedBlack.innerHTML = "";
    if (blackCaptured.length === 0) {
        capturedBlack.innerHTML = '<span class="history-empty">—</span>';
    } else {
        for (const item of blackCaptured) {
            const span = document.createElement("span");
            span.className = "captured-item";
            span.innerHTML = getPieceSvg(item.type, item.color);
            capturedBlack.appendChild(span);
        }
    }
}

function renderQuantumPanel() {
    quantumPanel.style.display = "block";

    if (state.pending_quantum_capture || state.winner || state.is_stalemate) {
        splitBtn.disabled = true;
        quantumHint.textContent = "";
        return;
    }

    if (splitMode) {
        splitBtn.disabled = true;
        quantumHint.textContent = "Click a teal dot to place the split half. Press Escape to cancel.";
        return;
    }

    if (selected && state.split_moves[selected] && state.split_moves[selected].length > 0) {
        splitBtn.disabled = false;
        quantumHint.textContent = "This piece can split into two quantum halves.";
        return;
    }

    if (selected) {
        splitBtn.disabled = true;
        const cell = getCellBySquare(selected);
        quantumHint.textContent = cell && cell.is_quantum
            ? "That piece is already quantum."
            : "That piece cannot split right now.";
        return;
    }

    splitBtn.disabled = true;
    quantumHint.textContent = "Select a piece to split.";
}

function getCellBySquare(square) {
    for (const row of state.board) {
        for (const cell of row) {
            if (cell.square === square) {
                return cell;
            }
        }
    }
    return null;
}

function onSquareClick(square, cell) {
    if (state.winner || state.is_stalemate || state.pending_quantum_capture) {
        return;
    }

    if (splitMode && selected) {
        if (state.split_moves[selected] && state.split_moves[selected].includes(square)) {
            board.splitPiece(selected, square);
            selected = null;
            splitMode = false;
            if (!clockRunning) {
                clockRunning = true;
                if (!clockInterval) clockInterval = setInterval(tickLocalClock, 1000);
            }
            render();
            return;
        }
        splitMode = false;
        selected = null;
        render();
        return;
    }

    if (selected && state.legal_moves[selected]) {
        const match = state.legal_moves[selected].find((move) => move.target === square);
        if (match) {
            board.makeMove(selected, square);
            selected = null;
            splitMode = false;
            if (!clockRunning) {
                clockRunning = true;
                if (!clockInterval) clockInterval = setInterval(tickLocalClock, 1000);
            }
            render();
            if (board.pendingCapture) {
                showCoinFlip();
            }
            return;
        }
    }

    if (cell.piece && cell.color === state.turn) {
        selected = square;
        splitMode = false;
        render();
        return;
    }

    selected = null;
    splitMode = false;
    render();
}

function resetGame() {
    board.reset();
    selected = null;
    splitMode = false;
    whiteTime = 600;
    blackTime = 600;
    clockRunning = false;
    if (clockInterval) {
        clearInterval(clockInterval);
        clockInterval = null;
    }
    overlayEl.classList.add("hidden");
    coinOverlay.classList.add("hidden");
    render();
}

function showCoinFlip() {
    const pending = board.getBoardState().pending_quantum_capture;
    if (!pending) {
        return;
    }

    coinOverlay.classList.remove("hidden");
    coinEl.className = "coin measurement-reticle";
    coinResultText.textContent = "";
    coinFlipBtn.disabled = false;
    coinFlipBtn.textContent = "Measure State";

    if (pending.attacker_quantum && pending.defender_quantum) {
        coinDesc.textContent = `Entangled superposition: Quantum ${pending.attacker_piece} engages quantum ${pending.defender_piece}. Resolving joint probability...`;
    } else if (pending.attacker_quantum) {
        coinDesc.textContent = `Measurement required: Quantum ${pending.attacker_piece} targets ${pending.defender_piece}.`;
    } else {
        coinDesc.textContent = `Measurement required: ${pending.attacker_piece} targets quantum ${pending.defender_piece} in superposition.`;
    }
}

function playCoinResult(result, index = 0) {
    const flip = result.flips[index];
    const heads = flip.coin === "heads";
    coinEl.className = `coin measurement-reticle ${heads ? "result-heads" : "result-tails"}`;
    const actor = flip.actor === "attacker" ? "Attacker" : "Defender";
    coinResultText.textContent = heads
        ? `|1⟩ COLLAPSED — ${actor} state measured TRUE (Piece Confirmed)`
        : `|0⟩ COLLAPSED — ${actor} state measured FALSE (Wavefunction Decayed)`;

    if (index < result.flips.length - 1) {
        window.setTimeout(() => {
            coinEl.className = "coin measurement-reticle";
            coinResultText.textContent += " Resolving defender state...";
            window.setTimeout(() => {
                coinEl.className = "coin measurement-reticle flipping";
                window.setTimeout(() => playCoinResult(result, index + 1), 1200);
            }, 600);
        }, 1600);
        return;
    }

    if (result.capture_succeeded) {
        coinResultText.textContent += " — Capture confirmed.";
    } else if (result.recombined_at) {
        coinResultText.textContent += ` — Recombines with partner at ${result.recombined_at}.`;
    } else {
        coinResultText.textContent += " — Capture aborted.";
    }

    window.setTimeout(() => {
        coinOverlay.classList.add("hidden");
        render();
    }, 2200);
}

function showGameOver() {
    if (state.winner) {
        const winnerName = `${state.winner.charAt(0).toUpperCase()}${state.winner.slice(1)}`;
        gameOverIcon.innerHTML = getPieceSvg("K", state.winner);
        gameOverTitle.textContent = state.is_checkmate ? "Checkmate" : "King Captured";
        gameOverSub.textContent = `${winnerName} wins the match.`;
    } else if (state.is_stalemate) {
        gameOverIcon.innerHTML = '<span style=\"font-family: monospace; font-size: 24px; font-weight: 700; color: var(--text-muted);\">½ - ½</span>';
        gameOverTitle.textContent = "Stalemate";
        gameOverSub.textContent = "Match concluded in a draw.";
    }
    overlayEl.classList.remove("hidden");
}

splitBtn.addEventListener("click", () => {
    if (!selected || !state.split_moves[selected]) {
        return;
    }
    splitMode = true;
    render();
});

coinFlipBtn.addEventListener("click", () => {
    coinFlipBtn.disabled = true;
    coinFlipBtn.textContent = "Flipping...";
    coinEl.className = "coin flipping";
    window.setTimeout(() => {
        const result = board.resolveQuantumCapture();
        if (!result || result.flips.length === 0) {
            coinOverlay.classList.add("hidden");
            render();
            return;
        }
        playCoinResult(result);
    }, 1500);
});

resetBtn.addEventListener("click", resetGame);
gameOverReset.addEventListener("click", resetGame);

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        selected = null;
        splitMode = false;
        render();
    }
});

setBoardSize();
window.addEventListener("resize", setBoardSize);
render();