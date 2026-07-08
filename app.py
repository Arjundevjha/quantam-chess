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

# Default local game board
local_game = Board()

WEB_PIECES = {
    'K': '♚', 'Q': '♛', 'R': '♜', 'B': '♝', 'N': '♞', 'P': '♟',
    'k': '♚', 'q': '♛', 'r': '♜', 'b': '♝', 'n': '♞', 'p': '♟',
}


def square_to_algebraic(row, col):
    return chr(ord('a') + col) + str(8 - row)


def algebraic_to_square(s):
    col = ord(s[0]) - ord('a')
    row = 8 - int(s[1])
    return (row, col)


def get_user_elo(user_id, email):
    """Fetch user ELO rating from profiles table or fallback."""
    if not is_supabase_configured:
        return in_memory_profiles.setdefault(user_id, {"email": email, "elo": 1200})["elo"]
    try:
        res = supabase.table("profiles").select("elo").eq("id", user_id).execute()
        if res.data and len(res.data) > 0:
            return res.data[0]["elo"]
        else:
            # Create profile if not found
            supabase_admin.table("profiles").upsert({"id": user_id, "email": email, "elo": 1200}).execute()
            return 1200
    except Exception as e:
        print(f"[DB Error fetching ELO] {e}")
        return 1200


def update_user_elo(user_id, new_elo):
    """Update user ELO in database or in-memory profiles."""
    if not is_supabase_configured:
        if user_id in in_memory_profiles:
            in_memory_profiles[user_id]["elo"] = new_elo
        return True
    try:
        supabase_admin.table("profiles").update({"elo": new_elo}).eq("id", user_id).execute()
        return True
    except Exception as e:
        print(f"[DB Error updating ELO] {e}")
        return False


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
        return {"id": uid, "email": email, "elo": get_user_elo(uid, email)}

    try:
        user_resp = supabase.auth.get_user(token)
        user = user_resp.user
        return {"id": user.id, "email": user.email, "elo": get_user_elo(user.id, user.email)}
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


def process_elo_if_completed(room):
    board = room['board']
    if room['game_id'] == 'local':
        return

    if (board.winner or board.is_stalemate()) and not room['elo_processed']:
        white_uid = room['players']['white']
        black_uid = room['players']['black']

        if not white_uid or not black_uid:
            return

        white_elo = get_user_elo(white_uid, room['players_meta']['white']['email'])
        black_elo = get_user_elo(black_uid, room['players_meta']['black']['email'])

        if board.winner == 'white':
            score_w, score_b = 1.0, 0.0
        elif board.winner == 'black':
            score_w, score_b = 0.0, 1.0
        else:
            score_w, score_b = 0.5, 0.5

        new_white_elo = calculate_elo_rating(white_elo, black_elo, score_w)
        new_black_elo = calculate_elo_rating(black_elo, white_elo, score_b)

        update_user_elo(white_uid, new_white_elo)
        update_user_elo(black_uid, new_black_elo)

        w_diff = new_white_elo - white_elo
        b_diff = new_black_elo - black_elo

        room['players_meta']['white']['elo'] = new_white_elo
        room['players_meta']['black']['elo'] = new_black_elo

        room['latest_flip'] = room.get('latest_flip') or {}
        room['latest_flip']['elo_changes'] = {
            'white': f"{new_white_elo} ({'+' if w_diff >= 0 else ''}{w_diff})",
            'black': f"{new_black_elo} ({'+' if b_diff >= 0 else ''}{b_diff})"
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
        'is_stalemate': game_board.is_stalemate(),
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

    board = room['board']
    result = board.make_move(from_sq, to_sq)
    if result is False:
        return jsonify({'error': 'Illegal move'}), 400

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

    board = room['board']
    ok = board.split_piece(r, c, tr, tc)
    if not ok:
        return jsonify({'error': 'Cannot split here'}), 400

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

    data = request.get_json() or {}
    host_color = data.get('color', 'random')
    if host_color not in ('white', 'black', 'random'):
        return jsonify({'error': 'Invalid color'}), 400

    if host_color == 'random':
        host_color = random.choice(['white', 'black'])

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
        'latest_flip': None,
        'elo_processed': False,
        'created_at': time.time()
    }
    return jsonify({
        'game_id': game_id,
        'color': host_color
    })


@app.route('/api/online/join', methods=['POST'])
def api_join_room():
    cleanup_old_rooms()
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized. Please login first.'}), 401

    data = request.get_json() or {}
    game_id = data.get('game_id', '').strip().upper()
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


@app.route('/api/matchmake/join', methods=['POST'])
def api_matchmake_join():
    user = get_authenticated_user()
    if not user:
        return jsonify({'error': 'Unauthorized'}), 401

    global matchmaking_queue
    matchmaking_queue = [p for p in matchmaking_queue if p['user_id'] != user['id']]
    matchmaking_queue.append({
        'user_id': user['id'],
        'email': user['email'],
        'elo': user['elo'],
        'joined_at': time.time()
    })
    active_matches.pop(user['id'], None)
    return jsonify({'status': 'queued', 'elo': user['elo']})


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

