# 내 캐릭터 데스크톱 펫

화면 오른쪽 아래에 떠 있다가, 자판을 칠 때 같이 움직이는 작은 펫이에요.

## 하는 일
- 자판을 치면 오른발·왼발을 번갈아 움직여요.
- 치다가 손을 떼면 1초쯤 뒤에 쉬는 모습으로 돌아와요.
- 앞발이 내려갈 때마다(키를 누를 때마다) 짧은 "탁" 소리가 나요.
- 10초 동안 아무것도 안 치면 잠들고, 다시 치면 깨요.
- 왼쪽 버튼으로 끌어서 옮기고, 우클릭 → "종료" 로 끌 수 있어요.

## 개인정보
어떤 자판을 눌렀는지는 받지도, 저장하지도, 보내지도 않아요. 눌렀다는 사실만 알고 그림을 바꿔요. 인터넷도 쓰지 않아요.

## 실행 방법 (Windows)
### 방법 1. 파이썬으로 바로 실행
1. 파이썬을 설치해 둬요.
2. 터미널에서 필요한 것을 한 번 설치해요.
   ```
   pip install PySide6-Essentials pynput
   ```
3. `week-03` 폴더에서 실행해요.
   ```
   python pet/pet.py
   ```

### 방법 2. `.exe` 로 실행
`.exe` 는 저장소에 올리지 않아요. 직접 만들어요.
```
pip install pyinstaller
pyinstaller --onefile --noconsole --name pet --add-data "pet/frames;frames" --add-data "pet/sounds;sounds" pet/pet.py
```
만들어진 `dist/pet.exe` 를 더블클릭하면 펫이 떠요.

## 설정
잠드는 시간은 `pet/pet.py` 맨 위의 `SLEEP_AFTER_SEC` (초) 로 바꿀 수 있어요.
소리를 끄려면 같은 곳의 `SOUND_ON` 을 `False` 로 바꿔요. (`.exe` 는 바꾼 뒤 다시 묶어요.)

## 파일
- `art/sheet.png` : 그림 원본 (네 장면)
- `pet/cut_frames.py` : 원본을 네 장으로 자르는 도구 (Pillow 필요)
- `pet/frames/` : 잘라 낸 그림 4장
- `pet/make_sound.py` : "탁" 소리 파일을 만드는 도구
- `pet/sounds/tak.wav` : 탁 소리
- `pet/pet.py` : 펫 프로그램
