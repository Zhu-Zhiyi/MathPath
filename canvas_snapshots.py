"""Import sampled classroom evidence without creating a video file."""
import base64
import json
import threading

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

import canvas_video
import lecture_store as store
import local_video
from chatgpt_login import atomic_write

router = APIRouter()
import_lock = threading.Lock()
MAX_BYTES = 16 * 1024 * 1024


class Input(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", allow_inf_nan=False)


class Frame(Input):
    time: float = Field(ge=0)
    jpeg: str = Field(min_length=4, max_length=135000)


class Caption(Input):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    text: str = Field(min_length=1, max_length=1500)


class Samples(Input):
    source_key: str = Field(pattern=r"^[a-f0-9]{64}$")
    title: str = Field(min_length=1, max_length=150)
    duration: float = Field(gt=0, le=10800)
    frames: list[Frame] = Field(max_length=108)
    captions: list[Caption] = Field(max_length=5500)


def import_samples(body):
    segments = store._segments(body.duration, 300)
    groups = [[] for _ in segments]
    for frame in body.frames:
        if frame.time >= body.duration:
            raise ValueError("画面时间越界")
        group = groups[int(frame.time // 300)]
        image = base64.b64decode(frame.jpeg, validate=True)
        if len(group) >= 3 or not image.startswith(bytes.fromhex("ffd8ff")) or not image.endswith(bytes.fromhex("ffd9")):
            raise ValueError("画面无效")
        group.append((frame.time, image))
    if any(c.end <= c.start or c.end > body.duration for c in body.captions):
        raise ValueError("字幕时间越界")
    if not body.frames and not body.captions:
        raise ValueError("没有可读的画面或字幕")
    with import_lock, store._lock:
        prior = canvas_video.binding(body.source_key)["lecture"]
        if prior:
            return prior
        directory = store.begin_upload(body.title, "application/x-mathpath-snapshots", estimated_duration=body.duration)
        try:
            for index, (start, end) in enumerate(segments):
                folder = directory / "recognition" / str(index)
                folder.mkdir(parents=True)
                frames = []
                for number, (second, image) in enumerate(sorted(groups[index])):
                    name = f"frame-{number}.jpg"
                    atomic_write(folder / name, image)
                    frames.append(dict(index=index * 10 + number, time_seconds=second, file=name))
                cues = [dict(start_seconds=max(start,c.start), end_seconds=min(end,c.end), text=c.text)
                        for c in body.captions if c.start < end and c.end > start]
                if sum(len(c["text"]) for c in cues) > 60000:
                    raise ValueError("单段字幕过长")
                evidence = dict(pipeline=local_video.SNAPSHOTS, start_seconds=start, end_seconds=end,
                                frames=frames, transcript=cues, warnings=[])
                atomic_write(folder / "samples.json", store._json_bytes(evidence))
            job = store._read(directory)
            job.update(status="uploaded", size_bytes=sum(len(img) for group in groups for _, img in group) + sum(len(c.text.encode()) for c in body.captions), duration_seconds=body.duration, chunk_seconds=300,
                       total_chunks=len(segments), analysis_config={"pipeline":local_video.SNAPSHOTS, "chunk_seconds":300})
            store._save(directory, job)
            atomic_write(canvas_video._mapping(body.source_key), json.dumps({"lecture_id":job["id"]}).encode())
        except Exception:
            import shutil
            if directory == store.job_directory(directory.name):
                shutil.rmtree(directory)
            raise
        finally:
            store._uploads.discard(str(directory))
        return store.get_job(job["id"], summary=True)


@router.post("/canvas-bridge/snapshots")
async def snapshots(request: Request):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raise HTTPException(413, "课堂采样过大。")
        raw.extend(chunk)
    try:
        body = Samples.model_validate_json(raw)
        return await run_in_threadpool(import_samples, body)
    except ValueError:
        raise HTTPException(422, "没有取得有效的课堂截图或字幕，请切换为整段识别。") from None
    except store.LectureError as error:
        raise HTTPException(error.status_code, str(error)) from None
