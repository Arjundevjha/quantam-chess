"""
Quantum Chess — Flask Backend
Serves the web frontend and exposes the chess engine via JSON API with multiplayer, SBMM, and Supabase auth.
"""

import os
import time
import random
import string
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from supabase import create_client, Client
from chess_engine import Board

load_dotenv()

app = Flask(__name__, static_folder='static')

# Initialize Supabase client config
SUPABASE_URL = os.environ.get("SUPABASE_URL", "")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY", "")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")

# Verify if Supabase is properly configured
is_supabase_configured = (
    SUPABASE_URL and not SUPABASE_URL.startswith("https://your-project-id") and
    SUPABASE_ANON_KEY and not SUPABASE_ANON_KEY.startswith("your-anon-key")
)

supabase: Client = None
supabase_admin: Client = None

if is_supabase_configured:
    try:
        supabase = create_client(SUPABASE_URL, SUPABASE_ANON_KEY)
        if SUPABASE_SERVICE_ROLE_KEY and not SUPABASE_SERVICE_ROLE_KEY.startswith("your-service-role"):
            supabase_admin = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
        else:
            supabase_admin = supabase
        print("[Supabase] Successfully initialized.")
    except Exception as e:
        print(f"[Supabase] Error initializing client: {e}")
        is_supabase_configured = False

# Fallback structures for local/mock development
in_memory_profiles = {}
games = {}
matchmaking_queue = []
active_matches = {}

# Seed initial leaderboard profiles for competitive atmosphere
SEED_PROFILES = {
    "seed-singularity-1": {
        "id": "seed-singularity-1",
        "email": "grandmaster@quantum.net",
        "elo": 1940,
        "peak_elo": 1985,
        "wins": 142,
        "losses": 28,
        "draws": 15,
        "games_played": 185
    },
    "seed-singularity-2": {
        "id": "seed-singularity-2",
        "email": "schrodinger@phys.org",
        "elo": 1825,
        "peak_elo": 1860,
        "wins": 115,
        "losses": 34,
        "draws": 12,
        "games_played": 161
    },
    "seed-master-1": {
        "id": "seed-master-1",
        "email": "dirac@cambridge.ac.uk",
        "elo": 1720,
        "peak_elo": 1750,
        "wins": 94,
        "losses": 38,
        "draws": 10,
        "games_played": 142
    },
    "seed-master-2": {
        "id": "seed-master-2",
        "email": "bohr@copenhagen.edu",
        "elo": 1665,
        "peak_elo": 1690,
        "wins": 82,
        "losses": 41,
        "draws": 14,
        "games_played": 137
    },
    "seed-expert-1": {
        "id": "seed-expert-1",
        "email": "heisenberg@uncertainty.io",
        "elo": 1540,
        "peak_elo": 1575,
        "wins": 65,
        "losses": 39,
        "draws": 8,
        "games_played": 112
    },
    "seed-expert-2": {
        "id": "seed-expert-2",
        "email": "feynman@caltech.edu",
        "elo": 1480,
        "peak_elo": 1510,
        "wins": 58,
        "losses": 44,
        "draws": 9,
        "games_played": 111
    },
    "seed-established-1": {
        "id": "seed-established-1",
        "email": "planck@quanta.de",
        "elo": 1340,
        "peak_elo": 1380,
        "wins": 42,
        "losses": 36,
        "draws": 6,
        "games_played": 84
    },
}

for sid, sprof in SEED_PROFILES.items():
    in_memory_profiles[sid] = dict(sprof)

# Default local game board
local_game = Board()

WEB_PIECES = {
    'K': '♚', 'Q': '♛', 'R': '♜', 'B': '♝', 'N': '♞', 'P': '♟',
    'k': '♚', 'q': '♛', 'r': '♜', 'b': '♝', 'n': '♞', 'p': '♟',
}

# Competitive Time Controls
TIME_CONTROLS = {
    'rapid': {'name': 'Rapid 10+0', 'initial': 600.0, 'increment': 0.0},
    'blitz_5_0': {'name': 'Blitz 5+0', 'initial': 300.0, 'increment': 0.0},
    'blitz_3_2': {'name': 'Blitz 3+2', 'initial': 180.0, 'increment': 2.0},
    'bullet_1_1': {'name': 'Bullet 1+1', 'initial': 60.0, 'increment': 1.0},
    'untimed': {'name': 'Untimed', 'initial': 0.0, 'increment': 0.0},
}


def get_rank_tier(elo):
    """Return competitive division, tier name, styling class and badge icon."""
    if elo >= 1800:
        return {"name": "Singularity", "division": "Grandmaster", "class": "tier-singularity", "min": 1800, "max": None, "icon": "◈"}
    elif elo >= 1600:
        return {"name": "Quantum Master", "division": "Master", "class": "tier-master", "min": 1600, "max": 1799, "icon": "◆"}
    elif elo >= 1400:
        return {"name": "Interference", "division": "Expert", "class": "tier-expert", "min": 1400, "max": 1599, "icon": "◇"}
    elif elo >= 1200:
        return {"name": "Entangled", "division": "Established", "class": "tier-established", "min": 1200, "max": 1399, "icon": "○"}
    elif elo >= 1000:
        return {"name": "Superposition", "division": "Developing", "class": "tier-developing", "min": 1000, "max": 1199, "icon": "◐"}
    else:
        return {"name": "Classical State", "division": "Novice", "class": "tier-novice", "min": 0, "max": 999, "icon": "●"}


