import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import polygonClipping from "polygon-clipping";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const artifactRoot = path.resolve(__dirname, "..");
const terrainDir = path.join(
  artifactRoot,
  "src/pages/flying-world/terrain-data",
);
const currentHydroPath = path.join(terrainDir, "island-home-hydro.json");
const outputDemPath = path.join(terrainDir, "expanded-island-home-dem.i16.bin");
const outputHydroPath = path.join(terrainDir, "expanded-island-home-hydro.json");
const outputMeshDemPath = path.join(terrainDir, "expanded-island-home-mesh-dem.i16.bin");

const USGS_3DHP_WATERBODY =
  "https://3dhp.nationalmap.gov/arcgis/rest/services/usgs_3dhp_all/FeatureServer/60/query";
const USGS_3DEP_EXPORT =
  "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";

const INNER_HALF_SPAN = 6_000;
const OUTER_HALF_SPAN = 30_000;
const DEM_GRID_WIDTH = 513;
const DEM_HEIGHT_SCALE_METERS = 0.1;
const TERRAIN_GRID_WIDTH = 437;
const TERRAIN_TRANSITION_SEGMENTS = 24;
const TERRAIN_OUTER_EDGE_METERS = 10_200;
const TERRAIN_OUTER_STEP_METERS = 300;
const TERRAIN_TRANSITION_BAND_METERS = 1_500;
const TERRAIN_BANK_BEVEL_METERS = 15;
const WATER_BUCKET_METERS = 1000;

const outerBounds = {
  xmin: -OUTER_HALF_SPAN,
  ymin: -OUTER_HALF_SPAN,
  xmax: OUTER_HALF_SPAN,
  ymax: OUTER_HALF_SPAN,
};
const innerBounds = {
  xmin: -INNER_HALF_SPAN,
  ymin: -INNER_HALF_SPAN,
  xmax: INNER_HALF_SPAN,
  ymax: INNER_HALF_SPAN,
};

function polygonForBounds(bounds) {
  return [[[
    [bounds.xmin, bounds.ymin],
    [bounds.xmax, bounds.ymin],
    [bounds.xmax, bounds.ymax],
    [bounds.xmin, bounds.ymax],
    [bounds.xmin, bounds.ymin],
  ]]];
}

const outerClip = polygonForBounds(outerBounds);
const innerClip = polygonForBounds(innerBounds);
const outerBand = polygonClipping.difference(outerClip, innerClip);

async function fetchJson(url, params) {
  const target = new URL(url);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, String(value));
  }
  const response = await fetch(target);
  if (!response.ok) {
    throw new Error(`Map source request failed (${response.status}).`);
  }
  return response.json();
}

function readTiffValues(buffer) {
  const littleEndian = buffer[0] === 0x49 && buffer[1] === 0x49;
  const bigEndian = buffer[0] === 0x4d && buffer[1] === 0x4d;
  if (!littleEndian && !bigEndian) throw new Error("Unsupported DEM TIFF byte order.");

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const u16 = offset => view.getUint16(offset, littleEndian);
  const u32 = offset => view.getUint32(offset, littleEndian);
  const readValues = (entryOffset, type, count) => {
    const bytesPerValue = type === 3 ? 2 : type === 4 ? 4 : 0;
    if (!bytesPerValue) throw new Error(`Unsupported DEM TIFF field type ${type}.`);
    const valueOffset = count * bytesPerValue <= 4
      ? entryOffset + 8
      : u32(entryOffset + 8);
    return Array.from({ length: count }, (_, index) => (
      type === 3
        ? view.getUint16(valueOffset + index * bytesPerValue, littleEndian)
        : view.getUint32(valueOffset + index * bytesPerValue, littleEndian)
    ));
  };

  if (u16(2) !== 42) throw new Error("Unsupported DEM TIFF format.");
  const ifdOffset = u32(4);
  const entryCount = u16(ifdOffset);
  const tags = new Map();
  for (let index = 0; index < entryCount; index += 1) {
    const entryOffset = ifdOffset + 2 + index * 12;
    const tag = u16(entryOffset);
    if (![256, 257, 258, 259, 322, 323, 324, 339].includes(tag)) continue;
    const type = u16(entryOffset + 2);
    const count = u32(entryOffset + 4);
    tags.set(tag, readValues(entryOffset, type, count));
  }

  const width = tags.get(256)?.[0];
  const height = tags.get(257)?.[0];
  const bitsPerSample = tags.get(258)?.[0];
  const compression = tags.get(259)?.[0];
  const tileWidth = tags.get(322)?.[0];
  const tileHeight = tags.get(323)?.[0];
  const tileOffsets = tags.get(324);
  const sampleFormat = tags.get(339)?.[0];
  if (width !== DEM_GRID_WIDTH || height !== DEM_GRID_WIDTH
    || bitsPerSample !== 32 || compression !== 1 || sampleFormat !== 3
    || !tileWidth || !tileHeight || !tileOffsets?.length) {
    throw new Error("The 3DEP export did not match the expected tiled float DEM.");
  }

  const tilesAcross = Math.ceil(width / tileWidth);
  const tilesDown = Math.ceil(height / tileHeight);
  if (tileOffsets.length !== tilesAcross * tilesDown) {
    throw new Error("The 3DEP DEM tile index is incomplete.");
  }

  const raster = new Float32Array(width * height);
  let tileIndex = 0;
  for (let tileY = 0; tileY < tilesDown; tileY += 1) {
    for (let tileX = 0; tileX < tilesAcross; tileX += 1) {
      const tileOffset = tileOffsets[tileIndex++];
      for (let pixelY = 0; pixelY < tileHeight; pixelY += 1) {
        for (let pixelX = 0; pixelX < tileWidth; pixelX += 1) {
          const x = tileX * tileWidth + pixelX;
          const y = tileY * tileHeight + pixelY;
          if (x >= width || y >= height) continue;
          raster[y * width + x] = view.getFloat32(
            tileOffset + (pixelY * tileWidth + pixelX) * 4,
            littleEndian,
          );
        }
      }
    }
  }
  return { width, height, raster };
}

