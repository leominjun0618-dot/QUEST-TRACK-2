"""데스크톱 펫 - 투명한 창 + 끌어서 옮기기 + 우클릭 종료 + 칠 때 움직이기 + 잠자기 + 탁 소리."""
import sys
import winsound
from pathlib import Path

from pynput import keyboard
from PySide6.QtCore import QObject, Qt, QTimer, Signal
from PySide6.QtGui import QPixmap
from PySide6.QtWidgets import QApplication, QLabel, QMenu

FRAMES = Path(__file__).parent / "frames"
TAK_SOUND = Path(__file__).parent / "sounds" / "tak.wav"
SOUND_ON = True  # False 로 바꾸면 소리가 꺼진다
SLEEP_AFTER_SEC = 10  # 키를 이만큼 안 누르면 잔다(초)
MARGIN = 20  # 화면 가장자리에서 띄울 거리(px)
REST_AFTER_MS = 1000  # 키를 안 누른 채 이만큼 지나면 쉬는 모습으로(ms)


class Pet(QLabel):
    def __init__(self):
        super().__init__()
        self._grab = None
        # 테두리·제목줄 없음 + 항상 위 + 작업 표시줄에 안 나옴
        self.setWindowFlags(
            Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.Tool
        )
        self.setAttribute(Qt.WA_TranslucentBackground)  # 배경 투명
        self._pix = {
            name: QPixmap(str(FRAMES / f"{name}.png"))
            for name in ("rest", "type_right", "type_left", "sleep")
        }
        self._next_right = True  # 다음에 보여 줄 발
        self._rest_timer = QTimer(self)
        self._rest_timer.setSingleShot(True)
        self._rest_timer.timeout.connect(lambda: self.show_frame("rest"))
        self._sleep_timer = QTimer(self)
        self._sleep_timer.setSingleShot(True)
        self._sleep_timer.timeout.connect(self.fall_asleep)
        self.show_frame("rest")
        self._sleep_timer.start(SLEEP_AFTER_SEC * 1000)
        self.move_to_corner()

    def show_frame(self, name):
        self.setPixmap(self._pix[name])
        self.adjustSize()

    def on_press(self):
        """키가 눌릴 때마다 오른발·왼발을 번갈아 보여 주고, 쉬는 타이머를 다시 맞춘다."""
        self.show_frame("type_right" if self._next_right else "type_left")
        self._next_right = not self._next_right
        self._rest_timer.start(REST_AFTER_MS)
        self._sleep_timer.start(SLEEP_AFTER_SEC * 1000)  # 누르면 깨고, 잠 시계도 처음부터
        self.play_tak()

    def play_tak(self):
        """앞발이 내려갈 때 짧은 소리. 어떤 키인지와 상관없이 늘 같은 소리다."""
        if SOUND_ON:
            # 기다리지 않고 바로 돌아오며, 연달아 누르면 앞 소리를 끊고 새로 낸다.
            winsound.PlaySound(str(TAK_SOUND), winsound.SND_FILENAME | winsound.SND_ASYNC)

    def fall_asleep(self):
        self._rest_timer.stop()
        self.show_frame("sleep")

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


class PressCounter(QObject):
    """어느 창에서든 자판을 눌렀다는 사실만 알린다.

    눌린 것이 무엇인지는 받지도, 보관하지도, 보여 주지도 않는다.
    키 듣기는 다른 스레드에서 돌기 때문에 화면은 직접 건드리지 않고
    신호(pressed)로만 알린다. Qt 가 이 신호를 화면 스레드로 안전하게 넘긴다.
    """

    pressed = Signal()

    def __init__(self):
        super().__init__()
        self._listener = keyboard.Listener(on_press=self._on_press)

    def _on_press(self, _ignored):
        # 받은 값은 쓰지 않고 버린다. 눌렸다는 신호만 보낸다.
        self.pressed.emit()

    def start(self):
        self._listener.start()

    def stop(self):
        self._listener.stop()


def main():
    app = QApplication(sys.argv)
    pet = Pet()
    pet.show()
    counter = PressCounter()
    counter.pressed.connect(pet.on_press)
    counter.start()
    app.aboutToQuit.connect(counter.stop)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
