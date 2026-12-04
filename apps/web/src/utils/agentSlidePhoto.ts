export async function loadAgentSlidePhoto(
  url: string | null,
): Promise<string | null> {
  if (!url) return null;
  try {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.src = url;
    await image.decode();

    // Match the 3:4 photo slots in the deck and normalize to an image format
    // that PowerPoint and PDF both handle offline.
    const canvas = document.createElement("canvas");
    canvas.width = 540;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const scale = Math.max(
      canvas.width / image.naturalWidth,
      canvas.height / image.naturalHeight,
    );
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    context.drawImage(
      image,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height,
    );
    return canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    return null;
  }
}
