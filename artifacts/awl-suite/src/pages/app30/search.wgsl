struct AnnealingUniforms {
    temperature: f32,
    coolingRate: f32,
    seed: u32,
    vertexCount: u32,
};

struct ShapeData {
    vertices: array<vec2<f32>, 32>,
};

struct OutputData {
    mutatedVertices: array<vec2<f32>, 32>,
    acceptScore: f32,
    isAccepted: u32,
};

@group(0) @binding(0) var<uniform> uniforms : AnnealingUniforms;
@group(0) @binding(1) var<storage, read> inputShape : ShapeData;
@group(0) @binding(2) var<storage, read_write> outputData : array<OutputData>;

fn pcg3d(p: vec3<u32>) -> vec3<u32> {
    var v = p * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> vec3<u32>(16u);
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
}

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

    if (vCount < 3u || vCount > 32u) { return; }

    var currentShape : array<vec2<f32>, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        currentShape[i] = inputShape.vertices[i];
    }

    var totalLen = 0.0;
    var segmentLengths : array<f32, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        let nextIdx = (i + 1u) % vCount;
        let d = distance(currentShape[i], currentShape[nextIdx]);
        segmentLengths[i] = d;
        totalLen = totalLen + d;
    }
    let meanLen = totalLen / f32(vCount);
    var currentScore = 0.0;
    for (var i = 0u; i < vCount; i = i + 1u) {
        let diff = segmentLengths[i] - meanLen;
        currentScore = currentScore + (diff * diff);
    }

    let targetIdx = u32(rand(index, local_id.x, 1u) * f32(vCount)) % vCount;
    let prevIdx = (targetIdx + vCount - 1u) % vCount;
    let nextIdx2 = (targetIdx + 1u) % vCount;

    let prev = currentShape[prevIdx];
    let curr = currentShape[targetIdx];
    let next = currentShape[nextIdx2];
    let midpoint = (prev + next) * 0.5;
    let proposedVertex = midpoint + (midpoint - curr);

    var mutatedShape : array<vec2<f32>, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        if (i == targetIdx) {
            mutatedShape[i] = proposedVertex;
        } else {
            mutatedShape[i] = currentShape[i];
        }
    }

    var newTotalLen = 0.0;
    var newSegmentLengths : array<f32, 32>;
    for (var i = 0u; i < vCount; i = i + 1u) {
        let nxt = (i + 1u) % vCount;
        let d = distance(mutatedShape[i], mutatedShape[nxt]);
        newSegmentLengths[i] = d;
        newTotalLen = newTotalLen + d;
    }
    let newMeanLen = newTotalLen / f32(vCount);
    var newScore = 0.0;
    for (var i = 0u; i < vCount; i = i + 1u) {
        let diff = newSegmentLengths[i] - newMeanLen;
        newScore = newScore + (diff * diff);
    }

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
