export function derivatives(state: number[], lengths: number[], g: number): number[] {
  const n = lengths.length;
  const dtheta = state.slice(n);
  const domega = new Array(n).fill(0);

  for (let i = 0; i < n; i++) {
    domega[i] = -(g / lengths[i]) * Math.sin(state[i]);
    if (i > 0) {
      domega[i] += 0.1 * Math.sin(state[i - 1] - state[i]);
    }
  }
  return dtheta.concat(domega);
}

export function derivativesCoupled(state: number[], lengths: number[], g: number): number[] {
  const n = lengths.length;
  const theta = state.slice(0, n);
  const omega = state.slice(n);

  const M: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      M[i][j] = (n - Math.max(i, j)) * lengths[i] * lengths[j] * Math.cos(theta[i] - theta[j]);
    }
  }

  const F: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    F[i] = -g * (n - i) * lengths[i] * Math.sin(theta[i]);
    for (let j = 0; j < n; j++) {
      if (j !== i) {
        F[i] -= (n - Math.max(i, j)) * lengths[i] * lengths[j] * omega[j] * omega[j] * Math.sin(theta[i] - theta[j]);
      }
    }
  }

  const aug: number[][] = M.map((row, i) => [...row, F[i]]);
  for (let col = 0; col < n; col++) {
    let maxRow = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(aug[row][col]) > Math.abs(aug[maxRow][col])) maxRow = row;
    }
    [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];
    const pivot = aug[col][col];
    if (Math.abs(pivot) < 1e-10) continue;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = aug[row][col] / pivot;
      for (let k = col; k <= n; k++) aug[row][k] -= factor * aug[col][k];
    }
  }
  const alpha: number[] = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (Math.abs(aug[i][i]) > 1e-10) alpha[i] = aug[i][n] / aug[i][i];
  }

  return [...omega, ...alpha];
}

export function rk4Step(
  state: number[],
  dt: number,
  lengths: number[],
  g: number,
  derivFn: (s: number[], l: number[], g: number) => number[]
): number[] {
  const k1 = derivFn(state, lengths, g);
  const k2 = derivFn(state.map((s, i) => s + 0.5 * dt * k1[i]), lengths, g);
  const k3 = derivFn(state.map((s, i) => s + 0.5 * dt * k2[i]), lengths, g);
  const k4 = derivFn(state.map((s, i) => s + dt * k3[i]), lengths, g);
  return state.map((s, i) => s + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}