def get_dynamic_k_factor(games_played, elo):
    """Dynamic K-factor: higher for placement games, stable for veterans/masters."""
    if games_played < 10:
        return 40
    elif elo >= 1600:
        return 16
    else:
        return 24


def square_to_algebraic(row, col):
    return chr(ord('a') + col) + str(8 - row)


def algebraic_to_square(s):
    col = ord(s[0]) - ord('a')
    row = 8 - int(s[1])
    return (row, col)


def get_user_profile(user_id, email):
    """Fetch complete player dossier including stats, tier, and win rate."""
    if not is_supabase_configured:
        p = in_memory_profiles.setdefault(user_id, {
            "id": user_id,
            "email": email,
            "elo": 1200,
            "peak_elo": 1200,
            "wins": 0,
            "losses": 0,
            "draws": 0,
            "games_played": 0
        })
        p.setdefault("peak_elo", p.get("elo", 1200))
        p.setdefault("wins", 0)
        p.setdefault("losses", 0)
        p.setdefault("draws", 0)
        p.setdefault("games_played", 0)
        p["tier"] = get_rank_tier(p["elo"])
        p["win_rate"] = round(p["wins"] / p["games_played"] * 100, 1) if p["games_played"] > 0 else 0.0
        return p

    try:
        res = supabase.table("profiles").select("*").eq("id", user_id).execute()
        if res.data and len(res.data) > 0:
            row = res.data[0]
            row.setdefault("peak_elo", row.get("elo", 1200))
            row.setdefault("wins", 0)
            row.setdefault("losses", 0)
            row.setdefault("draws", 0)
            row.setdefault("games_played", 0)
            row["tier"] = get_rank_tier(row["elo"])
            row["win_rate"] = round(row["wins"] / row["games_played"] * 100, 1) if row["games_played"] > 0 else 0.0
            return row
        else:
            supabase_admin.table("profiles").upsert({
                "id": user_id, "email": email, "elo": 1200, "peak_elo": 1200,
                "wins": 0, "losses": 0, "draws": 0, "games_played": 0
            }).execute()
            return {
                "id": user_id, "email": email, "elo": 1200, "peak_elo": 1200,
                "wins": 0, "losses": 0, "draws": 0, "games_played": 0,
                "tier": get_rank_tier(1200), "win_rate": 0.0
            }
    except Exception as e:
        print(f"[DB Error fetching profile] {e}")
        return {
            "id": user_id, "email": email, "elo": 1200, "peak_elo": 1200,
            "wins": 0, "losses": 0, "draws": 0, "games_played": 0,
            "tier": get_rank_tier(1200), "win_rate": 0.0
        }


def get_user_elo(user_id, email):
    """Fetch user ELO rating from profiles table or fallback."""
    prof = get_user_profile(user_id, email)
    return prof.get("elo", 1200)


def update_user_elo(user_id, new_elo):
    """Update user ELO in database or in-memory profiles."""
    if not is_supabase_configured:
        if user_id in in_memory_profiles:
            p = in_memory_profiles[user_id]
            p["elo"] = new_elo
            p["peak_elo"] = max(p.get("peak_elo", new_elo), new_elo)
        return True
    try:
        supabase_admin.table("profiles").update({
            "elo": new_elo
        }).eq("id", user_id).execute()
        return True
    except Exception as e:
        print(f"[DB Error updating ELO] {e}")
        return False


def record_match_result(white_uid, black_uid, result, new_white_elo, new_black_elo):
    """Update matches, wins, losses, draws, and peak ELO for both competitors."""
    w_prof = in_memory_profiles.get(white_uid)
    b_prof = in_memory_profiles.get(black_uid)

    if w_prof:
        w_prof["elo"] = new_white_elo
        w_prof["peak_elo"] = max(w_prof.get("peak_elo", new_white_elo), new_white_elo)
        w_prof["games_played"] = w_prof.get("games_played", 0) + 1
        if result == 'white':
            w_prof["wins"] = w_prof.get("wins", 0) + 1
        elif result == 'black':
            w_prof["losses"] = w_prof.get("losses", 0) + 1
        else:
            w_prof["draws"] = w_prof.get("draws", 0) + 1

    if b_prof:
        b_prof["elo"] = new_black_elo
        b_prof["peak_elo"] = max(b_prof.get("peak_elo", new_black_elo), new_black_elo)
        b_prof["games_played"] = b_prof.get("games_played", 0) + 1
        if result == 'black':
            b_prof["wins"] = b_prof.get("wins", 0) + 1
        elif result == 'white':
            b_prof["losses"] = b_prof.get("losses", 0) + 1
        else:
            b_prof["draws"] = b_prof.get("draws", 0) + 1

    if is_supabase_configured:
        try:
            if w_prof:
                supabase_admin.table("profiles").update({
                    "elo": new_white_elo,
                    "peak_elo": w_prof["peak_elo"],
                    "wins": w_prof["wins"],
                    "losses": w_prof["losses"],
                    "draws": w_prof["draws"],
                    "games_played": w_prof["games_played"]
                }).eq("id", white_uid).execute()
            if b_prof:
                supabase_admin.table("profiles").update({
                    "elo": new_black_elo,
                    "peak_elo": b_prof["peak_elo"],
                    "wins": b_prof["wins"],
                    "losses": b_prof["losses"],
                    "draws": b_prof["draws"],
                    "games_played": b_prof["games_played"]
                }).eq("id", black_uid).execute()
        except Exception as e:
            print(f"[DB Error updating match result] {e}")


