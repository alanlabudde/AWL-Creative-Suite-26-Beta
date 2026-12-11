import { Link, useLocation } from "wouter";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Home, X, Download, ChevronDown, ChevronUp, Circle } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { ThermalIndicator } from "@/components/thermal-indicator";
import { useSaveModule } from "@/lib/useSaveModule";
import { useToast } from "@/hooks/use-toast";
import { HomeButton } from "@/components/home-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color?: string; // Optional: for image-based rendering with specific colors
  goldenLineAngle?: number; // Optional: stores the angle for golden lines (assigned once on creation)
}

// Simple 2D noise for distribution
const noise = (x: number, y: number): number => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

// Torus wrapping for square area
const wrapTorusX = (x: number, size: number): number => {
  while (x < 0) x += size;
  while (x >= size) x -= size;
  return x;
};

const wrapTorusY = (y: number, size: number): number => {
  while (y < 0) y += size;
  while (y >= size) y -= size;
  return y;
};

// Helper function to convert hex to RGB
const hexToRgb = (hex: string): [number, number, number] => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)] : [255, 255, 255];
};

// Helper function to convert RGB to hex
const rgbToHex = (r: number, g: number, b: number): string => {
  return "#" + [r, g, b].map(x => {
    const hex = x.toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  }).join("");
};

// Draw particle in different shapes
const drawParticle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, shape: string) => {
  const half = size / 2;
  const radius = size / 2;
  
  switch (shape) {
    case "circle":
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "circle-outline":
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "line":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.stroke();
      break;
    case "triangle":
      ctx.beginPath();
      ctx.moveTo(x, y - half);
      ctx.lineTo(x + half, y + half);
      ctx.lineTo(x - half, y + half);
      ctx.closePath();
      ctx.fill();
      break;
    case "cross":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "tiny-dots":
      ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
      break;
    case "backslash":
      ctx.font = `${Math.floor(size * 1.2)}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("\\", x, y);
      break;
    case "quotes":
      ctx.font = `${Math.floor(size * 1.2)}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`"`, x, y);
      break;
    case "question":
      ctx.font = `${Math.floor(size * 1.2)}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", x, y);
      break;
    case "square":
    default:
      ctx.fillRect(x - half, y - half, size, size);
  }
};

// Draw fast particle shapes (stroke-based, single color)
const drawFastParticle = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, shape: string, customChars?: string, goldenAngles?: boolean[], goldenLineLen?: number, brushRadius?: number, lineWidth?: number, storedGoldenAngle?: number) => {
  const half = size / 2;
  const radius = size / 2;
  
  switch (shape) {
    case "custom":
      if (customChars && customChars.length > 0) {
        ctx.font = `${Math.floor(size * 1.2)}px monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        // Cycle through custom characters based on size/position
        const charIndex = Math.floor((x + y) / size) % customChars.length;
        const char = customChars[charIndex];
        ctx.fillText(char, x, y);
      }
      break;
    case "cross":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "line":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.stroke();
      break;
    case "circle-outline":
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "plus":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "x":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x + half, y + half);
      ctx.moveTo(x + half, y - half);
      ctx.lineTo(x - half, y + half);
      ctx.stroke();
      break;
    case "asterisk":
      ctx.beginPath();
      ctx.moveTo(x - half, y);
      ctx.lineTo(x + half, y);
      ctx.moveTo(x, y - half);
      ctx.lineTo(x, y + half);
      ctx.moveTo(x - half * 0.7, y - half * 0.7);
      ctx.lineTo(x + half * 0.7, y + half * 0.7);
      ctx.moveTo(x + half * 0.7, y - half * 0.7);
      ctx.lineTo(x - half * 0.7, y + half * 0.7);
      ctx.stroke();
      break;
    case "hash":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half * 0.5);
      ctx.lineTo(x + half, y - half * 0.5);
      ctx.moveTo(x - half, y + half * 0.5);
      ctx.lineTo(x + half, y + half * 0.5);
      ctx.moveTo(x - half * 0.5, y - half);
      ctx.lineTo(x - half * 0.5, y + half);
      ctx.moveTo(x + half * 0.5, y - half);
      ctx.lineTo(x + half * 0.5, y + half);
      ctx.stroke();
      break;
    case "semicolon":
      ctx.beginPath();
      ctx.moveTo(x - half * 0.3, y - half * 0.5);
      ctx.lineTo(x + half * 0.3, y - half * 0.5);
      ctx.moveTo(x - half * 0.3, y + half * 0.3);
      ctx.lineTo(x + half * 0.3, y + half * 0.3);
      ctx.lineTo(x - half * 0.3, y + half);
      ctx.stroke();
      break;
    case "slash":
      ctx.beginPath();
      ctx.moveTo(x - half, y + half);
      ctx.lineTo(x + half, y - half);
      ctx.stroke();
      break;
    case "y-shape":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x, y);
      ctx.lineTo(x + half, y - half);
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + half);
      ctx.stroke();
      break;
    case "v-shape":
      ctx.beginPath();
      ctx.moveTo(x - half, y - half);
      ctx.lineTo(x, y + half);
      ctx.lineTo(x + half, y - half);
      ctx.stroke();
      break;
    case "golden-lines":
      if (!goldenAngles) break;
      const angles: number[] = [];
      const angleValues = [0, 36, 72, 90, 137, 223];
      for (let i = 0; i < goldenAngles.length; i++) {
        if (goldenAngles[i]) angles.push(angleValues[i]);
      }
      if (angles.length === 0) break;
      const selectedAngle = storedGoldenAngle !== undefined ? storedGoldenAngle : angles[Math.floor(Math.random() * angles.length)];
      const rad = (selectedAngle * Math.PI) / 180;
      const len = (size + (goldenLineLen || 15)) / 2;
      const dx = Math.cos(rad) * len;
      const dy = Math.sin(rad) * len;
      ctx.lineWidth = lineWidth || (1 + ((brushRadius || 11) / 10));
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
      break;
  }
};

// Helper function: Convert linear slider value (1-100) to logarithmic brush size (1-333px)
// Logarithmic scale REVERSED: slider low = large brush, slider high = small brush
const sliderToBrushSize = (sliderValue: number): number => {
  if (sliderValue >= 100) return 1;
  if (sliderValue <= 1) return 333;
  // Reverse the slider: 100→1, 1→100, then apply log for fine control at small sizes
  const reversedSlider = 101 - sliderValue;
  const logSlider = Math.log(reversedSlider);
  const logMax = Math.log(100);
  const normalized = logSlider / logMax; // 0 to 1
  return 1 + (333 - 1) * normalized;
};

