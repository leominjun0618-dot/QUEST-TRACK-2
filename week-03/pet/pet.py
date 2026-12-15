"""데스크톱 펫 - 2단계: 투명하고 항상 위에 뜨는 창에 쉬는 모습 표시."""
import sys
from pathlib import Path

from PySide6.QtCore import Qt
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QApplication, QLabel

FRAMES = Path(__file__).parent / "frames"
MARGIN = 20  # 화면 가장자리에서 띄울 거리(px)


class Pet(QLabel):
    def __init__(self):
        super().__init__()
        # 테두리·제목줄 없음 + 항상 위 + 작업 표시줄에 안 나옴
        self.setWindowFlags(
            Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
        )
        self.setAttribute(Qt.WA_TranslucentBackground)  # 배경 투명
        self.setPixmap(QPixmap(str(FRAMES / "rest.png")))
        self.adjustSize()
        self.move_to_corner()

    def move_to_corner(self):
        area = QApplication.primaryScreen().availableGeometry()
        self.move(
            area.right() - self.width() - MARGIN,
            area.bottom() - self.height() - MARGIN,
        )


def main():
    app = QApplication(sys.argv)
    pet = Pet()
    pet.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