def get_authenticated_user():
    """Verify bearer token from Authorization header and return user metadata."""
    auth_header = request.headers.get("Authorization")
    if not auth_header or not auth_header.startswith("Bearer "):
        return None
    token = auth_header.split(" ")[1]

    if not is_supabase_configured:
        # Mock auth for debugging and local clients
        if token == "white-token":
            uid = "mock-white-id"
            email = "white_player@local.com"
        elif token == "black-token":
            uid = "mock-black-id"
            email = "black_player@local.com"
        else:
            uid = f"mock-user-{token[:8]}"
            email = f"player_{token[:6]}@local.com"
        prof = get_user_profile(uid, email)
        return {"id": uid, "email": email, "elo": prof["elo"], "profile": prof}

    try:
        user_resp = supabase.auth.get_user(token)
        user = user_resp.user
        prof = get_user_profile(user.id, user.email)
        return {"id": user.id, "email": user.email, "elo": prof["elo"], "profile": prof}
    except Exception as e:
        print(f"[Auth Error] Verification failed: {e}")
        return None


def calculate_elo_rating(rating_a, rating_b, score_a, k=32):
    expected_a = 1.0 / (1.0 + 10 ** ((rating_b - rating_a) / 400.0))
    return round(rating_a + k * (score_a - expected_a))


def cleanup_old_rooms():
    now = time.time()
    expired = [gid for gid, r in games.items() if now - r['created_at'] > 86400]
    for gid in expired:
        del games[gid]


def check_player_authorization(room, user):
    """Ensure user is authorized to perform moves/actions for the active color."""
    if room['game_id'] == 'local':
        return True, None
    if not user:
        return False, ({'error': 'Unauthorized. Please login first.'}, 401)

    board = room['board']
    turn = board.turn
    expected_uid = room['players'].get(turn)
    if not expected_uid:
        return False, ({'error': 'Waiting for opponent to join.'}, 403)
    if expected_uid != user['id']:
        return False, ({'error': f"Not your turn! It's {turn}'s turn."}, 403)

    return True, None


def check_reset_authorization(room, user):
    if room['game_id'] == 'local':
        return True, None
    if not user:
        return False, ({'error': 'Unauthorized. Please login first.'}, 401)
    if user['id'] not in room['players'].values():
        return False, ({'error': 'Only registered players can reset the game.'}, 403)
    return True, None


def update_clocks(room, move_made=False):
    """Tick active chess clock and handle timeout flag-fall win condition."""
    clocks = room.get('clocks')
    if not clocks or clocks.get('control') == 'untimed' or clocks.get('timed_out'):
        return

    board = room['board']
    if board.winner or board.is_stalemate():
        return

    now = time.time()
    if not clocks.get('active'):
        if move_made:
            clocks['active'] = True
            clocks['last_tick'] = now
        return

    elapsed = max(0.0, now - clocks.get('last_tick', now))
    turn = board.turn  # The player whose turn it currently is (or was before move)

    if elapsed > 0 and turn in ('white', 'black'):
        clocks[turn] = max(0.0, clocks[turn] - elapsed)
        if clocks[turn] <= 0:
            clocks['timed_out'] = turn
            board.winner = 'black' if turn == 'white' else 'white'
            room['win_reason'] = f'Flag-fall: {turn.capitalize()} ran out of time.'
            process_elo_if_completed(room)
            return

    clocks['last_tick'] = now
    if move_made:
        # Give increment to the player who just moved
        moved_player = 'black' if turn == 'white' else 'white'
        clocks[moved_player] += clocks.get('increment', 0.0)


