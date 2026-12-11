import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Home, Download, Play, Pause, RotateCcw, Grid3X3, Save, Trash2, SkipForward } from "lucide-react";
import { useState, useEffect, useRef, useCallback } from "react";
import { useSaveModule } from "@/lib/useSaveModule";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select";

// Preset type definition
interface Preset {
  name: string;
  F: number;
  k: number;
  diffA: number;
  diffB: number;
  reactionStrength: number;
  anisotropy: number;
  noise: number;
  speed: number;
  description: string;
  isUserPreset?: boolean;
}

// Master presets (read-only)
const MASTER_PRESETS: Preset[] = [
  { name: "Mitosis Classic", F: 0.0367, k: 0.0649, diffA: 1.0, diffB: 0.5, reactionStrength: 1.0, anisotropy: 1.0, noise: 0.01, speed: 1.0, description: "Dividing cell-like blobs, endlessly budding." },
  { name: "Coral Bloom", F: 0.030, k: 0.062, diffA: 1.0, diffB: 0.45, reactionStrength: 1.2, anisotropy: 1.0, noise: 0.02, speed: 1.2, description: "Branching coral fingers with slow outward growth." },
  { name: "Labyrinth Fields", F: 0.022, k: 0.051, diffA: 1.0, diffB: 0.5, reactionStrength: 1.0, anisotropy: 1.0, noise: 0.005, speed: 1.0, description: "Maze-like stripes, stable and hypnotic." },
  { name: "Ink Veins", F: 0.014, k: 0.047, diffA: 1.0, diffB: 0.48, reactionStrength: 1.3, anisotropy: 1.0, noise: 0.01, speed: 1.0, description: "Thin branching tendrils like ink in water." },
  { name: "Leopard Spots", F: 0.040, k: 0.060, diffA: 1.0, diffB: 0.5, reactionStrength: 0.9, anisotropy: 1.0, noise: 0.005, speed: 1.0, description: "Dense, crisp, stable spots." },
  { name: "Stormfront", F: 0.018, k: 0.045, diffA: 1.0, diffB: 0.52, reactionStrength: 1.4, anisotropy: 1.2, noise: 0.02, speed: 1.5, description: "Directional streaks and turbulent motion." },
  { name: "Featherflow", F: 0.026, k: 0.055, diffA: 1.0, diffB: 0.45, reactionStrength: 1.1, anisotropy: 1.5, noise: 0.01, speed: 1.0, description: "Soft feather-like directional textures." },
  { name: "Sand Dunes", F: 0.020, k: 0.050, diffA: 1.0, diffB: 0.5, reactionStrength: 1.0, anisotropy: 2.0, noise: 0.005, speed: 1.0, description: "Long, parallel dune-like ridges." },
  { name: "Microbial Swirl", F: 0.034, k: 0.060, diffA: 1.0, diffB: 0.5, reactionStrength: 1.5, anisotropy: 1.0, noise: 0.03, speed: 1.3, description: "Chaotic swirling colonies." },
  { name: "Frost Crystals", F: 0.012, k: 0.045, diffA: 1.0, diffB: 0.48, reactionStrength: 1.6, anisotropy: 1.0, noise: 0.01, speed: 1.0, description: "Dendritic frost-like branching." },
  { name: "Honeycomb Drift", F: 0.038, k: 0.062, diffA: 1.0, diffB: 0.5, reactionStrength: 0.8, anisotropy: 1.0, noise: 0.005, speed: 1.0, description: "Soft hex-like cellular patterns." },
  { name: "Amoeba Dance", F: 0.028, k: 0.058, diffA: 1.0, diffB: 0.45, reactionStrength: 1.3, anisotropy: 1.0, noise: 0.02, speed: 1.2, description: "Blobby amoeba-like motion." },
  { name: "Tiger Stripes", F: 0.016, k: 0.046, diffA: 1.0, diffB: 0.5, reactionStrength: 1.0, anisotropy: 1.8, noise: 0.01, speed: 1.0, description: "Bold, directional stripe patterns." },
  { name: "Electric Web", F: 0.010, k: 0.040, diffA: 1.0, diffB: 0.52, reactionStrength: 1.8, anisotropy: 1.0, noise: 0.02, speed: 1.4, description: "High-contrast branching networks." },
  { name: "Pebble Field", F: 0.042, k: 0.065, diffA: 1.0, diffB: 0.5, reactionStrength: 0.7, anisotropy: 1.0, noise: 0.005, speed: 1.0, description: "Soft rounded pebble-like spots." },
  { name: "Lava Bloom", F: 0.030, k: 0.059, diffA: 1.0, diffB: 0.45, reactionStrength: 1.5, anisotropy: 1.1, noise: 0.03, speed: 1.5, description: "Pulsing fiery blobs with glowing edges." },
  { name: "Ripple Garden", F: 0.024, k: 0.052, diffA: 1.0, diffB: 0.5, reactionStrength: 0.9, anisotropy: 1.0, noise: 0.01, speed: 1.0, description: "Concentric ripples and wavefronts." },
  { name: "Moss Carpet", F: 0.032, k: 0.060, diffA: 1.0, diffB: 0.45, reactionStrength: 1.0, anisotropy: 1.0, noise: 0.02, speed: 1.0, description: "Dense organic moss-like textures." },
  { name: "Filigree Lace", F: 0.014, k: 0.048, diffA: 1.0, diffB: 0.48, reactionStrength: 1.7, anisotropy: 1.0, noise: 0.015, speed: 1.0, description: "Delicate lace-like branching." },
  { name: "Starburst Cells", F: 0.037, k: 0.063, diffA: 1.0, diffB: 0.5, reactionStrength: 1.2, anisotropy: 1.0, noise: 0.02, speed: 1.2, description: "Spotted cells with radiating spikes." },
];

const USER_PRESETS_KEY = "rd-user-presets";

// Algorithm definitions - modular structure for easy expansion
interface AlgorithmParam {
  min: number;
  max: number;
  default: number;
  step: number;
  label: string;
}

interface Algorithm {
  name: string;
  params: Record<string, AlgorithmParam>;
  fragmentShader: string;
}

// Common parameters shared by all algorithms
const COMMON_PARAMS: Record<string, AlgorithmParam> = {
  diffusionA: { min: 0.1, max: 1.5, default: 1.0, step: 0.01, label: "Diffusion A" },
  diffusionB: { min: 0.01, max: 1.0, default: 0.5, step: 0.01, label: "Diffusion B" },
  timestep: { min: 0.1, max: 2.0, default: 1.0, step: 0.1, label: "Timestep" },
};