function sampleDem(dem, x, northingOffset) {
  const column = (x + OUTER_HALF_SPAN) / (OUTER_HALF_SPAN * 2) * (dem.width - 1);
  const row = (OUTER_HALF_SPAN - northingOffset)
    / (OUTER_HALF_SPAN * 2) * (dem.height - 1);
  const x0 = Math.max(0, Math.min(dem.width - 1, Math.floor(column)));
  const y0 = Math.max(0, Math.min(dem.height - 1, Math.floor(row)));
  const x1 = Math.min(dem.width - 1, x0 + 1);
  const y1 = Math.min(dem.height - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, column - x0));
  const ty = Math.max(0, Math.min(1, row - y0));
  const a = dem.raster[y0 * dem.width + x0];
  const b = dem.raster[y0 * dem.width + x1];
  const c = dem.raster[y1 * dem.width + x0];
  const d = dem.raster[y1 * dem.width + x1];
  if (![a, b, c, d].every(Number.isFinite)) return null;
  return (1 - ty) * ((1 - tx) * a + tx * b) + ty * ((1 - tx) * c + tx * d);
}

function tiffToCompactDem(dem, baseElevationMeters) {
  const samples = new Int16Array(dem.width * dem.height);
  let minimum = Infinity;
  let maximum = -Infinity;
  for (let sourceRow = 0; sourceRow < dem.height; sourceRow += 1) {
    const outputRow = dem.height - sourceRow - 1;
    for (let column = 0; column < dem.width; column += 1) {
      const elevation = dem.raster[sourceRow * dem.width + column];
      if (!Number.isFinite(elevation) || elevation < -500 || elevation > 10_000) {
        throw new Error(`Invalid 3DEP elevation sample at ${column},${sourceRow}.`);
      }
      const relativeDecimeters = Math.round(
        (elevation - baseElevationMeters) / DEM_HEIGHT_SCALE_METERS,
      );
      if (relativeDecimeters < -32768 || relativeDecimeters > 32767) {
        throw new Error("The expanded DEM exceeds its compact elevation range.");
      }
      samples[outputRow * dem.width + column] = relativeDecimeters;
      minimum = Math.min(minimum, elevation);
      maximum = Math.max(maximum, elevation);
    }
  }
  return { bytes: Buffer.from(samples.buffer), minimum, maximum };
}

function featureIds(geojson) {
  return [...new Set(geojson.objectIds || [])].sort((a, b) => a - b);
}

