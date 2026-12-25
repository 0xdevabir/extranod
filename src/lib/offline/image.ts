const LONGEST = 2048;

export class UnreadablePhoto extends Error {
  constructor() {
    super("This photo type can't be read here. Take it with the camera button instead.");
  }
}

async function decode(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
    } catch {
      // Some phones can only read their own photo type through an <img>.
    }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new UnreadablePhoto();
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
}

/** Turns a photo upright, makes it at most 2048 px, and saves it as JPEG. */
export async function preparePhoto(bytes: ArrayBuffer, type: string): Promise<ArrayBuffer> {
  const image = await decode(new Blob([bytes], { type }));
  try {
    const scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const draw = canvas.getContext("2d");
    if (!draw) throw new UnreadablePhoto();
    // Clear parts of a PNG would turn black in a JPEG.
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(image.source, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    // iPhones run out of canvas memory if old canvases keep their size.
    canvas.width = canvas.height = 0;
    if (!blob) throw new UnreadablePhoto();
    return await blob.arrayBuffer();
  } finally {
    image.done();
  }
}