def process_elo_if_completed(room):
    board = room['board']
    if room['game_id'] == 'local':
        return

    if (board.winner or board.is_stalemate()) and not room['elo_processed']:
        white_uid = room['players']['white']
        black_uid = room['players']['black']

        if not white_uid or not black_uid:
            return

        w_prof = get_user_profile(white_uid, room['players_meta']['white']['email'])
        b_prof = get_user_profile(black_uid, room['players_meta']['black']['email'])
        white_elo = w_prof['elo']
        black_elo = b_prof['elo']

        if board.winner == 'white':
            score_w, score_b = 1.0, 0.0
            res = 'white'
        elif board.winner == 'black':
            score_w, score_b = 0.0, 1.0
            res = 'black'
        else:
            score_w, score_b = 0.5, 0.5
            res = 'draw'

        k_w = get_dynamic_k_factor(w_prof.get('games_played', 0), white_elo)
        k_b = get_dynamic_k_factor(b_prof.get('games_played', 0), black_elo)

        new_white_elo = calculate_elo_rating(white_elo, black_elo, score_w, k=k_w)
        new_black_elo = calculate_elo_rating(black_elo, white_elo, score_b, k=k_b)

        record_match_result(white_uid, black_uid, res, new_white_elo, new_black_elo)

        w_diff = new_white_elo - white_elo
        b_diff = new_black_elo - black_elo

        room['players_meta']['white']['elo'] = new_white_elo
        room['players_meta']['black']['elo'] = new_black_elo

        room['latest_flip'] = room.get('latest_flip') or {}
        room['latest_flip']['elo_changes'] = {
            'white': f"{new_white_elo} ({'+' if w_diff >= 0 else ''}{w_diff})",
            'black': f"{new_black_elo} ({'+' if b_diff >= 0 else ''}{b_diff})",
            'white_diff': w_diff,
            'black_diff': b_diff,
            'white_tier': get_rank_tier(new_white_elo),
            'black_tier': get_rank_tier(new_black_elo),
        }
        room['elo_processed'] = True


