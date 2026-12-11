export type PureLeniaPhotoSample = {
  width: number;
  height: number;
  meanLuminance: Float32Array;
  localContrast: Float32Array;
  colors: Uint8Array;
};

export function samplePureLeniaPhoto(
  image: HTMLImageElement,
  width: number,
  height: number,
): PureLeniaPhotoSample {
  const sourceWidth = image.naturalWidth;
  const sourceHeight = image.naturalHeight;
  if (!sourceWidth || !sourceHeight || width <= 0 || height <= 0) {
    throw new Error("The selected image or LENIA grid has no usable dimensions.");
  }

  const targetAspect = width / height;
  const sourceAspect = sourceWidth / sourceHeight;
  let cropX = 0;
  let cropY = 0;
  let cropWidth = sourceWidth;
  let cropHeight = sourceHeight;

  if (sourceAspect > targetAspect) {
    cropWidth = sourceHeight * targetAspect;
    cropX = (sourceWidth - cropWidth) / 2;
  } else if (sourceAspect < targetAspect) {
    cropHeight = sourceWidth / targetAspect;
    cropY = (sourceHeight - cropHeight) / 2;
  }

  const rasterWidth = Math.max(width, Math.ceil(cropWidth));
  const rasterHeight = Math.max(height, Math.ceil(cropHeight));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Unable to prepare the photo for LENIA.");

  const meanLuminance = new Float32Array(width * height);
  const localContrast = new Float32Array(width * height);
  const colors = new Uint8Array(width * height * 3);
  const luminanceSums = new Float64Array(width * height);
  const redSums = new Float64Array(width * height);
  const greenSums = new Float64Array(width * height);
  const blueSums = new Float64Array(width * height);
  const sampleCounts = new Uint32Array(width * height);
  const minimumLuminance = new Float32Array(width * height);
  const maximumLuminance = new Float32Array(width * height);
  const minimumColors = new Uint8Array(width * height * 3);
  const maximumColors = new Uint8Array(width * height * 3);
  minimumLuminance.fill(1);

  const rowsPerPass = Math.min(256, rasterHeight);
  canvas.width = rasterWidth;
  canvas.height = rowsPerPass;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  for (let rasterY = 0; rasterY < rasterHeight; rasterY += rowsPerPass) {
    const stripHeight = Math.min(rowsPerPass, rasterHeight - rasterY);
    if (canvas.height !== stripHeight) canvas.height = stripHeight;
    context.fillStyle = "#000";
    context.fillRect(0, 0, rasterWidth, stripHeight);

    const sourceTop = cropY + rasterY / rasterHeight * cropHeight;
    const sourceBottom = cropY + (rasterY + stripHeight) / rasterHeight * cropHeight;
    context.drawImage(
      image,
      cropX,
      sourceTop,
      cropWidth,
      sourceBottom - sourceTop,
      0,
      0,
      rasterWidth,
      stripHeight,
    );

    const pixels = context.getImageData(0, 0, rasterWidth, stripHeight).data;
    for (let y = 0; y < stripHeight; y += 1) {
      const cellY = Math.min(
        height - 1,
        Math.floor((rasterY + y + 0.5) * height / rasterHeight),
      );
      for (let x = 0; x < rasterWidth; x += 1) {
        const pixelIndex = (y * rasterWidth + x) * 4;
        const alpha = pixels[pixelIndex + 3] / 255;
        const red = Math.round(pixels[pixelIndex] * alpha);
        const green = Math.round(pixels[pixelIndex + 1] * alpha);
        const blue = Math.round(pixels[pixelIndex + 2] * alpha);
        const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
        const cellX = Math.min(width - 1, Math.floor((x + 0.5) * width / rasterWidth));
        const cellIndex = cellY * width + cellX;
        const colorIndex = cellIndex * 3;

        sampleCounts[cellIndex] += 1;
        luminanceSums[cellIndex] += luminance;
        redSums[cellIndex] += red;
        greenSums[cellIndex] += green;
        blueSums[cellIndex] += blue;

        if (luminance < minimumLuminance[cellIndex]) {
          minimumLuminance[cellIndex] = luminance;
          minimumColors[colorIndex] = red;
          minimumColors[colorIndex + 1] = green;
          minimumColors[colorIndex + 2] = blue;
        }
        if (luminance > maximumLuminance[cellIndex]) {
          maximumLuminance[cellIndex] = luminance;
          maximumColors[colorIndex] = red;
          maximumColors[colorIndex + 1] = green;
          maximumColors[colorIndex + 2] = blue;
        }
      }
    }
  }

  for (let index = 0; index < width * height; index += 1) {
    const count = sampleCounts[index];
    if (count === 0) continue;

    const average = luminanceSums[index] / count;
    const minimum = minimumLuminance[index];
    const maximum = maximumLuminance[index];
    meanLuminance[index] = average;
    localContrast[index] = Math.max(0, maximum - minimum);

    const colorIndex = index * 3;
    if (maximum - minimum > 0.08) {
      const chooseMaximum = Math.abs(maximum - average) >= Math.abs(average - minimum);
      const featureColor = chooseMaximum ? maximumColors : minimumColors;
      colors[colorIndex] = featureColor[colorIndex];
      colors[colorIndex + 1] = featureColor[colorIndex + 1];
      colors[colorIndex + 2] = featureColor[colorIndex + 2];
    } else {
      colors[colorIndex] = Math.round(redSums[index] / count);
      colors[colorIndex + 1] = Math.round(greenSums[index] / count);
      colors[colorIndex + 2] = Math.round(blueSums[index] / count);
    }
  }

  return { width, height, meanLuminance, localContrast, colors };
}

export function createPureLeniaPhotoSeed(
  sample: PureLeniaPhotoSample,
  detailBoost: number,
): Float32Array {
  const blend = Math.max(0, Math.min(1, detailBoost));
  const field = new Float32Array(sample.width * sample.height);
  for (let index = 0; index < field.length; index += 1) {
    const average = sample.meanLuminance[index] ?? 0;
    const contrast = sample.localContrast[index] ?? 0;
    field[index] = Math.max(0, Math.min(1, average * (1 - blend) + contrast * blend));
  }
  return field;
}