async function queryFeatureIds(bounds) {
  const response = await fetchJson(USGS_3DHP_WATERBODY, {
    where: "1=1",
    geometry: [
      bounds.xmin + 240_851.057,
      bounds.ymin + 3_983_755.495,
      bounds.xmax + 240_851.057,
      bounds.ymax + 3_983_755.495,
    ].join(","),
    geometryType: "esriGeometryEnvelope",
    inSR: 26917,
    spatialRel: "esriSpatialRelIntersects",
    returnIdsOnly: true,
    f: "json",
  });
  return featureIds(response);
}

async function fetchWaterFeatures(ids, maxAllowableOffset) {
  const features = [];
  const chunkSize = 35;
  for (let index = 0; index < ids.length; index += chunkSize) {
    const response = await fetchJson(USGS_3DHP_WATERBODY, {
      objectIds: ids.slice(index, index + chunkSize).join(","),
      outSR: 26917,
      outFields: "OBJECTID,id3dhp,gnisidlabel,featuretypelabel,areasqkm,workunitid",
      returnGeometry: true,
      returnZ: true,
      maxAllowableOffset,
      f: "geojson",
    });
    if (!Array.isArray(response.features)) {
      throw new Error("The USGS river response was missing its feature list.");
    }
    features.push(...response.features);
  }
  return features;
}

function toMultiPolygon(feature, centerEasting, centerNorthing) {
  const coordinates = feature.geometry?.coordinates;
  if (!coordinates) return [];
  const polygons = feature.geometry.type === "Polygon" ? [coordinates] : coordinates;
  return polygons.map(polygon => polygon.map(ring => ring.map(point => [
    point[0] - centerEasting,
    point[1] - centerNorthing,
  ])));
}

function sourceRings(feature, centerEasting, centerNorthing) {
  const coordinates = feature.geometry?.coordinates;
  if (!coordinates) return [];
  const polygons = feature.geometry.type === "Polygon" ? [coordinates] : coordinates;
  return polygons.flatMap(polygon => polygon.map(ring => ring.map(point => ({
    x: point[0] - centerEasting,
    y: point[1] - centerNorthing,
    elevation: Number.isFinite(point[2]) && point[2] > 0 ? point[2] : null,
  }))));
}

function nearestSourceElevation(x, y, rings) {
  let bestDistance = Infinity;
  let bestElevation = null;
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lengthSquared));
      const closestX = a.x + t * dx;
      const closestY = a.y + t * dy;
      const distanceSquared = (x - closestX) ** 2 + (y - closestY) ** 2;
      if (distanceSquared >= bestDistance) continue;
      const elevationA = a.elevation;
      const elevationB = b.elevation;
      if (elevationA === null && elevationB === null) continue;
      bestDistance = distanceSquared;
      bestElevation = elevationA === null
        ? elevationB
        : elevationB === null
          ? elevationA
          : elevationA + (elevationB - elevationA) * t;
    }
  }
  return bestElevation;
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function clipFeature(
  feature,
  region,
  dem,
  baseElevationMeters,
  centerEasting,
  centerNorthing,
  knownFortLoudounElevationMeters,
) {
  const source = toMultiPolygon(feature, centerEasting, centerNorthing);
  if (!source.length) return [];
  const clipped = polygonClipping.intersection(source, region);
  if (!clipped?.length) return [];

  const rings = sourceRings(feature, centerEasting, centerNorthing);
  const sourceZs = rings.flatMap(ring => ring.map(point => point.elevation).filter(Number.isFinite));
  const isLake = feature.properties.featuretypelabel === "Lake";
  const isFortLoudoun = feature.properties.gnisidlabel === "Fort Loudoun Lake";
  const fallbackLevels = rings.flatMap(ring => ring.map(point => {
    if (point.x < -OUTER_HALF_SPAN || point.x > OUTER_HALF_SPAN
      || point.y < -OUTER_HALF_SPAN || point.y > OUTER_HALF_SPAN) return null;
    return sampleDem(dem, point.x, point.y);
  })).filter(Number.isFinite);
  const lakeLevel = sourceZs.length ? null : isFortLoudoun
    ? knownFortLoudounElevationMeters
    : median(fallbackLevels);

  return clipped.map(polygon => polygon.map(ring => ring.map(([x, northingOffset]) => {
    let elevation = nearestSourceElevation(x, northingOffset, rings);
    if (!Number.isFinite(elevation)) {
      elevation = isLake && Number.isFinite(lakeLevel)
        ? lakeLevel
        : sampleDem(dem, x, northingOffset);
    }
    if (!Number.isFinite(elevation)) {
      throw new Error(`Could not assign elevation to ${feature.properties.gnisidlabel || "water"} geometry.`);
    }
    return [
      Number(x.toFixed(1)),
      Number((-northingOffset).toFixed(1)),
      Number((elevation - baseElevationMeters).toFixed(2)),
    ];
  })));
}

