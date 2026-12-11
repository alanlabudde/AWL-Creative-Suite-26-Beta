export interface GPUStatus {
  available: boolean;
  reason?: string;
}

let _device: GPUDevice | null = null;
let _pipeline: GPUComputePipeline | null = null;

export async function checkGPUSupport(): Promise<GPUStatus> {
  if (!('gpu' in navigator)) {
    return { available: false, reason: 'WebGPU not available in this browser.' };
  }
  try {
    const adapter = await (navigator as unknown as { gpu: GPU }).gpu.requestAdapter({
      powerPreference: 'high-performance',
    });
    if (!adapter) return { available: false, reason: 'No WebGPU adapter found.' };
    _device = await adapter.requestDevice();
    _device.lost.then(() => { _device = null; _pipeline = null; });
    return { available: true };
  } catch (err) {
    return { available: false, reason: String(err) };
  }
}

export async function initGPUPipeline(): Promise<boolean> {
  if (!_device) return false;
  try {
    const shaderModule = _device.createShaderModule({
      code: await fetch('/shaders/search.wgsl').then(r => r.text()).catch(() => ''),
    });
    const bindGroupLayout = _device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    _pipeline = _device.createComputePipeline({
      layout: _device.createPipelineLayout({ bindGroupLayouts: [bindGroupLayout] }),
      compute: { module: shaderModule, entryPoint: 'main' },
    });
    return true;
  } catch {
    return false;
  }
}

export function getDevice(): GPUDevice | null { return _device; }
export function getPipeline(): GPUComputePipeline | null { return _pipeline; }
export function isGPUReady(): boolean { return _device !== null && _pipeline !== null; }

export function destroyGPU(): void {
  _device?.destroy();
  _device = null;
  _pipeline = null;
}
