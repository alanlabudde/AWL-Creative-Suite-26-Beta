// Struct definitions matching your memory layout bindings
struct AnnealingUniforms {
    temperature: f32,
    coolingRate: f32,
    seed: u32,
    vertexCount: u32,
};

struct ShapeData {
    vertices: array<vec2<f32>, 32>, // Max 32 vertices per shape configuration
};

struct OutputData {
    mutatedVertices: array<vec2<f32>, 32>,
    acceptScore: f32,
    isAccepted: u32,
};

@group(0) @binding(0) var<uniform> uniforms : AnnealingUniforms;
@group(0) @binding(1) var<storage, read> inputShape : ShapeData;
@group(0) @binding(2) var<storage, read_write> outputData : array<OutputData>;

// PCG 3D Pseudo-Random Number Generator to ensure completely isolated parallel entropy
fn pcg3d(p: vec3<u32>) -> vec3<u32> {
    var v = p * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> vec3<u32>(16u);
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
}

// Generates a random float value uniformly distributed over [0.0, 1.0)
fn rand(global_id: u32, local_id: u32, entropy: u32) -> f32 {
    let randVec = pcg3d(vec3<u32>(global_id, local_id, uniforms.seed + entropy));
    return f32(randVec.x) / 4294967296.0;
}

@compute @workgroup_size(64)
fn main(
    @builtin(global_invocation_id) global_id : vec3<u32>,
    @builtin(local_invocation_id) local_id : vec3<u32>
) {
    let index = global_id.x;
    let vCount = uniforms.vertexCount;
    
    // Safety boundary validation
    if (vCount < 3u || vCount > 32u) { return; }

    // Initialize individual mutant workspace state
    var currentShape : array<vec2<f32>, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        currentShape[i] = inputShape.vertices[i];
    }

    // 1. Calculate Initial Score (Base Variance)
    var currentScore = 0.0;
    var totalLen = 0.0;
    var segmentLengths : array<f32, 32>;
    
    for (var i = 0u; i < vCount; i = i + 1u) {
        let nextIdx = (i + 1u) % vCount;
        let d = distance(currentShape[i], currentShape[nextIdx]);
        segmentLengths[i] = d;
        totalLen = totalLen + d;
    }
    let meanLen = totalLen / f32(vCount);
    for (var i = 0u; i < vCount; i = i + 1u) {
        let diff = segmentLengths[i] - meanLen;
        currentScore = currentScore + (diff * diff);
    }

    // 2. Propose Edge-Flip Mutation
    // Pick a deterministic yet distinct random index targets per invocation
    let targetIdx = u32(rand(index, local_id.x, 1u) * f32(vCount)) % vCount;
    let prevIdx = (targetIdx + vCount - 1u) % vCount;
    let nextIdx = (targetIdx + 1u) % vCount;

    let prev = currentShape[prevIdx];
    let curr = currentShape[targetIdx];
    let next = currentShape[nextIdx];

    // Mirror reflection execution across the midpoint vector between neighbors
    let midpoint = (prev + next) * 0.5;
    let proposedVertex = midpoint + (midpoint - curr);
    
    // Copy out mutant array configuration
    var mutatedShape : array<vec2<f32>, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        if (i == targetIdx) {
            mutatedShape[i] = proposedVertex;
        } else {
            mutatedShape[i] = currentShape[i];
        }
    }

    // 3. Compute New Score (New Perimeter Variance)
    var newScore = 0.0;
    var newTotalLen = 0.0;
    var newSegmentLengths : array<f32, 32>;

    for (var i = 0u; i < vCount; i = i + 1u) {
        let nxt = (i + 1u) % vCount;
        let d = distance(mutatedShape[i], mutatedShape[nxt]);
        newSegmentLengths[i] = d;
        newTotalLen = newTotalLen + d;
    }
    let newMeanLen = newTotalLen / f32(vCount);
    for (var i = 0u; i < vCount; i = i + 1u) {
        let diff = newSegmentLengths[i] - newMeanLen;
        newScore = newScore + (diff * diff);
    }

    // 4. Boltzmann Acceptance Criteria Evaluation
    var accepted = 0u;
    if (newScore < currentScore) {
        accepted = 1u;
    } else {
        let p = exp((currentScore - newScore) / uniforms.temperature);
        let roll = rand(index, local_id.x, 2u);
        if (roll < p && uniforms.temperature > 0.0) {
            accepted = 1u;
        }
    }

    // Write final atomic execution transformations to the global output buffer indices
    if (accepted == 1u) {
        for (var i = 0u; i < vCount; i = i + 1u) {
            outputData[index].mutatedVertices[i] = mutatedShape[i];
        }
        outputData[index].acceptScore = newScore;
        outputData[index].isAccepted = 1u;
    } else {
        for (var i = 0u; i < vCount; i = i + 1u) {
            outputData[index].mutatedVertices[i] = currentShape[i];
        }
        outputData[index].acceptScore = currentScore;
        outputData[index].isAccepted = 0u;
    }
}
