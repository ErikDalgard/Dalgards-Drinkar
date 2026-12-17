export async function compressImageBeforeUpload(
  file,
  { maxSide = 1200, quality = 0.82, onProgress } = {}
) {
  if (!file?.type?.startsWith("image/") || typeof createImageBitmap !== "function") {
    return file;
  }

  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    onProgress?.(25, "Komprimerar bild 25 %");

    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 400 * 1024) {
      onProgress?.(100, "Komprimerar bild 100 %");
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    onProgress?.(60, "Komprimerar bild 60 %");
    onProgress?.(85, "Komprimerar bild 85 %");

    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    const compressedFile = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    onProgress?.(100, "Komprimerar bild 100 %");
    return compressedFile;
  } catch (error) {
    console.warn("Bildkomprimering hoppades över, laddar upp original:", error);
    return file;
  } finally {
    bitmap?.close();
  }
}