function serializableFeature(feature, polygons) {
  return {
    id: feature.properties.OBJECTID,
    name: feature.properties.gnisidlabel || feature.properties.featuretypelabel || "Water",
    type: feature.properties.featuretypelabel || "Water",
    areaSqKm: feature.properties.areasqkm,
    polygons,
  };
}

function createTerrainAxis() {
  const innerHalf = INNER_HALF_SPAN;
  const outerHalf = OUTER_HALF_SPAN;
  const transitionLength = TERRAIN_OUTER_EDGE_METERS - innerHalf;
  const coreStep = INNER_HALF_SPAN * 2 / 256;
  const desiredSteps = Array.from({ length: TERRAIN_TRANSITION_SEGMENTS }, (_, index) => {
    const t = (index + 0.5) / TERRAIN_TRANSITION_SEGMENTS;
    const eased = t * t * (3 - 2 * t);
    return coreStep + (TERRAIN_OUTER_STEP_METERS - coreStep) * eased;
  });
  const transitionScale = transitionLength / desiredSteps.reduce((sum, step) => sum + step, 0);
  const transition = [innerHalf];
  for (const step of desiredSteps) {
    transition.push(transition[transition.length - 1] + step * transitionScale);
  }
  transition[transition.length - 1] = TERRAIN_OUTER_EDGE_METERS;

  const outerSteps = Math.round((outerHalf - TERRAIN_OUTER_EDGE_METERS) / TERRAIN_OUTER_STEP_METERS);
  const negativeOuter = Array.from(
    { length: outerSteps + 1 },
    (_, index) => -outerHalf + index * TERRAIN_OUTER_STEP_METERS,
  );
  const negativeTransition = transition.slice(1, -1).reverse().map(value => -value);
  const core = Array.from({ length: 257 }, (_, index) => -innerHalf + index * coreStep);
  const positiveTransition = transition.slice(1);
  const positiveOuter = Array.from(
    { length: outerSteps },
    (_, index) => TERRAIN_OUTER_EDGE_METERS + (index + 1) * TERRAIN_OUTER_STEP_METERS,
  );
  const axis = [...negativeOuter, ...negativeTransition, ...core, ...positiveTransition, ...positiveOuter];
  if (axis.length !== TERRAIN_GRID_WIDTH) {
    throw new Error(`Expanded terrain axis has ${axis.length} samples, expected ${TERRAIN_GRID_WIDTH}.`);
  }
  return axis;
}

function sampleInnerDem(buffer, x, z) {
  const width = 257;
  const segments = width - 1;
  const gridX = Math.max(0, Math.min(segments, (x + INNER_HALF_SPAN) / (INNER_HALF_SPAN * 2) * segments));
  const gridZ = Math.max(0, Math.min(segments, (z + INNER_HALF_SPAN) / (INNER_HALF_SPAN * 2) * segments));
  const column = Math.min(segments - 1, Math.floor(gridX));
  const row = Math.min(segments - 1, Math.floor(gridZ));
  const tx = gridX - column;
  const tz = gridZ - row;
  const sourceRowA = segments - row;
  const sourceRowB = segments - row - 1;
  const read = (sourceRow, sourceColumn) => buffer.readInt16LE((sourceRow * width + sourceColumn) * 2) * 0.1;
  const a = read(sourceRowA, column);
  const b = read(sourceRowA, column + 1);
  const c = read(sourceRowB, column);
  const d = read(sourceRowB, column + 1);
  return tx + tz <= 1
    ? a + tx * (b - a) + tz * (c - a)
    : (1 - tz) * b + (1 - tx) * c + (tx + tz - 1) * d;
}