def get_board_state(game_board, room=None):
    """Build a JSON-serializable board state including quantum info."""
    board_data = []
    for r in range(8):
        row = []
        for c in range(8):
            piece = game_board.board[r][c]
            pid = game_board.piece_ids[r][c]
            is_q = pid is not None and pid in game_board.quantum_halves
            partner_sq = None
            if is_q:
                ppos = game_board.get_partner_pos(r, c)
                if ppos:
                    partner_sq = square_to_algebraic(ppos[0], ppos[1])
            row.append({
                'piece': piece,
                'symbol': WEB_PIECES.get(piece, ''),
                'color': game_board._piece_color(piece),
                'square': square_to_algebraic(r, c),
                'piece_id': pid,
                'is_quantum': is_q,
                'partner_square': partner_sq,
            })
        board_data.append(row)

    # Legal moves
    legal_moves = {}
    if game_board.pending_capture is None:
        for fr, fc, tr, tc, special in game_board.generate_legal_moves():
            src = square_to_algebraic(fr, fc)
            dst = square_to_algebraic(tr, tc)
            legal_moves.setdefault(src, []).append({
                'target': dst,
                'special': special,
            })

    # Split moves for each piece of the current player
    split_moves = {}
    if game_board.pending_capture is None:
        for r in range(8):
            for c in range(8):
                piece = game_board.board[r][c]
                if piece is None:
                    continue
                if game_board._piece_color(piece) != game_board.turn:
                    continue
                pid = game_board.piece_ids[r][c]
                if pid in game_board.quantum_halves:
                    continue
                targets = game_board.generate_split_moves(r, c)
                if targets:
                    sq = square_to_algebraic(r, c)
                    split_moves[sq] = [square_to_algebraic(tr, tc)
                                       for tr, tc in targets]

    # Quantum pairs
    quantum_pairs = []
    seen = set()
    for pid, partner_id in game_board.quantum_pairs.items():
        pair_key = tuple(sorted((pid, partner_id)))
        if pair_key in seen:
            continue
        seen.add(pair_key)
        pos_a = pos_b = None
        for r in range(8):
            for c in range(8):
                if game_board.piece_ids[r][c] == pid:
                    pos_a = square_to_algebraic(r, c)
                elif game_board.piece_ids[r][c] == partner_id:
                    pos_b = square_to_algebraic(r, c)
        if pos_a and pos_b:
            quantum_pairs.append([pos_a, pos_b])

    # Build move history
    history = []
    for i, m in enumerate(game_board.move_history):
        fr, fc = m['from']
        tr, tc = m['to']
        piece_sym = WEB_PIECES.get(m['piece'], m['piece'])
        src = square_to_algebraic(fr, fc)
        dst = square_to_algebraic(tr, tc)
        entry = f"{piece_sym} {src}→{dst}"

        qe = m.get('quantum_event')
        if m['special'] == 'castle_king':
            entry = 'O-O'
        elif m['special'] == 'castle_queen':
            entry = 'O-O-O'
        elif m['special'] == 'en_passant':
            entry += ' e.p.'
        elif m['special'] == 'promote_q':
            entry += '=♛'
        elif m['special'] == 'split':
            entry = f'⚛ {piece_sym} split {src}↔{dst}'
        elif m['special'] == 'recombine':
            entry = f'⊕ {piece_sym} recombine →{dst}'

        if qe and qe.startswith('flips_'):
            num_flips = qe.split('_')[1]
            entry += f' 🪙x{num_flips}'

        if m['captured']:
            cap_sym = WEB_PIECES.get(m['captured'], m['captured'])
            entry += f' ×{cap_sym}'

        history.append({
            'move_number': (i // 2) + 1,
            'color': 'white' if i % 2 == 0 else 'black',
            'text': entry,
        })

    # Pending capture info
    pending = None
    if game_board.pending_capture:
        pc = game_board.pending_capture
        pending = {
            'from': square_to_algebraic(*pc['from']),
            'to': square_to_algebraic(*pc['to']),
            'attacker_quantum': pc['attacker_quantum'],
            'defender_quantum': pc['defender_quantum'],
            'attacker_piece': WEB_PIECES.get(pc['moving'], ''),
            'defender_piece': WEB_PIECES.get(pc['captured'], '') if pc['captured'] else '',
        }

    state = {
        'board': board_data,
        'turn': game_board.turn,
        'in_check': game_board.is_in_check(game_board.turn),
        'is_checkmate': game_board.is_checkmate(),
        'is_stalemate': game_board.is_stalemate() or bool(room and room.get('win_reason') == 'Mutual Draw Agreement'),
        'winner': game_board.winner,
        'legal_moves': legal_moves,
        'split_moves': split_moves,
        'quantum_pairs': quantum_pairs,
        'history': history,
        'move_count': len(game_board.move_history),
        'pending_quantum_capture': pending,
    }

    if room:
        state['game_id'] = room['game_id']
        state['latest_flip_result'] = room.get('latest_flip')
        state['players'] = {
            'white': room['players_meta']['white'],
            'black': room['players_meta']['black']
        }
        state['clocks'] = room.get('clocks')
        state['draw_offer'] = room.get('draw_offer')
        state['rematch_offer'] = room.get('rematch_offer')
        state['win_reason'] = room.get('win_reason')

    return state


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


@app.route('/api/config')
def api_config():
    return jsonify({
        'supabase_url': SUPABASE_URL,
        'supabase_anon_key': SUPABASE_ANON_KEY,
        'is_configured': is_supabase_configured
    })


@app.route('/api/state')
def api_state():
    game_id = request.headers.get("X-Game-ID", "local")
    if game_id == 'local':
        return jsonify(get_board_state(local_game))
    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    update_clocks(room, move_made=False)
    return jsonify(get_board_state(room['board'], room))


@app.route('/api/move', methods=['POST'])
def api_move():
    data = request.get_json()
    if not data or 'from' not in data or 'to' not in data:
        return jsonify({'error': 'Missing from/to'}), 400

    try:
        from_sq = algebraic_to_square(data['from'])
        to_sq = algebraic_to_square(data['to'])
    except (IndexError, ValueError):
        return jsonify({'error': 'Invalid square notation'}), 400

    game_id = request.headers.get("X-Game-ID", "local")
    if game_id == 'local':
        result = local_game.make_move(from_sq, to_sq)
        if result is False:
            return jsonify({'error': 'Illegal move'}), 400
        return jsonify(get_board_state(local_game))

    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    ok, err_resp = check_player_authorization(room, user)
    if not ok:
        return jsonify(err_resp[0]), err_resp[1]

    update_clocks(room, move_made=False)
    if room.get('clocks', {}).get('timed_out'):
        return jsonify({'error': 'Time expired!'}), 400

    board = room['board']
    result = board.make_move(from_sq, to_sq)
    if result is False:
        return jsonify({'error': 'Illegal move'}), 400

    update_clocks(room, move_made=True)
    process_elo_if_completed(room)
    return jsonify(get_board_state(board, room))


@app.route('/api/split', methods=['POST'])
def api_split():
    data = request.get_json()
    if not data or 'square' not in data or 'target' not in data:
        return jsonify({'error': 'Missing square/target'}), 400

    try:
        r, c = algebraic_to_square(data['square'])
        tr, tc = algebraic_to_square(data['target'])
    except (IndexError, ValueError):
        return jsonify({'error': 'Invalid square notation'}), 400

    game_id = request.headers.get("X-Game-ID", "local")
    if game_id == 'local':
        ok = local_game.split_piece(r, c, tr, tc)
        if not ok:
            return jsonify({'error': 'Cannot split here'}), 400
        return jsonify(get_board_state(local_game))

    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    ok, err_resp = check_player_authorization(room, user)
    if not ok:
        return jsonify(err_resp[0]), err_resp[1]

    update_clocks(room, move_made=False)
    if room.get('clocks', {}).get('timed_out'):
        return jsonify({'error': 'Time expired!'}), 400

    board = room['board']
    ok = board.split_piece(r, c, tr, tc)
    if not ok:
        return jsonify({'error': 'Cannot split here'}), 400

    update_clocks(room, move_made=True)
    return jsonify(get_board_state(board, room))


@app.route('/api/coin_flip', methods=['POST'])
def api_coin_flip():
    game_id = request.headers.get("X-Game-ID", "local")
    if game_id == 'local':
        if local_game.pending_capture is None:
            return jsonify({'error': 'No pending quantum capture'}), 400
        result = local_game.resolve_quantum_capture()
        state = get_board_state(local_game)
        state['coin_flip_result'] = result
        return jsonify(state)

    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    ok, err_resp = check_player_authorization(room, user)
    if not ok:
        return jsonify(err_resp[0]), err_resp[1]

    board = room['board']
    if board.pending_capture is None:
        return jsonify({'error': 'No pending quantum capture'}), 400

    move_index = len(board.move_history)
    result = board.resolve_quantum_capture()
    result['move_index'] = move_index
    room['latest_flip'] = result

    process_elo_if_completed(room)
    state = get_board_state(board, room)
    state['coin_flip_result'] = result
    return jsonify(state)


@app.route('/api/reset', methods=['POST'])
def api_reset():
    game_id = request.headers.get("X-Game-ID", "local")
    if game_id == 'local':
        global local_game
        local_game = Board()
        return jsonify(get_board_state(local_game))

    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    ok, err_resp = check_reset_authorization(room, user)
    if not ok:
        return jsonify(err_resp[0]), err_resp[1]

    room['board'] = Board()
    room['latest_flip'] = None
    room['elo_processed'] = False
    return jsonify(get_board_state(room['board'], room))


@app.route('/api/online/create', methods=['POST'])
def api_create_room():
    cleanup_old_rooms()
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    data = request.get_json(silent=True) or {}
    host_color = data.get('color', 'random')
    if host_color not in ('white', 'black', 'random'):
        return jsonify({'error': 'Invalid color'}), 400

    if host_color == 'random':
        host_color = random.choice(['white', 'black'])

    tc_key = data.get('time_control', 'rapid')
    if tc_key not in TIME_CONTROLS:
        tc_key = 'rapid'
    tc_info = TIME_CONTROLS[tc_key]

    clocks = {
        'control': tc_key,
        'name': tc_info['name'],
        'white': tc_info['initial'],
        'black': tc_info['initial'],
        'increment': tc_info['increment'],
        'last_tick': time.time(),
        'active': False,
        'timed_out': None
    }

    game_id = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
    while game_id in games:
        game_id = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))

    games[game_id] = {
        'game_id': game_id,
        'board': Board(),
        'players': {
            host_color: user['id'],
            ('black' if host_color == 'white' else 'white'): None
        },
        'players_meta': {
            host_color: {'email': user['email'], 'elo': user['elo']},
            ('black' if host_color == 'white' else 'white'): None
        },
        'clocks': clocks,
        'draw_offer': None,
        'rematch_offer': None,
        'win_reason': None,
        'chat': [],
        'latest_flip': None,
        'elo_processed': False,
        'created_at': time.time()
    }
    return jsonify({
        'game_id': game_id,
        'color': host_color,
        'time_control': tc_key
    })


