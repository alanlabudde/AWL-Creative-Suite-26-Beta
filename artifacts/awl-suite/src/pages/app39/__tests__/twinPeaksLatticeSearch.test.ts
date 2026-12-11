import { searchTwinPeaksSubdivision } from '@/twin-peaks-lattice-search';

let failures = 0;
function check(name: string, condition: boolean) {
  if (condition) console.log(`PASS ${name}`);
  else {
    console.error(`FAIL ${name}`);
    failures += 1;
  }
}

const result = searchTwinPeaksSubdivision({
  childCount: 5,
  allowMirroring: true,
  maxSearchStates: 50_000,
});

check('finds the source-backed five-child Twin Peaks split', result.status === 'found');
if (result.status === 'found') {
  check('retains every exact fit found in the bounded search', result.solutions.length === 1);
  check('reports when the bounded placement search is complete', result.searchComplete);
  check('uses the expected three size classes', result.children.map(child => child.scaleEighths).sort((a, b) => b - a).join(',') === '6,4,2,2,2');
  check('uses two reflected placements', result.children.filter(child => child.mirrored).length === 2);
  check('keeps every output vertex on the 1/16 triangular grid', result.children.every(child =>
    child.vertices.every(point => {
      const v = 2 * point.y / Math.sqrt(3);
      const u = point.x - v / 2;
      return Math.abs(u * 16 - Math.round(u * 16)) < 1e-8
        && Math.abs(v * 16 - Math.round(v * 16)) < 1e-8;
    }),
  ));
  check('does not depend on a slow animation loop', result.placementsTried < 50_000);
}

if (failures > 0) process.exitCode = 1;