function createWaterCutBuckets(waterFeatures) {
  const bucketCount = Math.ceil((OUTER_HALF_SPAN * 2) / WATER_BUCKET_METERS);
  const buckets = new Map();
  for (const feature of waterFeatures) {
    for (const rings of feature.polygons) {
      const outer = rings[0];
      if (!outer || outer.length < 4) continue;
      const polygon = {
        rings,
        minX: Math.min(...outer.map(point => point[0])),
        minZ: Math.min(...outer.map(point => point[1])),
        maxX: Math.max(...outer.map(point => point[0])),
        maxZ: Math.max(...outer.map(point => point[1])),
        minimumWaterHeight: Math.min(...outer.map(point => point[2])),
      };
      const margin = TERRAIN_OUTER_STEP_METERS;
      const minColumn = Math.max(0, Math.floor((polygon.minX - margin + OUTER_HALF_SPAN) / WATER_BUCKET_METERS));
      const maxColumn = Math.min(bucketCount - 1, Math.floor((polygon.maxX + margin + OUTER_HALF_SPAN) / WATER_BUCKET_METERS));
      const minRow = Math.max(0, Math.floor((polygon.minZ - margin + OUTER_HALF_SPAN) / WATER_BUCKET_METERS));
      const maxRow = Math.min(bucketCount - 1, Math.floor((polygon.maxZ + margin + OUTER_HALF_SPAN) / WATER_BUCKET_METERS));
      for (let row = minRow; row <= maxRow; row += 1) {
        for (let column = minColumn; column <= maxColumn; column += 1) {
          const key = row * bucketCount + column;
          const bucket = buckets.get(key);
          if (bucket) bucket.push(polygon);
          else buckets.set(key, [polygon]);
        }
      }
    }
  }
  return { buckets, bucketCount };
}

function analyzeWaterRing(ring, x, z) {
  let inside = false;
  let minDistanceSquared = Infinity;
  let edgeHeight = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    if ((a[1] > z) !== (b[1] > z)) {
      const crossingX = a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
      if (x < crossingX) inside = !inside;
    }
    const isMapSeam = (
      Math.abs(Math.abs(a[0]) - INNER_HALF_SPAN) < 1
      && Math.abs(Math.abs(b[0]) - INNER_HALF_SPAN) < 1
    ) || (
      Math.abs(Math.abs(a[1]) - INNER_HALF_SPAN) < 1
      && Math.abs(Math.abs(b[1]) - INNER_HALF_SPAN) < 1
    );
    if (isMapSeam) continue;

    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared > 0
      ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / lengthSquared))
      : 0;
    const nearestX = a[0] + dx * t;
    const nearestZ = a[1] + dz * t;
    const distanceSquared = (x - nearestX) ** 2 + (z - nearestZ) ** 2;
    if (distanceSquared < minDistanceSquared) {
      minDistanceSquared = distanceSquared;
      edgeHeight = a[2] + (b[2] - a[2]) * t;
    }
  }
  return { inside, distance: Math.sqrt(minDistanceSquared), edgeHeight };
}

function carveTerrainBank(height, x, z, cellSize, polygons) {
  let result = height;
  for (const polygon of polygons) {
    const bevelWidth = Math.max(TERRAIN_BANK_BEVEL_METERS, cellSize);
    if (x < polygon.minX - bevelWidth || x > polygon.maxX + bevelWidth
      || z < polygon.minZ - bevelWidth || z > polygon.maxZ + bevelWidth) continue;
    const outer = analyzeWaterRing(polygon.rings[0], x, z);
    let inside = outer.inside;
    let nearest = outer;
    for (const hole of polygon.rings.slice(1)) {
      const analysis = analyzeWaterRing(hole, x, z);
      if (analysis.inside) inside = false;
      if (analysis.distance < nearest.distance) nearest = analysis;
    }
    if (inside) {
      result = Math.min(result, polygon.minimumWaterHeight - 1.5);
    } else if (nearest.distance < bevelWidth) {
      const target = Math.min(result, nearest.edgeHeight - 0.05);
      const t = Math.max(0, Math.min(1, nearest.distance / bevelWidth));
      const smooth = t * t * (3 - 2 * t);
      result += (target - result) * (1 - smooth);
    }
  }
  return result;
}