@app.route('/api/online/join', methods=['POST'])
def api_join_room():
    cleanup_old_rooms()
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    data = request.get_json(silent=True) or {}
    game_id = (data.get('game_id') or data.get('room_code') or '').strip().upper()
    if not game_id or game_id not in games:
        return jsonify({'error': 'Game room not found.'}), 404

    room = games[game_id]
    joiner_color = None
    for color, uid in room['players'].items():
        if uid == user['id']:
            return jsonify({
                'game_id': game_id,
                'color': color
            })
        if uid is None:
            joiner_color = color

    if not joiner_color:
        return jsonify({
            'game_id': game_id,
            'color': 'spectator'
        })

    room['players'][joiner_color] = user['id']
    room['players_meta'][joiner_color] = {'email': user['email'], 'elo': user['elo']}
    return jsonify({
        'game_id': game_id,
        'color': joiner_color
    })


@app.route('/api/online/resign', methods=['POST'])
def api_resign():
    game_id = request.headers.get("X-Game-ID")
    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    player_color = None
    for color, uid in room['players'].items():
        if uid == user['id']:
            player_color = color
            break

    if not player_color:
        return jsonify({'error': 'You are not a player in this room.'}), 403

    board = room['board']
    if board.winner or board.is_stalemate():
        return jsonify({'error': 'Game is already finished.'}), 400

    winner_color = 'black' if player_color == 'white' else 'white'
    board.winner = winner_color
    room['win_reason'] = f'Resignation by {player_color.capitalize()}'
    process_elo_if_completed(room)

    return jsonify(get_board_state(board, room))


