"""시트(2x2 네 장면)를 네 장으로 잘라 가로 200px 로 줄여 저장한다."""
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
SHEET = HERE.parent / "art" / "sheet.png"
OUT = HERE / "frames"
WIDTH = 200

# (파일 이름, 열, 행)  왼쪽 위부터 오른쪽으로, 아래로
SCENES = [
    ("rest", 0, 0),        # ① 쉬는 모습
    ("type_right", 1, 0),  # ② 오른쪽 발로 치기
    ("type_left", 0, 1),   # ③ 왼쪽 발로 치기
    ("sleep", 1, 1),       # ④ 자는 모습
]

sheet = Image.open(SHEET).convert("RGBA")
cell_w, cell_h = sheet.width // 2, sheet.height // 2
OUT.mkdir(exist_ok=True)

for name, col, row in SCENES:
    box = (col * cell_w, row * cell_h, (col + 1) * cell_w, (row + 1) * cell_h)
    frame = sheet.crop(box)
    height = round(frame.height * WIDTH / frame.width)
    frame = frame.resize((WIDTH, height), Image.LANCZOS)
    frame.save(OUT / f"{name}.png")
    print(name, frame.size)
