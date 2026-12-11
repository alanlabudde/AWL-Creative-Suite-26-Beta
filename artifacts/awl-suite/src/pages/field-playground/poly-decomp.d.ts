declare module "poly-decomp" {
  const decomp: {
    quickDecomp(polygon: number[][]): number[][][];
    makeCCW(polygon: number[][]): boolean;
    removeCollinearPoints(polygon: number[][], threshold: number): number;
    removeDuplicatePoints(polygon: number[][], precision: number): void;
  };
  export default decomp;
}
