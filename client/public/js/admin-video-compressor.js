import {
  Input,
  Output,
  Conversion,
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Mp4OutputFormat,
} from "https://cdn.jsdelivr.net/npm/mediabunny@1/+esm";

export async function compressVideo(file, onProgress = () => {}) {
  // Skip if already small (< 35 MB) or browser lacks WebCodecs
  if (file.size < 35 * 1024 * 1024 || !("VideoEncoder" in window)) {
    return file;
  }

  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });

  const videoTrack = await input.getPrimaryVideoTrack();
  if (!videoTrack) {
    throw new Error("Ingen videoström hittades.");
  }

  const isPortrait = videoTrack.displayHeight > videoTrack.displayWidth;
  const shortEdge = Math.min(videoTrack.displayWidth, videoTrack.displayHeight);
  const scaleOption =
    shortEdge > 1080
      ? isPortrait
        ? { width: 1080 }
        : { height: 1080 }
      : {};

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target: new BufferTarget(),
  });

  const conversion = await Conversion.init({
    input,
    output,
    video: {
      ...scaleOption,
      codec: "avc", 
      bitrate: 3_500_000, 
    },
    audio: {
      codec: "aac",
      bitrate: 128_000,
    },
  });

  if (!conversion.isValid) {
    throw new Error("Unsupported video/audio track for WebCodecs conversion");
  }

  conversion.onProgress = (progress) => {
    onProgress(Math.round(progress * 100));
  };

  await conversion.execute();

  const compressedBlob = new Blob([output.target.buffer], { type: "video/mp4" });

  // Only use the compressed version if it actually saved space
  if (compressedBlob.size >= file.size) {
    return file;
  }

  const baseName = file.name.replace(/\.[^.]+$/, "");
  return new File([compressedBlob], `${baseName}.mp4`, { type: "video/mp4" });
}