// Algorithm-specific parameters
const ALGORITHMS: Record<string, Algorithm> = {
  "gray-scott": {
    name: "Gray-Scott",
    params: {
      feed: { min: 0.01, max: 0.1, default: 0.055, step: 0.001, label: "Feed Rate (f)" },
      kill: { min: 0.04, max: 0.08, default: 0.062, step: 0.001, label: "Kill Rate (k)" },
      reactionStrength: { min: 0.1, max: 5.0, default: 1.0, step: 0.1, label: "Reaction Strength" },
      globalSpeed: { min: 0.01, max: 5.0, default: 1.0, step: 0.01, label: "Global Speed" },
      anisotropy: { min: 0.25, max: 4.0, default: 1.0, step: 0.05, label: "Anisotropy (Y/X)" },
    },
    fragmentShader: `
      precision highp float;
      uniform sampler2D u_state;
      uniform sampler2D u_modulationTexture;
      uniform vec2 u_resolution;
      uniform float u_diffusionA;
      uniform float u_diffusionB;
      uniform float u_feed;
      uniform float u_kill;
      uniform float u_reactionStrength;
      uniform float u_globalSpeed;
      uniform float u_anisotropy;
      uniform float u_timestep;
      uniform bool u_tiling;
      uniform bool u_hasModulation;
      uniform float u_imageInfluence;
      uniform int u_modulationTarget;  // 0=feed, 1=kill, 2=reaction, 3=diffusion
      uniform int u_channelMode;       // 0=luminance, 1=red, 2=green, 3=blue, 4=multi
      
      vec2 sampleCoord(vec2 offset) {
        vec2 coord = (gl_FragCoord.xy + offset) / u_resolution;
        if (u_tiling) {
          return fract(coord);
        } else {
          return clamp(coord, 0.0, 1.0);
        }
      }
      
      // Get modulation value based on channel mode
      float getModValue(vec3 rgb, int mode) {
        if (mode == 1) return rgb.r;       // Red only
        if (mode == 2) return rgb.g;       // Green only
        if (mode == 3) return rgb.b;       // Blue only
        return (rgb.r + rgb.g + rgb.b) / 3.0; // Luminance (default)
      }
      
      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution;
        
        vec4 center = texture2D(u_state, uv);
        float a = center.r;
        float b = center.g;
        
        // Get modulation values from image
        float modValue = 0.0;
        float modR = 0.0, modG = 0.0, modB = 0.0;
        if (u_hasModulation && u_imageInfluence > 0.0) {
          vec3 modRGB = texture2D(u_modulationTexture, uv).rgb;
          modValue = getModValue(modRGB, u_channelMode);
          modR = modRGB.r;
          modG = modRGB.g;
          modB = modRGB.b;
        }
        
        // Base parameters
        float feed = u_feed;
        float kill = u_kill;
        float reactionStr = u_reactionStrength;
        float diffB = u_diffusionB;
        
        // Apply image modulation
        if (u_hasModulation && u_imageInfluence > 0.0) {
          if (u_channelMode == 4) {
            // Multi-RGB mode: R→Feed, G→Kill, B→Diffusion
            feed = feed + modR * u_imageInfluence * 0.02;
            kill = kill + modG * u_imageInfluence * 0.02;
            diffB = u_diffusionB * (1.0 + modB * u_imageInfluence * 0.5);
          } else {
            // Single-channel mode: apply to selected target
            if (u_modulationTarget == 0) {
              feed = feed + modValue * u_imageInfluence * 0.02;
            } else if (u_modulationTarget == 1) {
              kill = kill + modValue * u_imageInfluence * 0.02;
            } else if (u_modulationTarget == 2) {
              reactionStr = u_reactionStrength + modValue * u_imageInfluence * 0.5;
            } else if (u_modulationTarget == 3) {
              diffB = u_diffusionB * (1.0 + modValue * u_imageInfluence * 0.5);
            }
          }
        }
        
        // Anisotropic diffusion weights
        float wX = 0.2;
        float wY = 0.2 * u_anisotropy;
        float wD = 0.05;
        
        // Cardinal neighbors
        vec4 north = texture2D(u_state, sampleCoord(vec2(0.0, 1.0)));
        vec4 south = texture2D(u_state, sampleCoord(vec2(0.0, -1.0)));
        vec4 east = texture2D(u_state, sampleCoord(vec2(1.0, 0.0)));
        vec4 west = texture2D(u_state, sampleCoord(vec2(-1.0, 0.0)));
        
        // Diagonal neighbors
        vec4 ne = texture2D(u_state, sampleCoord(vec2(1.0, 1.0)));
        vec4 nw = texture2D(u_state, sampleCoord(vec2(-1.0, 1.0)));
        vec4 se = texture2D(u_state, sampleCoord(vec2(1.0, -1.0)));
        vec4 sw = texture2D(u_state, sampleCoord(vec2(-1.0, -1.0)));
        
        // Anisotropic Laplacians for A and B
        float laplacianA = wY * (north.r + south.r) + wX * (east.r + west.r) + wD * (ne.r + nw.r + se.r + sw.r) - a * (2.0 * wX + 2.0 * wY + 4.0 * wD);
        float laplacianB = wY * (north.g + south.g) + wX * (east.g + west.g) + wD * (ne.g + nw.g + se.g + sw.g) - b * (2.0 * wX + 2.0 * wY + 4.0 * wD);
        
        // Gray-Scott equations
        float reaction = reactionStr * a * b * b;
        float dA = u_diffusionA * laplacianA - reaction + feed * (1.0 - a);
        float dB = diffB * laplacianB + reaction - (kill + feed) * b;
        
        // Apply globalSpeed
        float newA = a + u_timestep * u_globalSpeed * dA;
        float newB = b + u_timestep * u_globalSpeed * dB;
        
        gl_FragColor = vec4(clamp(newA, 0.0, 1.0), clamp(newB, 0.0, 1.0), 0.0, 1.0);
      }
    `,
  },
  "rgbain": {
    name: "RGBAIN",
    params: {
      feed: { min: 0.01, max: 0.1, default: 0.055, step: 0.001, label: "Feed Rate (f)" },
      kill: { min: 0.04, max: 0.08, default: 0.062, step: 0.001, label: "Kill Rate (k)" },
      reactionStrength: { min: 0.1, max: 5.0, default: 1.0, step: 0.1, label: "Reaction Strength" },
      globalSpeed: { min: 0.01, max: 5.0, default: 1.0, step: 0.01, label: "Global Speed" },
      anisotropy: { min: 0.25, max: 4.0, default: 1.0, step: 0.05, label: "Anisotropy (Y/X)" },
      diffusionN: { min: 0.01, max: 1.0, default: 0.3, step: 0.01, label: "Diffusion N" },
      gamma: { min: 0.0, max: 0.5, default: 0.05, step: 0.01, label: "N Decay (γ)" },
      alpha: { min: -0.1, max: 0.1, default: 0.01, step: 0.005, label: "N→Feed (α)" },
      beta: { min: -0.1, max: 0.1, default: 0.01, step: 0.005, label: "N→Kill (β)" },
      eta: { min: 0.0, max: 1.0, default: 0.1, step: 0.01, label: "N Production (η)" },
      mu: { min: 0.0, max: 0.5, default: 0.1, step: 0.01, label: "N Removal (μ)" },
    },
    fragmentShader: `
      precision highp float;
      uniform sampler2D u_state;
      uniform sampler2D u_modulationTexture;
      uniform vec2 u_resolution;
      uniform float u_diffusionA;
      uniform float u_diffusionB;
      uniform float u_diffusionN;
      uniform float u_feed;
      uniform float u_kill;
      uniform float u_reactionStrength;
      uniform float u_globalSpeed;
      uniform float u_anisotropy;
      uniform float u_timestep;
      uniform bool u_tiling;
      uniform bool u_hasModulation;
      uniform float u_imageInfluence;
      uniform int u_modulationTarget;  // 0=feed, 1=kill, 2=reaction, 3=diffusion
      uniform int u_channelMode;       // 0=luminance, 1=red, 2=green, 3=blue, 4=multi
      uniform int u_nMode;             // 0=neutral, 1=modulatory, 2=reactive
      uniform float u_gamma;           // N decay rate
      uniform float u_alpha;           // N influence on feed
      uniform float u_beta;            // N influence on kill
      uniform float u_eta;             // N production rate (reactive mode)
      uniform float u_mu;              // N removal rate (reactive mode)
      // Role assignment: 0=Activator, 1=Inhibitor, 2=Neutral
      uniform int u_redRole;
      uniform int u_greenRole;
      uniform int u_blueRole;
      
      vec2 sampleCoord(vec2 offset) {
        vec2 coord = (gl_FragCoord.xy + offset) / u_resolution;
        if (u_tiling) {
          return fract(coord);
        } else {
          return clamp(coord, 0.0, 1.0);
        }
      }
      
      // Get modulation value based on channel mode
      float getModValue(vec3 rgb, int mode) {
        if (mode == 1) return rgb.r;       // Red only
        if (mode == 2) return rgb.g;       // Green only
        if (mode == 3) return rgb.b;       // Blue only
        return (rgb.r + rgb.g + rgb.b) / 3.0; // Luminance (default)
      }
      
      // Extract species value from RGB based on role assignments
      float getSpecies(vec3 rgb, int targetRole) {
        if (u_redRole == targetRole) return rgb.r;
        if (u_greenRole == targetRole) return rgb.g;
        if (u_blueRole == targetRole) return rgb.b;
        return 0.0;
      }
      
      // Put species value back into RGB based on role assignments
      vec3 setSpecies(vec3 rgb, int targetRole, float value) {
        if (u_redRole == targetRole) rgb.r = value;
        if (u_greenRole == targetRole) rgb.g = value;
        if (u_blueRole == targetRole) rgb.b = value;
        return rgb;
      }
      
      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution;
        
        vec4 center = texture2D(u_state, uv);
        // Extract A, B, N based on role assignments
        float a = getSpecies(center.rgb, 0);  // 0 = Activator
        float b = getSpecies(center.rgb, 1);  // 1 = Inhibitor  
        float n = getSpecies(center.rgb, 2);  // 2 = Neutral
        
        // Get modulation values from image
        float modValue = 0.0;
        float modR = 0.0, modG = 0.0, modB = 0.0;
        if (u_hasModulation && u_imageInfluence > 0.0) {
          vec3 modRGB = texture2D(u_modulationTexture, uv).rgb;
          modValue = getModValue(modRGB, u_channelMode);
          modR = modRGB.r;
          modG = modRGB.g;
          modB = modRGB.b;
        }
        
        // Base parameters
        float feed = u_feed;
        float kill = u_kill;
        float reactionStr = u_reactionStrength;
        float diffB = u_diffusionB;
        
        // Apply N modulation in Modulatory mode (1) or Full AIN mode (3)
        if (u_nMode == 1 || u_nMode == 3) {
          feed = u_feed + u_alpha * n;
          kill = u_kill + u_beta * n;
        }
        
        // Apply image modulation
        if (u_hasModulation && u_imageInfluence > 0.0) {
          if (u_channelMode == 4) {
            // Multi-RGB mode: R→Feed, G→Kill, B→Diffusion
            feed = feed + modR * u_imageInfluence * 0.02;
            kill = kill + modG * u_imageInfluence * 0.02;
            diffB = u_diffusionB * (1.0 + modB * u_imageInfluence * 0.5);
          } else {
            // Single-channel mode: apply to selected target
            if (u_modulationTarget == 0) {
              feed = feed + modValue * u_imageInfluence * 0.02;
            } else if (u_modulationTarget == 1) {
              kill = kill + modValue * u_imageInfluence * 0.02;
            } else if (u_modulationTarget == 2) {
              reactionStr = u_reactionStrength + modValue * u_imageInfluence * 0.5;
            } else if (u_modulationTarget == 3) {
              diffB = u_diffusionB * (1.0 + modValue * u_imageInfluence * 0.5);
            }
          }
        }
        
        // Anisotropic diffusion weights
        float wX = 0.2;
        float wY = 0.2 * u_anisotropy;
        float wD = 0.05;
        
        // Cardinal neighbors
        vec4 north = texture2D(u_state, sampleCoord(vec2(0.0, 1.0)));
        vec4 south = texture2D(u_state, sampleCoord(vec2(0.0, -1.0)));
        vec4 east = texture2D(u_state, sampleCoord(vec2(1.0, 0.0)));
        vec4 west = texture2D(u_state, sampleCoord(vec2(-1.0, 0.0)));
        
        // Diagonal neighbors
        vec4 ne = texture2D(u_state, sampleCoord(vec2(1.0, 1.0)));
        vec4 nw = texture2D(u_state, sampleCoord(vec2(-1.0, 1.0)));
        vec4 se = texture2D(u_state, sampleCoord(vec2(1.0, -1.0)));
        vec4 sw = texture2D(u_state, sampleCoord(vec2(-1.0, -1.0)));
        
        // Extract neighbor species based on role assignments
        float nA = getSpecies(north.rgb, 0), sA = getSpecies(south.rgb, 0);
        float eA = getSpecies(east.rgb, 0), wA = getSpecies(west.rgb, 0);
        float neA = getSpecies(ne.rgb, 0), nwA = getSpecies(nw.rgb, 0);
        float seA = getSpecies(se.rgb, 0), swA = getSpecies(sw.rgb, 0);
        
        float nB = getSpecies(north.rgb, 1), sB = getSpecies(south.rgb, 1);
        float eB = getSpecies(east.rgb, 1), wB = getSpecies(west.rgb, 1);
        float neB = getSpecies(ne.rgb, 1), nwB = getSpecies(nw.rgb, 1);
        float seB = getSpecies(se.rgb, 1), swB = getSpecies(sw.rgb, 1);
        
        float nN = getSpecies(north.rgb, 2), sN = getSpecies(south.rgb, 2);
        float eN = getSpecies(east.rgb, 2), wN = getSpecies(west.rgb, 2);
        float neN = getSpecies(ne.rgb, 2), nwN = getSpecies(nw.rgb, 2);
        float seN = getSpecies(se.rgb, 2), swN = getSpecies(sw.rgb, 2);
        
        // Anisotropic Laplacians for A, B, N (using role-based species)
        float laplacianA = wY * (nA + sA) + wX * (eA + wA) + wD * (neA + nwA + seA + swA) - a * (2.0 * wX + 2.0 * wY + 4.0 * wD);
        float laplacianB = wY * (nB + sB) + wX * (eB + wB) + wD * (neB + nwB + seB + swB) - b * (2.0 * wX + 2.0 * wY + 4.0 * wD);
        float laplacianN = wY * (nN + sN) + wX * (eN + wN) + wD * (neN + nwN + seN + swN) - n * (2.0 * wX + 2.0 * wY + 4.0 * wD);
        
        // Gray-Scott equations for A and B
        float reaction = reactionStr * a * b * b;
        float dA = u_diffusionA * laplacianA - reaction + feed * (1.0 - a);
        float dB = diffB * laplacianB + reaction - (kill + feed) * b;
        
        // N equation depends on mode
        float dN = 0.0;
        if (u_nMode == 0) {
          // Mode 0: Neutral (passive diffusion + decay)
          dN = u_diffusionN * laplacianN - u_gamma * n;
        } else if (u_nMode == 1) {
          // Mode 1: Modulatory (N affects f/k, passive diffusion + decay)
          dN = u_diffusionN * laplacianN - u_gamma * n;
        } else if (u_nMode == 2) {
          // Mode 2: Reactive (N produced by A*B, no modulation of f/k)
          dN = u_diffusionN * laplacianN + u_eta * a * b - u_mu * n;
        } else if (u_nMode == 3) {
          // Mode 3: Full AIN (N produced by A*B AND modulates f/k)
          dN = u_diffusionN * laplacianN + u_eta * a * b - u_mu * n;
        }
        
        // Apply globalSpeed
        float newA = clamp(a + u_timestep * u_globalSpeed * dA, 0.0, 1.0);
        float newB = clamp(b + u_timestep * u_globalSpeed * dB, 0.0, 1.0);
        float newN = clamp(n + u_timestep * u_globalSpeed * dN, 0.0, 1.0);
        
        // Write back to RGB channels based on role assignments
        vec3 result = vec3(0.0);
        result = setSpecies(result, 0, newA);  // Activator
        result = setSpecies(result, 1, newB);  // Inhibitor
        result = setSpecies(result, 2, newN);  // Neutral
        
        gl_FragColor = vec4(result, 1.0);
      }
    `,
  },
  "gierer-meinhardt": {
    name: "Gierer-Meinhardt",
    params: {
      rho: { min: 0.001, max: 0.05, default: 0.01, step: 0.001, label: "Production (ρ)" },
      mu: { min: 0.01, max: 0.2, default: 0.05, step: 0.01, label: "Decay (μ)" },
      kappa: { min: 0.01, max: 0.5, default: 0.1, step: 0.01, label: "Saturation (κ)" },
    },
    fragmentShader: `
      precision highp float;
      uniform sampler2D u_state;
      uniform vec2 u_resolution;
      uniform float u_diffusionA;
      uniform float u_diffusionB;
      uniform float u_rho;
      uniform float u_mu;
      uniform float u_kappa;
      uniform float u_timestep;
      uniform bool u_tiling;
      
      vec2 sampleCoord(vec2 offset) {
        vec2 coord = (gl_FragCoord.xy + offset) / u_resolution;
        if (u_tiling) {
          return fract(coord);
        } else {
          return clamp(coord, 0.0, 1.0);
        }
      }
      
      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution;
        
        vec4 center = texture2D(u_state, uv);
        float a = center.r;  // Activator
        float h = center.g;  // Inhibitor
        
        // Prevent division by zero
        float safeH = max(h, 0.001);
        float safeA = max(a, 0.001);
        
        // 9-point Laplacian stencil
        float laplacianA = 0.0;
        float laplacianH = 0.0;
        
        vec4 n = texture2D(u_state, sampleCoord(vec2(0.0, 1.0)));
        vec4 s = texture2D(u_state, sampleCoord(vec2(0.0, -1.0)));
        vec4 e = texture2D(u_state, sampleCoord(vec2(1.0, 0.0)));
        vec4 w = texture2D(u_state, sampleCoord(vec2(-1.0, 0.0)));
        
        vec4 ne = texture2D(u_state, sampleCoord(vec2(1.0, 1.0)));
        vec4 nw = texture2D(u_state, sampleCoord(vec2(-1.0, 1.0)));
        vec4 se = texture2D(u_state, sampleCoord(vec2(1.0, -1.0)));
        vec4 sw = texture2D(u_state, sampleCoord(vec2(-1.0, -1.0)));
        
        laplacianA = 0.2 * (n.r + s.r + e.r + w.r) + 0.05 * (ne.r + nw.r + se.r + sw.r) - a;
        laplacianH = 0.2 * (n.g + s.g + e.g + w.g) + 0.05 * (ne.g + nw.g + se.g + sw.g) - h;
        
        // Gierer-Meinhardt equations
        // da/dt = rho * (a^2 / h) - mu * a + rho + diffusion_a
        // dh/dt = rho * a^2 - mu * h + diffusion_h
        float a2 = safeA * safeA;
        float reaction_a = u_rho * (a2 / safeH + u_kappa) - u_mu * a;
        float reaction_h = u_rho * a2 - u_mu * h;
        
        float newA = a + u_timestep * (u_diffusionA * laplacianA + reaction_a);
        float newH = h + u_timestep * (u_diffusionB * laplacianH + reaction_h);
        
        gl_FragColor = vec4(clamp(newA, 0.0, 1.0), clamp(newH, 0.0, 1.0), 0.0, 1.0);
      }
    `,
  },
};