@app.route('/api/online/draw', methods=['POST'])
def api_draw():
    game_id = request.headers.get("X-Game-ID")
    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    player_color = None
    for color, uid in room['players'].items():
        if uid == user['id']:
            player_color = color
            break

    if not player_color:
        return jsonify({'error': 'You are not a player in this room.'}), 403

    board = room['board']
    if board.winner or board.is_stalemate():
        return jsonify({'error': 'Game is already finished.'}), 400

    data = request.get_json(silent=True) or {}
    action = data.get('action')  # 'offer', 'accept', 'decline'

    if action == 'offer':
        room['draw_offer'] = player_color
        return jsonify({'status': 'offered', 'color': player_color, 'draw_offer': player_color})
    elif action == 'decline':
        room['draw_offer'] = None
        return jsonify({'status': 'declined', 'draw_offer': None})
    elif action == 'accept':
        if room.get('draw_offer') and room['draw_offer'] != player_color:
            board.winner = None
            room['win_reason'] = 'Mutual Draw Agreement'
            process_elo_if_completed(room)
            room['draw_offer'] = None
            return jsonify(get_board_state(board, room))
        return jsonify({'error': 'No active draw offer from opponent.'}), 400

    return jsonify({'error': 'Invalid action'}), 400


@app.route('/api/online/rematch', methods=['POST'])
def api_rematch():
    game_id = request.headers.get("X-Game-ID")
    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    player_color = None
    for color, uid in room['players'].items():
        if uid == user['id']:
            player_color = color
            break

    if not player_color:
        return jsonify({'error': 'You are not a player in this room.'}), 403

    data = request.get_json(silent=True) or {}
    action = data.get('action', 'offer')

    if action == 'offer':
        room['rematch_offer'] = player_color
        return jsonify({'status': 'offered', 'color': player_color, 'rematch_offer': player_color})
    elif action == 'accept':
        if room.get('rematch_offer') and room['rematch_offer'] != player_color:
            # Rematch accepted: swap player colors and reset state
            w_uid = room['players']['white']
            b_uid = room['players']['black']
            w_meta = room['players_meta']['white']
            b_meta = room['players_meta']['black']

            room['players']['white'] = b_uid
            room['players']['black'] = w_uid
            room['players_meta']['white'] = b_meta
            room['players_meta']['black'] = w_meta
            room['board'] = Board()
            room['elo_processed'] = False
            room['latest_flip'] = None
            room['draw_offer'] = None
            room['rematch_offer'] = None
            room['win_reason'] = None

            # Reset clocks
            clocks = room.get('clocks')
            if clocks:
                tc_info = TIME_CONTROLS.get(clocks.get('control', 'rapid'), TIME_CONTROLS['rapid'])
                clocks['white'] = tc_info['initial']
                clocks['black'] = tc_info['initial']
                clocks['active'] = False
                clocks['timed_out'] = None
                clocks['last_tick'] = time.time()

            active_matches[w_uid] = {'game_id': game_id, 'color': 'black'}
            active_matches[b_uid] = {'game_id': game_id, 'color': 'white'}

            return jsonify(get_board_state(room['board'], room))
        return jsonify({'error': 'No active rematch offer.'}), 400

    return jsonify({'error': 'Invalid action'}), 400


@app.route('/api/online/chat', methods=['GET', 'POST'])
def api_chat():
    game_id = request.headers.get("X-Game-ID")
    room = games.get(game_id)
    if not room:
        return jsonify({'error': 'Game room not found.'}), 404

    if request.method == 'GET':
        return jsonify({'chat': room.get('chat', [])[-40:]})

    user = get_authenticated_user()
    sender_name = user['email'].split('@')[0] if user else 'Guest'
    color = 'spectator'
    if user:
        for c, uid in room['players'].items():
            if uid == user['id']:
                color = c
                break

    data = request.get_json(silent=True) or {}
    msg_text = data.get('text', '').strip()[:200]
    if not msg_text:
        return jsonify({'error': 'Empty message'}), 400

    msg_obj = {
        'id': str(time.time()),
        'sender': color,
        'username': sender_name,
        'text': msg_text,
        'time': time.time()
    }
    room.setdefault('chat', []).append(msg_obj)
    return jsonify({'status': 'sent', 'message': msg_obj})


@app.route('/api/leaderboard', methods=['GET'])
def api_leaderboard():
    """Return top players sorted by ELO with tier badges and win/loss records."""
    records = []
    if is_supabase_configured:
        try:
            res = supabase.table("profiles").select("*").order("elo", desc=True).limit(50).execute()
            records = res.data or []
        except Exception as e:
            print(f"[Leaderboard fetch error] {e}")
            records = list(in_memory_profiles.values())
    else:
        records = list(in_memory_profiles.values())

    records.sort(key=lambda x: x.get('elo', 1200), reverse=True)
    leaderboard = []
    for rank, p in enumerate(records[:30], start=1):
        elo = p.get('elo', 1200)
        wins = p.get('wins', 0)
        losses = p.get('losses', 0)
        draws = p.get('draws', 0)
        total = p.get('games_played', wins + losses + draws)
        win_rate = round(wins / total * 100, 1) if total > 0 else 0.0
        leaderboard.append({
            'rank': rank,
            'id': p.get('id'),
            'email': p.get('email', 'anonymous'),
            'username': p.get('email', 'player').split('@')[0],
            'elo': elo,
            'peak_elo': p.get('peak_elo', elo),
            'tier': get_rank_tier(elo),
            'wins': wins,
            'losses': losses,
            'draws': draws,
            'games_played': total,
            'win_rate': win_rate
        })
    return jsonify({'leaderboard': leaderboard})


