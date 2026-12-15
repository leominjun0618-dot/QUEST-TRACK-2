"""데스크톱 펫 - 4단계: 투명한 창 + 끌어서 옮기기 + 우클릭 종료 + 키 횟수 세기."""
import sys
from pathlib import Path

from pynput import keyboard
from PySide6.QtCore import Qt
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QApplication, QLabel, QMenu

FRAMES = Path(__file__).parent / "frames"
MARGIN = 20  # 화면 가장자리에서 띄울 거리(px)


class Pet(QLabel):
    def __init__(self):
        super().__init__()
        self._grab = None
        # 테두리·제목줄 없음 + 항상 위 + 작업 표시줄에 안 나옴
        self.setWindowFlags(
            Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
        )
        self.setAttribute(Qt.WA_TranslucentBackground)  # 배경 투명
        self.setPixmap(QPixmap(str(FRAMES / "rest.png")))
        self.adjustSize()
        self.move_to_corner()

    # --- 마우스: 왼쪽 버튼으로 끌기, 우클릭으로 메뉴 ---
    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            # 창 안에서 잡은 자리를 기억해 두었다가 그만큼 띄워서 따라감
            self._grab = event.globalPosition().toPoint() - self.pos()
        elif event.button() == Qt.RightButton:
            self.show_menu(event.globalPosition().toPoint())

    def mouseMoveEvent(self, event):
        if event.buttons() & Qt.LeftButton and self._grab is not None:
            self.move(event.globalPosition().toPoint() - self._grab)

    def mouseReleaseEvent(self, event):
        self._grab = None

    def show_menu(self, pos):
        menu = QMenu(self)
        quit_action = menu.addAction("종료")
        if menu.exec(pos) is quit_action:
            QApplication.quit()

    def move_to_corner(self):
        area = QApplication.primaryScreen().availableGeometry()
        self.move(
            area.right() - self.width() - MARGIN,
            area.bottom() - self.height() - MARGIN,
        )


class PressCounter:
    """어느 창에서든 자판을 몇 번 눌렀는지 숫자만 센다.

    눌린 것이 무엇인지는 받지도, 보관하지도, 보여 주지도 않는다.
    """

    def __init__(self):
        self.count = 0
        self._listener = keyboard.Listener(on_press=self._on_press)

    def _on_press(self, _ignored):
        # 받은 값은 쓰지 않고 버린다. 횟수만 1 올린다.
        self.count += 1
        print(self.count, flush=True)

    def start(self):
        self._listener.start()

    def stop(self):
        self._listener.stop()


def main():
    app = QApplication(sys.argv)
    pet = Pet()
    pet.show()
    counter = PressCounter()
    counter.start()
    app.aboutToQuit.connect(counter.stop)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
