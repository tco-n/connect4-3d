from flask import Flask, render_template, jsonify, request
from game import Board
from ai import get_best_move

app = Flask(__name__)
board = Board()
difficulty = "medium"
mode = "pvc"      # "pvc" (vs CPU) | "pvp" (2 players)
first_player = 1  # 1 or 2: who moves first
history = []      # undo スタック: /move 前の Board のコピーを積む


def _state():
    """board の状態に can_undo フラグを付けて返す"""
    d = board.to_dict()
    d['can_undo'] = bool(history)
    return d


@app.route('/')
def index():
    return render_template('index.html')


@app.route('/state')
def state():
    return jsonify(_state())


@app.route('/move', methods=['POST'])
def move():
    global board, difficulty, mode

    data = request.get_json()
    if not data or 'x' not in data or 'y' not in data:
        return jsonify({'error': 'x and y are required'}), 400

    try:
        x, y = int(data['x']), int(data['y'])
    except (ValueError, TypeError):
        return jsonify({'error': 'x and y must be integers'}), 400

    if board.game_over:
        return jsonify({'error': 'game is already over'}), 400

    if not board.is_valid_move(x, y):
        return jsonify({'error': 'invalid move'}), 400

    # undo 用に手を打つ前の状態を保存
    history.append(board.copy())

    current = board.current_player
    board.drop_piece(x, y, current)
    board.check_winner()

    if not board.game_over:
        if board.is_full():
            board.game_over = True
        else:
            next_player = 3 - current  # 1→2, 2→1
            board.current_player = next_player

            # PvC: 次が CPU (player 2) なら自動で応答する
            if mode == "pvc" and next_player == 2:
                cpu_move = get_best_move(board, difficulty)
                if cpu_move:
                    board.drop_piece(cpu_move[0], cpu_move[1], 2)
                    board.check_winner()
                if not board.game_over:
                    if board.is_full():
                        board.game_over = True
                    else:
                        board.current_player = 1

    return jsonify(_state())


@app.route('/undo', methods=['POST'])
def undo():
    global board
    if not history:
        return jsonify({'error': 'nothing to undo'}), 400
    board = history.pop()
    return jsonify(_state())


@app.route('/reset', methods=['POST'])
def reset():
    global board, difficulty, mode, first_player

    data = request.get_json(silent=True, force=True) or {}
    diff = data.get('difficulty', difficulty)
    m    = data.get('mode', mode)
    fp   = int(data.get('first_player', first_player))

    if diff not in ('easy', 'medium', 'hard'):
        return jsonify({'error': 'invalid difficulty'}), 400
    if m not in ('pvc', 'pvp'):
        return jsonify({'error': 'invalid mode'}), 400
    if fp not in (1, 2):
        return jsonify({'error': 'invalid first_player'}), 400

    difficulty = diff
    mode = m
    first_player = fp
    board = Board()
    board.current_player = first_player
    history.clear()

    # PvC で CPU が先手のとき、初手を即座に打つ
    if mode == "pvc" and first_player == 2:
        cpu_move = get_best_move(board, difficulty)
        if cpu_move:
            board.drop_piece(cpu_move[0], cpu_move[1], 2)
            board.check_winner()
            if not board.game_over and not board.is_full():
                board.current_player = 1

    return jsonify(_state())


if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)
