import copy
from typing import Optional


class Board:
    def __init__(self):
        self.grid = [[[0] * 4 for _ in range(4)] for _ in range(4)]
        self.current_player: int = 1
        self.winner: Optional[int] = None
        self.game_over: bool = False
        self.win_line = []
        self.last_move: Optional[list] = None   # 直前に置かれたコマの [x, y, z]
        self.WIN_LINES = self._generate_win_lines()

    def drop_piece(self, x: int, y: int, player: int) -> Optional[int]:
        for z in range(4):
            if self.grid[x][y][z] == 0:
                self.grid[x][y][z] = player
                self.last_move = [x, y, z]
                return z
        return None

    def is_valid_move(self, x: int, y: int) -> bool:
        return 0 <= x <= 3 and 0 <= y <= 3 and self.grid[x][y][3] == 0

    def check_winner(self) -> Optional[int]:
        for line in self.WIN_LINES:
            values = [self.grid[x][y][z] for x, y, z in line]
            if values[0] != 0 and all(v == values[0] for v in values):
                self.winner = values[0]
                self.game_over = True
                self.win_line = list(line)
                return self.winner
        return None

    def get_valid_moves(self) -> list[tuple[int, int]]:
        return [(x, y) for x in range(4) for y in range(4) if self.is_valid_move(x, y)]

    def is_full(self) -> bool:
        return len(self.get_valid_moves()) == 0

    def to_dict(self) -> dict:
        return {
            "grid": self.grid,
            "current_player": self.current_player,
            "winner": self.winner,
            "game_over": self.game_over,
            "win_line": [list(cell) for cell in self.win_line],
            "last_move": self.last_move,
        }

    def copy(self):
        new = object.__new__(Board)
        # grid だけ値コピー。WIN_LINES は読み取り専用なので参照を共有してコピーを省略
        new.grid = [[[self.grid[x][y][z] for z in range(4)] for y in range(4)] for x in range(4)]
        new.current_player = self.current_player
        new.winner = self.winner
        new.game_over = self.game_over
        new.win_line = list(self.win_line)
        new.last_move = self.last_move
        new.WIN_LINES = self.WIN_LINES
        return new

    def _generate_win_lines(self) -> list:
        lines = []

        # X軸方向 (16本)
        for y in range(4):
            for z in range(4):
                lines.append([(x, y, z) for x in range(4)])

        # Y軸方向 (16本)
        for x in range(4):
            for z in range(4):
                lines.append([(x, y, z) for y in range(4)])

        # Z軸方向 (16本)
        for x in range(4):
            for y in range(4):
                lines.append([(x, y, z) for z in range(4)])

        # XY平面対角線 (8本)
        for z in range(4):
            lines.append([(i, i, z) for i in range(4)])
            lines.append([(i, 3 - i, z) for i in range(4)])

        # XZ平面対角線 (8本)
        for y in range(4):
            lines.append([(i, y, i) for i in range(4)])
            lines.append([(i, y, 3 - i) for i in range(4)])

        # YZ平面対角線 (8本)
        for x in range(4):
            lines.append([(x, i, i) for i in range(4)])
            lines.append([(x, i, 3 - i) for i in range(4)])

        # 3D対角線 (4本)
        lines.append([(i, i, i) for i in range(4)])
        lines.append([(i, i, 3 - i) for i in range(4)])
        lines.append([(i, 3 - i, i) for i in range(4)])
        lines.append([(i, 3 - i, 3 - i) for i in range(4)])

        assert len(lines) == 76, f"Expected 76 win lines, got {len(lines)}"
        return lines