// Vertex shader (shared by all)
const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// Display shader - renders the simulation state to screen
const DISPLAY_SHADER = `
  precision highp float;
  uniform sampler2D u_state;
  uniform sampler2D u_colorTexture;
  uniform vec2 u_resolution;
  uniform bool u_hasColorTexture;
  uniform bool u_colorInHighB;
  uniform float u_imageContrast;
  uniform bool u_showN;  // Show N channel in visualization
  
  void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec4 state = texture2D(u_state, uv);
    
    // Species: A (red channel), B (green channel), N (blue channel)
    float a = state.r;
    float b = state.g;
    float n = state.b;
    float intensity = clamp(b * 2.0, 0.0, 1.0);
    
    vec3 color;
    
    if (u_hasColorTexture) {
      // Use imported image colors with contrast adjustment
      vec3 imageColor = texture2D(u_colorTexture, uv).rgb;
      // Apply contrast: (color - 0.5) * contrast + 0.5
      imageColor = clamp((imageColor - 0.5) * u_imageContrast + 0.5, 0.0, 1.0);
      vec3 darkBg = vec3(0.02, 0.03, 0.05);
      
      if (u_colorInHighB) {
        // Image colors appear in high B (pattern) areas
        color = mix(darkBg, imageColor, intensity);
      } else {
        // Image colors appear in low B (background) areas
        color = mix(imageColor, darkBg, intensity);
      }
      
      // Add N as a subtle blue/purple tint when enabled
      if (u_showN) {
        color = color + vec3(0.0, 0.0, n * 0.3);
      }
    } else {
      // No image: show AIN as RGB visualization
      // B creates the main pattern, N adds color variation
      if (u_showN) {
        // AIN mode: grayscale pattern with N as blue/cyan tint
        float gray = intensity * 0.9;
        color = vec3(gray, gray, gray + n * 0.4);
      } else {
        // Classic mode: pure grayscale
        float gray = intensity * 0.9;
        color = vec3(gray);
      }
    }
    
    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export default function App5() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tilePreviewRefs = useRef<(HTMLCanvasElement | null)[]>([null, null, null]);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const programRef = useRef<WebGLProgram | null>(null);
  const displayProgramRef = useRef<WebGLProgram | null>(null);
  const texturesRef = useRef<WebGLTexture[]>([]);
  const framebuffersRef = useRef<WebGLFramebuffer[]>([]);
  const colorTextureRef = useRef<WebGLTexture | null>(null);
  const animationRef = useRef<number>(0);
  const currentTextureRef = useRef<number>(0);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const lastImportedImageRef = useRef<HTMLImageElement | null>(null);
  
  const [isRunning, setIsRunning] = useState(false);
  const [frameCount, setFrameCount] = useState(0);
  
  // Step button hold-to-accelerate logic
  const stepHoldRef = useRef<{
    intervalId: ReturnType<typeof setInterval> | null;
    holdStartTime: number;
    stepsThisHold: number;
  }>({ intervalId: null, holdStartTime: 0, stepsThisHold: 0 });
  
  const [selectedAlgorithm, setSelectedAlgorithm] = useState("gray-scott");
  const [tiling, setTiling] = useState(true);
  const [showTilePreview, setShowTilePreview] = useState(false);
  const [resolution, setResolution] = useState(512);
  const [hasColorTexture, setHasColorTexture] = useState(false);
  const hasColorTextureRef = useRef(false);
  const seededFromImageRef = useRef(false);
  const [hasImportedImage, setHasImportedImage] = useState(false);
  const [colorInHighB, setColorInHighB] = useState(true);
  const { toast } = useToast();
  
  // Image modulation controls
  const [imageInfluence, setImageInfluence] = useState(0.3);
  const [modulationTarget, setModulationTarget] = useState<"feed" | "kill" | "reaction" | "diffusion">("feed");
  const [channelMode, setChannelMode] = useState<"luminance" | "red" | "green" | "blue" | "multi">("luminance");
  const [imageContrast, setImageContrast] = useState(1.0);
  const modulationTextureRef = useRef<WebGLTexture | null>(null);
  const hasModulationTextureRef = useRef(false);
  
  // AIN N-mode control (0=neutral, 1=modulatory, 2=reactive)
  const [nMode, setNMode] = useState(0);
  
  // Role assignment for RGBAIN (which channel plays which role)
  // 0=Activator, 1=Inhibitor, 2=Neutral
  const [redRole, setRedRole] = useState(0);    // Default: Red = Activator
  const [greenRole, setGreenRole] = useState(1); // Default: Green = Inhibitor
  const [blueRole, setBlueRole] = useState(2);   // Default: Blue = Neutral
  
  // Preset management
  const [selectedPreset, setSelectedPreset] = useState<string>("");
  const [userPresets, setUserPresets] = useState<Preset[]>(() => {
    try {
      const saved = localStorage.getItem(USER_PRESETS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [newPresetName, setNewPresetName] = useState("");
  
  // Parameter state - common + algorithm-specific
  const [params, setParams] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    // Common params
    Object.entries(COMMON_PARAMS).forEach(([key, param]) => {
      initial[key] = param.default;
    });
    // Algorithm-specific params for default algorithm
    Object.entries(ALGORITHMS["gray-scott"].params).forEach(([key, param]) => {
      initial[key] = param.default;
    });
    return initial;
  });

  const algorithm = ALGORITHMS[selectedAlgorithm];
  
  // Get all param definitions for current algorithm
  const allParams = { ...COMMON_PARAMS, ...algorithm.params };
  
  // Save module
  const { handleSaveImage } = useSaveModule({
    canvasRef,
    appName: "Reaction-Diffusion",
    format: "png",
    jpegQuality: 1.0,
  });

  // Initialize WebGL
  const initWebGL = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return false;
    
    canvas.width = resolution;
    canvas.height = resolution;
    
    const gl = canvas.getContext("webgl", {
      preserveDrawingBuffer: true,
      antialias: false,
    });
    
    if (!gl) {
      toast({
        title: "WebGL not supported",
        description: "Your browser doesn't support WebGL",
        variant: "destructive",
      });
      return false;
    }
    
    glRef.current = gl;
    
    // Create shaders
    const vertexShader = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, algorithm.fragmentShader);
    const displayFragShader = createShader(gl, gl.FRAGMENT_SHADER, DISPLAY_SHADER);
    
    if (!vertexShader || !fragmentShader || !displayFragShader) return false;
    
    // Create simulation program
    const program = createProgram(gl, vertexShader, fragmentShader);
    if (!program) return false;
    programRef.current = program;
    
    // Create display program
    const displayProgram = createProgram(gl, vertexShader, displayFragShader);
    if (!displayProgram) return false;
    displayProgramRef.current = displayProgram;
    
    // Create vertex buffer (full-screen quad)
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);
    
    // Setup attribute for both programs
    [program, displayProgram].forEach(p => {
      gl.useProgram(p);
      const posLoc = gl.getAttribLocation(p, "a_position");
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    });
    
    // Create ping-pong textures and framebuffers
    texturesRef.current = [];
    framebuffersRef.current = [];
    
    for (let i = 0; i < 2; i++) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      texturesRef.current.push(texture!);
      
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      framebuffersRef.current.push(framebuffer!);
    }
    
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    
    return true;
  }, [resolution, algorithm.fragmentShader, toast]);
  
  // Helper: create shader
  const createShader = (gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null => {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Shader compile error:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  };
  
  // Helper: create program
  const createProgram = (gl: WebGLRenderingContext, vs: WebGLShader, fs: WebGLShader): WebGLProgram | null => {
    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Program link error:", gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return null;
    }
    return program;
  };
  
  // Initialize simulation state
  const initState = useCallback(() => {
    const gl = glRef.current;
    if (!gl) return;
    
    // Create initial state: A=1 everywhere, B=0 with some seeds
    const data = new Uint8Array(resolution * resolution * 4);
    
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const i = (y * resolution + x) * 4;
        data[i] = 255;     // A = 1
        data[i + 1] = 0;   // B = 0
        data[i + 2] = 0;
        data[i + 3] = 255;
      }
    }
    
    // Add random seeds for B
    const centerX = resolution / 2;
    const centerY = resolution / 2;
    const seedRadius = resolution / 8;
    
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const dx = x - centerX;
        const dy = y - centerY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist < seedRadius && Math.random() < 0.3) {
          const i = (y * resolution + x) * 4;
          data[i] = 128;     // A = 0.5
          data[i + 1] = 255; // B = 1
        }
      }
    }
    
    // Upload to both textures
    texturesRef.current.forEach(texture => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
    
    currentTextureRef.current = 0;
    
    // Render initial state
    renderToScreen();
  }, [resolution]);
  
  // Simulation step
  const step = useCallback(() => {
    const gl = glRef.current;
    const program = programRef.current;
    if (!gl || !program) return;
    
    gl.useProgram(program);
    
    // Set uniforms
    gl.uniform2f(gl.getUniformLocation(program, "u_resolution"), resolution, resolution);
    gl.uniform1f(gl.getUniformLocation(program, "u_diffusionA"), params.diffusionA);
    gl.uniform1f(gl.getUniformLocation(program, "u_diffusionB"), params.diffusionB);
    gl.uniform1f(gl.getUniformLocation(program, "u_timestep"), params.timestep);
    gl.uniform1i(gl.getUniformLocation(program, "u_tiling"), tiling ? 1 : 0);
    
    // Set sampler uniform to texture unit 0
    gl.uniform1i(gl.getUniformLocation(program, "u_state"), 0);
    
    // Set modulation uniforms (Gray-Scott only)
    const hasModulation = hasModulationTextureRef.current && selectedAlgorithm === "gray-scott";
    gl.uniform1i(gl.getUniformLocation(program, "u_hasModulation"), hasModulation ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(program, "u_imageInfluence"), imageInfluence);
    gl.uniform1i(gl.getUniformLocation(program, "u_modulationTarget"), 
      modulationTarget === "feed" ? 0 : modulationTarget === "kill" ? 1 : modulationTarget === "reaction" ? 2 : 3);
    gl.uniform1i(gl.getUniformLocation(program, "u_channelMode"),
      channelMode === "luminance" ? 0 : channelMode === "red" ? 1 : channelMode === "green" ? 2 : channelMode === "blue" ? 3 : 4);
    gl.uniform1i(gl.getUniformLocation(program, "u_modulationTexture"), 2);
    
    // Set N-mode and role uniforms (RGBAIN only)
    if (selectedAlgorithm === "rgbain") {
      gl.uniform1i(gl.getUniformLocation(program, "u_nMode"), nMode);
      gl.uniform1i(gl.getUniformLocation(program, "u_redRole"), redRole);
      gl.uniform1i(gl.getUniformLocation(program, "u_greenRole"), greenRole);
      gl.uniform1i(gl.getUniformLocation(program, "u_blueRole"), blueRole);
    }
    
    // Algorithm-specific uniforms
    Object.keys(algorithm.params).forEach(key => {
      gl.uniform1f(gl.getUniformLocation(program, `u_${key}`), params[key]);
    });
    
    // Ping-pong: read from current, write to next
    const readIdx = currentTextureRef.current;
    const writeIdx = 1 - readIdx;
    
    // Explicitly set active texture unit and bind
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texturesRef.current[readIdx]);
    
    // Bind modulation texture to unit 2
    gl.activeTexture(gl.TEXTURE2);
    if (modulationTextureRef.current && hasModulation) {
      gl.bindTexture(gl.TEXTURE_2D, modulationTextureRef.current);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffersRef.current[writeIdx]);
    gl.viewport(0, 0, resolution, resolution);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    
    currentTextureRef.current = writeIdx;
  }, [resolution, params, tiling, algorithm.params, selectedAlgorithm, imageInfluence, modulationTarget, channelMode, nMode, redRole, greenRole, blueRole]);
  
  // Render to screen
  const renderToScreen = useCallback(() => {
    const gl = glRef.current;
    const displayProgram = displayProgramRef.current;
    if (!gl || !displayProgram) return;
    
    gl.useProgram(displayProgram);
    gl.uniform2f(gl.getUniformLocation(displayProgram, "u_resolution"), resolution, resolution);
    
    // Set sampler uniforms
    gl.uniform1i(gl.getUniformLocation(displayProgram, "u_state"), 0);
    gl.uniform1i(gl.getUniformLocation(displayProgram, "u_colorTexture"), 1);
    
    // Set color mode uniforms
    gl.uniform1i(gl.getUniformLocation(displayProgram, "u_hasColorTexture"), hasColorTextureRef.current ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(displayProgram, "u_colorInHighB"), colorInHighB ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(displayProgram, "u_imageContrast"), imageContrast);
    gl.uniform1i(gl.getUniformLocation(displayProgram, "u_showN"), (selectedAlgorithm === "rgbain" && nMode > 0) ? 1 : 0);
    
    // Bind simulation state to texture unit 0
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texturesRef.current[currentTextureRef.current]);
    
    // Bind color texture to unit 1 (if available)
    gl.activeTexture(gl.TEXTURE1);
    if (colorTextureRef.current) {
      gl.bindTexture(gl.TEXTURE_2D, colorTextureRef.current);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, resolution, resolution);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }, [resolution, hasColorTexture, colorInHighB, imageContrast, nMode, selectedAlgorithm]);
  
  // Update tile preview canvases
  const updateTilePreview = useCallback(() => {
    if (!showTilePreview || !canvasRef.current) return;
    
    tilePreviewRefs.current.forEach(canvas => {
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          canvas.width = resolution;
          canvas.height = resolution;
          ctx.drawImage(canvasRef.current!, 0, 0);
        }
      }
    });
  }, [showTilePreview, resolution]);

  // Animation loop
  // Execute N simulation steps and render
  const executeSteps = useCallback((numSteps: number) => {
    for (let i = 0; i < numSteps; i++) {
      step();
    }
    setFrameCount(prev => prev + numSteps);
    renderToScreen();
    updateTilePreview();
  }, [step, renderToScreen, updateTilePreview]);
  
  // Step button hold-to-accelerate handlers
  const handleStepMouseDown = useCallback(() => {
    // Single step on initial press
    executeSteps(1);
    
    stepHoldRef.current.holdStartTime = Date.now();
    stepHoldRef.current.stepsThisHold = 1;
    
    // Start interval for continuous stepping
    stepHoldRef.current.intervalId = setInterval(() => {
      const holdDuration = Date.now() - stepHoldRef.current.holdStartTime;
      
      // Accelerate based on hold duration
      let stepsPerTick = 1;
      if (holdDuration > 2000) stepsPerTick = 50;
      else if (holdDuration > 1000) stepsPerTick = 20;
      else if (holdDuration > 500) stepsPerTick = 5;
      else if (holdDuration > 200) stepsPerTick = 2;
      
      executeSteps(stepsPerTick);
      stepHoldRef.current.stepsThisHold += stepsPerTick;
    }, 50); // 20 ticks per second
  }, [executeSteps]);
  
  const handleStepMouseUp = useCallback(() => {
    if (stepHoldRef.current.intervalId) {
      clearInterval(stepHoldRef.current.intervalId);
      stepHoldRef.current.intervalId = null;
    }
  }, []);
  
  useEffect(() => {
    if (!isRunning) return;
    
    let localFrameCounter = 0;
    const animate = () => {
      // Multiple steps per frame for faster evolution
      for (let i = 0; i < 8; i++) {
        step();
      }
      setFrameCount(prev => prev + 8);
      renderToScreen();
      
      // Update tile preview every 10 frames to save CPU
      localFrameCounter++;
      if (localFrameCounter % 10 === 0) {
        updateTilePreview();
      }
      
      animationRef.current = requestAnimationFrame(animate);
    };
    
    animationRef.current = requestAnimationFrame(animate);
    
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isRunning, step, renderToScreen, updateTilePreview]);
  
  // Initialize on mount and when resolution/algorithm changes
  useEffect(() => {
    if (initWebGL()) {
      // Only use circular seed if not seeded from imported image
      if (!seededFromImageRef.current) {
        initState();
      }
    }
    
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [initWebGL, initState]);
  
  // Handle reset - clears image seed and uses circular pattern
  const handleReset = () => {
    setIsRunning(false);
    setFrameCount(0);
    seededFromImageRef.current = false;
    hasColorTextureRef.current = false;
    hasModulationTextureRef.current = false;
    setHasColorTexture(false);
    initState();
    // Update tile preview immediately after reset
    setTimeout(updateTilePreview, 50);
  };
  
  // Handle param change
  const handleParamChange = (key: string, value: number) => {
    setParams(prev => ({ ...prev, [key]: value }));
  };
  
  // Apply a preset to current params
  const applyPreset = useCallback((preset: Preset) => {
    setParams(prev => ({
      ...prev,
      feed: preset.F,
      kill: preset.k,
      diffusionA: preset.diffA,
      diffusionB: preset.diffB,
      reactionStrength: preset.reactionStrength,
      anisotropy: preset.anisotropy,
      globalSpeed: preset.speed,
    }));
    setSelectedAlgorithm("gray-scott"); // Presets are Gray-Scott only
    toast({
      title: "Preset loaded",
      description: preset.description,
    });
  }, [toast]);
  
  // Save current params as user preset
  const saveUserPreset = useCallback(() => {
    if (!newPresetName.trim()) {
      toast({ title: "Enter a name", description: "Please enter a name for your preset", variant: "destructive" });
      return;
    }
    
    const preset: Preset = {
      name: newPresetName.trim(),
      F: params.feed,
      k: params.kill,
      diffA: params.diffusionA,
      diffB: params.diffusionB,
      reactionStrength: params.reactionStrength ?? 1.0,
      anisotropy: params.anisotropy ?? 1.0,
      noise: 0.01,
      speed: params.globalSpeed ?? 1.0,
      description: "User-created preset",
      isUserPreset: true,
    };
    
    const updated = [...userPresets.filter(p => p.name !== preset.name), preset];
    setUserPresets(updated);
    localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(updated));
    setNewPresetName("");
    setSelectedPreset(`user:${preset.name}`);
    toast({ title: "Preset saved", description: `"${preset.name}" saved successfully` });
  }, [newPresetName, params, userPresets, toast]);
  
  // Delete a user preset
  const deleteUserPreset = useCallback((name: string) => {
    const updated = userPresets.filter(p => p.name !== name);
    setUserPresets(updated);
    localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(updated));
    if (selectedPreset === `user:${name}`) {
      setSelectedPreset("");
    }
    toast({ title: "Preset deleted", description: `"${name}" removed` });
  }, [userPresets, selectedPreset, toast]);
  
  // Handle preset selection from dropdown
  const handlePresetSelect = useCallback((value: string) => {
    setSelectedPreset(value);
    if (value.startsWith("master:")) {
      const name = value.slice(7);
      const preset = MASTER_PRESETS.find(p => p.name === name);
      if (preset) applyPreset(preset);
    } else if (value.startsWith("user:")) {
      const name = value.slice(5);
      const preset = userPresets.find(p => p.name === name);
      if (preset) applyPreset(preset);
    }
  }, [applyPreset, userPresets]);
  
  // Initialize state from imported image
  const initStateFromImage = useCallback((img: HTMLImageElement) => {
    const gl = glRef.current;
    if (!gl) return;
    
    // Create temp canvas to read image pixels
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = resolution;
    tempCanvas.height = resolution;
    const ctx = tempCanvas.getContext("2d");
    if (!ctx) return;
    
    // Draw and scale image to fit resolution
    ctx.drawImage(img, 0, 0, resolution, resolution);
    const imageData = ctx.getImageData(0, 0, resolution, resolution);
    const pixels = imageData.data;
    
    // Create simulation state AND color texture from image
    const data = new Uint8Array(resolution * resolution * 4);
    const colorData = new Uint8Array(resolution * resolution * 4);
    
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const i = (y * resolution + x) * 4;
        // Flip Y for WebGL (origin at bottom-left)
        const imgI = ((resolution - 1 - y) * resolution + x) * 4;
        
        const r = pixels[imgI];
        const g = pixels[imgI + 1];
        const b = pixels[imgI + 2];
        const brightness = (r + g + b) / 3;
        
        // Simulation state: A/B based on brightness
        const bValue = (brightness / 255) * 0.5;
        const aValue = 1.0 - bValue * 0.5;
        data[i] = Math.floor(aValue * 255);
        data[i + 1] = Math.floor(bValue * 255);
        data[i + 2] = 0;
        data[i + 3] = 255;
        
        // Color texture: store original RGB colors
        colorData[i] = r;
        colorData[i + 1] = g;
        colorData[i + 2] = b;
        colorData[i + 3] = 255;
      }
    }
    
    // Upload simulation state to both textures
    texturesRef.current.forEach(texture => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
    
    // Create or update color texture
    if (!colorTextureRef.current) {
      colorTextureRef.current = gl.createTexture();
    }
    gl.bindTexture(gl.TEXTURE_2D, colorTextureRef.current);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, colorData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    
    // Create or update modulation texture (same RGB data for parameter modulation)
    if (!modulationTextureRef.current) {
      modulationTextureRef.current = gl.createTexture();
    }
    gl.bindTexture(gl.TEXTURE_2D, modulationTextureRef.current);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, resolution, resolution, 0, gl.RGBA, gl.UNSIGNED_BYTE, colorData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    
    hasColorTextureRef.current = true;
    setHasColorTexture(true);
    hasModulationTextureRef.current = true;
    seededFromImageRef.current = true;
    currentTextureRef.current = 0;
    renderToScreen();
    updateTilePreview();
  }, [resolution, renderToScreen, updateTilePreview]);
  
  // Image import handler
  const handleImageImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setIsRunning(false); // Stop simulation while loading
    
    const img = new Image();
    img.onload = () => {
      lastImportedImageRef.current = img;
      setHasImportedImage(true);
      initStateFromImage(img);
      toast({
        title: "Image imported",
        description: "Bright areas seed the pattern. Hit Play to run the simulation.",
      });
    };
    img.onerror = () => {
      toast({
        title: "Import failed",
        description: "Could not load the image file.",
        variant: "destructive",
      });
    };
    img.src = URL.createObjectURL(file);
    
    // Reset file input so same file can be re-imported
    e.target.value = "";
  };

  return (
    <div className="h-screen w-screen bg-slate-950 flex flex-col overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between p-2 bg-slate-900 border-b border-slate-800">
        <Link href="/">
          <Button variant="ghost" size="icon" data-testid="button-home">
            <Home className="w-5 h-5 text-slate-300" />
          </Button>
        </Link>
        
        <h1 className="text-slate-300 font-medium text-sm">Reaction Diffusion</h1>
        
        <Button variant="ghost" size="icon" onClick={handleSaveImage} data-testid="button-save">
          <Download className="w-5 h-5 text-slate-300" />
        </Button>
      </div>
      
      {/* Main content */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Canvas area */}
        <div className="flex-1 flex items-center justify-center p-4 min-h-0">
          <div className={`relative ${showTilePreview ? 'grid grid-cols-2 gap-0' : ''}`}>
            <canvas
              ref={canvasRef}
              className="border border-slate-700"
              style={{
                width: showTilePreview ? '260px' : '520px',
                height: showTilePreview ? '260px' : '520px',
                imageRendering: 'pixelated',
              }}
              data-testid="canvas-main"
            />
            {showTilePreview && (
              <>
                <canvas
                  className="border border-slate-700"
                  style={{ width: '260px', height: '260px', imageRendering: 'pixelated' }}
                  ref={el => { tilePreviewRefs.current[0] = el; }}
                  data-testid="canvas-tile-1"
                />
                <canvas
                  className="border border-slate-700"
                  style={{ width: '260px', height: '260px', imageRendering: 'pixelated' }}
                  ref={el => { tilePreviewRefs.current[1] = el; }}
                  data-testid="canvas-tile-2"
                />
                <canvas
                  className="border border-slate-700"
                  style={{ width: '260px', height: '260px', imageRendering: 'pixelated' }}
                  ref={el => { tilePreviewRefs.current[2] = el; }}
                  data-testid="canvas-tile-3"
                />
              </>
            )}
          </div>
        </div>
        
        {/* Control panel */}
        <div className="w-full lg:w-72 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 p-4 overflow-y-auto">
          {/* Transport controls */}
          <div className="flex gap-2 mb-2">
            <Button
              variant={isRunning ? "destructive" : "default"}
              size="sm"
              onClick={() => setIsRunning(!isRunning)}
              data-testid="button-play-pause"
            >
              {isRunning ? <Pause className="w-4 h-4 mr-1" /> : <Play className="w-4 h-4 mr-1" />}
              {isRunning ? "Pause" : "Start"}
            </Button>
            {/* Step button - only visible when paused */}
            {!isRunning && (
              <Button
                variant="outline"
                size="sm"
                className="text-cyan-400 border-cyan-600"
                onMouseDown={handleStepMouseDown}
                onMouseUp={handleStepMouseUp}
                onMouseLeave={handleStepMouseUp}
                onTouchStart={handleStepMouseDown}
                onTouchEnd={handleStepMouseUp}
                data-testid="button-step"
              >
                <SkipForward className="w-4 h-4 mr-1" />
                Step
              </Button>
            )}
            <Button variant="outline" size="sm" className="text-white" onClick={handleReset} data-testid="button-reset">
              <RotateCcw className="w-4 h-4 mr-1" />
              Reset
            </Button>
          </div>
          {/* Frame counter */}
          <div className="text-xs text-slate-500 mb-4 font-mono">
            Frame: {frameCount.toLocaleString()}
          </div>
          
          {/* Algorithm selector */}
          <div className="mb-4">
            <Label className="text-slate-400 text-xs mb-1 block">Algorithm</Label>
            <Select value={selectedAlgorithm} onValueChange={(value) => {
              setSelectedAlgorithm(value);
              // Reset params to defaults for new algorithm
              const newParams: Record<string, number> = {};
              Object.entries(COMMON_PARAMS).forEach(([key, param]) => {
                newParams[key] = param.default;
              });
              Object.entries(ALGORITHMS[value].params).forEach(([key, param]) => {
                newParams[key] = param.default;
              });
              setParams(newParams);
              // Clear image seed flag so new algorithm starts fresh
              seededFromImageRef.current = false;
            }}>
              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200" data-testid="select-algorithm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(ALGORITHMS).map(([key, algo]) => (
                  <SelectItem key={key} value={key}>{algo.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          
          {/* N-Mode selector (RGBAIN only) */}
          {selectedAlgorithm === "rgbain" && (
            <div className="mb-4">
              <Label className="text-amber-400 text-xs mb-1 block">N-Mode (Third Species)</Label>
              <Select value={nMode.toString()} onValueChange={v => setNMode(parseInt(v))}>
                <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200" data-testid="select-n-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700">
                  <SelectItem value="0" className="text-slate-200">0: Neutral (passive)</SelectItem>
                  <SelectItem value="1" className="text-slate-200">1: Modulatory (N→f,k)</SelectItem>
                  <SelectItem value="2" className="text-slate-200">2: Reactive (A·B→N)</SelectItem>
                  <SelectItem value="3" className="text-slate-200">3: Full AIN (both)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[10px] text-slate-500 mt-1">
                {nMode === 0 && "N diffuses and decays passively"}
                {nMode === 1 && "N modulates feed/kill rates spatially"}
                {nMode === 2 && "N is produced by A·B reaction"}
                {nMode === 3 && "Full coupling: N produced by A·B AND modulates f/k"}
              </p>
            </div>
          )}
          
          {/* Role Assignment (RGBAIN only) */}
          {selectedAlgorithm === "rgbain" && (
            <div className="mb-4 p-3 bg-slate-800/50 rounded-lg border border-slate-700">
              <Label className="text-amber-400 text-xs mb-2 block font-medium">Channel → Role Assignment</Label>
              <div className="space-y-2">
                {/* Red channel role */}
                <div className="flex items-center gap-2">
                  <span className="text-red-400 text-xs font-mono w-8">R:</span>
                  <Select value={redRole.toString()} onValueChange={v => setRedRole(parseInt(v))}>
                    <SelectTrigger className="bg-slate-900 border-slate-600 text-slate-200 h-7 text-xs flex-1" data-testid="select-red-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="0" className="text-slate-200">Activator (A)</SelectItem>
                      <SelectItem value="1" className="text-slate-200">Inhibitor (B)</SelectItem>
                      <SelectItem value="2" className="text-slate-200">Neutral (N)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* Green channel role */}
                <div className="flex items-center gap-2">
                  <span className="text-green-400 text-xs font-mono w-8">G:</span>
                  <Select value={greenRole.toString()} onValueChange={v => setGreenRole(parseInt(v))}>
                    <SelectTrigger className="bg-slate-900 border-slate-600 text-slate-200 h-7 text-xs flex-1" data-testid="select-green-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="0" className="text-slate-200">Activator (A)</SelectItem>
                      <SelectItem value="1" className="text-slate-200">Inhibitor (B)</SelectItem>
                      <SelectItem value="2" className="text-slate-200">Neutral (N)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {/* Blue channel role */}
                <div className="flex items-center gap-2">
                  <span className="text-blue-400 text-xs font-mono w-8">B:</span>
                  <Select value={blueRole.toString()} onValueChange={v => setBlueRole(parseInt(v))}>
                    <SelectTrigger className="bg-slate-900 border-slate-600 text-slate-200 h-7 text-xs flex-1" data-testid="select-blue-role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="0" className="text-slate-200">Activator (A)</SelectItem>
                      <SelectItem value="1" className="text-slate-200">Inhibitor (B)</SelectItem>
                      <SelectItem value="2" className="text-slate-200">Neutral (N)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 h-7 text-xs border-slate-600 text-slate-300"
                  onClick={() => {
                    setRedRole(0);
                    setGreenRole(1);
                    setBlueRole(2);
                  }}
                  data-testid="button-reset-roles"
                >
                  Reset Default
                </Button>
                <Button
                  size="sm"
                  className="flex-1 h-7 text-xs bg-amber-600 hover:bg-amber-500 text-white"
                  onClick={() => {
                    setFrameCount(0);
                    if (lastImportedImageRef.current) {
                      initStateFromImage(lastImportedImageRef.current);
                      toast({ title: "Roles Applied", description: "Simulation restarted with image seed and new roles" });
                    } else {
                      initState();
                      toast({ title: "Roles Applied", description: "Simulation restarted with new role assignment" });
                    }
                  }}
                  data-testid="button-apply-roles"
                >
                  Apply & Restart
                </Button>
              </div>
              <p className="text-[10px] text-slate-500 mt-2">
                Current: R={redRole === 0 ? "A" : redRole === 1 ? "B" : "N"}, 
                G={greenRole === 0 ? "A" : greenRole === 1 ? "B" : "N"}, 
                B={blueRole === 0 ? "A" : blueRole === 1 ? "B" : "N"}
              </p>
            </div>
          )}
          
          {/* Resolution selector */}
          <div className="mb-4">
            <Label className="text-slate-400 text-xs mb-1 block">Resolution</Label>
            <Select value={resolution.toString()} onValueChange={v => setResolution(parseInt(v))}>
              <SelectTrigger className="bg-slate-800 border-slate-700 text-slate-200" data-testid="select-resolution">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="128">128 x 128 (Fast)</SelectItem>
                <SelectItem value="256">256 x 256 (Low)</SelectItem>
                <SelectItem value="512">512 x 512 (Default)</SelectItem>
                <SelectItem value="768" disabled className="text-slate-500 opacity-50">768 x 768 (Coming Soon)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          
          {/* Tiling toggle */}
          <div className="flex items-center justify-between mb-2">
            <Label className="text-slate-400 text-xs">Tiling (Toroidal)</Label>
            <Switch checked={tiling} onCheckedChange={setTiling} data-testid="switch-tiling" />
          </div>
          
          {/* Tile preview toggle */}
          <div className="flex items-center justify-between mb-4">
            <Label className="text-slate-400 text-xs">Show 2x2 Preview</Label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowTilePreview(!showTilePreview)}
              className={showTilePreview ? "text-cyan-400" : "text-slate-500"}
              data-testid="button-tile-preview"
            >
              <Grid3X3 className="w-4 h-4" />
            </Button>
          </div>
          
          <div className="border-t border-slate-800 my-4" />
          
          {/* Preset selector (Gray-Scott only) */}
          {selectedAlgorithm === "gray-scott" && (
            <div className="space-y-3 mb-4">
              <h3 className="text-cyan-400 text-xs font-medium uppercase tracking-wider">Presets</h3>
              
              <Select value={selectedPreset} onValueChange={handlePresetSelect}>
                <SelectTrigger className="w-full bg-slate-800 border-slate-700 text-slate-200" data-testid="select-preset">
                  <SelectValue placeholder="Select a preset..." />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-700 max-h-[300px]">
                  <SelectGroup>
                    <SelectLabel className="text-cyan-400">Master Presets</SelectLabel>
                    {MASTER_PRESETS.map(p => (
                      <SelectItem key={`master:${p.name}`} value={`master:${p.name}`} className="text-slate-200">
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  {userPresets.length > 0 && (
                    <SelectGroup>
                      <SelectLabel className="text-emerald-400">My Presets</SelectLabel>
                      {userPresets.map(p => (
                        <SelectItem key={`user:${p.name}`} value={`user:${p.name}`} className="text-slate-200">
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
              
              {/* Save new preset */}
              <div className="flex gap-2">
                <Input
                  placeholder="New preset name..."
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  className="flex-1 h-8 text-xs bg-slate-800 border-slate-700 text-slate-200"
                  data-testid="input-preset-name"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={saveUserPreset}
                  className="h-8 px-2 border-slate-700 text-emerald-400 hover:text-emerald-300"
                  data-testid="button-save-preset"
                >
                  <Save className="w-4 h-4" />
                </Button>
              </div>
              
              {/* Delete user preset button */}
              {selectedPreset.startsWith("user:") && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => deleteUserPreset(selectedPreset.slice(5))}
                  className="w-full h-7 text-xs text-red-400 hover:text-red-300 hover:bg-red-950/30"
                  data-testid="button-delete-preset"
                >
                  <Trash2 className="w-3 h-3 mr-1" /> Delete "{selectedPreset.slice(5)}"
                </Button>
              )}
              
              <div className="border-t border-slate-800 my-3" />
            </div>
          )}
          
          {/* Parameter sliders */}
          <div className="space-y-3">
            <h3 className="text-slate-300 text-xs font-medium uppercase tracking-wider">Parameters</h3>
            
            {/* Render sliders for current algorithm (common + algorithm-specific) */}
            {Object.entries(allParams).map(([key, paramDef]) => (
              <div key={key}>
                <div className="flex justify-between items-center mb-1">
                  <Label className="text-xs text-slate-300">
                    {paramDef.label}
                  </Label>
                  <Input
                    type="number"
                    value={(params[key] ?? paramDef.default).toFixed(3)}
                    min={paramDef.min}
                    max={paramDef.max}
                    step={paramDef.step}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val)) {
                        const clamped = Math.min(paramDef.max, Math.max(paramDef.min, val));
                        handleParamChange(key, clamped);
                      }
                    }}
                    className="w-20 h-6 text-xs font-mono text-cyan-400 bg-slate-800 border-slate-700 text-right px-1"
                    data-testid={`input-${key}`}
                  />
                </div>
                <Slider
                  value={[params[key] ?? paramDef.default]}
                  min={paramDef.min}
                  max={paramDef.max}
                  step={paramDef.step}
                  onValueChange={([v]) => handleParamChange(key, v)}
                  data-testid={`slider-${key}`}
                />
              </div>
            ))}
          </div>
          
          {/* Image import */}
          <div className="border-t border-slate-800 my-4" />
          <h3 className="text-slate-300 text-xs font-medium uppercase tracking-wider mb-2">Image Seed</h3>
          <input
            type="file"
            accept="image/*"
            ref={imageInputRef}
            onChange={handleImageImport}
            className="hidden"
            data-testid="input-image"
          />
          <div className="flex gap-2 mb-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 text-slate-400"
              onClick={() => imageInputRef.current?.click()}
              data-testid="button-import-image"
            >
              Import Image
            </Button>
            {hasImportedImage && (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 text-white"
                onClick={() => {
                  if (lastImportedImageRef.current) {
                    setIsRunning(false);
                    initStateFromImage(lastImportedImageRef.current);
                  }
                }}
                data-testid="button-reseed"
              >
                Re-seed
              </Button>
            )}
          </div>
          
          {/* Export Image button (duplicate from top right) */}
          <Button
            variant="outline"
            size="sm"
            className="w-full mb-3 text-slate-300"
            onClick={handleSaveImage}
            data-testid="button-export-image"
          >
            <Download className="w-4 h-4 mr-2" />
            Export Image
          </Button>
          
          {/* Start/Pause button (duplicate) when image loaded */}
          {hasImportedImage && (
            <Button
              variant={isRunning ? "destructive" : "default"}
              size="sm"
              className="w-full mb-3"
              onClick={() => setIsRunning(!isRunning)}
              data-testid="button-start-pause-image"
            >
              {isRunning ? <Pause className="w-4 h-4 mr-2" /> : <Play className="w-4 h-4 mr-2" />}
              {isRunning ? "Pause" : "Start"}
            </Button>
          )}
          
          {/* Image Contrast slider when image loaded */}
          {hasImportedImage && (
            <div className="mb-3">
              <div className="flex justify-between items-center mb-1">
                <Label className="text-xs text-slate-300">Image Contrast</Label>
                <Input
                  type="number"
                  value={imageContrast.toFixed(2)}
                  min={0.1}
                  max={3.0}
                  step={0.1}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    if (!isNaN(val)) setImageContrast(Math.min(3.0, Math.max(0.1, val)));
                  }}
                  className="w-16 h-6 text-xs font-mono text-cyan-400 bg-slate-800 border-slate-700 text-right px-1"
                  data-testid="input-image-contrast"
                />
              </div>
              <Slider
                value={[imageContrast]}
                min={0.1}
                max={3.0}
                step={0.1}
                onValueChange={([v]) => setImageContrast(v)}
                data-testid="slider-image-contrast"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                <span>Low</span>
                <span>High</span>
              </div>
            </div>
          )}
          
          {/* Image Modulation Controls (Gray-Scott only, when image loaded) */}
          {hasImportedImage && selectedAlgorithm === "gray-scott" && (
            <div className="space-y-3 bg-slate-900/50 p-3 rounded-lg border border-slate-800">
              <h4 className="text-amber-400 text-xs font-medium uppercase tracking-wider">Image Modulation</h4>
              
              {/* Influence slider */}
              <div>
                <div className="flex justify-between items-center mb-1">
                  <Label className="text-xs text-slate-300">Influence</Label>
                  <Input
                    type="number"
                    value={imageInfluence.toFixed(2)}
                    min={0}
                    max={1}
                    step={0.01}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!isNaN(val)) setImageInfluence(Math.min(1, Math.max(0, val)));
                    }}
                    className="w-16 h-6 text-xs font-mono text-amber-400 bg-slate-800 border-slate-700 text-right px-1"
                    data-testid="input-image-influence"
                  />
                </div>
                <Slider
                  value={[imageInfluence]}
                  min={0}
                  max={1}
                  step={0.01}
                  onValueChange={([v]) => setImageInfluence(v)}
                  data-testid="slider-image-influence"
                />
                <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                  <span>Off</span>
                  <span>Strong</span>
                </div>
              </div>
              
              {/* Channel Mode */}
              <div>
                <Label className="text-xs text-slate-300 block mb-1">Channel Mode</Label>
                <Select value={channelMode} onValueChange={(v) => setChannelMode(v as typeof channelMode)}>
                  <SelectTrigger className="w-full h-8 bg-slate-800 border-slate-700 text-slate-200 text-xs" data-testid="select-channel-mode">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-800 border-slate-700">
                    <SelectItem value="luminance" className="text-slate-200 text-xs">Luminance (grayscale)</SelectItem>
                    <SelectItem value="red" className="text-slate-200 text-xs">Red channel only</SelectItem>
                    <SelectItem value="green" className="text-slate-200 text-xs">Green channel only</SelectItem>
                    <SelectItem value="blue" className="text-slate-200 text-xs">Blue channel only</SelectItem>
                    <SelectItem value="multi" className="text-slate-200 text-xs">Multi-RGB (R→F, G→k, B→diff)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              {/* Modulation Target (hidden in multi mode) */}
              {channelMode !== "multi" && (
                <div>
                  <Label className="text-xs text-slate-300 block mb-1">Modulation Target</Label>
                  <Select value={modulationTarget} onValueChange={(v) => setModulationTarget(v as typeof modulationTarget)}>
                    <SelectTrigger className="w-full h-8 bg-slate-800 border-slate-700 text-slate-200 text-xs" data-testid="select-modulation-target">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-slate-800 border-slate-700">
                      <SelectItem value="feed" className="text-slate-200 text-xs">Feed Rate (F)</SelectItem>
                      <SelectItem value="kill" className="text-slate-200 text-xs">Kill Rate (k)</SelectItem>
                      <SelectItem value="reaction" className="text-slate-200 text-xs">Reaction Strength</SelectItem>
                      <SelectItem value="diffusion" className="text-slate-200 text-xs">Diffusion B</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              
              <p className="text-[10px] text-slate-500 italic">
                Bright areas in image = higher parameter values
              </p>
            </div>
          )}
          
          {/* Color mode toggle - only visible when image is imported */}
          {hasColorTexture && (
            <div className="flex items-center justify-between mt-3">
              <Label className="text-slate-400 text-xs">Color in Pattern</Label>
              <Switch
                checked={colorInHighB}
                onCheckedChange={setColorInHighB}
                data-testid="switch-color-mode"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