@app.route('/api/profile', methods=['GET'])
def api_profile():
    """Return authenticated player's complete dossier and current global rank."""
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401
    profile = get_user_profile(user['id'], user['email'])

    all_profiles = list(in_memory_profiles.values())
    all_profiles.sort(key=lambda x: x.get('elo', 1200), reverse=True)
    rank_pos = next((i + 1 for i, p in enumerate(all_profiles) if p.get('id') == user['id']), len(all_profiles))
    profile['rank_position'] = rank_pos
    return jsonify({'profile': profile})


@app.route('/api/matchmake/join', methods=['POST'])
def api_matchmake_join():
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401

    data = request.get_json(silent=True) or {}
    tc_key = data.get('time_control', 'rapid')
    if tc_key not in TIME_CONTROLS:
        tc_key = 'rapid'

    global matchmaking_queue
    matchmaking_queue = [p for p in matchmaking_queue if p['user_id'] != user['id']]
    matchmaking_queue.append({
        'user_id': user['id'],
        'email': user['email'],
        'elo': user['elo'],
        'time_control': tc_key,
        'joined_at': time.time()
    })
    active_matches.pop(user['id'], None)
    return jsonify({'status': 'queued', 'elo': user['elo'], 'time_control': tc_key})


@app.route('/api/matchmake/cancel', methods=['POST'])
def api_matchmake_cancel():
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401

    global matchmaking_queue
    matchmaking_queue = [p for p in matchmaking_queue if p['user_id'] != user['id']]
    active_matches.pop(user['id'], None)
    return jsonify({'status': 'cancelled'})


@app.route('/api/matchmake/status')
def api_matchmake_status():
    global matchmaking_queue
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401

    if user['id'] in active_matches:
        match_info = active_matches.pop(user['id'])
        return jsonify({
            'status': 'matched',
            'game_id': match_info['game_id'],
            'color': match_info['color']
        })

    player_in_queue = next((p for p in matchmaking_queue if p['user_id'] == user['id']), None)
    if not player_in_queue:
        return jsonify({'status': 'not_queued'})

    now = time.time()
    wait_time = now - player_in_queue['joined_at']

    if wait_time > 120:
        matchmaking_queue = [p for p in matchmaking_queue if p['user_id'] != user['id']]
        return jsonify({'status': 'timeout'})

    allowed_diff = 100 + int(wait_time * 10)
    matched_opponent = None

    for opp in matchmaking_queue:
        if opp['user_id'] == user['id']:
            continue
        opp_wait = now - opp['joined_at']
        opp_allowed_diff = 100 + int(opp_wait * 10)
        elo_diff = abs(player_in_queue['elo'] - opp['elo'])

        if elo_diff <= allowed_diff and elo_diff <= opp_allowed_diff:
            matched_opponent = opp
            break

    if matched_opponent:
        matchmaking_queue = [p for p in matchmaking_queue if p['user_id'] not in (user['id'], matched_opponent['user_id'])]
        game_id = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))
        while game_id in games:
            game_id = ''.join(random.choices(string.ascii_uppercase + string.digits, k=4))

        colors = ['white', 'black']
        random.shuffle(colors)
        color_a, color_b = colors

        tc_key = player_in_queue.get('time_control', 'rapid')
        tc_info = TIME_CONTROLS.get(tc_key, TIME_CONTROLS['rapid'])
        clocks = {
            'control': tc_key,
            'name': tc_info['name'],
            'white': tc_info['initial'],
            'black': tc_info['initial'],
            'increment': tc_info['increment'],
            'last_tick': time.time(),
            'active': False,
            'timed_out': None
        }

        games[game_id] = {
            'game_id': game_id,
            'board': Board(),
            'players': {
                color_a: user['id'],
                color_b: matched_opponent['user_id']
            },
            'players_meta': {
                color_a: {'email': user['email'], 'elo': user['elo']},
                color_b: {'email': matched_opponent['email'], 'elo': matched_opponent['elo']}
            },
            'clocks': clocks,
            'draw_offer': None,
            'rematch_offer': None,
            'win_reason': None,
            'chat': [],
            'latest_flip': None,
            'elo_processed': False,
            'created_at': time.time()
        }

        active_matches[user['id']] = {'game_id': game_id, 'color': color_a}
        active_matches[matched_opponent['user_id']] = {'game_id': game_id, 'color': color_b}

        return jsonify({
            'status': 'matched',
            'game_id': game_id,
            'color': color_a
        })

    return jsonify({
        'status': 'searching',
        'wait_time': int(wait_time),
        'allowed_diff': allowed_diff
    })


if __name__ == '__main__':
    print('\n  ♛  QUANTUM CHESS  ♛')
    print('  ══════════════════')
    print('  Open http://localhost:5000 in your browser\n')
    debug = os.environ.get('FLASK_DEBUG', '0') == '1'
    app.run(debug=debug, port=5000)