function createTerrainMeshDem(outerDem, innerDemBuffer, currentHydro, hydroBundle) {
  const axis = createTerrainAxis();
  const { buckets, bucketCount } = createWaterCutBuckets([
    ...hydroBundle.innerWaterFeatures,
    ...hydroBundle.outerWaterFeatures,
  ]);
  const grid = new Int16Array(TERRAIN_GRID_WIDTH * TERRAIN_GRID_WIDTH);
  let minimum = Infinity;
  let maximum = -Infinity;
  for (let row = 0; row < TERRAIN_GRID_WIDTH; row += 1) {
    const z = axis[row];
    for (let column = 0; column < TERRAIN_GRID_WIDTH; column += 1) {
      const x = axis[column];
      const outerElevation = sampleDem(outerDem, x, -z);
      const innerHeight = sampleInnerDem(
        innerDemBuffer,
        Math.max(-INNER_HALF_SPAN, Math.min(INNER_HALF_SPAN, x)),
        Math.max(-INNER_HALF_SPAN, Math.min(INNER_HALF_SPAN, z)),
      );
      const distance = Math.max(Math.abs(x), Math.abs(z)) - INNER_HALF_SPAN;
      const transitionT = Math.max(
        0,
        Math.min(1, distance / TERRAIN_TRANSITION_BAND_METERS),
      );
      const transitionBlend = transitionT * transitionT * (3 - 2 * transitionT);
      let height = distance <= 0
        ? innerHeight
        : innerHeight
          + (outerElevation - currentHydro.baseElevationMeters - innerHeight) * transitionBlend;
      const bucketColumn = Math.max(0, Math.min(
        bucketCount - 1,
        Math.floor((x + OUTER_HALF_SPAN) / WATER_BUCKET_METERS),
      ));
      const bucketRow = Math.max(0, Math.min(
        bucketCount - 1,
        Math.floor((z + OUTER_HALF_SPAN) / WATER_BUCKET_METERS),
      ));
      const nearby = buckets.get(bucketRow * bucketCount + bucketColumn);
      if (nearby?.length) {
        const spacingX = Math.max(
          axis[column] - axis[Math.max(column - 1, 0)],
          axis[Math.min(column + 1, axis.length - 1)] - axis[column],
        );
        const spacingZ = Math.max(
          axis[row] - axis[Math.max(row - 1, 0)],
          axis[Math.min(row + 1, axis.length - 1)] - axis[row],
        );
        height = carveTerrainBank(height, x, z, Math.max(spacingX, spacingZ), nearby);
      }
      const absoluteHeight = currentHydro.baseElevationMeters + height;
      minimum = Math.min(minimum, absoluteHeight);
      maximum = Math.max(maximum, absoluteHeight);
      grid[row * TERRAIN_GRID_WIDTH + column] = Math.round(height / 0.1);
    }
  }
  return {
    bytes: Buffer.from(grid.buffer),
    axis: axis.map(value => Number(value.toFixed(3))),
    minimum,
    maximum,
  };
}

