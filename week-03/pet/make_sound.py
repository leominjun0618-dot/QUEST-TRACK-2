"""짧은 "탁" 소리 파일(pet/sounds/tak.wav)을 만든다. 파이썬 기본 도구만 쓴다."""
import math
import random
import struct
import wave
from pathlib import Path

OUT = Path(__file__).parent / "sounds" / "tak.wav"
RATE = 22050
SECONDS = 0.07  # 아주 짧게
VOLUME = 0.5  # 0~1


def main():
    random.seed(1)  # 매번 같은 소리가 나오게
    frames = bytearray()
    for i in range(int(RATE * SECONDS)):
        t = i / RATE
        decay = math.exp(-t * 70)  # 빠르게 잦아듦
        thump = math.sin(2 * math.pi * 180 * t)  # 낮은 울림
        click = random.uniform(-1, 1)  # 바삭한 부딪힘
        value = (0.6 * thump + 0.4 * click) * decay * VOLUME
        frames += struct.pack("<h", int(value * 32767))
    OUT.parent.mkdir(exist_ok=True)
    with wave.open(str(OUT), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(bytes(frames))
    print(f"만들었어요: {OUT}")


if __name__ == "__main__":
    main()
