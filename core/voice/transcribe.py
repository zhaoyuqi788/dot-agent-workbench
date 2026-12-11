"""Transcribe one bounded recording from stdin using an already-installed local model."""
import io
import json
import sys

import av
import numpy as np
from faster_whisper import WhisperModel

MAX_BYTES = 8 * 1024 * 1024
SAMPLE_RATE = 16000


def samples(data):
    chunks = []
    length = 0
    resampler = av.AudioResampler(format="s16", layout="mono", rate=SAMPLE_RATE)
    with av.open(io.BytesIO(data), options={"protocol_whitelist": "pipe"},
                 format=None) as container:
        for frame in container.decode(audio=0):
            for chunk in resampler.resample(frame):
                length += chunk.samples
                if length > SAMPLE_RATE * 65:
                    raise ValueError("duration")
                chunks.append(chunk.to_ndarray().reshape(-1))
        for chunk in resampler.resample(None):
            chunks.append(chunk.to_ndarray().reshape(-1))
    if not chunks:
        raise ValueError("empty")
    return np.concatenate(chunks).astype(np.float32) / 32768.0


def main():
    data = sys.stdin.buffer.read(MAX_BYTES + 1)
    if not 0 < len(data) <= MAX_BYTES:
        raise ValueError("size")
    audio = samples(data)
    model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8",
                         cpu_threads=4, local_files_only=True)
    language = sys.argv[2] or None
    segments, _ = model.transcribe(
        audio, language=language, beam_size=5,
        initial_prompt="以下是用简体中文表述的工作台对话。" if language == "zh" else None,
        hotwords="DOT、宠物工坊、工作台、任务记录、运营观察台" if language == "zh" else None,
        vad_filter=True, condition_on_previous_text=False,
    )
    print(json.dumps({"text": "".join(s.text for s in segments).strip()}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, av.FFmpegError):
        sys.exit(2)
    except Exception:
        sys.exit(1)