async function main() {
  const currentHydro = JSON.parse(await fs.readFile(currentHydroPath, "utf8"));
  const centerEasting = currentHydro.centerEastingMeters;
  const centerNorthing = currentHydro.centerNorthingMeters;
  const baseElevationMeters = currentHydro.baseElevationMeters;
  const mapBounds = {
    xmin: centerEasting - OUTER_HALF_SPAN,
    ymin: centerNorthing - OUTER_HALF_SPAN,
    xmax: centerEasting + OUTER_HALF_SPAN,
    ymax: centerNorthing + OUTER_HALF_SPAN,
  };

  console.log("Fetching the matching 60 km 3DEP elevation mosaic…");
  const demQuery = await fetchJson(USGS_3DEP_EXPORT, {
    bbox: [mapBounds.xmin, mapBounds.ymin, mapBounds.xmax, mapBounds.ymax].join(","),
    bboxSR: 26917,
    imageSR: 26917,
    size: `${DEM_GRID_WIDTH},${DEM_GRID_WIDTH}`,
    format: "tiff",
    pixelType: "F32",
    renderingRule: JSON.stringify({ rasterFunction: "None" }),
    interpolation: "RSP_BilinearInterpolation",
    f: "json",
  });
  if (!demQuery.href) throw new Error("The 3DEP export did not return a DEM file.");
  const demResponse = await fetch(demQuery.href);
  if (!demResponse.ok) throw new Error("The 3DEP elevation file could not be downloaded.");
  const dem = readTiffValues(Buffer.from(await demResponse.arrayBuffer()));
  const compactDem = tiffToCompactDem(dem, baseElevationMeters);
  await fs.writeFile(outputDemPath, compactDem.bytes);
  console.log(
    `Saved ${dem.width}² elevation samples (${compactDem.minimum.toFixed(1)}–${compactDem.maximum.toFixed(1)} m).`,
  );

  const coreIds = await queryFeatureIds(innerBounds);
  const outerIds = await queryFeatureIds(outerBounds);
  console.log(`Fetching ${coreIds.length} center and ${outerIds.length} surrounding water features…`);
  const [coreFeatures, outerFeatures] = await Promise.all([
    fetchWaterFeatures(coreIds, 5),
    fetchWaterFeatures(outerIds, 5),
  ]);
  const coreById = new Map(coreFeatures.map(feature => [feature.properties.OBJECTID, feature]));
  const outerById = new Map(outerFeatures.map(feature => [feature.properties.OBJECTID, feature]));
  const allIds = [...new Set([...coreIds, ...outerIds])];
  const innerWaterFeatures = [];
  const outerWaterFeatures = [];
  const sourceForId = new Map();

  for (const id of allIds) {
    const feature = coreById.get(id) || outerById.get(id);
    if (!feature?.geometry) continue;
    sourceForId.set(id, {
      areaSqKm: feature.properties.areasqkm,
      sourceDetail: coreById.has(id) ? 5 : 25,
    });

    if (coreById.has(id)) {
      const innerPolygons = clipFeature(
        feature,
        innerClip,
        dem,
        baseElevationMeters,
        centerEasting,
        centerNorthing,
        currentHydro.waterSurfaceElevationMeters,
      );
      if (innerPolygons.length) {
        innerWaterFeatures.push(serializableFeature(feature, innerPolygons));
      }
    }

    const outerPolygons = clipFeature(
      feature,
      outerBand,
      dem,
      baseElevationMeters,
      centerEasting,
      centerNorthing,
      currentHydro.waterSurfaceElevationMeters,
    );
    if (outerPolygons.length) {
      outerWaterFeatures.push(serializableFeature(feature, outerPolygons));
    }
  }

  const hydroBundle = {
    title: "Expanded Island Home terrain and hydrography",
    source: {
      hydrography: "USGS 3D Hydrography Program, Waterbody layer 60",
      elevation: "USGS 3DEP Elevation ImageServer, raw elevation raster function",
      hydroQuery: USGS_3DHP_WATERBODY,
      demQuery: USGS_3DEP_EXPORT,
      queryDate: new Date().toISOString().slice(0, 10),
      horizontalCrs: "EPSG:26917",
      verticalUnits: "meters",
      waterAreaFilterSqKm: null,
      innerSimplificationMeters: 5,
      outerSimplificationMeters: 5,
      license: "U.S. government public-domain data; source attribution retained.",
    },
    centerEastingMeters: centerEasting,
    centerNorthingMeters: centerNorthing,
    centerLatitude: currentHydro.centerLatitude,
    centerLongitude: currentHydro.centerLongitude,
    baseElevationMeters,
    innerSpanMeters: INNER_HALF_SPAN * 2,
    outerSpanMeters: OUTER_HALF_SPAN * 2,
    demWidth: DEM_GRID_WIDTH,
    demHeight: DEM_GRID_WIDTH,
    demHeightScaleMeters: DEM_HEIGHT_SCALE_METERS,
    demMinimumMeters: compactDem.minimum,
    demMaximumMeters: compactDem.maximum,
    innerWaterFeatures,
    outerWaterFeatures,
    fetchedFeatureCount: sourceForId.size,
  };
  const existingInnerDem = await fs.readFile(path.join(terrainDir, "island-home-dem.i16.bin"));
  const meshDem = createTerrainMeshDem(dem, existingInnerDem, currentHydro, hydroBundle);
  hydroBundle.meshGridWidth = TERRAIN_GRID_WIDTH;
  hydroBundle.terrainGridCoordinatesMeters = meshDem.axis;
  hydroBundle.meshHeightScaleMeters = DEM_HEIGHT_SCALE_METERS;
  hydroBundle.meshMinimumElevationMeters = meshDem.minimum;
  hydroBundle.meshMaximumElevationMeters = meshDem.maximum;
  hydroBundle.bankCarveMeters = 1.5;
  hydroBundle.bankBevelMeters = TERRAIN_BANK_BEVEL_METERS;
  await fs.writeFile(outputMeshDemPath, meshDem.bytes);
  await fs.writeFile(outputHydroPath, `${JSON.stringify(hydroBundle)}\n`);
  console.log(
    `Saved ${innerWaterFeatures.length} inner and ${outerWaterFeatures.length} outer water features.`,
  );
  console.log(
    `DEM bytes: ${compactDem.bytes.length}; mesh bytes: ${meshDem.bytes.length}; `
    + `hydro bytes: ${(await fs.stat(outputHydroPath)).size}.`,
  );
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
