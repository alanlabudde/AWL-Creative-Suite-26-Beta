// WebGL2 compatibility for David Li's original WebGL1 renderer.
// Original shader files stay untouched so the WebGL1 path remains available.
var FluidPaintWebGL2 = {
    shaderSource: function (source, vertex) {
        return '#version 300 es\nprecision highp float;\n' +
            (vertex ? '' : 'out vec4 fluidPaintOutput;\n') +
            source
                .replace(/\battribute\b/g, 'in')
                .replace(/\bvarying\b/g, vertex ? 'out' : 'in')
                .replace(/\btexture2D\b/g, 'texture')
                .replace(/\bgl_FragColor\b/g, 'fluidPaintOutput');
    },

    initialize: function (wgl) {
        var gl = wgl.gl;
        wgl.isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' &&
            gl instanceof WebGL2RenderingContext;
        if (!wgl.isWebGL2) return;

        wgl.floatColorBuffer = gl.getExtension('EXT_color_buffer_float');
        // Half-float is filterable and blendable in WebGL2 without requiring
        // optional 32-bit float filtering or blending extensions.
        wgl.floatInternalFormat = gl.RGBA16F;
        if (gl.getExtension('OES_texture_float_linear') &&
            gl.getExtension('EXT_float_blend')) {
            wgl.floatInternalFormat = gl.RGBA32F;
        }
    }
};