export default function App12() {
  const [, navigate] = useLocation();
  const TORUS_SIZE = 600; // The tileable square
  const MARGIN = 120; // Space around torus to see wrapping
  const TOTAL_SIZE = TORUS_SIZE + MARGIN * 2;
  const SESSION_DURATION = 300000; // 5 minutes in milliseconds (changeable here)

  const [sessionStartTime] = useState(Date.now());
  const [elapsedTime, setElapsedTime] = useState(0);
  const [sessionEndTime, setSessionEndTime] = useState(Date.now() + SESSION_DURATION);
  const [showTimeUpModal, setShowTimeUpModal] = useState(false);
  const [extensionUsed, setExtensionUsed] = useState(false);

  // Load from localStorage or use defaults
  const [brushRadiusSlider, setBrushRadiusSlider] = useState(() => {
    const saved = localStorage.getItem("app12-brushRadius");
    const value = saved ? parseFloat(saved) : 100; // Default to 100 (gives 1px base)
    if (value > 100 || value < 1) {
      localStorage.removeItem("app12-brushRadius");
      return 100;
    }
    return value;
  });
  
  // Fine-tune brush slider (0-22px)
  const [brushFineTune, setBrushFineTune] = useState(() => {
    const saved = localStorage.getItem("app12-brushFineTune");
    return saved ? parseFloat(saved) : 20; // Default to 20 (total 21px with 1px base)
  });

  // Compute actual brush size from logarithmic slider + fine-tune
  const brushRadius = sliderToBrushSize(brushRadiusSlider) + brushFineTune;
  const [drag, setDrag] = useState(() => {
    const saved = localStorage.getItem("app12-drag");
    return saved ? parseFloat(saved) : 0.93;
  });
  const [force, setForce] = useState(() => {
    const saved = localStorage.getItem("app12-force");
    return saved ? parseFloat(saved) : 1.6;
  });
  const [particleCount, setParticleCount] = useState(5.55);
  const [particleSizeMin, setParticleSizeMin] = useState(() => {
    const saved = localStorage.getItem("app12-particleSizeMin");
    return saved ? parseFloat(saved) : 11;
  });
  const [particleSizeMax, setParticleSizeMax] = useState(() => {
    const saved = localStorage.getItem("app12-particleSizeMax");
    return saved ? parseFloat(saved) : 11;
  });
  const [grainConstraint, setGrainConstraint] = useState(() => {
    const saved = localStorage.getItem("app12-grainConstraint");
    return saved ? saved === "true" : false;
  });
  const [inverted, setInverted] = useState(() => {
    const saved = localStorage.getItem("app12-inverted");
    return saved ? saved === "true" : false;
  });
  const [showDebug, setShowDebug] = useState(false);
  const [panelMinimized, setPanelMinimized] = useState(false);
  const [importedImageData, setImportedImageData] = useState<ImageData | null>(null);
  const [attractionStrength, setAttractionStrength] = useState(() => {
    const saved = localStorage.getItem("app12-attractionStrength");
    return saved ? parseFloat(saved) : 0;
  });
  const [attractionAlgorithm, setAttractionAlgorithm] = useState<"2d-aware" | "sample-less" | "threshold">(() => {
    const saved = localStorage.getItem("app12-attractionAlgorithm");
    return (saved as "2d-aware" | "sample-less" | "threshold") || "2d-aware";
  });
  const [colorAttractionEnabled, setColorAttractionEnabled] = useState(() => {
    const saved = localStorage.getItem("app12-colorAttractionEnabled");
    return saved ? saved === "true" : true;
  });
  const [brushWhenFrozen, setBrushWhenFrozen] = useState(() => {
    const saved = localStorage.getItem("app12-brushWhenFrozen");
    return saved ? saved === "true" : false;
  });
  const [showImageBackground, setShowImageBackground] = useState(() => {
    const saved = localStorage.getItem("app12-showImageBackground");
    return saved ? saved === "true" : true;
  });
  const [particleColor, setParticleColor] = useState(() => {
    const saved = localStorage.getItem("app12-particleColor");
    return saved ? saved : "#ffffff";
  });
  const [particleColorOpacity, setParticleColorOpacity] = useState(() => {
    const saved = localStorage.getItem("app12-particleColorOpacity");
    return saved ? parseFloat(saved) : 100;
  });
  const [isFrozen, setIsFrozen] = useState(() => {
    const saved = localStorage.getItem("app12-isFrozen");
    return saved ? saved === "true" : false;
  });
  const [animationSpeed, setAnimationSpeed] = useState(() => {
    const saved = localStorage.getItem("app12-animationSpeed");
    return saved ? parseFloat(saved) : 100;
  });
  const [repulsionStrength, setRepulsionStrength] = useState(() => {
    const saved = localStorage.getItem("app12-repulsionStrength");
    return saved ? parseFloat(saved) : 0;
  });
  const [antiClumpingEnabled, setAntiClumpingEnabled] = useState(() => {
    const saved = localStorage.getItem("app12-antiClumpingEnabled");
    return saved ? saved === "true" : false;
  });
  const [dispersalStrength, setDispersalStrength] = useState(() => {
    const saved = localStorage.getItem("app12-dispersalStrength");
    return saved ? parseFloat(saved) : 50;
  });
  const { toast } = useToast();
  const [saveFormat, setSaveFormat] = useState<"png" | "jpeg">("jpeg");
  const [jpegQuality, setJpegQuality] = useState(1.0);
  const [hiResView, setHiResView] = useState(1);
  const [particleShape, setParticleShape] = useState<"square" | "circle" | "circle-outline" | "line" | "triangle" | "cross" | "tiny-dots" | "backslash" | "quotes" | "question">(() => {
    const saved = localStorage.getItem("app12-particleShape");
    return (saved as any) || "square";
  });
  const [fastParticleShape, setFastParticleShape] = useState<"cross" | "line" | "circle-outline" | "plus" | "x" | "asterisk" | "hash" | "semicolon" | "slash" | "y-shape" | "v-shape" | "custom" | "golden-lines" | "none">(() => {
    const saved = localStorage.getItem("app12-fastParticleShape");
    return (saved as any) || "cross";
  });
  const [goldenAngle0, setGoldenAngle0] = useState(() => localStorage.getItem("app12-goldenAngle0") === "true" ? true : false);
  const [goldenAngle36, setGoldenAngle36] = useState(() => localStorage.getItem("app12-goldenAngle36") === "true" ? true : false);
  const [goldenAngle72, setGoldenAngle72] = useState(() => localStorage.getItem("app12-goldenAngle72") === "true" ? true : false);
  const [goldenAngle90, setGoldenAngle90] = useState(() => localStorage.getItem("app12-goldenAngle90") === "true" ? true : false);
  const [goldenAngle137, setGoldenAngle137] = useState(() => localStorage.getItem("app12-goldenAngle137") === "true" ? true : false);
  const [goldenAngle223, setGoldenAngle223] = useState(() => localStorage.getItem("app12-goldenAngle223") === "true" ? true : true);
  const [goldenLineLength, setGoldenLineLength] = useState(() => {
    const saved = localStorage.getItem("app12-goldenLineLength");
    return saved ? parseFloat(saved) : 15;
  });
  const [customCharacters, setCustomCharacters] = useState(() => {
    const saved = localStorage.getItem("app12-customCharacters");
    return saved ? saved : "A";
  });
  const [showCustomCharModal, setShowCustomCharModal] = useState(false);
  const [tempCharInput, setTempCharInput] = useState("");
  const [threeColorMode, setThreeColorMode] = useState(() => {
    const saved = localStorage.getItem("app12-threeColorMode");
    return saved ? saved === "true" : false;
  });
  const [lightColor, setLightColor] = useState(() => {
    const saved = localStorage.getItem("app12-lightColor");
    return saved ? saved : "#ffffff";
  });
  const [lightColorOpacity, setLightColorOpacity] = useState(() => {
    const saved = localStorage.getItem("app12-lightColorOpacity");
    return saved ? parseFloat(saved) : 100;
  });
  const [darkColor, setDarkColor] = useState(() => {
    const saved = localStorage.getItem("app12-darkColor");
    return saved ? saved : "#000000";
  });
  const [darkColorOpacity, setDarkColorOpacity] = useState(() => {
    const saved = localStorage.getItem("app12-darkColorOpacity");
    return saved ? parseFloat(saved) : 100;
  });
  const [autoAverageNeutral, setAutoAverageNeutral] = useState(() => {
    const saved = localStorage.getItem("app12-autoAverageNeutral");
    return saved ? saved === "true" : true; // Default to true
  });
  const [neutralColor, setNeutralColor] = useState(() => {
    const saved = localStorage.getItem("app12-neutralColor");
    if (saved) return saved;
    // Default to average of light and dark
    const light = hexToRgb("#ffffff");
    const dark = hexToRgb("#000000");
    const avg = [
      Math.round((light[0] + dark[0]) / 2),
      Math.round((light[1] + dark[1]) / 2),
      Math.round((light[2] + dark[2]) / 2)
    ];
    return rgbToHex(avg[0], avg[1], avg[2]);
  });
  const [neutralColorOpacity, setNeutralColorOpacity] = useState(() => {
    const saved = localStorage.getItem("app12-neutralColorOpacity");
    return saved ? parseFloat(saved) : 100;
  });
  const [backgroundColor, setBackgroundColor] = useState(() => {
    const saved = localStorage.getItem("app12-backgroundColor");
    return saved ? saved : "#0a0a0a";
  });
  const [backgroundColorOpacity, setBackgroundColorOpacity] = useState(() => {
    const saved = localStorage.getItem("app12-backgroundColorOpacity");
    return saved ? parseFloat(saved) : 100;
  });
  const [missileActive, setMissileActive] = useState(false);
  const [missileTracking, setMissileTracking] = useState(() => {
    const saved = localStorage.getItem("app12-missileTracking");
    return saved ? parseFloat(saved) : 50;
  });
  const [missileVelocity, setMissileVelocity] = useState(() => {
    const saved = localStorage.getItem("app12-missileVelocity");
    return saved ? parseFloat(saved) : 50;
  });
  const [missileBrushSize, setMissileBrushSize] = useState(() => {
    const saved = localStorage.getItem("app12-missileBrushSize");
    const value = saved ? parseFloat(saved) : 15;
    // Reject unreasonable values to fix corrupted localStorage
    if (value > 20 || value < 5) {
      localStorage.removeItem("app12-missileBrushSize");
      return 15;
    }
    return value;
  });
  const [minBrushSize, setMinBrushSize] = useState(() => {
    const saved = localStorage.getItem("app12-minBrushSize");
    return saved ? parseFloat(saved) : 5;
  });
  const [maxBrushSize, setMaxBrushSize] = useState(() => {
    const saved = localStorage.getItem("app12-maxBrushSize");
    return saved ? parseFloat(saved) : 77;
  });
  const [missileVelocitySensitive, setMissileVelocitySensitive] = useState(() => {
    const saved = localStorage.getItem("app12-missileVelocitySensitive");
    return saved ? parseFloat(saved) : 0;
  });
  // Cursor size now derives from brush size with small indicator circle
  const cursorSize = Math.max(15, brushRadius / 2);
  const [lineWidth, setLineWidth] = useState(() => {
    const saved = localStorage.getItem("app12-lineWidth");
    return saved ? parseFloat(saved) : 1;
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const pointerRef = useRef({ x: 0, y: 0, active: false });
  const missileRef = useRef({ x: TORUS_SIZE / 2, y: TORUS_SIZE / 2, vx: 0, vy: 0 });
  const velocityTrackingRef = useRef({ prevX: 0, prevY: 0, velocity: 0, lastTime: Date.now() });
  const animationRef = useRef<number>();
  const canvasBoundsRef = useRef({ x: 0, y: 0, torusX: MARGIN, torusY: MARGIN, torusSize: TORUS_SIZE, totalSize: TOTAL_SIZE });
  const perfRef = useRef({ fps: 0, frameTime: 0, frameCount: 0, lastTime: Date.now() });
  const darkPixelsRef = useRef<Array<{ x: number; y: number }>>([]);
  const lightPixelsRef = useRef<Array<{ x: number; y: number }>>([]);

  // Save slider values to localStorage whenever they change
  useEffect(() => {
    localStorage.setItem("app12-brushRadius", brushRadiusSlider.toString());
  }, [brushRadiusSlider]);

  useEffect(() => {
    localStorage.setItem("app12-brushFineTune", brushFineTune.toString());
  }, [brushFineTune]);

  useEffect(() => {
    localStorage.setItem("app12-drag", drag.toString());
  }, [drag]);

  useEffect(() => {
    localStorage.setItem("app12-force", force.toString());
  }, [force]);


  useEffect(() => {
    localStorage.setItem("app12-particleSizeMin", particleSizeMin.toString());
  }, [particleSizeMin]);

  useEffect(() => {
    localStorage.setItem("app12-particleSizeMax", particleSizeMax.toString());
  }, [particleSizeMax]);

  useEffect(() => {
    localStorage.setItem("app12-grainConstraint", grainConstraint.toString());
  }, [grainConstraint]);

  useEffect(() => {
    localStorage.setItem("app12-inverted", inverted.toString());
  }, [inverted]);

  useEffect(() => {
    localStorage.setItem("app12-attractionStrength", attractionStrength.toString());
  }, [attractionStrength]);

  useEffect(() => {
    localStorage.setItem("app12-attractionAlgorithm", attractionAlgorithm);
  }, [attractionAlgorithm]);

  useEffect(() => {
    localStorage.setItem("app12-colorAttractionEnabled", colorAttractionEnabled.toString());
  }, [colorAttractionEnabled]);

  useEffect(() => {
    localStorage.setItem("app12-brushWhenFrozen", brushWhenFrozen.toString());
  }, [brushWhenFrozen]);

  useEffect(() => {
    localStorage.setItem("app12-showImageBackground", showImageBackground.toString());
  }, [showImageBackground]);

  useEffect(() => {
    localStorage.setItem("app12-lineWidth", lineWidth.toString());
  }, [lineWidth]);

  useEffect(() => {
    localStorage.setItem("app12-particleColor", particleColor);
  }, [particleColor]);

  useEffect(() => {
    localStorage.setItem("app12-particleColorOpacity", particleColorOpacity.toString());
  }, [particleColorOpacity]);

  useEffect(() => {
    localStorage.setItem("app12-isFrozen", isFrozen.toString());
  }, [isFrozen]);

  useEffect(() => {
    localStorage.setItem("app12-animationSpeed", animationSpeed.toString());
  }, [animationSpeed]);

  useEffect(() => {
    localStorage.setItem("app12-repulsionStrength", repulsionStrength.toString());
  }, [repulsionStrength]);

  useEffect(() => {
    localStorage.setItem("app12-antiClumpingEnabled", antiClumpingEnabled.toString());
  }, [antiClumpingEnabled]);

  useEffect(() => {
    localStorage.setItem("app12-dispersalStrength", dispersalStrength.toString());
  }, [dispersalStrength]);

  useEffect(() => {
    localStorage.setItem("app12-threeColorMode", threeColorMode.toString());
  }, [threeColorMode]);

  useEffect(() => {
    localStorage.setItem("app12-lightColor", lightColor);
  }, [lightColor]);

  useEffect(() => {
    localStorage.setItem("app12-lightColorOpacity", lightColorOpacity.toString());
  }, [lightColorOpacity]);

  useEffect(() => {
    localStorage.setItem("app12-darkColor", darkColor);
  }, [darkColor]);

  useEffect(() => {
    localStorage.setItem("app12-darkColorOpacity", darkColorOpacity.toString());
  }, [darkColorOpacity]);

  useEffect(() => {
    localStorage.setItem("app12-neutralColor", neutralColor);
  }, [neutralColor]);

  useEffect(() => {
    localStorage.setItem("app12-neutralColorOpacity", neutralColorOpacity.toString());
  }, [neutralColorOpacity]);

  useEffect(() => {
    localStorage.setItem("app12-autoAverageNeutral", autoAverageNeutral.toString());
  }, [autoAverageNeutral]);

  useEffect(() => {
    localStorage.setItem("app12-backgroundColor", backgroundColor);
  }, [backgroundColor]);

  useEffect(() => {
    localStorage.setItem("app12-backgroundColorOpacity", backgroundColorOpacity.toString());
  }, [backgroundColorOpacity]);

  useEffect(() => {
    localStorage.setItem("app12-missileTracking", missileTracking.toString());
  }, [missileTracking]);

  useEffect(() => {
    localStorage.setItem("app12-missileVelocity", missileVelocity.toString());
  }, [missileVelocity]);

  useEffect(() => {
    localStorage.setItem("app12-missileBrushSize", missileBrushSize.toString());
  }, [missileBrushSize]);

  useEffect(() => {
    localStorage.setItem("app12-minBrushSize", minBrushSize.toString());
  }, [minBrushSize]);

  useEffect(() => {
    localStorage.setItem("app12-maxBrushSize", maxBrushSize.toString());
  }, [maxBrushSize]);

  useEffect(() => {
    localStorage.setItem("app12-missileVelocitySensitive", missileVelocitySensitive.toString());
  }, [missileVelocitySensitive]);

  useEffect(() => {
    localStorage.setItem("app12-particleShape", particleShape);
    // Unfreeze animation to show new shape, then refreeze
    setIsFrozen(false);
    const timer = setTimeout(() => {
      setIsFrozen(true);
    }, 800);
    return () => clearTimeout(timer);
  }, [particleShape]);

  useEffect(() => {
    localStorage.setItem("app12-fastParticleShape", fastParticleShape);
    if (fastParticleShape === "custom") {
      setShowCustomCharModal(true);
      setTempCharInput(customCharacters);
    } else {
      // Unfreeze animation to show new fast shape, then refreeze
      setIsFrozen(false);
      const timer = setTimeout(() => {
        setIsFrozen(true);
      }, 800);
      return () => clearTimeout(timer);
    }
  }, [fastParticleShape]);

  useEffect(() => {
    localStorage.setItem("app12-customCharacters", customCharacters);
  }, [customCharacters]);

  // Auto-calculate neutral color when light/dark colors change (if auto-average is enabled)
  useEffect(() => {
    if (autoAverageNeutral) {
      const light = hexToRgb(lightColor);
      const dark = hexToRgb(darkColor);
      const avg = [
        Math.round((light[0] + dark[0]) / 2),
        Math.round((light[1] + dark[1]) / 2),
        Math.round((light[2] + dark[2]) / 2)
      ];
      setNeutralColor(rgbToHex(avg[0], avg[1], avg[2]));
    }
  }, [autoAverageNeutral, lightColor, darkColor]);

  // When constraint is enabled, sync min and max
  useEffect(() => {
    if (grainConstraint) {
      // Use the minimum value as the uniform size
      setParticleSizeMax(particleSizeMin);
    }
  }, [grainConstraint, particleSizeMin]);

  // Turn off missile when frozen
  useEffect(() => {
    if (isFrozen) {
      setMissileActive(false);
    }
  }, [isFrozen]);

  // Timer for 5-minute session with modal offer
  useEffect(() => {
    const timerInterval = setInterval(() => {
      const now = Date.now();
      const elapsed = now - sessionStartTime;
      setElapsedTime(elapsed);

      if (now >= sessionEndTime) {
        clearInterval(timerInterval);
        setShowTimeUpModal(true);
      }
    }, 100);

    return () => clearInterval(timerInterval);
  }, [sessionStartTime, sessionEndTime]);

  // Initialize and save last accessed time when leaving the page
  useEffect(() => {
    // Set initial access time if not already set
    if (!localStorage.getItem("app12-lastAccessed")) {
      localStorage.setItem("app12-lastAccessed", Date.now().toString());
    }
    
    // Save time when leaving
    return () => {
      localStorage.setItem("app12-lastAccessed", Date.now().toString());
    };
  }, []);

  // Function to redraw canvas with fresh particles
  const handleRedrawCanvas = () => {
    const baseSpacing = 12;
    const spacing = Math.max(2, baseSpacing / Math.sqrt(particleCount));
    const particles: Particle[] = [];

    for (let x = 0; x < TORUS_SIZE; x += spacing) {
      for (let y = 0; y < TORUS_SIZE; y += spacing) {
        const noiseVal = noise(x / 200, y / 200);
        if (noiseVal > 0.35) {
          // Pre-calculate golden angle if golden lines are enabled
          let goldenAngle: number | undefined;
          if (fastParticleShape === "golden-lines") {
            const goldenAnglesArray = [goldenAngle0, goldenAngle36, goldenAngle72, goldenAngle90, goldenAngle137, goldenAngle223];
            const availableAngles: number[] = [];
            const angleValues = [0, 36, 72, 90, 137, 223];
            for (let i = 0; i < goldenAnglesArray.length; i++) {
              if (goldenAnglesArray[i]) availableAngles.push(angleValues[i]);
            }
            if (availableAngles.length > 0) {
              goldenAngle = availableAngles[Math.floor(Math.random() * availableAngles.length)];
            }
          }
          particles.push({
            x: x + (Math.random() - 0.5) * spacing,
            y: y + (Math.random() - 0.5) * spacing,
            vx: 0,
            vy: 0,
            goldenLineAngle: goldenAngle,
          });
        }
      }
    }
    particlesRef.current = particles;
  };

  // Function to redraw based on image brightness - map to light/neutral/dark colors
  const handleRedrawFromImage = () => {
    if (!importedImageData) {
      alert("Please import an image first");
      return;
    }

    const particles: Particle[] = [];
    const data = importedImageData.data;

    // Brightness thresholds for categorization
    const DARK_THRESHOLD = 85;    // Pixels darker than this
    const LIGHT_THRESHOLD = 170;  // Pixels lighter than this (middle = neutral)

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const a = data[i + 3];
      const brightness = (r + g + b) / 3;

      const pixelIndex = i / 4;
      const x = pixelIndex % TORUS_SIZE;
      const y = Math.floor(pixelIndex / TORUS_SIZE);

      // Skip completely transparent pixels
      if (a === 0) continue;

      // Create particle with probability based on particleCount
      if (Math.random() < (particleCount / 33.33)) {
        // Determine color based on brightness
        let particleColor: string;
        let opacityValue: number;

        if (brightness < DARK_THRESHOLD) {
          // Dark pixels use dark color
          const rgb = hexToRgb(darkColor);
          particleColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${darkColorOpacity / 100})`;
          opacityValue = darkColorOpacity / 100;
        } else if (brightness > LIGHT_THRESHOLD) {
          // Light pixels use light color
          const rgb = hexToRgb(lightColor);
          particleColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${lightColorOpacity / 100})`;
          opacityValue = lightColorOpacity / 100;
        } else {
          // Neutral pixels use neutral color
          const rgb = hexToRgb(neutralColor);
          particleColor = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${neutralColorOpacity / 100})`;
          opacityValue = neutralColorOpacity / 100;
        }

        // Pre-calculate golden angle if golden lines are enabled
        let goldenAngle: number | undefined;
        if (fastParticleShape === "golden-lines") {
          const goldenAnglesArray = [goldenAngle0, goldenAngle36, goldenAngle72, goldenAngle90, goldenAngle137, goldenAngle223];
          const availableAngles: number[] = [];
          const angleValues = [0, 36, 72, 90, 137, 223];
          for (let i = 0; i < goldenAnglesArray.length; i++) {
            if (goldenAnglesArray[i]) availableAngles.push(angleValues[i]);
          }
          if (availableAngles.length > 0) {
            goldenAngle = availableAngles[Math.floor(Math.random() * availableAngles.length)];
          }
        }
        particles.push({
          x: x + (Math.random() - 0.5) * 2,
          y: y + (Math.random() - 0.5) * 2,
          vx: 0,
          vy: 0,
          color: particleColor,
          goldenLineAngle: goldenAngle,
        });
      }
    }

    particlesRef.current = particles;
  };

  // Scan image for dark pixels with algorithm-specific processing
  const scanForDarkPixels = (imageData: ImageData) => {
    const data = imageData.data;
    const darkPixels: Array<{ x: number; y: number }> = [];
    
    // Algorithm-specific thresholds
    let threshold = 180; // Default
    if (attractionAlgorithm === "threshold") {
      threshold = 120; // Stricter threshold - only very dark pixels
    }

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const brightness = (r + g + b) / 3;

      if (brightness < threshold) {
        const pixelIndex = i / 4;
        const x = pixelIndex % TORUS_SIZE;
        const y = Math.floor(pixelIndex / TORUS_SIZE);
        darkPixels.push({ x, y });
      }
    }

    // Apply algorithm-specific filtering
    if (attractionAlgorithm === "2d-aware") {
      // 2D-aware: divide into grid cells and keep one pixel per cell for even distribution
      const gridSize = 16;
      const cellSize = TORUS_SIZE / gridSize;
      const grid = new Map<string, { x: number; y: number }>();
      
      darkPixels.forEach(px => {
        const cellX = Math.floor(px.x / cellSize);
        const cellY = Math.floor(px.y / cellSize);
        const key = `${cellX},${cellY}`;
        if (!grid.has(key)) {
          grid.set(key, px);
        }
      });
      darkPixelsRef.current = Array.from(grid.values());
    } else if (attractionAlgorithm === "sample-less") {
      // Sample less: keep only ~100 pixels total
      const targetCount = 100;
      const sampleRate = Math.max(1, Math.floor(darkPixels.length / targetCount));
      darkPixelsRef.current = darkPixels.filter((_, i) => i % sampleRate === 0);
    } else {
      // threshold: use all pixels from stricter threshold
      darkPixelsRef.current = darkPixels;
    }
  };

  // Scan image for light pixels
  const scanForLightPixels = (imageData: ImageData) => {
    const data = imageData.data;
    const lightPixels: Array<{ x: number; y: number }> = [];
    const threshold = 75; // Pixels brighter than this (complementary to dark threshold of 180)

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const brightness = (r + g + b) / 3;

      if (brightness > threshold) {
        const pixelIndex = i / 4;
        const x = pixelIndex % TORUS_SIZE;
        const y = Math.floor(pixelIndex / TORUS_SIZE);
        lightPixels.push({ x, y });
      }
    }

    lightPixelsRef.current = lightPixels;
  };

  // Handle image import
  const handleImageImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const tempCanvas = document.createElement("canvas");
        tempCanvas.width = TORUS_SIZE;
        tempCanvas.height = TORUS_SIZE;
        const ctx = tempCanvas.getContext("2d");
        if (!ctx) return;

        // Draw image scaled/centered to fit the square
        const scale = Math.max(TORUS_SIZE / img.width, TORUS_SIZE / img.height);
        const x = (TORUS_SIZE - img.width * scale) / 2;
        const y = (TORUS_SIZE - img.height * scale) / 2;
        ctx.drawImage(img, x, y, img.width * scale, img.height * scale);

        // Get image data
        const imageData = ctx.getImageData(0, 0, TORUS_SIZE, TORUS_SIZE);
        setImportedImageData(imageData);
        scanForDarkPixels(imageData);
        scanForLightPixels(imageData);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const resizeCanvas = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      // Center the total canvas area (with margins)
      const x = (canvas.width - TOTAL_SIZE) / 2;
      const y = (canvas.height - TOTAL_SIZE) / 2;
      canvasBoundsRef.current = { x, y, torusX: MARGIN, torusY: MARGIN, torusSize: TORUS_SIZE, totalSize: TOTAL_SIZE };
    };
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);

    // Initialize particles only on first mount
    if (particlesRef.current.length === 0) {
      handleRedrawCanvas();
    }

    // PHYSICS PARAMETERS
    const DRAG = drag;
    const POINTER_FORCE = force * 3; // Boost brush force significantly
    const FORCE_FALLOFF = 0.8;
    const VELOCITY_THRESHOLD = 0.008;
    const MIN_SEPARATION = 5;
    const SPEED_MULTIPLIER = animationSpeed / 100;

    const updateParticles = () => {
      // Skip updates if frozen, unless brush mode is active
      if (isFrozen && !brushWhenFrozen) return;

      const particles = particlesRef.current;
      const { x: px, y: py, active } = pointerRef.current;
      let hasMovement = false;

      particles.forEach((p) => {
        // Apply drag only if moving
        if (p.vx !== 0 || p.vy !== 0) {
          p.vx *= DRAG;
          p.vy *= DRAG;

          if (Math.abs(p.vx) < VELOCITY_THRESHOLD) p.vx = 0;
          if (Math.abs(p.vy) < VELOCITY_THRESHOLD) p.vy = 0;

          // Update position with animation speed multiplier
          p.x += p.vx * SPEED_MULTIPLIER;
          p.y += p.vy * SPEED_MULTIPLIER;

          // Torus wrapping within the square
          p.x = wrapTorusX(p.x, TORUS_SIZE);
          p.y = wrapTorusY(p.y, TORUS_SIZE);

          hasMovement = true;
        }

        // Image-based attraction to dark pixels (skip if in frozen-brush mode)
        if (!brushWhenFrozen && colorAttractionEnabled && attractionStrength > 0 && darkPixelsRef.current.length > 0) {
          let closestDist = Infinity;
          let closestDarkPixel = darkPixelsRef.current[0];

          // Find nearest dark pixel - no additional sampling since algorithm already did it
          for (let i = 0; i < darkPixelsRef.current.length; i++) {
            const darkPx = darkPixelsRef.current[i];
            const dx = p.x - darkPx.x;
            const dy = p.y - darkPx.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < closestDist) {
              closestDist = distSq;
              closestDarkPixel = darkPx;
            }
          }

          const dist = Math.sqrt(closestDist);
          const maxAttractDist = 200; // Increased attraction range
          if (dist < maxAttractDist && dist > 1) {
            const dpx = closestDarkPixel.x - p.x;
            const dpy = closestDarkPixel.y - p.y;
            // More gradual attraction with variance
            const strength = (attractionStrength * 0.05) * (1 - (dist / maxAttractDist) * 0.8);
            const forceVal = strength / dist;

            // Add small random spread to avoid tight clumping
            const randomSpread = (Math.random() - 0.5) * 0.1;
            p.vx += dpx * forceVal * (1 + randomSpread);
            p.vy += dpy * forceVal * (1 + randomSpread);
            hasMovement = true;
          }
        }

        // Image-based repulsion from light pixels (skip if in frozen-brush mode)
        if (!brushWhenFrozen && repulsionStrength > 0 && lightPixelsRef.current.length > 0) {
          let closestDist = Infinity;
          let closestLightPixel = lightPixelsRef.current[0];

          // Find nearest light pixel (reduced sampling for better accuracy)
          const sampleRate = Math.max(1, Math.floor(lightPixelsRef.current.length / 500));
          for (let i = 0; i < lightPixelsRef.current.length; i += sampleRate) {
            const lightPx = lightPixelsRef.current[i];
            const dx = p.x - lightPx.x;
            const dy = p.y - lightPx.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < closestDist) {
              closestDist = distSq;
              closestLightPixel = lightPx;
            }
          }

          const dist = Math.sqrt(closestDist);
          const maxRepelDist = 200; // Same range as attraction
          if (dist < maxRepelDist && dist > 1) {
            const dpx = p.x - closestLightPixel.x; // REVERSE direction for repulsion
            const dpy = p.y - closestLightPixel.y;
            // More gradual repulsion with variance
            const strength = (repulsionStrength * 0.05) * (1 - (dist / maxRepelDist) * 0.8);
            const forceVal = strength / dist;

            // Add small random spread
            const randomSpread = (Math.random() - 0.5) * 0.1;
            p.vx += dpx * forceVal * (1 + randomSpread);
            p.vy += dpy * forceVal * (1 + randomSpread);
            hasMovement = true;
          }
        }

        // 9-POINT RAKE: Pointer push from all 9 positions!
        // Disable brush when missile is active, or when frozen without brush mode on
        if (active && !missileActive && (!isFrozen || brushWhenFrozen)) {
          const bounds = canvasBoundsRef.current;
          // Convert screen coords to torus coords
          const torusXMain = px - bounds.x - bounds.torusX;
          const torusYMain = py - bounds.y - bounds.torusY;

          // Use the brush radius from the slider (now logarithmic 1-333px)
          const effectiveBrushRadius = brushRadius;

          // Apply force from all 9 rake positions
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const torusX = torusXMain + dx * TORUS_SIZE;
              const torusY = torusYMain + dy * TORUS_SIZE;

              const dpx = p.x - torusX;
              const dpy = p.y - torusY;
              const distSq = dpx * dpx + dpy * dpy;
              const radiusSq = effectiveBrushRadius * effectiveBrushRadius;

              if (distSq < radiusSq && distSq > 0) {
                const dist = Math.sqrt(distSq);
                const strength = POINTER_FORCE * (1 - dist / effectiveBrushRadius) * FORCE_FALLOFF;
                const forceVal = strength / dist;

                p.vx += (dpx / dist) * strength;
                p.vy += (dpy / dist) * strength;
                hasMovement = true;
              }
            }
          }
        }
      });

      // Anti-clumping: inter-particle repulsion for dispersal
      // Use 5% dispersal when brush-while-frozen is active, otherwise use slider value
      const effectiveDispersalStrength = (isFrozen && brushWhenFrozen) ? 5 : dispersalStrength;
      if (antiClumpingEnabled && effectiveDispersalStrength > 0) {
        const dispersalMultiplier = effectiveDispersalStrength / 100;
        const dispersalRadius = 40;
        const dispersalRadiusSq = dispersalRadius * dispersalRadius;

        for (let i = 0; i < particles.length; i++) {
          const p1 = particles[i];
          
          // Check nearby particles (limited range for performance)
          for (let j = i + 1; j < Math.min(i + 25, particles.length); j++) {
            const p2 = particles[j];

            let dx = p2.x - p1.x;
            let dy = p2.y - p1.y;

            // Torus-aware distance
            if (dx > TORUS_SIZE / 2) dx -= TORUS_SIZE;
            if (dx < -TORUS_SIZE / 2) dx += TORUS_SIZE;
            if (dy > TORUS_SIZE / 2) dy -= TORUS_SIZE;
            if (dy < -TORUS_SIZE / 2) dy += TORUS_SIZE;

            const distSq = dx * dx + dy * dy;

            if (distSq < dispersalRadiusSq && distSq > 0) {
              const dist = Math.sqrt(distSq);
              // Push away with strength proportional to dispersal slider
              const strength = (1 - dist / dispersalRadius) * dispersalMultiplier * 0.3;
              const forceVal = strength / dist;

              p1.vx -= dx * forceVal;
              p1.vy -= dy * forceVal;
              p2.vx += dx * forceVal;
              p2.vy += dy * forceVal;
              hasMovement = true;
            }
          }
        }
      }

      // Collision detection
      if (hasMovement) {
        for (let i = 0; i < particles.length; i += 2) {
          const p1 = particles[i];
          if (p1.vx === 0 && p1.vy === 0) continue;

          for (let j = i + 1; j < Math.min(i + 20, particles.length); j++) {
            const p2 = particles[j];
            if (p2.vx === 0 && p2.vy === 0) continue;

            let dx = p2.x - p1.x;
            let dy = p2.y - p1.y;

            // Torus-aware distance (shortest path on toroid)
            if (dx > TORUS_SIZE / 2) dx -= TORUS_SIZE;
            if (dx < -TORUS_SIZE / 2) dx += TORUS_SIZE;
            if (dy > TORUS_SIZE / 2) dy -= TORUS_SIZE;
            if (dy < -TORUS_SIZE / 2) dy += TORUS_SIZE;

            const distSq = dx * dx + dy * dy;
            const minDistSq = MIN_SEPARATION * MIN_SEPARATION;

            if (distSq < minDistSq && distSq > 0) {
              const dist = Math.sqrt(distSq);
              const overlap = MIN_SEPARATION - dist;
              const push = overlap * 0.5 / dist;

              p1.x -= dx * push;
              p1.y -= dy * push;
              p2.x += dx * push;
              p2.y += dy * push;

              // Re-wrap after collision
              p1.x = wrapTorusX(p1.x, TORUS_SIZE);
              p1.y = wrapTorusY(p1.y, TORUS_SIZE);
              p2.x = wrapTorusX(p2.x, TORUS_SIZE);
              p2.y = wrapTorusY(p2.y, TORUS_SIZE);
            }
          }
        }
      }
    };

    const render = () => {
      const bounds = canvasBoundsRef.current;
      const canvasOffsetX = bounds.x;
      const canvasOffsetY = bounds.y;
      const torusScreenX = canvasOffsetX + bounds.torusX;
      const torusScreenY = canvasOffsetY + bounds.torusY;

      // Full screen background
      ctx.fillStyle = inverted ? "#ffffff" : "#000000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Margin area background (GRAY so it's visible)
      ctx.fillStyle = inverted ? "#e0e0e0" : "#222222";
      ctx.fillRect(canvasOffsetX, canvasOffsetY, bounds.totalSize, bounds.totalSize);

      // Main torus canvas area - use custom background color (skip if image is imported)
      if (!importedImageData) {
        const bgRgb = hexToRgb(backgroundColor);
        ctx.fillStyle = `rgba(${bgRgb[0]}, ${bgRgb[1]}, ${bgRgb[2]}, ${backgroundColorOpacity / 100})`;
        ctx.fillRect(torusScreenX, torusScreenY, bounds.torusSize, bounds.torusSize);
      }

      // Draw imported image if available and visible
      if (importedImageData && showImageBackground) {
        ctx.putImageData(importedImageData, torusScreenX, torusScreenY);
      }

      // Update missile position if active (heat-seeking tracking)
      if (missileActive) {
        const trackingFactor = missileTracking / 100;
        const velocityFactor = missileVelocity / 100;
        const dx = pointerRef.current.x - bounds.torusX - missileRef.current.x;
        const dy = pointerRef.current.y - bounds.torusY - missileRef.current.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > 1) {
          const steeringStrength = trackingFactor * 0.1;
          const targetVx = (dx / distance) * (3 * velocityFactor);
          const targetVy = (dy / distance) * (3 * velocityFactor);
          missileRef.current.vx += (targetVx - missileRef.current.vx) * steeringStrength;
          missileRef.current.vy += (targetVy - missileRef.current.vy) * steeringStrength;
        }
        
        missileRef.current.x += missileRef.current.vx * velocityFactor;
        missileRef.current.y += missileRef.current.vy * velocityFactor;
        missileRef.current.x = wrapTorusX(missileRef.current.x, bounds.torusSize);
        missileRef.current.y = wrapTorusY(missileRef.current.y, bounds.torusSize);

        // Missile disperses nearby particles
        // Calculate brush size based on FINGER velocity
        const fingerSpeed = velocityTrackingRef.current.velocity;
        const speedFactor = Math.min(fingerSpeed / 5, 1); // Normalize speed 0-1
        // Inverse scaling: fast movement = minBrushSize, slow movement = maxBrushSize
        const missileRadius = minBrushSize + (maxBrushSize - minBrushSize) * (1 - speedFactor);
        
        // Missile has its own independent push force (not reliant on repulsionStrength)
        const missilePushForce = 2.5;
        
        particlesRef.current.forEach((p) => {
          let dx = p.x - missileRef.current.x;
          let dy = p.y - missileRef.current.y;
          if (dx > bounds.torusSize / 2) dx -= bounds.torusSize;
          if (dx < -bounds.torusSize / 2) dx += bounds.torusSize;
          if (dy > bounds.torusSize / 2) dy -= bounds.torusSize;
          if (dy < -bounds.torusSize / 2) dy += bounds.torusSize;
          
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < missileRadius && dist > 0) {
            const pushForce = (1 - dist / missileRadius) * missilePushForce;
            p.vx += (dx / dist) * pushForce;
            p.vy += (dy / dist) * pushForce;
          }
        });
      }

      // Draw all particles with visible wrapping - VARIABLE SIZE!
      particlesRef.current.forEach((p, idx) => {
        // Random size per particle (deterministic based on index for consistency)
        const randomVal = Math.sin(idx * 12.9898) * 43758.5453;
        const normalized = randomVal - Math.floor(randomVal);
        const pSize = particleSizeMin + (particleSizeMax - particleSizeMin) * normalized;
        const pHalf = pSize / 2;
        
        // Determine particle color with opacity
        // If particle has a pre-assigned color (from image-based redraw), use it
        let colorStyle: string;
        if (p.color) {
          colorStyle = p.color;
          ctx.fillStyle = colorStyle;
        } else if (threeColorMode) {
          // Randomly pick between three colors based on particle index
          const colorRand = Math.sin(idx * 23.5234 + 7.234) * 98765.4321;
          const colorNorm = colorRand - Math.floor(colorRand);
          if (colorNorm < 0.33) {
            const rgb = hexToRgb(lightColor);
            colorStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${lightColorOpacity / 100})`;
            ctx.fillStyle = colorStyle;
          } else if (colorNorm < 0.66) {
            const rgb = hexToRgb(neutralColor);
            colorStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${neutralColorOpacity / 100})`;
            ctx.fillStyle = colorStyle;
          } else {
            const rgb = hexToRgb(darkColor);
            colorStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${darkColorOpacity / 100})`;
            ctx.fillStyle = colorStyle;
          }
        } else {
          const rgb = hexToRgb(particleColor);
          colorStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${particleColorOpacity / 100})`;
          ctx.fillStyle = colorStyle;
        }
        
        // Set stroke style and line width for fast particles
        ctx.strokeStyle = colorStyle;
        ctx.lineWidth = lineWidth;
        
        const screenX = torusScreenX + p.x;
        const screenY = torusScreenY + p.y;
        
        // Draw main particle with selected shape (or fast particle if enabled)
        const goldenAnglesArray = [goldenAngle0, goldenAngle36, goldenAngle72, goldenAngle90, goldenAngle137, goldenAngle223];
        if (fastParticleShape !== "none") {
          drawFastParticle(ctx, screenX, screenY, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
        } else {
          drawParticle(ctx, screenX, screenY, pSize, particleShape);
        }

        // Draw wrapped copies in margins - this shows the tiling!
        // When particle is near an edge, it appears in the margin area
        
        // Left wrap - particle appearing from right side
        if (p.x < 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX - TORUS_SIZE, screenY, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX - TORUS_SIZE, screenY, pSize, particleShape);
          }
        }
        
        // Right wrap - particle appearing from left side
        if (p.x > TORUS_SIZE - 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX + TORUS_SIZE, screenY, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX + TORUS_SIZE, screenY, pSize, particleShape);
          }
        }
        
        // Top wrap - particle appearing from bottom
        if (p.y < 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX, screenY - TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX, screenY - TORUS_SIZE, pSize, particleShape);
          }
        }
        
        // Bottom wrap - particle appearing from top (THIS IS THE KEY ONE!)
        if (p.y > TORUS_SIZE - 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX, screenY + TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX, screenY + TORUS_SIZE, pSize, particleShape);
          }
        }
        
        // Corners
        if (p.x < 60 && p.y < 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX - TORUS_SIZE, screenY - TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX - TORUS_SIZE, screenY - TORUS_SIZE, pSize, particleShape);
          }
        }
        if (p.x > TORUS_SIZE - 60 && p.y < 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX + TORUS_SIZE, screenY - TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX + TORUS_SIZE, screenY - TORUS_SIZE, pSize, particleShape);
          }
        }
        if (p.x < 60 && p.y > TORUS_SIZE - 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX - TORUS_SIZE, screenY + TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX - TORUS_SIZE, screenY + TORUS_SIZE, pSize, particleShape);
          }
        }
        if (p.x > TORUS_SIZE - 60 && p.y > TORUS_SIZE - 60) {
          if (fastParticleShape !== "none") {
            drawFastParticle(ctx, screenX + TORUS_SIZE, screenY + TORUS_SIZE, pSize, fastParticleShape, customCharacters, goldenAnglesArray, goldenLineLength, brushRadius, lineWidth, p.goldenLineAngle);
          } else {
            drawParticle(ctx, screenX + TORUS_SIZE, screenY + TORUS_SIZE, pSize, particleShape);
          }
        }
      });

      // Draw missile indicator if active
      if (missileActive) {
        const missileScreenX = torusScreenX + missileRef.current.x;
        const missileScreenY = torusScreenY + missileRef.current.y;
        
        // Calculate missile radius based on finger velocity (same as dispersal effect)
        const fingerSpeed = velocityTrackingRef.current.velocity;
        const speedFactor = Math.min(fingerSpeed / 5, 1);
        const missileRadiusVisual = minBrushSize + (maxBrushSize - minBrushSize) * (1 - speedFactor);
        
        // Draw missile dispersal circle (changes size with finger speed)
        ctx.strokeStyle = "rgba(255, 102, 0, 0.6)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(missileScreenX, missileScreenY, missileRadiusVisual, 0, Math.PI * 2);
        ctx.stroke();
        
        // Draw missile center crosshair
        ctx.strokeStyle = "#ff6600";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(missileScreenX - 10, missileScreenY);
        ctx.lineTo(missileScreenX + 10, missileScreenY);
        ctx.moveTo(missileScreenX, missileScreenY - 10);
        ctx.lineTo(missileScreenX, missileScreenY + 10);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(missileScreenX, missileScreenY, 8, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw VERY THICK BRIGHT BLUE outline around the main torus tile (VERY visible seam)
      ctx.strokeStyle = inverted ? "#0050cc" : "#0080ff";
      ctx.lineWidth = 6;
      ctx.strokeRect(torusScreenX - 3, torusScreenY - 3, bounds.torusSize + 6, bounds.torusSize + 6);

      // Draw thin lines to show margin boundaries
      ctx.strokeStyle = inverted ? "#999999" : "#444444";
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      // Left and right margin lines
      ctx.strokeRect(canvasOffsetX, canvasOffsetY, bounds.totalSize, bounds.totalSize);
      ctx.setLineDash([]);

      // Draw 9-point rake: BLUE CROSSHAIRS at all 9 wrapped positions!
      if (pointerRef.current.active) {
        ctx.strokeStyle = inverted ? "#0050cc" : "#0080ff"; // Bright blue (darker when inverted)
        ctx.lineWidth = 2;
        // Crosshair size matches current cursor size
        const crosshairSize = cursorSize / 2;
        
        // 9 crosshairs: center + 8 wrapped copies (3x3 grid)
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const crossX = pointerRef.current.x + dx * TORUS_SIZE;
            const crossY = pointerRef.current.y + dy * TORUS_SIZE;
            
            // Horizontal line of crosshair
            ctx.beginPath();
            ctx.moveTo(crossX - crosshairSize, crossY);
            ctx.lineTo(crossX + crosshairSize, crossY);
            ctx.stroke();
            
            // Vertical line of crosshair
            ctx.beginPath();
            ctx.moveTo(crossX, crossY - crosshairSize);
            ctx.lineTo(crossX, crossY + crosshairSize);
            ctx.stroke();
          }
        }
      }

      // Debug info
      if (showDebug) {
        ctx.fillStyle = inverted ? "#ff0000" : "#00ff00";
        ctx.font = "12px monospace";
        const bounds = canvasBoundsRef.current;
        ctx.fillText(
          `Particles: ${particlesRef.current.length} | Brush: ${brushRadius}px | DRAG: ${DRAG.toFixed(2)} | FORCE: ${POINTER_FORCE.toFixed(2)}`,
          bounds.x + bounds.torusX + 10,
          bounds.y + bounds.torusY + 20
        );
      }

      // Draw Thermometer - CPU/Performance Monitor (top-right)
      const now = Date.now();
      perfRef.current.frameTime = now - perfRef.current.lastTime;
      perfRef.current.lastTime = now;
      perfRef.current.frameCount++;

      if (perfRef.current.frameCount % 10 === 0) {
        perfRef.current.fps = Math.round(1000 / perfRef.current.frameTime);
      }

      // CPU load: target 16.67ms per frame at 60fps
      const targetFrameTime = 16.67;
      const cpuLoad = Math.min(100, Math.round((perfRef.current.frameTime / targetFrameTime) * 100));

      // Thermometer dimensions - positioned in LEFT margin area, outside tile square
      const thermX = canvasOffsetX + 15;
      const thermY = torusScreenY + 20;
      const thermW = 30;
      const thermH = 100;

      // Draw thermometer background (dark)
      ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
      ctx.fillRect(thermX - 5, thermY - 5, thermW + 10, thermH + 30);
      ctx.strokeStyle = "#666666";
      ctx.lineWidth = 1;
      ctx.strokeRect(thermX - 5, thermY - 5, thermW + 10, thermH + 30);

      // Draw thermometer tube outline
      ctx.strokeStyle = "#cccccc";
      ctx.lineWidth = 1;
      ctx.strokeRect(thermX, thermY, thermW, thermH);

      // Draw temperature fill (gradient from green to red)
      const fillH = Math.max(1, (cpuLoad / 100) * thermH);
      const fillY = thermY + thermH - fillH;

      let thermColor: string;
      if (cpuLoad < 50) {
        thermColor = "#00ff00"; // Green - cool
      } else if (cpuLoad < 75) {
        thermColor = "#ffff00"; // Yellow - warm
      } else {
        thermColor = "#ff3333"; // Red - hot!
      }

      ctx.fillStyle = thermColor;
      ctx.fillRect(thermX + 1, fillY + 1, thermW - 2, fillH - 2);

      // Draw bulb at bottom
      ctx.fillStyle = thermColor;
      ctx.beginPath();
      ctx.arc(thermX + thermW / 2, thermY + thermH + 8, 5, 0, Math.PI * 2);
      ctx.fill();

      // Draw FPS text below thermometer
      ctx.fillStyle = inverted ? (cpuLoad < 75 ? "#ff0000" : "#cc0000") : (cpuLoad < 75 ? "#00ff00" : "#ff3333");
      ctx.font = "10px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${perfRef.current.fps}FPS`, thermX + thermW / 2, thermY + thermH + 25);

      // Draw Hourglass Timer - top-right margin, diagonally outside the blue box
      const hourglass_x = torusScreenX + bounds.torusSize + 25;
      const hourglass_y = torusScreenY - 35;
      const hourglass_w = 50;
      const hourglass_h = 64;
      const bulbRadius = 12;
      
      // Progress (0 to 1)
      const progress = Math.min(1, elapsedTime / SESSION_DURATION);
      
      // Hourglass background
      ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
      ctx.fillRect(hourglass_x - 5, hourglass_y - 5, hourglass_w + 10, hourglass_h + 10);
      ctx.strokeStyle = "#666666";
      ctx.lineWidth = 1;
      ctx.strokeRect(hourglass_x - 5, hourglass_y - 5, hourglass_w + 10, hourglass_h + 10);

      // Hourglass glass outline (thick strokes for visible glass)
      ctx.strokeStyle = inverted ? "#333333" : "#cccccc";
      ctx.lineWidth = 2;
      
      // Top bulb - full circle
      ctx.beginPath();
      ctx.arc(hourglass_x + hourglass_w / 2, hourglass_y + bulbRadius, bulbRadius, 0, Math.PI * 2);
      ctx.stroke();
      
      // Narrow middle pinch (hourglass neck)
      ctx.beginPath();
      ctx.moveTo(hourglass_x + hourglass_w / 2 - 4, hourglass_y + bulbRadius * 1.8);
      ctx.lineTo(hourglass_x + hourglass_w / 2 - 2, hourglass_y + bulbRadius * 2.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hourglass_x + hourglass_w / 2 + 4, hourglass_y + bulbRadius * 1.8);
      ctx.lineTo(hourglass_x + hourglass_w / 2 + 2, hourglass_y + bulbRadius * 2.2);
      ctx.stroke();
      
      // Bottom bulb - full circle
      ctx.beginPath();
      ctx.arc(hourglass_x + hourglass_w / 2, hourglass_y + hourglass_h - bulbRadius, bulbRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Draw falling sand grains (individual particles)
      const sandColor = inverted ? "#ff9900" : "#ffdd00";
      const grainSize = 2;
      const grainsPerBulb = 25;
      
      // Top bulb sand (decreases as time passes)
      const topSandCount = Math.max(0, Math.round((1 - progress) * grainsPerBulb));
      for (let i = 0; i < topSandCount; i++) {
        const angle = (i / grainsPerBulb) * Math.PI * 2;
        const distance = (5 - (i % 5) * 1.2);
        const sandX = hourglass_x + hourglass_w / 2 + Math.cos(angle) * distance;
        const sandY = hourglass_y + bulbRadius + Math.sin(angle) * (distance * 0.6);
        ctx.fillStyle = sandColor;
        ctx.fillRect(sandX - grainSize / 2, sandY - grainSize / 2, grainSize, grainSize);
      }

      // Falling sand in the middle (animated flow)
      const flowCount = Math.round(progress * grainsPerBulb * 0.3);
      for (let i = 0; i < flowCount; i++) {
        const offset = (i / Math.max(1, flowCount)) * 12;
        const sandX = hourglass_x + hourglass_w / 2 + (Math.random() - 0.5) * 3;
        const sandY = hourglass_y + bulbRadius * 1.8 + offset;
        ctx.fillStyle = sandColor;
        ctx.fillRect(sandX - grainSize / 2, sandY - grainSize / 2, grainSize, grainSize);
      }

      // Bottom bulb sand (increases as time passes)
      const bottomSandCount = Math.round(progress * grainsPerBulb);
      for (let i = 0; i < bottomSandCount; i++) {
        const angle = (i / grainsPerBulb) * Math.PI * 2;
        const distance = (5 - (i % 5) * 1.2);
        const sandX = hourglass_x + hourglass_w / 2 + Math.cos(angle) * distance;
        const sandY = hourglass_y + hourglass_h - bulbRadius - Math.sin(angle) * (distance * 0.6);
        ctx.fillStyle = sandColor;
        ctx.fillRect(sandX - grainSize / 2, sandY - grainSize / 2, grainSize, grainSize);
      }
    };

    const animate = () => {
      updateParticles();
      render();
      animationRef.current = requestAnimationFrame(animate);
    };
    perfRef.current.lastTime = Date.now();
    animate();

    const handleCanvasClick = (e: MouseEvent | PointerEvent) => {
      // Ignore clicks that aren't on the canvas itself (e.g., button clicks)
      if ((e.target as HTMLElement) !== canvas) {
        return;
      }

      const now = Date.now();
      const lastClickTime = (window as any).lastClickTime || 0;
      const timeSinceLastClick = now - lastClickTime;

      // Clear existing timeout if any
      if ((window as any).clickTimeout) {
        clearTimeout((window as any).clickTimeout);
      }

      if (timeSinceLastClick < 300) {
        // Clicks are coming in rapid succession
        (window as any).clickCount = ((window as any).clickCount || 0) + 1;
        
        if ((window as any).clickCount >= 3) {
          // Triple-click: ask for confirmation before redrawing
          const confirmed = window.confirm("Redraw canvas?");
          if (confirmed) {
            handleRedrawCanvas();
          }
          (window as any).clickCount = 0;
          (window as any).lastClickTime = 0;
          return; // Don't set another timeout
        }
      } else {
        // Start counting clicks
        (window as any).clickCount = 1;
      }
      
      (window as any).lastClickTime = now;

      // Set timeout to handle single or double click if no more clicks come in
      (window as any).clickTimeout = setTimeout(() => {
        const finalClickCount = (window as any).clickCount;
        if (finalClickCount === 1) {
          // Single click: toggle panel visibility
          setPanelMinimized((prev) => !prev);
        } else if (finalClickCount === 2) {
          // Double-click: toggle freeze and show dialog
          const newFrozenState = !isFrozen;
          setIsFrozen(newFrozenState);
          alert(newFrozenState ? "Frozen now" : "Running now");
        }
        (window as any).clickCount = 0;
      }, 300);
    };

    const handlePointerMove = (e: PointerEvent | MouseEvent | TouchEvent) => {
      let x: number, y: number;

      if (e instanceof TouchEvent && e.touches.length > 0) {
        x = e.touches[0].clientX;
        y = e.touches[0].clientY;
      } else if (e instanceof PointerEvent) {
        x = e.clientX;
        y = e.clientY;
      } else if (e instanceof MouseEvent) {
        x = e.clientX;
        y = e.clientY;
      } else {
        return;
      }

      // Get canvas bounding rect to account for any offset or scaling
      const rect = canvas.getBoundingClientRect();
      const offsetX = x - rect.left;
      const offsetY = y - rect.top;

      pointerRef.current.x = offsetX;
      pointerRef.current.y = offsetY;

      // Calculate velocity for cursor sizing when missile is active
      if (missileActive) {
        const now = Date.now();
        const timeDelta = Math.max(1, now - velocityTrackingRef.current.lastTime);
        const dx = offsetX - velocityTrackingRef.current.prevX;
        const dy = offsetY - velocityTrackingRef.current.prevY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const velocity = distance / (timeDelta / 16); // Normalize to 60fps frame time
        velocityTrackingRef.current.velocity = velocity * 0.7 + velocityTrackingRef.current.velocity * 0.3; // Smooth velocity
        velocityTrackingRef.current.prevX = offsetX;
        velocityTrackingRef.current.prevY = offsetY;
        velocityTrackingRef.current.lastTime = now;

        // Cursor size is now derived from brushRadius, no manual setting needed
      } else {
        // Cursor size is now derived from brushRadius
      }
    };

    const handlePointerDown = () => {
      pointerRef.current.active = true;
    };

    const handlePointerUp = () => {
      pointerRef.current.active = false;
    };

    const preventDefault = (e: Event) => e.preventDefault();
    
    const handleTouchMove = (e: TouchEvent) => {
      preventDefault(e);
      handlePointerMove(e);
    };

    // Handle clicks outside control panel to collapse it
    const handleDocumentClick = (e: MouseEvent) => {
      const controlPanel = document.querySelector(".control-panel");
      const panelToggle = document.querySelector("[data-testid='button-sidebar-toggle'], .panel-toggle");
      
      if (controlPanel && !controlPanel.contains(e.target as Node) && !panelToggle?.contains(e.target as Node)) {
        // Clicked outside panel - collapse it
        setPanelMinimized(true);
      }
    };

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointerleave", handlePointerUp);
    canvas.addEventListener("click", handleCanvasClick);
    canvas.addEventListener("touchmove", handleTouchMove);
    canvas.addEventListener("touchstart", handlePointerDown);
    canvas.addEventListener("touchend", handlePointerUp);
    canvas.addEventListener("mousemove", handlePointerMove);
    canvas.addEventListener("mousedown", handlePointerDown);
    canvas.addEventListener("mouseup", handlePointerUp);
    canvas.addEventListener("mouseleave", handlePointerUp);
    canvas.addEventListener("gesturestart", preventDefault);
    document.addEventListener("click", handleDocumentClick);

    return () => {
      window.removeEventListener("resize", resizeCanvas);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerup", handlePointerUp);
      canvas.removeEventListener("pointerleave", handlePointerUp);
      canvas.removeEventListener("click", handleCanvasClick);
      canvas.removeEventListener("touchmove", handleTouchMove);
      canvas.removeEventListener("touchstart", handlePointerDown);
      canvas.removeEventListener("touchend", handlePointerUp);
      canvas.removeEventListener("mousemove", handlePointerMove);
      canvas.removeEventListener("mousedown", handlePointerDown);
      canvas.removeEventListener("mouseup", handlePointerUp);
      canvas.removeEventListener("mouseleave", handlePointerUp);
      canvas.removeEventListener("gesturestart", preventDefault);
      document.removeEventListener("click", handleDocumentClick);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [brushRadius, drag, force, showDebug, inverted, particleSizeMin, particleSizeMax, particleColor, particleColorOpacity, attractionStrength, isFrozen, animationSpeed, importedImageData, repulsionStrength, antiClumpingEnabled, dispersalStrength, threeColorMode, lightColor, lightColorOpacity, darkColor, darkColorOpacity, neutralColor, neutralColorOpacity, autoAverageNeutral, backgroundColor, backgroundColorOpacity, missileActive, missileTracking, missileVelocity, minBrushSize, maxBrushSize, hiResView, lineWidth]);

  // State for resolution dialog and temp export canvas
  const [showResolutionDialog, setShowResolutionDialog] = useState(false);
  const [pendingResolution, setPendingResolution] = useState<number | null>(null);
  const [tempExportCanvas, setTempExportCanvas] = useState<HTMLCanvasElement | null>(null);
  const exportCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Helper to estimate file size
  const estimateFileSize = (): string => {
    const bounds = canvasBoundsRef.current;
    const exportSize = bounds.torusSize - 6; // Shrink by 6px (3px margin on each edge) for clean tiling
    
    const baseSize = exportSize * exportSize * 4;
    const multipliedSize = baseSize * (pendingResolution || 1) * (pendingResolution || 1);
    const compressed = saveFormat === "jpeg" ? multipliedSize * 0.1 : multipliedSize * 0.5;
    const mb = compressed / (1024 * 1024);
    return `~${mb.toFixed(1)}MB`;
  };

  // Perform the actual save with resolution scaling
  const performSave = async (multiplier: number) => {
    if (!tempExportCanvas) return;

    const mimeType = saveFormat === "jpeg" ? "image/jpeg" : "image/png";
    const fileExt = saveFormat === "jpeg" ? "jpg" : "png";
    const fileName = `heat-advisory-${Date.now()}.${fileExt}`;

    if (multiplier > 1) {
      // Create scaled canvas for higher resolutions
      const hiResCanvas = document.createElement("canvas");
      hiResCanvas.width = tempExportCanvas.width * multiplier;
      hiResCanvas.height = tempExportCanvas.height * multiplier;
      const hiResCtx = hiResCanvas.getContext("2d");
      if (!hiResCtx) return;
      hiResCtx.scale(multiplier, multiplier);
      hiResCtx.drawImage(tempExportCanvas, 0, 0);
      
      await saveCanvasAs(
        hiResCanvas,
        "Heat Advisory 12",
        fileName,
        mimeType as 'image/jpeg' | 'image/png',
        saveFormat === "jpeg" ? jpegQuality : undefined,
      );
      toast({ title: "Image saved", description: `${multiplier}x resolution saved` });
    } else {
      await saveCanvasAs(
        tempExportCanvas,
        "Heat Advisory 12",
        fileName,
        mimeType as 'image/jpeg' | 'image/png',
        saveFormat === "jpeg" ? jpegQuality : undefined,
      );
      toast({ title: "Image saved", description: "Downloaded" });
    }
  };

  // Handle resolution change - show dialog
  const handleResolutionChange = (multiplier: number) => {
    setPendingResolution(multiplier);
    setShowResolutionDialog(true);
  };

  // Handle confirm resolution - just change resolution, don't save
  const confirmResolutionChange = () => {
    if (!pendingResolution) return;
    setHiResView(pendingResolution);
    setShowResolutionDialog(false);
    setPendingResolution(null);
  };

  // Prepare export canvas and save at current resolution
  const handleExport = async () => {
    if (!isFrozen) {
      setIsFrozen(true);
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const bounds = canvasBoundsRef.current;
    const exportSize = bounds.torusSize - 6; // Shrink by 6px (3px margin on each edge) for clean tiling
    
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = exportSize;
    tempCanvas.height = exportSize;
    const tempCtx = tempCanvas.getContext("2d");
    if (!tempCtx) return;

    tempCtx.drawImage(
      canvas,
      bounds.x + bounds.torusX + 3,
      bounds.y + bounds.torusY + 3,
      exportSize,
      exportSize,
      0,
      0,
      exportSize,
      exportSize
    );

    // Save at current hiResView resolution
    setTempExportCanvas(tempCanvas);
    await performSave(hiResView);
  };

  // Generate dynamic cursor SVG based on current size
  const generateCursorSVG = (size: number) => {
    const half = size / 2;
    const radius = size / 3;
    const lineLength = size * 0.35;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke="white" stroke-width="1.5"><line x1="${half}" y1="${half - lineLength}" x2="${half}" y2="${half + lineLength}"></line><line x1="${half - lineLength}" y1="${half}" x2="${half + lineLength}" y2="${half}"></line><circle cx="${half}" cy="${half}" r="${radius}"></circle></svg>`;
  };

  const cursorDataUrl = `url('data:image/svg+xml;utf8,${generateCursorSVG(cursorSize)}')`;
  const cursorHotspot = Math.round(cursorSize / 2);

  return (
    <div className="h-screen w-screen bg-black relative overflow-hidden flex items-center justify-center">
      <style>{`
        .missile-active {
          cursor: ${cursorDataUrl} ${cursorHotspot} ${cursorHotspot}, crosshair;
        }
      `}</style>
      <canvas
        ref={canvasRef}
        className={`block absolute select-none ${missileActive ? "missile-active" : "cursor-crosshair"}`}
        style={{
          touchAction: "none",
          WebkitUserSelect: "none",
          WebkitTouchCallout: "none",
          userSelect: "none",
          zIndex: 0,
        }}
        data-testid="canvas-particle-meditation"
      />

      {/* Single Collapsible Control Panel - Mobile Format (Bottom Right) */}
      {panelMinimized ? (
        <button
          onClick={() => setPanelMinimized(false)}
          className="absolute bottom-6 right-3 md:right-6 bg-black bg-opacity-90 p-2 md:p-3 rounded-lg border border-slate-600 hover:bg-opacity-100 transition-all z-10"
          data-testid="button-expand-panel"
        >
          <ChevronUp className="w-5 h-5 md:w-6 md:h-6 text-slate-300" />
        </button>
      ) : (
        <div className="absolute bottom-6 right-3 md:right-6 bg-black bg-opacity-90 p-2 md:p-3 rounded-lg border border-slate-600 w-52 md:w-72 overflow-y-auto space-y-1 z-10 select-none" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none", maxHeight: "calc(100vh - 60px)" }}>
          <div className="flex justify-between items-center mb-2 sticky top-0 z-20 bg-black py-2 px-1 border-b border-slate-600 gap-2">
            <h3 className="text-slate-300 text-sm font-semibold">Settings</h3>
            <div className="text-slate-400 text-xs font-mono">{Math.floor(elapsedTime / 60000)}:{String(Math.floor((elapsedTime % 60000) / 1000)).padStart(2, "0")}</div>
            <button
              onClick={() => setPanelMinimized(true)}
              className="text-slate-400 hover:text-slate-200 transition-colors"
              data-testid="button-minimize-panel"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>

          <div>
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Brush: {brushRadius.toFixed(0)}px
            </label>
            <Slider
              min={1}
              max={100}
              step={1}
              value={[brushRadiusSlider]}
              onValueChange={([value]) => setBrushRadiusSlider(value)}
              data-testid="slider-brush-radius"
            />
            <div className="mt-1">
              <label className="text-orange-400 text-xs font-medium block mb-0.5">
                Fine-tune: +{brushFineTune.toFixed(0)}px
              </label>
              <Slider
                min={0}
                max={22}
                step={0.5}
                value={[brushFineTune]}
                onValueChange={([value]) => setBrushFineTune(value)}
                data-testid="slider-brush-fine-tune"
                className="[&_[role='slider']]:bg-orange-500 [&_[role='slider']]:border-orange-600"
              />
            </div>
            <div className="mt-2 flex gap-1 w-full">
              <button
                onClick={() => handleRedrawCanvas()}
                className="flex-1 text-xs px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors font-medium"
                data-testid="button-redraw-canvas"
              >
                Redraw Canvas
              </button>
              <button
                onClick={() => setIsFrozen(!isFrozen)}
                className={`flex-1 text-xs px-2 py-1 rounded transition-colors font-medium ${
                  isFrozen
                    ? "bg-yellow-600 text-white hover:bg-yellow-700"
                    : "bg-slate-600 text-white hover:bg-slate-700"
                }`}
                data-testid="button-freeze-unfreeze"
              >
                {isFrozen ? "Unfreeze" : "Freeze"}
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1">
              <label className="text-slate-300 text-xs font-medium">
                Particle Shape
              </label>
              <select
                value={particleShape}
                onChange={(e) => setParticleShape(e.target.value as any)}
                className="text-xs bg-slate-700 text-slate-300 rounded px-1.5 py-0.5 border border-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                data-testid="select-particle-shape"
              >
                <option value="square">Square</option>
                <option value="circle">Circle</option>
                <option value="circle-outline">Circle Outline</option>
                <option value="line">Line</option>
                <option value="triangle">Triangle</option>
                <option value="cross">Cross</option>
                <option value="tiny-dots">Tiny Dots</option>
                <option value="backslash">Backslash \</option>
                <option value="quotes">Quotes "</option>
                <option value="question">Question ?</option>
              </select>
            </div>
            <div className="mt-2 flex items-center gap-1">
              <label className="text-slate-300 text-xs font-medium">
                Fast Particle
              </label>
              <select
                value={fastParticleShape}
                onChange={(e) => setFastParticleShape(e.target.value as any)}
                className="text-xs bg-slate-700 text-slate-300 rounded px-1.5 py-0.5 border border-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                data-testid="select-fast-particle"
              >
                <option value="none">Off</option>
                <option value="cross">Cross</option>
                <option value="line">Line</option>
                <option value="circle-outline">Circle Outline</option>
                <option value="plus">Plus</option>
                <option value="x">X</option>
                <option value="asterisk">Asterisk</option>
                <option value="hash">Hash</option>
                <option value="semicolon">Semicolon</option>
                <option value="slash">Slash</option>
                <option value="y-shape">Y Shape</option>
                <option value="v-shape">V Shape</option>
                <option value="custom">Custom Character</option>
                <option value="golden-lines">Golden Lines</option>
              </select>
              {fastParticleShape === "custom" && (
                <button
                  onClick={() => {
                    setShowCustomCharModal(true);
                    setTempCharInput(customCharacters);
                  }}
                  className="text-xs px-2 py-0.5 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                  data-testid="button-edit-custom"
                >
                  Edit
                </button>
              )}
            </div>
            {fastParticleShape === "golden-lines" && (
              <div className="mt-2 p-2 bg-slate-800 rounded space-y-1">
                <p className="text-slate-300 text-xs font-medium">Angles:</p>
                <div className="grid grid-cols-3 gap-1">
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle0} onChange={(e) => setGoldenAngle0(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-0" />
                    0°
                  </label>
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle36} onChange={(e) => setGoldenAngle36(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-36" />
                    36°
                  </label>
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle72} onChange={(e) => setGoldenAngle72(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-72" />
                    72°
                  </label>
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle90} onChange={(e) => setGoldenAngle90(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-90" />
                    90°
                  </label>
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle137} onChange={(e) => setGoldenAngle137(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-137" />
                    137°
                  </label>
                  <label className="flex items-center gap-1 text-xs text-slate-300">
                    <input type="checkbox" checked={goldenAngle223} onChange={(e) => setGoldenAngle223(e.target.checked)} className="cursor-pointer" data-testid="checkbox-golden-223" />
                    223°
                  </label>
                </div>
                <div>
                  <p className="text-xs text-slate-400 mb-0.5">Length: {goldenLineLength.toFixed(1)}</p>
                  <Slider
                    min={2}
                    max={333}
                    step={0.5}
                    value={[goldenLineLength]}
                    onValueChange={([value]) => setGoldenLineLength(value)}
                    data-testid="slider-golden-line-length"
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Count: {(particleCount * 100).toFixed(0)}%
            </label>
            <Slider
              min={0.1}
              max={33.33}
              step={0.5}
              value={[particleCount]}
              onValueChange={([value]) => setParticleCount(value)}
              data-testid="slider-particle-count"
            />
          </div>

          <div className="border-t border-slate-600 pt-1 space-y-1">
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Attraction: {attractionStrength.toFixed(1)}
            </label>
            <Slider
              min={0}
              max={10}
              step={0.1}
              value={[attractionStrength]}
              onValueChange={([value]) => setAttractionStrength(value)}
              data-testid="slider-attraction"
            />
            <label className="text-slate-300 text-xs font-medium block">
              Algorithm:
            </label>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 text-xs font-medium">
                Color Attraction
              </label>
              <button
                onClick={() => setColorAttractionEnabled(!colorAttractionEnabled)}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  colorAttractionEnabled
                    ? "bg-cyan-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-color-attraction-toggle"
              >
                {colorAttractionEnabled ? "On" : "Off"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                onClick={() => setAttractionAlgorithm("2d-aware")}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  attractionAlgorithm === "2d-aware"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-algo-2d-aware"
              >
                2D Grid
              </button>
              <button
                onClick={() => setAttractionAlgorithm("sample-less")}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  attractionAlgorithm === "sample-less"
                    ? "bg-green-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-algo-sample-less"
              >
                Sample Less
              </button>
              <button
                onClick={() => setAttractionAlgorithm("threshold")}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  attractionAlgorithm === "threshold"
                    ? "bg-purple-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-algo-threshold"
              >
                Strict
              </button>
            </div>
          </div>

          <div className="border-t border-slate-600 pt-1">
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Repulsion: {repulsionStrength.toFixed(1)}
            </label>
            <Slider
              min={0}
              max={10}
              step={0.1}
              value={[repulsionStrength]}
              onValueChange={([value]) => setRepulsionStrength(value)}
              data-testid="slider-repulsion"
            />
          </div>

          <div className="border-t border-slate-600 pt-1 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 text-xs font-medium">
                Anti-Clumping
              </label>
              <button
                onClick={() => setAntiClumpingEnabled(!antiClumpingEnabled)}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  antiClumpingEnabled
                    ? "bg-blue-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-anti-clumping"
              >
                {antiClumpingEnabled ? "On" : "Off"}
              </button>
            </div>
            {antiClumpingEnabled && (
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-0.5">
                  Dispersal: {dispersalStrength.toFixed(0)}%
                </label>
                <Slider
                  min={0}
                  max={100}
                  step={1}
                  value={[dispersalStrength]}
                  onValueChange={([value]) => setDispersalStrength(value)}
                  data-testid="slider-dispersal"
                />
              </div>
            )}
          </div>

          <div className="border-t border-slate-600 pt-1">
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Friction: {(drag * 100).toFixed(0)}%
            </label>
            <Slider
              min={0.5}
              max={0.99}
              step={0.01}
              value={[drag]}
              onValueChange={([value]) => setDrag(value)}
              data-testid="slider-drag"
            />
          </div>

          <div>
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Push: {(force * 100).toFixed(0)}%
            </label>
            <Slider
              min={0.1}
              max={2}
              step={0.1}
              value={[force]}
              onValueChange={([value]) => setForce(value)}
              data-testid="slider-force"
            />
          </div>

          <div className="border-t border-slate-600 pt-1">
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Animation Speed: {animationSpeed.toFixed(0)}%
            </label>
            <Slider
              min={0}
              max={100}
              step={1}
              value={[animationSpeed]}
              onValueChange={([value]) => setAnimationSpeed(value)}
              data-testid="slider-animation-speed"
            />
          </div>

          <div className="border-t border-slate-600 pt-1">
            <label className="text-slate-300 text-xs font-medium block mb-0.5">
              Line Width: {lineWidth.toFixed(0)}px
            </label>
            <Slider
              min={1}
              max={33}
              step={1}
              value={[lineWidth]}
              onValueChange={([value]) => setLineWidth(value)}
              data-testid="slider-line-width"
            />
          </div>

          <div className="border-t border-slate-600 pt-1">
            <div className="bg-red-600 p-1 rounded mb-1">
              <div className="flex items-center justify-between">
                <label className="text-black text-xs font-bold">
                  Grain: {particleSizeMin.toFixed(1)}-{particleSizeMax.toFixed(1)}px
                </label>
                <button
                  onClick={() => setGrainConstraint(!grainConstraint)}
                  className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                    grainConstraint
                      ? "bg-blue-600 text-white"
                      : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                  }`}
                  data-testid="button-grain-constraint"
                >
                  {grainConstraint ? "Uniform" : "Mix"}
                </button>
              </div>
            </div>
            <button
              onClick={() => setIsFrozen(!isFrozen)}
              className={`text-xs px-2 py-1 rounded transition-colors w-full mb-1 ${
                isFrozen
                  ? "bg-yellow-600 text-white"
                  : "bg-slate-700 text-slate-300 hover:bg-slate-600"
              }`}
              data-testid="button-freeze"
            >
              {isFrozen ? "Frozen" : "Running"}
            </button>
            <div className="space-y-0.5">
              <div>
                <p className="text-xs text-slate-400 mb-0.5">Min: {particleSizeMin.toFixed(1)}</p>
                <div className="[&_[role='slider']]:bg-red-600 [&_[role='slider']]:border-red-700">
                  <Slider
                    min={0.5}
                    max={8}
                    step={0.5}
                    value={[particleSizeMin]}
                    onValueChange={([value]) => {
                      setParticleSizeMin(value);
                      if (grainConstraint) {
                        setParticleSizeMax(value);
                      }
                    }}
                    data-testid="slider-particle-size-min"
                    className="[&>span]:bg-red-600"
                  />
                </div>
              </div>
              {!grainConstraint && (
                <div>
                  <p className="text-xs text-slate-400 mb-0.5">Max: {particleSizeMax.toFixed(1)}</p>
                  <div className="[&_[role='slider']]:bg-red-600 [&_[role='slider']]:border-red-700">
                    <Slider
                      min={0.5}
                      max={111}
                      step={0.5}
                      value={[particleSizeMax]}
                      onValueChange={([value]) => setParticleSizeMax(value)}
                      data-testid="slider-particle-size-max"
                      className="[&>span]:bg-red-600"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-slate-600 pt-1 space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-slate-300 text-xs font-medium">
                Three-Color Mode
              </label>
              <button
                onClick={() => setThreeColorMode(!threeColorMode)}
                className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                  threeColorMode
                    ? "bg-purple-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-three-color-mode"
              >
                {threeColorMode ? "On" : "Off"}
              </button>
            </div>
            {threeColorMode ? (
              <div className="space-y-1">
                <div>
                  <label className="text-slate-300 text-xs font-medium block mb-1">
                    Light Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={lightColor}
                      onChange={(e) => setLightColor(e.target.value)}
                      className="w-10 h-8 rounded cursor-pointer"
                      data-testid="input-light-color"
                    />
                    <span className="text-xs text-slate-400">{lightColor}</span>
                  </div>
                  <div className="mt-1">
                    <p className="text-xs text-slate-400 mb-0.5">Opacity: {lightColorOpacity.toFixed(0)}%</p>
                    <Slider
                      min={0}
                      max={100}
                      step={1}
                      value={[lightColorOpacity]}
                      onValueChange={([value]) => setLightColorOpacity(value)}
                      data-testid="slider-light-color-opacity"
                    />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-300 text-xs font-medium">
                      Neutral Color
                    </label>
                    <button
                      onClick={() => setAutoAverageNeutral(!autoAverageNeutral)}
                      className={`text-xs px-1.5 py-0.5 rounded transition-colors ${
                        autoAverageNeutral
                          ? "bg-green-600 text-white"
                          : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                      }`}
                      data-testid="button-auto-average-neutral"
                    >
                      {autoAverageNeutral ? "Auto" : "Manual"}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={neutralColor}
                      onChange={(e) => setNeutralColor(e.target.value)}
                      disabled={autoAverageNeutral}
                      className={`w-10 h-8 rounded cursor-pointer ${autoAverageNeutral ? "opacity-50 cursor-not-allowed" : ""}`}
                      data-testid="input-neutral-color"
                    />
                    <span className="text-xs text-slate-400">{neutralColor}</span>
                  </div>
                  <div className="mt-1">
                    <p className="text-xs text-slate-400 mb-0.5">Opacity: {neutralColorOpacity.toFixed(0)}%</p>
                    <Slider
                      min={0}
                      max={100}
                      step={1}
                      value={[neutralColorOpacity]}
                      onValueChange={([value]) => setNeutralColorOpacity(value)}
                      data-testid="slider-neutral-color-opacity"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-slate-300 text-xs font-medium block mb-1">
                    Dark Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={darkColor}
                      onChange={(e) => setDarkColor(e.target.value)}
                      className="w-10 h-8 rounded cursor-pointer"
                      data-testid="input-dark-color"
                    />
                    <span className="text-xs text-slate-400">{darkColor}</span>
                  </div>
                  <div className="mt-1">
                    <p className="text-xs text-slate-400 mb-0.5">Opacity: {darkColorOpacity.toFixed(0)}%</p>
                    <Slider
                      min={0}
                      max={100}
                      step={1}
                      value={[darkColorOpacity]}
                      onValueChange={([value]) => setDarkColorOpacity(value)}
                      data-testid="slider-dark-color-opacity"
                    />
                  </div>
                </div>
                <div className="border-t border-slate-600 pt-1">
                  <label className="text-slate-300 text-xs font-medium block mb-1">
                    Background Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={backgroundColor}
                      onChange={(e) => setBackgroundColor(e.target.value)}
                      className="w-10 h-8 rounded cursor-pointer"
                      data-testid="input-background-color"
                    />
                    <span className="text-xs text-slate-400">{backgroundColor}</span>
                  </div>
                  <div className="mt-1">
                    <p className="text-xs text-slate-400 mb-0.5">Opacity: {backgroundColorOpacity.toFixed(0)}%</p>
                    <Slider
                      min={0}
                      max={100}
                      step={1}
                      value={[backgroundColorOpacity]}
                      onValueChange={([value]) => setBackgroundColorOpacity(value)}
                      data-testid="slider-background-color-opacity"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-1">
                  Particle Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={particleColor}
                    onChange={(e) => setParticleColor(e.target.value)}
                    className="w-10 h-8 rounded cursor-pointer"
                    data-testid="input-particle-color"
                  />
                  <span className="text-xs text-slate-400">{particleColor}</span>
                </div>
                <div className="mt-1">
                  <p className="text-xs text-slate-400 mb-0.5">Opacity: {particleColorOpacity.toFixed(0)}%</p>
                  <Slider
                    min={0}
                    max={100}
                    step={1}
                    value={[particleColorOpacity]}
                    onValueChange={([value]) => setParticleColorOpacity(value)}
                    data-testid="slider-particle-color-opacity"
                  />
                </div>
              </div>
            )}
            <button
              onClick={() => setMissileActive(!missileActive)}
              className={`text-xs px-2 py-1 rounded transition-colors w-full ${
                missileActive
                  ? "bg-orange-600 text-white"
                  : "bg-slate-700 text-slate-300 hover:bg-slate-600"
              }`}
              data-testid="button-missile"
            >
              {missileActive ? "Missile Active" : "Missile Off"}
            </button>
            <div className="space-y-2 bg-slate-800 bg-opacity-50 p-2 rounded">
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-0.5">
                  Tracking: {missileTracking.toFixed(0)}%
                </label>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={[missileTracking]}
                  onValueChange={([value]) => setMissileTracking(value)}
                  data-testid="slider-missile-tracking"
                />
              </div>
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-0.5">
                  Velocity: {missileVelocity.toFixed(0)}%
                </label>
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={[missileVelocity]}
                  onValueChange={([value]) => setMissileVelocity(value)}
                  data-testid="slider-missile-velocity"
                />
              </div>
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-0.5">
                  Min Brush Size: {minBrushSize.toFixed(0)}px
                </label>
                <Slider
                  min={1}
                  max={maxBrushSize - 1}
                  step={1}
                  value={[minBrushSize]}
                  onValueChange={([value]) => setMinBrushSize(value)}
                  data-testid="slider-min-brush-size"
                />
              </div>
              <div>
                <label className="text-slate-300 text-xs font-medium block mb-0.5">
                  Max Brush Size: {maxBrushSize.toFixed(0)}px
                </label>
                <Slider
                  min={minBrushSize + 1}
                  max={150}
                  step={1}
                  value={[maxBrushSize]}
                  onValueChange={([value]) => setMaxBrushSize(value)}
                  data-testid="slider-max-brush-size"
                />
              </div>
            </div>
            {isFrozen && (
              <button
                onClick={() => setBrushWhenFrozen(!brushWhenFrozen)}
                className={`text-xs px-2 py-1 rounded transition-colors w-full ${
                  brushWhenFrozen
                    ? "bg-red-600 text-white"
                    : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                }`}
                data-testid="button-brush-when-frozen"
              >
                {brushWhenFrozen ? "Brush On" : "Brush Off"}
              </button>
            )}
            <button
              onClick={() => setInverted(!inverted)}
              className={`text-xs px-2 py-1 rounded transition-colors w-full ${
                inverted
                  ? "bg-slate-300 text-slate-900"
                  : "bg-slate-700 text-slate-300 hover:bg-slate-600"
              }`}
              data-testid="button-invert"
            >
              {inverted ? "Inverted (White)" : "Normal (Dark)"}
            </button>
            <div className="pt-2 pb-2 border-t border-b border-slate-600 space-y-1">
              <button
                onClick={handleRedrawCanvas}
                className="text-xs px-2 py-1 rounded bg-orange-600 text-white hover:bg-orange-700 transition-colors w-full"
                data-testid="button-redraw"
              >
                Redraw Canvas
              </button>
              {importedImageData && (
                <>
                  <button
                    onClick={handleRedrawFromImage}
                    className="text-xs px-2 py-1 rounded bg-teal-600 text-white hover:bg-teal-700 transition-colors w-full"
                    data-testid="button-redraw-image"
                  >
                    Redraw from Image
                  </button>
                  <button
                    onClick={() => setShowImageBackground(!showImageBackground)}
                    className={`text-xs px-2 py-1 rounded transition-colors w-full ${
                      showImageBackground
                        ? "bg-indigo-600 text-white hover:bg-indigo-700"
                        : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                    }`}
                    data-testid="button-toggle-image"
                  >
                    {showImageBackground ? "Hide Image" : "Show Image"}
                  </button>
                </>
              )}
              <label className="text-xs px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors w-full block text-center cursor-pointer" data-testid="button-import-image">
                Import Image
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageImport}
                  className="hidden"
                  data-testid="input-image-file"
                />
              </label>
              {importedImageData && (
                <button
                  onClick={() => {
                    setImportedImageData(null);
                  }}
                  className="text-xs px-2 py-1 rounded bg-red-600 text-white hover:bg-red-700 transition-colors w-full"
                  data-testid="button-clear-image"
                >
                  Clear Image
                </button>
              )}
            </div>
            <div className="border-t border-slate-600 pt-1 space-y-1">
              <label className="text-slate-300 text-xs font-medium block">
                Save Format
              </label>
              <div className="flex gap-1">
                <button
                  onClick={() => setSaveFormat("png")}
                  className={`flex-1 text-xs px-2 py-1 rounded transition-colors ${
                    saveFormat === "png"
                      ? "bg-green-600 text-white"
                      : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                  }`}
                  data-testid="button-save-png"
                >
                  PNG
                </button>
                <button
                  onClick={() => setSaveFormat("jpeg")}
                  className={`flex-1 text-xs px-2 py-1 rounded transition-colors ${
                    saveFormat === "jpeg"
                      ? "bg-green-600 text-white"
                      : "bg-slate-700 text-slate-300 hover:bg-slate-600"
                  }`}
                  data-testid="button-save-jpeg"
                >
                  JPEG
                </button>
              </div>
              {saveFormat === "jpeg" && (
                <div>
                  <label className="text-slate-300 text-xs font-medium block mb-0.5">
                    Compression: {(jpegQuality * 100).toFixed(0)}%
                  </label>
                  <Slider
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={[jpegQuality]}
                    onValueChange={([value]) => setJpegQuality(value)}
                    data-testid="slider-jpeg-quality"
                  />
                </div>
              )}
            </div>
            <button
              onClick={() => setShowDebug(!showDebug)}
              className="text-xs text-slate-400 hover:text-slate-300 w-full text-left"
            >
              {showDebug ? "Hide" : "Show"} Debug
            </button>
          </div>
        </div>
      )}

      {/* Custom Character Modal - Top Level */}
      {showCustomCharModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-80 space-y-4">
            <h2 className="text-slate-300 font-semibold">Custom Particle Character(s)</h2>
            <p className="text-slate-400 text-xs">Enter 1-3 characters (will cycle through them)</p>
            <input
              type="text"
              maxLength={3}
              value={tempCharInput}
              onChange={(e) => setTempCharInput(e.target.value.slice(0, 3))}
              placeholder="e.g., A or ABC"
              className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded text-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500"
              data-testid="input-custom-chars"
            />
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (tempCharInput.trim()) {
                    setCustomCharacters(tempCharInput);
                    setShowCustomCharModal(false);
                    setIsFrozen(false);
                    setTimeout(() => setIsFrozen(true), 800);
                  }
                }}
                className="flex-1 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded text-xs font-medium"
                data-testid="button-confirm-chars"
              >
                Confirm
              </button>
              <button
                onClick={() => setShowCustomCharModal(false)}
                className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-300 px-4 py-2 rounded text-xs font-medium"
                data-testid="button-cancel-chars"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Resolution Dialog - Fullscreen overlay ensures visibility */}
      {showResolutionDialog && pendingResolution && (
        <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-[999]" data-testid="dialog-resolution-overlay">
          <div className="bg-slate-800 border-2 border-slate-600 rounded-lg p-8 shadow-2xl max-w-md w-full mx-4 space-y-4">
            <h2 className="text-slate-100 font-bold text-xl">Redraw at {pendingResolution}x Resolution?</h2>
            <div className="space-y-2 bg-slate-900 p-4 rounded">
              <p className="text-slate-300 text-sm">Screen will freeze during rendering.</p>
              <p className="text-slate-300 text-sm font-mono">Estimated file size: {estimateFileSize()}</p>
              {pendingResolution === 4 && (
                <p className="text-orange-400 text-xs font-semibold">⚠ Warning: 4x resolution requires significant memory</p>
              )}
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => {
                  setShowResolutionDialog(false);
                }}
                className="flex-1 bg-slate-700 text-slate-300 hover:bg-slate-600 px-4 py-2 rounded font-medium transition"
                data-testid="button-dialog-cancel"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  confirmResolutionChange();
                }}
                className="flex-1 bg-blue-600 text-white hover:bg-blue-700 px-4 py-2 rounded font-bold transition"
                data-testid="button-dialog-confirm"
              >
                Redraw
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Time Up Modal */}
      {showTimeUpModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-slate-800 p-6 rounded-lg border border-slate-600 w-96 space-y-4">
            <h2 className="text-slate-300 font-semibold text-lg">Time's Up!</h2>
            <p className="text-slate-400">You've used your 5 minutes. Would you like to save your work or continue for 2 more minutes?</p>
            <div className="flex gap-3">
              <button
                onClick={() => {
                  handleExport();
                  setTimeout(() => {
                    localStorage.setItem("app12-lastAccessed", Date.now().toString());
                    navigate("/");
                  }, 500);
                }}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded text-sm font-medium"
                data-testid="button-time-up-save"
              >
                Save & Exit
              </button>
              {!extensionUsed && (
                <button
                  onClick={() => {
                    setExtensionUsed(true);
                    setShowTimeUpModal(false);
                    setSessionEndTime(Date.now() + 120000); // Add 2 more minutes
                  }}
                  className="flex-1 bg-orange-600 hover:bg-orange-700 text-white px-4 py-2 rounded text-sm font-medium"
                  data-testid="button-time-up-extend"
                >
                  2 More Minutes
                </button>
              )}
              {extensionUsed && (
                <button
                  onClick={() => {
                    localStorage.setItem("app12-lastAccessed", Date.now().toString());
                    navigate("/");
                  }}
                  className="flex-1 bg-slate-600 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded text-sm font-medium"
                  data-testid="button-time-up-exit"
                >
                  Exit
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Home Button */}
      <HomeButton />

      {/* Thermal Indicator - to the right of Home Button */}
      <div className="fixed top-2 left-16 z-40">
        <ThermalIndicator positioning="inline" />
      </div>

      {/* Buttons - Top Center */}
      <div className="absolute top-3 md:top-6 left-1/2 flex gap-2 md:gap-3 transform -translate-x-1/2 flex-wrap justify-center" style={{ zIndex: 9999 }}>

        {/* Resolution Buttons - trigger redraw dialog */}
        <div className="flex gap-1">
          {[1, 2, 3, 4].map((res) => (
            <Button
              key={res}
              onClick={() => handleResolutionChange(res)}
              size="sm"
              data-testid={`button-resolution-${res}x`}
              className={`text-xs font-mono ${hiResView === res ? "bg-blue-600 hover:bg-blue-700" : "bg-gray-700 hover:bg-gray-600"} text-white h-10`}
              variant="default"
            >
              {res}x
            </Button>
          ))}
        </div>

        {/* Export Button - Save */}
        <Button
          onClick={handleExport}
          size="icon"
          data-testid="button-export"
          title="Save pattern to camera roll (iPad) or downloads (Mac/Windows)"
          className="bg-gray-700 hover:bg-gray-600 text-white h-10 md:h-auto md:w-auto md:gap-2"
          variant="default"
        >
          <Download className="w-5 h-5" />
          <span className="hidden md:inline">Save</span>
        </Button>
      </div>
    </div>
  );
}
