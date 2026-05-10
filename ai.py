
def get_best_move(board, difficulty: str):
    """difficulty: "easy" | "medium" | "hard". Returns None if no moves available."""
    moves = board.get_valid_moves()
    if not moves:
        return None
    depth = {
        "easy":   1,
        "medium": 2,
        "hard":   3,   # 4 → 3: Render 無料枠の 30 秒タイムアウト対策
    }.get(difficulty, 1)
    best_score = float('-inf')
    best_move = None

    for x, y in board.get_valid_moves():
        candidate = board.copy()
        candidate.drop_piece(x, y, 2)
        candidate.check_winner()
        score = _minimax(candidate, depth - 1, float('-inf'), float('inf'), False)
        if score > best_score:
            best_score = score
            best_move = (x, y)

    return best_move


def _minimax(board, depth, alpha, beta, is_maximizing) -> float:
    if board.winner == 2:
        return 1000
    if board.winner == 1:
        return -1000
    if board.is_full():
        return 0
    if depth == 0:
        return _evaluate(board)

    player = 2 if is_maximizing else 1

    if is_maximizing:
        max_score = float('-inf')
        for x, y in board.get_valid_moves():
            child = board.copy()
            child.drop_piece(x, y, player)
            child.check_winner()
            score = _minimax(child, depth - 1, alpha, beta, False)
            max_score = max(max_score, score)
            alpha = max(alpha, score)
            if beta <= alpha:
                break
        return max_score
    else:
        min_score = float('inf')
        for x, y in board.get_valid_moves():
            child = board.copy()
            child.drop_piece(x, y, player)
            child.check_winner()
            score = _minimax(child, depth - 1, alpha, beta, True)
            min_score = min(min_score, score)
            beta = min(beta, score)
            if beta <= alpha:
                break
        return min_score


def _evaluate(board) -> float:
    score = 0.0
    for line in board.WIN_LINES:
        values = [board.grid[x][y][z] for x, y, z in line]
        cpu_count = values.count(2)
        player_count = values.count(1)

        # 両者混在ラインは価値なし
        if cpu_count > 0 and player_count > 0:
            continue

        empty_count = values.count(0)

        if cpu_count == 3 and empty_count == 1:
            score += 100
        elif cpu_count == 2 and empty_count == 2:
            score += 10
        elif cpu_count == 1 and empty_count == 3:
            score += 1
        elif player_count == 3 and empty_count == 1:
            score -= 100
        elif player_count == 2 and empty_count == 2:
            score -= 10
        elif player_count == 1 and empty_count == 3:
            score -= 1

    return score
