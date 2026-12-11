import { useCallback, useEffect, useRef, useState } from "react";
import { shouldIgniteTailSmoke } from "./tailSmokeControl";
import { useLocation } from "wouter";
import { ArrowLeft, Box, Check, ChevronDown, ImagePlus, Map, RotateCcw, Wind, X } from "lucide-react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { GiraffeBadge } from "../../shared/GiraffeBadge";
import { useGiraffeMode } from "../../shared/giraffeMode";
import type { GiraffeTier } from "../../shared/giraffeMode";
import FlyingWorldControls from "./FlyingWorldControls";
import FlyingWorldCompass from "./FlyingWorldCompass";
import SourceDownloads from "./SourceDownloads";
import CelestialControls from "./CelestialControls";
import XraySettings, { defaultXrayAppearance, type XrayAppearance } from "./XraySettings";
import {
  FlyingWorldEngine,
  type FlyingWorldCameraMode,
  type FlyingWorldFloorMode,
  type FlyingWorldFlightMode,
  type FlyingWorldSkyMode,
  type FlyingWorldTerrainSource,
  type FlyingWorldTelemetry,
} from "./FlyingWorldEngine";
import {
  deleteFlightImage,
  loadFlightImage,
  saveFlightImage,
} from "./imageAssetStore";
import {
  DEFAULT_NIGHT_SKY_BACKGROUND_COLOR,
} from "./cosmodialSky";
import {
  getMurmurationTierSettings,
  MURMURATION_DEFAULT_PULSE_DURATION_SECONDS,
  MURMURATION_DEFAULT_DISTRIBUTION,
  MURMURATION_DEFAULT_GRID_RESOLUTION,
  MURMURATION_DEFAULT_PARENT_STROBE_COLOR,
  MURMURATION_DEFAULT_TRAIL_DOT_SIZE,
  MURMURATION_DEFAULT_TRAIL_SECONDS,
  MURMURATION_MAX_TRAIL_DOT_SIZE,
  MURMURATION_MIN_TRAIL_DOT_SIZE,
  MURMURATION_MAX_TRAIL_SECONDS,
} from "./riverMurmuration";
import type { MurmurationDistributionSettings, MurmurationPulseMode } from "./riverMurmuration";
import {
  MURMURATION_DEFAULT_SMOKE_COLOR,
  MURMURATION_DEFAULT_SMOKE_COLOR_JITTER,
  MURMURATION_DEFAULT_SMOKE_OPACITY,
  MURMURATION_DEFAULT_SMOKE_POSITION_JITTER,
  MURMURATION_DEFAULT_SMOKE_SIZE_JITTER,
  MURMURATION_DEFAULT_SMOKE_SPACING_JITTER,
  MURMURATION_MAX_SMOKE_OPACITY,
  MURMURATION_MIN_SMOKE_OPACITY,
} from "./riverMurmurationSmoke";
import { nextUltraNuclearLevel } from "./screenThrottle";
import { suiteAudio } from "@/audio/engine/suiteAudioEngine";
import "./flying-world.css";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function imageName(blob: Blob | null): string {
  if (!blob) return "";
  return `${(blob.size / (1024 * 1024)).toFixed(1)} MB image`;
}

export default function FlyingWorld() {
  const [, setLocation] = useLocation();
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<FlyingWorldEngine | null>(null);
  const skyFileRef = useRef<HTMLInputElement>(null);
  const floorFileRef = useRef<HTMLInputElement>(null);
  const lastNonzeroFogAmount = useRef(50);
  const captureStatusTimer = useRef<number | null>(null);
  const giraffeStatusTimer = useRef<number | null>(null);
  const murmurationBurstTimer = useRef<number | null>(null);
  const giraffeRenderScaleRef = useRef(1);
  const hudEnabledRef = useRef(false);
  const [sceneKey, setSceneKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [captureStatus, setCaptureStatus] = useState("");
  const [giraffeStatusNote, setGiraffeStatusNote] = useState("");
  const [captureBusy, setCaptureBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsFocusSection, setSettingsFocusSection] = useState<"river-murmur" | null>(null);
  const riverMurmurSettingsRef = useRef<HTMLElement | null>(null);
  const [flightMode, setFlightMode] = useState<FlyingWorldFlightMode>("easy");
  const [thrust, setThrust] = useState(0);
  const [rocketThrust, setRocketThrust] = useState(0);
  const [rocketMode, setRocketMode] = useState(false);
  const [nuclearMode, setNuclearMode] = useState(false);
  const [ultraNuclearLevel, setUltraNuclearLevel] = useState(0);
  const [verticalBoostActive, setVerticalBoostActive] = useState(false);
  const [motionGlareEnabled, setMotionGlareEnabled] = useState(true);
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [magnetStrength, setMagnetStrength] = useState(35);
  const [xrayEnabled, setXrayEnabled] = useState(false);
  const [xrayAppearance, setXrayAppearance] = useState<XrayAppearance>(defaultXrayAppearance);
  const [xrayBlurStrength, setXrayBlurStrength] = useState(50);
  const [xrayFocusDistance, setXrayFocusDistance] = useState(24);
  const [xrayFocusRange, setXrayFocusRange] = useState(24);
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [hudEnabled, setHudEnabled] = useState(false);
  const [fogAmount, setFogAmount] = useState(0);
  const [sunAzimuth, setSunAzimuth] = useState(0);
  const [astronomicalEnabled, setAstronomicalEnabled] = useState(true);
  const [sunElevation, setSunElevation] = useState(82);
  const [sunIntensity, setSunIntensity] = useState(2.9);
  const [sunColor, setSunColor] = useState("#fff1d7");
  const [objectShadows, setObjectShadows] = useState(true);
  const [collisionWiggleEnabled, setCollisionWiggleEnabled] = useState(true);
  const [collisionAudioEnabled, setCollisionAudioEnabled] = useState(true);
  const [collisionWiggleStrength, setCollisionWiggleStrength] = useState(100);
  const [tailWiggleStrength, setTailWiggleStrength] = useState(30);
  const [collisionWiggleRecovery, setCollisionWiggleRecovery] = useState(0.65);
  const [collisionWiggleGround, setCollisionWiggleGround] = useState(true);
  const [collisionWiggleObjects, setCollisionWiggleObjects] = useState(true);
  const [rideImpactRipple, setRideImpactRipple] = useState(true);
  const [objectImpactRipples, setObjectImpactRipples] = useState(true);
  const [windStrength, setWindStrength] = useState(0);
  const [thermalStrength, setThermalStrength] = useState(0);
  const buggyAirSettings = useRef({ wind: 28, thermal: 22 });
  const [cameraMode, setCameraMode] = useState<FlyingWorldCameraMode>("chase");
  const [skyMode, setSkyMode] = useState<FlyingWorldSkyMode>("panorama");
  const [nightSkyEnabled, setNightSkyEnabled] = useState(true);
  const [nightSkyColor, setNightSkyColor] = useState(DEFAULT_NIGHT_SKY_BACKGROUND_COLOR);
  const [nightSkyReflectionStrength, setNightSkyReflectionStrength] = useState(100);
  const [panoramaHeading, setPanoramaHeading] = useState(0);
  const [panoramaHorizon, setPanoramaHorizon] = useState(0);
  const [skyPhotoZoom, setSkyPhotoZoom] = useState(100);
  const [skyPhotoX, setSkyPhotoX] = useState(0);
  const [skyPhotoY, setSkyPhotoY] = useState(0);
  const [paused, setPaused] = useState(false);
  const [floorMode, setFloorMode] = useState<FlyingWorldFloorMode>("checker");
  const [floorColor, setFloorColor] = useState("#788b88");
  const [tileDensity, setTileDensity] = useState(50);
  const [terrainDepth, setTerrainDepth] = useState(20);
  const [terrainRoundness, setTerrainRoundness] = useState(70);
  const [terrainSpacingPercent, setTerrainSpacingPercent] = useState(100);
  const [terrainReflection, setTerrainReflection] = useState(35);
  const [riverTintEnabled, setRiverTintEnabled] = useState(true);
  const [riverTintColor, setRiverTintColor] = useState("#72c98b");
  const [riverTintOpacity, setRiverTintOpacity] = useState(2);
  const [riverMurmurationEnabled, setRiverMurmurationEnabled] = useState(true);
  const [riverMurmurationGridResolution, setRiverMurmurationGridResolution] = useState(
    MURMURATION_DEFAULT_GRID_RESOLUTION,
  );
  const [riverMurmurationTrailSeconds, setRiverMurmurationTrailSeconds] = useState(
    MURMURATION_DEFAULT_TRAIL_SECONDS,
  );
  const [riverMurmurationTrailDotSize, setRiverMurmurationTrailDotSize] = useState(
    MURMURATION_DEFAULT_TRAIL_DOT_SIZE,
  );
  const [riverMurmurationShowTrail, setRiverMurmurationShowTrail] = useState(true);
  const [riverMurmurationSmokeEnabled, setRiverMurmurationSmokeEnabled] = useState(false);
  const previousSmokeBoost = useRef({ nuclear: false, vertical: false });
  useEffect(() => {
    const previous = previousSmokeBoost.current;
    if (shouldIgniteTailSmoke(previous.nuclear, nuclearMode, previous.vertical, verticalBoostActive)) {
      setRiverMurmurationSmokeEnabled(true);
      setRiverMurmurationShowTrail(true);
    }
    previousSmokeBoost.current = { nuclear: nuclearMode, vertical: verticalBoostActive };
  }, [nuclearMode, verticalBoostActive]);

  const handleTailSmokeEnabledChange = useCallback((enabled: boolean) => {
    setRiverMurmurationSmokeEnabled(enabled);
    // Hide the shared visual as well: extinguishing must not reveal debug dots.
    // The simulation's remembered path and attraction forces are untouched.
    setRiverMurmurationShowTrail(enabled);
  }, []);
  const [riverMurmurationSmokeShape, setRiverMurmurationSmokeShape] = useState<"dots" | "ribbon">("ribbon");
  const [riverMurmurationJitterOpen, setRiverMurmurationJitterOpen] = useState(false);
  const [riverMurmurationSmokeSizeJitter, setRiverMurmurationSmokeSizeJitter] = useState(
    MURMURATION_DEFAULT_SMOKE_SIZE_JITTER,
  );
  const [riverMurmurationSmokePositionJitter, setRiverMurmurationSmokePositionJitter] = useState(
    MURMURATION_DEFAULT_SMOKE_POSITION_JITTER,
  );
  const [riverMurmurationSmokeSpacingJitter, setRiverMurmurationSmokeSpacingJitter] = useState(
    MURMURATION_DEFAULT_SMOKE_SPACING_JITTER,
  );
  const [riverMurmurationSmokeColorJitter, setRiverMurmurationSmokeColorJitter] = useState(
    MURMURATION_DEFAULT_SMOKE_COLOR_JITTER,
  );
  const [riverMurmurationTrailOpacity, setRiverMurmurationTrailOpacity] = useState(
    MURMURATION_DEFAULT_SMOKE_OPACITY,
  );
  const [riverMurmurationSmokeColor, setRiverMurmurationSmokeColor] = useState(
    MURMURATION_DEFAULT_SMOKE_COLOR,
  );
  const [riverMurmurationPulseDurationSeconds, setRiverMurmurationPulseDurationSeconds] = useState(
    MURMURATION_DEFAULT_PULSE_DURATION_SECONDS,
  );
  const [riverMurmurationPulseMode, setRiverMurmurationPulseMode] = useState<MurmurationPulseMode>(null);
  const [riverMurmurationParentStrobeColor, setRiverMurmurationParentStrobeColor] = useState(
    MURMURATION_DEFAULT_PARENT_STROBE_COLOR,
  );
  const [riverMurmurationDistribution, setRiverMurmurationDistribution] = useState<MurmurationDistributionSettings>(
    { ...MURMURATION_DEFAULT_DISTRIBUTION },
  );
  const [terrainSource, setTerrainSource] = useState<FlyingWorldTerrainSource>("island-home-expanded");
  const [terrainSourceLoading, setTerrainSourceLoading] = useState(false);
  const [terrainSourceNotice, setTerrainSourceNotice] = useState("");
  const [cgdLandmarkScale, setCgdLandmarkScale] = useState(20);
  const [hasSkyImage, setHasSkyImage] = useState(false);
  const [hasFloorImage, setHasFloorImage] = useState(false);
  const [skyImageDescription, setSkyImageDescription] = useState("");
  const [floorImageDescription, setFloorImageDescription] = useState("");
  const [telemetry, setTelemetry] = useState<FlyingWorldTelemetry>({
    altitude: 0,
    altitudeReference: "SIM",
    airspeed: 0,
    windSpeed: 0,
    headingDegrees: 0,
  });
  hudEnabledRef.current = hudEnabled;
  const giraffe = useGiraffeMode("flying-world");
  giraffeRenderScaleRef.current = giraffe.budget.renderScale;
  const boostedMode = rocketMode || nuclearMode;
  const activeThrust = boostedMode ? rocketThrust : thrust;
  const terrainSourceRef = useRef<FlyingWorldTerrainSource>(terrainSource);
  terrainSourceRef.current = terrainSource;

  const reportTelemetry = useCallback((next: FlyingWorldTelemetry) => {
    setTelemetry(next);
  }, []);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    let cancelled = false;
    let engine: FlyingWorldEngine | null = null;
    setLoading(true);
    setError("");

    try {
      engine = new FlyingWorldEngine(host, reportTelemetry);
      engine.setGiraffeRenderScale(giraffeRenderScaleRef.current);
      engineRef.current = engine;
    } catch (sceneError) {
      const message = sceneError instanceof Error ? sceneError.message : "The 3D renderer could not start.";
      setError(message);
      setLoading(false);
      return;
    }

    void (async () => {
      try {
        await engine?.initialize();
        if (cancelled || !engine) return;
        engine.setGiraffeRenderScale(giraffeRenderScaleRef.current);
        try {
          await engine.setTerrainSource(terrainSourceRef.current);
        } catch (terrainError) {
          if (!cancelled) {
            const message = terrainError instanceof Error
              ? terrainError.message
              : "The Island Home map could not be loaded.";
            setTerrainSourceNotice(message);
            setTerrainSource("procedural");
          }
        }
        if (cancelled) return;
        engine.setFlightSettings({
          ...xrayAppearance,
          flightMode,
          thrust: activeThrust,
          rocketMode,
          nuclearMode,
          rocketMotionBlurEnabled: motionGlareEnabled,
          magnetEnabled,
          magnetStrength,
          xrayEnabled,
          xrayBlurStrength,
          xrayFocusDistance,
          xrayFocusRange,
          sunAzimuth,
          sunElevation,
          sunIntensity,
          sunColor,
          objectShadows,
          collisionWiggleEnabled,
          collisionAudioEnabled,
          collisionWiggleStrength,
          tailWiggleStrength,
          collisionWiggleRecovery,
          collisionWiggleGround,
          collisionWiggleObjects,
          rideImpactRipple,
          objectImpactRipples,
          windStrength,
          thermalStrength,
          cameraMode,
          paused,
        });
        engine.setFloorColor(floorColor);
        engine.setTileDensity(tileDensity);
        engine.setTerrainRelief(terrainDepth, terrainRoundness, terrainSpacingPercent);
        engine.setTerrainReflection(terrainReflection);
        engine.setRiverTint(riverTintEnabled, riverTintColor, riverTintOpacity);
        engine.setCgdLandmarkScale(cgdLandmarkScale);
        engine.setFloorMode(floorMode);
        engine.setSkyMode(skyMode);
        engine.setHudEnabled(hudEnabledRef.current);
        engine.setPanoramaFrame(panoramaHeading, panoramaHorizon);
        engine.setSkyPhotoFrame(skyPhotoZoom, skyPhotoX, skyPhotoY);
        setLoading(false);

        try {
          const [savedSky, savedFloor] = await Promise.all([
            loadFlightImage("sky"),
            loadFlightImage("floor"),
          ]);
          if (cancelled) return;
          if (savedSky) {
            await engine.setSkyImage(savedSky);
            setHasSkyImage(true);
            setSkyImageDescription(imageName(savedSky));
          }
          if (savedFloor) {
            await engine.setFloorImage(savedFloor);
            setHasFloorImage(true);
            setFloorMode("image");
            setFloorImageDescription(imageName(savedFloor));
          }
        } catch {
          if (!cancelled) setNotice("Saved photos could not be restored; you can import them again from this device.");
        }
      } catch (sceneError) {
        if (cancelled) return;
        const message = sceneError instanceof Error
          ? sceneError.message
          : "The 3D scene could not start.";
        setError(message);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      engineRef.current = null;
      engine?.dispose();
    };
  }, [sceneKey, reportTelemetry]);

  useEffect(() => {
    engineRef.current?.setHudEnabled(hudEnabled);
  }, [hudEnabled, sceneKey]);

  const getCelestialEngine = useCallback(() => engineRef.current, []);
  const inspectCelestial = useCallback((body: "sun" | "moon") => {
    setPaused(true);
    engineRef.current?.lookAtCelestial(body);
  }, []);

  useEffect(() => {
    engineRef.current?.setAstronomicalSunEnabled(astronomicalEnabled);
  }, [astronomicalEnabled, sceneKey]);

  useEffect(() => {
    engineRef.current?.setGiraffeRenderScale(giraffe.budget.renderScale);
    engineRef.current?.setRiverMurmurationTier(giraffe.tier);
  }, [giraffe.budget.renderScale, giraffe.tier, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationEnabled(riverMurmurationEnabled);
  }, [riverMurmurationEnabled, sceneKey]);

  useEffect(() => {
    const resolution = engineRef.current?.setRiverMurmurationGridResolution(riverMurmurationGridResolution);
    if (typeof resolution === "number" && resolution !== riverMurmurationGridResolution) {
      setRiverMurmurationGridResolution(resolution);
    }
  }, [riverMurmurationGridResolution, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationDistribution(riverMurmurationDistribution);
  }, [riverMurmurationDistribution, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationTrailLengthSeconds(riverMurmurationTrailSeconds);
  }, [riverMurmurationTrailSeconds, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationTrailDotSize(riverMurmurationTrailDotSize);
  }, [riverMurmurationTrailDotSize, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationTrailVisible(riverMurmurationShowTrail);
  }, [riverMurmurationShowTrail, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationSmokeEnabled(riverMurmurationSmokeEnabled);
  }, [riverMurmurationSmokeEnabled, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationSmokeShape(riverMurmurationSmokeShape);
  }, [riverMurmurationSmokeShape, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationSmokeJitter({
      size: riverMurmurationSmokeSizeJitter,
      position: riverMurmurationSmokePositionJitter,
      spacing: riverMurmurationSmokeSpacingJitter,
      color: riverMurmurationSmokeColorJitter,
    });
  }, [
    riverMurmurationSmokeSizeJitter,
    riverMurmurationSmokePositionJitter,
    riverMurmurationSmokeSpacingJitter,
    riverMurmurationSmokeColorJitter,
    sceneKey,
  ]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationTrailOpacity(riverMurmurationTrailOpacity);
  }, [riverMurmurationTrailOpacity, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationSmokeColor(riverMurmurationSmokeColor);
  }, [riverMurmurationSmokeColor, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationPulse(riverMurmurationPulseMode);
  }, [riverMurmurationPulseMode, sceneKey]);

  useEffect(() => {
    engineRef.current?.setRiverMurmurationParentStrobeColor(riverMurmurationParentStrobeColor);
  }, [riverMurmurationParentStrobeColor, sceneKey]);

  useEffect(() => {
    if (riverMurmurationEnabled) return;
    if (murmurationBurstTimer.current !== null) {
      window.clearTimeout(murmurationBurstTimer.current);
      murmurationBurstTimer.current = null;
    }
    setRiverMurmurationPulseMode(null);
  }, [riverMurmurationEnabled]);

  useEffect(() => () => {
    if (murmurationBurstTimer.current !== null) window.clearTimeout(murmurationBurstTimer.current);
  }, []);

  useEffect(() => {
    engineRef.current?.setFlightSettings(xrayAppearance);
  }, [xrayAppearance]);

  useEffect(() => {
    engineRef.current?.setFlightSettings({
      flightMode,
      thrust: activeThrust,
      rocketMode,
      nuclearMode,
      ultraNuclearLevel,
      rocketMotionBlurEnabled: motionGlareEnabled,
      magnetEnabled,
      magnetStrength,
      xrayEnabled,
      xrayBlurStrength,
      xrayFocusDistance,
      xrayFocusRange,
      laserEnabled,
      fogAmount,
      sunAzimuth,
      sunElevation,
      sunIntensity,
      sunColor,
      objectShadows,
      collisionWiggleEnabled,
      collisionAudioEnabled,
      collisionWiggleStrength,
      tailWiggleStrength,
      collisionWiggleRecovery,
      collisionWiggleGround,
      collisionWiggleObjects,
      rideImpactRipple,
      objectImpactRipples,
      windStrength,
      thermalStrength,
      cameraMode,
      paused,
    });
  }, [
    flightMode,
    activeThrust,
    rocketMode,
    nuclearMode,
    ultraNuclearLevel,
    motionGlareEnabled,
    magnetEnabled,
    magnetStrength,
    xrayEnabled,
    xrayBlurStrength,
    xrayFocusDistance,
    xrayFocusRange,
    laserEnabled,
    fogAmount,
    sunAzimuth,
    sunElevation,
    sunIntensity,
    sunColor,
    objectShadows,
    collisionWiggleEnabled,
    collisionAudioEnabled,
    collisionWiggleStrength,
    tailWiggleStrength,
    collisionWiggleRecovery,
    collisionWiggleGround,
    collisionWiggleObjects,
    rideImpactRipple,
    objectImpactRipples,
    windStrength,
    thermalStrength,
    cameraMode,
    paused,
  ]);

  useEffect(() => {
    const unlockCollisionAudio = () => {
      void suiteAudio.unlockAudio({ precacheDefaults: false }).then(() => {
        suiteAudio.precache(["impact-soft"]);
      }).catch(() => {
        // Audio stays unavailable until a later user gesture.
      });
    };
    window.addEventListener("pointerdown", unlockCollisionAudio, { once: true, capture: true });
    return () => window.removeEventListener("pointerdown", unlockCollisionAudio, true);
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    engine?.setSkyMode(skyMode);
    engine?.setPanoramaFrame(panoramaHeading, panoramaHorizon);
    engine?.setSkyPhotoFrame(skyPhotoZoom, skyPhotoX, skyPhotoY);
  }, [skyMode, panoramaHeading, panoramaHorizon, skyPhotoZoom, skyPhotoX, skyPhotoY]);

  useEffect(() => {
    void engineRef.current?.setNightSkyEnabled(nightSkyEnabled, giraffe.tier);
  }, [nightSkyEnabled, giraffe.tier, sceneKey]);

  useEffect(() => {
    engineRef.current?.setNightSkyColor(nightSkyColor);
  }, [nightSkyColor, sceneKey]);

  useEffect(() => {
    engineRef.current?.setNightSkyReflectionStrength(nightSkyReflectionStrength);
  }, [nightSkyReflectionStrength, sceneKey]);

  useEffect(() => {
    engineRef.current?.setFloorMode(floorMode);
  }, [floorMode]);

  useEffect(() => {
    engineRef.current?.setFloorColor(floorColor);
  }, [floorColor]);

  useEffect(() => {
    engineRef.current?.setTileDensity(tileDensity);
  }, [tileDensity]);

  useEffect(() => {
    engineRef.current?.setTerrainRelief(terrainDepth, terrainRoundness, terrainSpacingPercent);
  }, [terrainDepth, terrainRoundness, terrainSpacingPercent]);

  useEffect(() => {
    engineRef.current?.setTerrainReflection(terrainReflection);
  }, [terrainReflection]);

  useEffect(() => {
    engineRef.current?.setRiverTint(riverTintEnabled, riverTintColor, riverTintOpacity);
  }, [riverTintEnabled, riverTintColor, riverTintOpacity]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    let active = true;
    setTerrainSourceLoading(terrainSource !== "procedural");
    setTerrainSourceNotice("");
    void engine.setTerrainSource(terrainSource)
      .catch(terrainError => {
        if (!active) return;
        const message = terrainError instanceof Error
          ? terrainError.message
          : "The Island Home map could not be loaded.";
        setTerrainSourceNotice(message);
        setTerrainSource(terrainSource === "island-home-expanded" ? "island-home" : "procedural");
      })
      .finally(() => {
        if (active) setTerrainSourceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [terrainSource]);

  useEffect(() => {
    engineRef.current?.setCgdLandmarkScale(cgdLandmarkScale);
  }, [cgdLandmarkScale]);

  const importImage = useCallback(async (
    slot: "sky" | "floor",
    file: File | undefined,
  ) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Choose an image file.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setNotice("That image is larger than 25 MB. Choose a smaller image.");
      return;
    }
    const engine = engineRef.current;
    if (!engine) {
      setNotice("The 3D world is still starting. Try the import again in a moment.");
      return;
    }
    setNotice("Loading image…");
    try {
      if (slot === "sky") {
        await engine.setSkyImage(file);
        setHasSkyImage(true);
        setSkyImageDescription(imageName(file));
      } else {
        await engine.setFloorImage(file);
        setHasFloorImage(true);
        setFloorMode("image");
        setFloorImageDescription(imageName(file));
      }
      try {
        await saveFlightImage(slot, file);
        setNotice(slot === "sky" ? "Sky image saved on this device." : "Floor image saved on this device.");
      } catch {
        setNotice("Image loaded for this visit, but this browser could not save it for next time.");
      }
    } catch (imageError) {
      const message = imageError instanceof Error ? imageError.message : "Could not load that image.";
      setNotice(message);
    }
  }, []);

  const clearImage = useCallback(async (slot: "sky" | "floor") => {
    const engine = engineRef.current;
    if (slot === "sky") {
      engine?.clearSkyImage();
      setHasSkyImage(false);
      setSkyImageDescription("");
    } else {
      engine?.clearFloorImage();
      setHasFloorImage(false);
      setFloorImageDescription("");
      setFloorMode("checker");
    }
    try {
      await deleteFlightImage(slot);
      setNotice(slot === "sky" ? "Returned to the built-in cloud panorama." : "Returned to the checkerboard floor.");
    } catch {
      setNotice("The image was cleared for this visit, but this browser could not update saved storage.");
    }
  }, []);

  const handleKeyboardPress = useCallback((key: string) => {
    giraffe.ping();
    if (key === "{space}" || key === " ") {
      setPaused(value => !value);
      return;
    }
    if (key.toLowerCase() === "r") {
      engineRef.current?.resetScene();
      setPaused(false);
      return;
    }
    if (key.toLowerCase() === "c") {
      setCameraMode(value => value === "chase" ? "ride" : "chase");
      return;
    }
    engineRef.current?.handleKeyboardPulse(key);
  }, [giraffe.ping]);

  const handleFlightModeChange = useCallback((mode: FlyingWorldFlightMode) => {
    if (mode === "easy") {
      if (flightMode !== "easy") {
        buggyAirSettings.current = { wind: windStrength, thermal: thermalStrength };
      }
      setWindStrength(0);
      setThermalStrength(0);
    } else {
      setWindStrength(buggyAirSettings.current.wind);
      setThermalStrength(buggyAirSettings.current.thermal);
    }
    setFlightMode(mode);
  }, [flightMode, thermalStrength, windStrength]);

  const handleWindChange = useCallback((value: number) => {
    if (flightMode === "buggy") buggyAirSettings.current.wind = value;
    setWindStrength(value);
  }, [flightMode]);

  const handleThermalChange = useCallback((value: number) => {
    if (flightMode === "buggy") buggyAirSettings.current.thermal = value;
    setThermalStrength(value);
  }, [flightMode]);

  const handleNumpadKeyPress = useCallback((key: string) => {
    giraffe.ping();
    engineRef.current?.setNumpadKey(key, true);
  }, [giraffe.ping]);

  const handleNumpadKeyRelease = useCallback((key: string) => {
    giraffe.ping();
    engineRef.current?.setNumpadKey(key, false);
  }, [giraffe.ping]);

  const handleFogToggle = useCallback(() => {
    setFogAmount(current => {
      if (current > 0) {
        lastNonzeroFogAmount.current = current;
        return 0;
      }
      return lastNonzeroFogAmount.current > 0 ? lastNonzeroFogAmount.current : 50;
    });
  }, []);

  const handleScreenThrottleChange = useCallback((value: number) => {
    giraffe.ping();
    const bounded = Math.max(0, Math.min(100, value));
    setThrust(bounded);
    setRocketThrust(bounded);
    setRocketMode(bounded >= 55);
    setNuclearMode(bounded >= 82);
    setUltraNuclearLevel(0);
  }, [giraffe.ping]);

  const handleScreenThrottleStep = useCallback(() => {
    giraffe.ping();
    setThrust(100);
    setRocketThrust(100);
    setRocketMode(true);
    setNuclearMode(true);
    setUltraNuclearLevel(level => nextUltraNuclearLevel(level));
  }, [giraffe.ping]);

  const handleThrustChange = useCallback((value: number) => {
    giraffe.ping();
    setUltraNuclearLevel(0);
    if (boostedMode) setRocketThrust(value);
    else setThrust(value);
  }, [boostedMode, giraffe.ping]);

  const handleNuclearModeChange = useCallback((enabled: boolean) => {
    setNuclearMode(enabled);
    if (!enabled) setUltraNuclearLevel(0);
  }, []);

  const showCaptureStatus = useCallback((message: string) => {
    if (captureStatusTimer.current !== null) window.clearTimeout(captureStatusTimer.current);
    setCaptureStatus(message);
    captureStatusTimer.current = window.setTimeout(() => {
      setCaptureStatus("");
      captureStatusTimer.current = null;
    }, 4500);
  }, []);

  const handleCaptureView = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) {
      showCaptureStatus("The scene is still starting. Try again in a moment.");
      return;
    }
    if (captureStatusTimer.current !== null) {
      window.clearTimeout(captureStatusTimer.current);
      captureStatusTimer.current = null;
    }
    setCaptureBusy(true);
    setCaptureStatus("Capturing the current view…");
    try {
      const canvas = await engine.captureDisplayedFrame();
      const result = await saveCanvasAs(
        canvas,
        "Flying World",
        "flying-world.jpg",
        "image/jpeg",
        0.95,
        { iosShareOnly: true },
      );
      if (result.outcome === "shared") showCaptureStatus("Screenshot sent to the iPad share sheet.");
      else if (result.outcome === "downloaded") showCaptureStatus("Screenshot downloaded.");
      else if (result.outcome === "cancelled") showCaptureStatus("Screenshot sharing canceled.");
      else if (result.outcome === "share-unavailable") {
        showCaptureStatus("This browser cannot share the screenshot. Try Safari on iPad.");
      } else {
        showCaptureStatus("The screenshot could not be saved. Please try again.");
      }
    } catch (captureError) {
      const message = captureError instanceof Error ? captureError.message : "The screenshot could not be captured.";
      showCaptureStatus(message);
    } finally {
      setCaptureBusy(false);
    }
  }, [showCaptureStatus]);

  useEffect(() => {
    if (fogAmount > 0) lastNonzeroFogAmount.current = fogAmount;
  }, [fogAmount]);

  const handleGiraffeTierChange = useCallback((tier: GiraffeTier) => {
    if (giraffeStatusTimer.current !== null) window.clearTimeout(giraffeStatusTimer.current);
    setGiraffeStatusNote(`Performance: ${tier}`);
    giraffeStatusTimer.current = window.setTimeout(() => {
      setGiraffeStatusNote("");
      giraffeStatusTimer.current = null;
    }, 2500);
  }, []);

  useEffect(() => () => {
    if (captureStatusTimer.current !== null) window.clearTimeout(captureStatusTimer.current);
    if (giraffeStatusTimer.current !== null) window.clearTimeout(giraffeStatusTimer.current);
  }, []);

  const handleStickChange = useCallback((rudder: number, elevator: number) => {
    giraffe.ping();
    engineRef.current?.setFlightSettings({ rudder, elevator });
  }, [giraffe.ping]);

  const handlePausedLookChange = useCallback((x: number, y: number) => {
    engineRef.current?.setPausedLookInput(x, y);
  }, []);

  const openRiverMurmurSettings = useCallback(() => {
    setSettingsFocusSection("river-murmur");
    setDrawerOpen(true);
  }, []);

  const triggerRiverMurmurationPulse = useCallback((mode: MurmurationPulseMode) => {
    if (murmurationBurstTimer.current !== null) {
      window.clearTimeout(murmurationBurstTimer.current);
      murmurationBurstTimer.current = null;
    }
    if (mode === null) {
      setRiverMurmurationPulseMode(null);
      return;
    }
    setRiverMurmurationEnabled(true);
    setRiverMurmurationPulseMode(mode);
    murmurationBurstTimer.current = window.setTimeout(() => {
      murmurationBurstTimer.current = null;
      setRiverMurmurationPulseMode(null);
    }, riverMurmurationPulseDurationSeconds * 1_000);
  }, [riverMurmurationPulseDurationSeconds]);

  const handleVerticalManeuverChange = useCallback((direction: "climb" | "dive" | null) => {
    setVerticalBoostActive(direction !== null);
    engineRef.current?.setVerticalManeuver(direction);
  }, []);

  const handleFloorMode = (mode: FlyingWorldFloorMode) => {
    if (mode === "image" && !hasFloorImage) {
      floorFileRef.current?.click();
      return;
    }
    setFloorMode(mode);
  };

  useEffect(() => {
    if (!drawerOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen || settingsFocusSection !== "river-murmur") return;
    const frame = window.requestAnimationFrame(() => {
      riverMurmurSettingsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      setSettingsFocusSection(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [drawerOpen, settingsFocusSection]);

  const environmentDrawer = (
    <div className="fw-world-drawer-inner">
      <header className="fw-world-drawer-heading">
        <div className="fw-world-heading-mark"><Map size={17} /></div>
        <div>
          <div className="fw-world-kicker">SCENE SURFACES</div>
          <h2 id="fw-world-settings-title">World settings</h2>
        </div>
        <button
          type="button"
          className="fw-suite-home-button"
          aria-label="Return to AWL Creative Suite home"
          title="Return to the AWL Creative Suite home"
          onClick={() => setLocation("/")}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>AWL Creative Suite</span>
        </button>
      </header>

      <div className="fw-world-drawer-content">
        <CelestialControls getEngine={getCelestialEngine} enabled={astronomicalEnabled}
          onEnabledChange={setAstronomicalEnabled} onInspect={inspectCelestial}
          hudEnabled={hudEnabled} onHudEnabledChange={setHudEnabled} />
        <section className="fw-world-setting-card" aria-labelledby="fw-fog-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">ATMOSPHERE</span>
              <h3 id="fw-fog-title">Fog</h3>
            </div>
          </div>
          <label className="fw-world-density-row">
            <span>Fog density</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={fogAmount}
              onChange={event => setFogAmount(Number(event.currentTarget.value))}
              aria-label="Atmospheric fog density"
            />
            <output>{fogAmount === 0 ? "Off" : `${fogAmount}%`}</output>
          </label>
          <p>Fog softens terrain, solids, and the laser. It is a scene effect, so future terrain meshes can use it too; the sky image stays unchanged.</p>
        </section>
        <section className="fw-world-setting-card" aria-labelledby="fw-sky-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">01</span>
              <h3 id="fw-sky-title">Sky image</h3>
            </div>
            <span className="fw-world-kind">{skyMode === "panorama" ? "360° WRAP" : "PHOTO"}</span>
          </div>
          <div className="fw-floor-modes fw-sky-modes" role="group" aria-label="Sky image display">
            {([
              ["panorama", "360 panorama"],
              ["photo", "Cloud photo"],
            ] as const).map(([mode, label]) => (
              <button
                className={`fw-floor-mode${skyMode === mode ? " is-selected" : ""}`}
                type="button"
                key={mode}
                disabled={astronomicalEnabled}
                aria-pressed={skyMode === mode}
                onClick={() => setSkyMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="fw-night-sky-toggle">
            <input
              type="checkbox"
              checked={nightSkyEnabled}
              onChange={event => setNightSkyEnabled(event.currentTarget.checked)}
              aria-label="Show catalog stars"
            />
            <span>Show stars · Sun and Moon stay on</span>
          </label>
          {!astronomicalEnabled && <>
          <label className="fw-world-color-row">
            <span>Night background</span>
            <input
              type="color"
              value={nightSkyColor}
              onChange={event => setNightSkyColor(event.currentTarget.value)}
              aria-label="Night-sky background color"
            />
            <output>{nightSkyColor.toUpperCase()}</output>
          </label>
          </>}
          <label className="fw-world-density-row">
            <span>Ship and lake reflection</span>
            <input
              type="range"
              min="0"
              max="150"
              step="5"
              value={nightSkyReflectionStrength}
              onChange={event => setNightSkyReflectionStrength(Number(event.currentTarget.value))}
              aria-label="Night-sky reflection strength on the ship and lake"
              aria-valuetext={`${nightSkyReflectionStrength}%`}
            />
            <output>{nightSkyReflectionStrength}%</output>
          </label>
          <p>{astronomicalEnabled
            ? "Astronomical mode draws the sky and reflections. Imported images are kept for manual mode."
            : "Changes the color behind the stars and its night reflections."}</p>
          <p>
            {skyMode === "panorama"
              ? "Wraps all around the world. A true 360° equirectangular panorama is usually twice as wide as it is tall."
              : "A single cloud photo fills the view behind the scene. It stays as a backdrop rather than wrapping around you."}
          </p>
          <div className="fw-world-file-row">
            <button className="fw-world-file-button" type="button" onClick={() => skyFileRef.current?.click()}>
              <ImagePlus size={15} /> {hasSkyImage ? "Replace sky image" : skyMode === "panorama" ? "Import panorama" : "Import cloud photo"}
            </button>
            {hasSkyImage && (
              <button className="fw-world-clear-button" type="button" onClick={() => void clearImage("sky")}>
                <RotateCcw size={13} /> Reset
              </button>
            )}
          </div>
          {hasSkyImage ? (
            <div className="fw-world-image-status"><Check size={13} /> Imported image · {skyImageDescription}</div>
          ) : (
            <div className="fw-world-image-status is-default">Using the built-in cloud panorama</div>
          )}
          {skyMode === "panorama" ? (
            <div className="fw-sky-adjustments">
              <label className="fw-world-density-row">
                <span>Rotate panorama</span>
                <input
                  type="range"
                  min="-180"
                  max="180"
                  step="1"
                  value={panoramaHeading}
                  onChange={event => setPanoramaHeading(Number(event.currentTarget.value))}
                  aria-label="Rotate panorama"
                  disabled={astronomicalEnabled}
                />
                <output>{panoramaHeading}°</output>
              </label>
              <label className="fw-world-density-row">
                <span>Horizon tilt</span>
                <input
                  type="range"
                  min="-45"
                  max="45"
                  step="1"
                  value={panoramaHorizon}
                  onChange={event => setPanoramaHorizon(Number(event.currentTarget.value))}
                  aria-label="Panorama horizon tilt"
                  disabled={astronomicalEnabled}
                />
                <output>{panoramaHorizon}°</output>
              </label>
            </div>
          ) : (
            <div className="fw-sky-adjustments">
              <label className="fw-world-density-row">
                <span>Photo zoom</span>
                <input
                  type="range"
                  min="100"
                  max="300"
                  step="1"
                  value={skyPhotoZoom}
                  onChange={event => setSkyPhotoZoom(Number(event.currentTarget.value))}
                  aria-label="Cloud photo zoom"
                  disabled={astronomicalEnabled}
                />
                <output>{skyPhotoZoom}%</output>
              </label>
              <label className="fw-world-density-row">
                <span>Horizontal position</span>
                <input
                  type="range"
                  min="-100"
                  max="100"
                  step="1"
                  value={skyPhotoX}
                  onChange={event => setSkyPhotoX(Number(event.currentTarget.value))}
                  aria-label="Cloud photo horizontal position"
                  disabled={astronomicalEnabled}
                />
                <output>{skyPhotoX}</output>
              </label>
              <label className="fw-world-density-row">
                <span>Vertical position</span>
                <input
                  type="range"
                  min="-100"
                  max="100"
                  step="1"
                  value={skyPhotoY}
                  onChange={event => setSkyPhotoY(Number(event.currentTarget.value))}
                  aria-label="Cloud photo vertical position"
                  disabled={astronomicalEnabled}
                />
                <output>{skyPhotoY}</output>
              </label>
            </div>
          )}
        </section>

        <section className="fw-world-setting-card" aria-labelledby="fw-ground-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">02</span>
              <h3 id="fw-ground-title">Ground surface</h3>
            </div>
          </div>
          <div className="fw-world-source-label">Terrain source</div>
          <div className="fw-floor-modes fw-terrain-source-modes" role="group" aria-label="Terrain source">
            {([
              ["procedural", "Perlin hills"],
              ["island-home", "Island Home map"],
              ["island-home-expanded", "Expanded test map"],
            ] as const).map(([source, label]) => (
              <button
                className={`fw-floor-mode${terrainSource === source ? " is-selected" : ""}`}
                type="button"
                key={source}
                aria-pressed={terrainSource === source}
                disabled={loading}
                onClick={() => setTerrainSource(source)}
              >
                {label}
              </button>
            ))}
          </div>
          {terrainSourceLoading && (
            <div className="fw-world-floor-note" role="status">
              {terrainSource === "island-home-expanded"
                ? "Loading the expanded Island Home test map…"
                : "Loading the Island Home terrain tile…"}
            </div>
          )}
          {terrainSourceNotice && (
            <div className="fw-world-floor-note" role="alert">{terrainSourceNotice}</div>
          )}
          {terrainSource !== "procedural" && (
            <>
              <label className="fw-xray-check">
                <input
                  type="checkbox"
                  checked={riverTintEnabled}
                  onChange={event => setRiverTintEnabled(event.currentTarget.checked)}
                  aria-label="Enable river color cast"
                />
                <span>River color cast · {riverTintOpacity}% opacity</span>
              </label>
              <label className="fw-world-color-row">
                <span>River tint</span>
                <input
                  type="color"
                  value={riverTintColor}
                  disabled={!riverTintEnabled}
                  onChange={event => setRiverTintColor(event.currentTarget.value)}
                  aria-label="River tint color"
                />
                <output>{riverTintColor.toUpperCase()}</output>
              </label>
              <label className="fw-world-density-row">
                <span>Tint opacity</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={riverTintOpacity}
                  disabled={!riverTintEnabled}
                  onChange={event => setRiverTintOpacity(Number(event.currentTarget.value))}
                  aria-label="River tint opacity"
                />
                <output>{riverTintOpacity}%</output>
              </label>
            </>
          )}
          <div className="fw-floor-modes" role="group" aria-label="Ground appearance">
            {([
              ["checker", "Checker"],
              ["image", "Tile image"],
              ["solid", "Solid color"],
            ] as const).map(([mode, label]) => (
              <button
                className={`fw-floor-mode${floorMode === mode ? " is-selected" : ""}`}
                type="button"
                key={mode}
                aria-pressed={floorMode === mode}
                onClick={() => handleFloorMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
          {floorMode === "image" && (
            <div className="fw-world-image-picker">
              <button className="fw-world-file-button" type="button" onClick={() => floorFileRef.current?.click()}>
                <ImagePlus size={15} /> {hasFloorImage ? "Replace floor tile" : "Import floor tile"}
              </button>
              {hasFloorImage && (
                <div className="fw-world-image-status"><Check size={13} /> {floorImageDescription}</div>
              )}
            </div>
          )}
          {floorMode === "solid" && (
            <label className="fw-world-color-row">
              <span>Surface color</span>
              <input
                type="color"
                value={floorColor}
                onChange={event => setFloorColor(event.currentTarget.value)}
                aria-label="Ground surface color"
              />
              <output>{floorColor.toUpperCase()}</output>
            </label>
          )}
          <label className="fw-world-density-row">
            <span>Perlin depth</span>
            <input
              type="range"
              min="0"
              max="300"
              step="1"
              value={terrainDepth}
              disabled={terrainSource !== "procedural"}
              onChange={event => setTerrainDepth(Number(event.currentTarget.value))}
              aria-label="Perlin terrain depth"
            />
            <output>{terrainDepth} m</output>
          </label>
          <label className="fw-world-density-row">
            <span>Mound roundness</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={terrainRoundness}
              disabled={terrainSource !== "procedural"}
              onChange={event => setTerrainRoundness(Number(event.currentTarget.value))}
              aria-label="Perlin mound roundness"
            />
            <output>{terrainRoundness}%</output>
          </label>
          <label className="fw-world-density-row">
            <span>Hill spacing</span>
            <input
              type="range"
              min="25"
              max="200"
              step="1"
              value={terrainSpacingPercent}
              disabled={terrainSource !== "procedural"}
              onChange={event => setTerrainSpacingPercent(Number(event.currentTarget.value))}
              aria-label="Perlin hill spacing"
            />
            <output>{terrainSpacingPercent}%</output>
          </label>
          <label className="fw-world-density-row">
            <span>Land sky reflection</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={terrainReflection}
              onChange={event => setTerrainReflection(Number(event.currentTarget.value))}
              aria-label="Land sky reflection"
            />
            <output>{terrainReflection}%</output>
          </label>
          {(floorMode === "image" || floorMode === "checker") && (
            <label className="fw-world-density-row">
              <span>Tile repeats</span>
              <input
                type="range"
                min="1"
                max="240"
                step="1"
                value={tileDensity}
                onChange={event => setTileDensity(Number(event.currentTarget.value))}
                aria-label="Ground tile repeats"
              />
              <output>{tileDensity}</output>
            </label>
          )}
          {terrainSource === "island-home-expanded" ? (
            <div className="fw-world-floor-note">
              60 × 60 km test map centered on the existing 12 km Island Home tile. The center keeps its current terrain; USGS 3DEP supplies the surrounding hills, with a 1.5 km blended height transition. USGS 3DHP adds the larger river and lake shapes. Outer elevation samples are about 117 m apart and the preview mesh is coarser outside the center. The original map remains available above.
            </div>
          ) : terrainSource === "island-home" ? (
            <div className="fw-world-floor-note">
              12 × 12 km Island Home test tile; the elevation grid is resampled to about 47 m for a light preview. The blue Fort Loudoun Lake outline and surface come from USGS hydrography. Terrain and water collide; underwater depth and bridges are not included yet.
            </div>
          ) : (
            <div className="fw-world-floor-note">Smooth Perlin hills use this same surface texture and collision mesh. Set depth to 0 for a flat floor. The high-resolution terrain patch covers the visible view; the large plain beyond is the horizon backdrop.</div>
          )}
        </section>

        <section
          ref={riverMurmurSettingsRef}
          id="fw-river-murmur-settings"
          className="fw-world-setting-card fw-river-murmur-settings"
          aria-labelledby="fw-river-murmur-title"
        >
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">RIVER SYSTEM</span>
              <h3 id="fw-river-murmur-title">River Murmur</h3>
            </div>
            <button
              className={`fw-murmur-enable${riverMurmurationEnabled ? " is-active" : ""}`}
              type="button"
              aria-pressed={riverMurmurationEnabled}
              onClick={() => setRiverMurmurationEnabled(value => !value)}
            >
              {riverMurmurationEnabled ? "ON" : "OFF"}
            </button>
          </div>
          <p>
            Tune the instanced river shapes here. Size changes do not alter collision calculations.
              The ship stays still while the swarm keeps responding live.
          </p>
          <label className="fw-world-color-row">
            <span>Parent strobe color</span>
            <input
              type="color"
              value={riverMurmurationParentStrobeColor}
              onChange={event => setRiverMurmurationParentStrobeColor(event.currentTarget.value)}
              aria-label="River Murmur parent base and strobe color"
            />
            <output>{riverMurmurationParentStrobeColor.toUpperCase()}</output>
          </label>
          <p className="fw-murmur-help">
            Parents blink slowly far from the ship and faster as they approach: black, white, then this color. Red marks approximate hull contact and holds briefly after separation. Reduced-motion mode uses steady color. Children keep their existing colors.
          </p>
          <label className="fw-world-density-row">
            <span>Turbulence grid resolution</span>
            <input
              type="range"
              min="4"
              max="16"
              step="1"
              value={riverMurmurationGridResolution}
              onChange={event => setRiverMurmurationGridResolution(Number(event.currentTarget.value))}
              aria-label="River Murmur turbulence grid resolution"
            />
            <output>{riverMurmurationGridResolution} × {riverMurmurationGridResolution} × {riverMurmurationGridResolution}</output>
          </label>
          <div className="fw-murmur-tuning-heading">
            <span>SWARM DISTRIBUTION</span>
            <button
              type="button"
              className="fw-murmur-original"
              onClick={() => setRiverMurmurationDistribution({ ...MURMURATION_DEFAULT_DISTRIBUTION })}
            >
              Original
            </button>
          </div>
          {([
            { key: "objectSize", label: "Object size", min: 10, max: 1_000, step: 5, suffix: "%" },
            { key: "sizeVariation", label: "Random size variation", min: 0, max: 100, step: 1, suffix: "%" },
            { key: "objectBlur", label: "Object blur", min: 0, max: 100, step: 1, suffix: "%" },
            { key: "swarmSpread", label: "Overall spread", min: 60, max: 150, step: 5, suffix: "%" },
            { key: "groupDistribution", label: "Group distribution", min: 50, max: 150, step: 5, suffix: "%" },
            { key: "childSpread", label: "Child spread", min: 30, max: 200, step: 5, suffix: "%" },
            { key: "collisionStrength", label: "Collision / tumble", min: 0, max: 200, step: 5, suffix: "%" },
          ] as const).map(({ key, label, min, max, step, suffix }) => (
            <label className="fw-world-density-row" key={key}>
              <span>{label}</span>
              <input
                type="range"
                min={min}
                max={max}
                step={step}
                value={riverMurmurationDistribution[key]}
                onChange={event => setRiverMurmurationDistribution({
                  ...riverMurmurationDistribution,
                  [key]: Number(event.currentTarget.value),
                })}
                aria-label={label}
              />
              <output>{riverMurmurationDistribution[key]}{suffix}</output>
            </label>
          ))}
          <label className="fw-world-density-row fw-murmur-attract-slider">
            <span>Attract ↔ repel</span>
            <input
              type="range"
              min="-500"
              max="500"
              step="5"
              value={riverMurmurationDistribution.attractRepel}
              onChange={event => setRiverMurmurationDistribution({
                ...riverMurmurationDistribution,
                attractRepel: Number(event.currentTarget.value),
              })}
              aria-label="Attract or repel River Murmur around the airship"
            />
            <output>
              {riverMurmurationDistribution.attractRepel === 0
                ? "Neutral"
                : riverMurmurationDistribution.attractRepel < 0
                  ? `Attract ${Math.abs(riverMurmurationDistribution.attractRepel)}%`
                  : `Repel ${riverMurmurationDistribution.attractRepel}%`}
            </output>
          </label>
          <p className="fw-murmur-help">
            The same slider attracts or repels parents around the ship and its remembered trail. Strong attraction gathers them close to the hull and guides them forward along fresher trail sections, including at crossings. Pursuit speed is limited: fast flight and Nuclear can outrun them. Moon and sun temporarily override the slider during their pulses; children follow their parent group.
          </p>
          {([
            {
              key: "trail",
              label: "Trail length",
              value: riverMurmurationTrailSeconds,
              max: MURMURATION_MAX_TRAIL_SECONDS,
              output: `${riverMurmurationTrailSeconds.toFixed(1)} s`,
              onChange: setRiverMurmurationTrailSeconds,
            },
            {
              key: "pulse",
              label: "Effect duration",
              value: riverMurmurationPulseDurationSeconds,
              max: MURMURATION_DEFAULT_PULSE_DURATION_SECONDS,
              output: `${riverMurmurationPulseDurationSeconds.toFixed(1)} s`,
              onChange: setRiverMurmurationPulseDurationSeconds,
            },
          ]).map(({ key, label, value, max, output, onChange }) => (
            <label className="fw-world-density-row" key={key}>
              <span>{label}</span>
              <input
                type="range"
                min="0"
                max={max}
                step="0.5"
                value={value}
                onChange={event => onChange(Number(event.currentTarget.value))}
                aria-label={label}
              />
              <output>{output}</output>
            </label>
          ))}
          <label className="fw-world-density-row">
            <span>Trail / smoke size</span>
            <input
              type="range"
              min={MURMURATION_MIN_TRAIL_DOT_SIZE}
              max={MURMURATION_MAX_TRAIL_DOT_SIZE}
              step="0.05"
              value={riverMurmurationTrailDotSize}
              onChange={event => setRiverMurmurationTrailDotSize(Number(event.currentTarget.value))}
              aria-label="Trail and smoke size"
            />
            <output>{riverMurmurationTrailDotSize.toFixed(2)} u</output>
          </label>
          <div className="fw-murmuration-trail-toggles">
            <label className="fw-murmuration-trail-toggle">
              <input
                type="checkbox"
                checked={riverMurmurationShowTrail}
                onChange={event => setRiverMurmurationShowTrail(event.currentTarget.checked)}
                aria-label="Show the ship's River Murmur trail"
              />
              <span>Show trail</span>
            </label>
            <label className="fw-murmuration-trail-toggle">
              <input
                type="checkbox"
                checked={riverMurmurationSmokeEnabled}
                onChange={event => {
                  const enabled = event.currentTarget.checked;
                  setRiverMurmurationSmokeEnabled(enabled);
                  if (enabled) setRiverMurmurationShowTrail(true);
                }}
                aria-label="Use the smoke style for the ship's trail"
              />
              <span>Smoke</span>
            </label>
          </div>
          {riverMurmurationSmokeEnabled && (
            <>
              <div className="fw-smoke-shape-options" role="group" aria-label="Smoke trail shape">
                <span>Shape</span>
                <button
                  type="button"
                  className={riverMurmurationSmokeShape === "dots" ? "is-selected" : ""}
                  aria-pressed={riverMurmurationSmokeShape === "dots"}
                  onClick={() => setRiverMurmurationSmokeShape("dots")}
                >
                  Dots
                </button>
                <button
                  type="button"
                  className={riverMurmurationSmokeShape === "ribbon" ? "is-selected" : ""}
                  aria-pressed={riverMurmurationSmokeShape === "ribbon"}
                  onClick={() => setRiverMurmurationSmokeShape("ribbon")}
                >
                  Rectangle strip
                </button>
              </div>
              <button
                type="button"
                className="fw-smoke-jitter-toggle"
                aria-expanded={riverMurmurationJitterOpen}
                onClick={() => setRiverMurmurationJitterOpen(value => !value)}
              >
                <span>Jitter settings</span>
                <ChevronDown
                  size={14}
                  className={riverMurmurationJitterOpen ? "is-expanded" : ""}
                  aria-hidden="true"
                />
              </button>
              {riverMurmurationJitterOpen && (
                <div className="fw-smoke-jitter-controls">
                  {([
                    {
                      label: "Size variation",
                      value: riverMurmurationSmokeSizeJitter,
                      onChange: setRiverMurmurationSmokeSizeJitter,
                    },
                    {
                      label: "Position jitter",
                      value: riverMurmurationSmokePositionJitter,
                      onChange: setRiverMurmurationSmokePositionJitter,
                    },
                    {
                      label: "Spacing jitter",
                      value: riverMurmurationSmokeSpacingJitter,
                      onChange: setRiverMurmurationSmokeSpacingJitter,
                    },
                    {
                      label: "Color variation",
                      value: riverMurmurationSmokeColorJitter,
                      onChange: setRiverMurmurationSmokeColorJitter,
                    },
                  ]).map(({ label, value, onChange }) => (
                    <label className="fw-world-density-row" key={label}>
                      <span>{label}</span>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={value}
                        onChange={event => onChange(Number(event.currentTarget.value))}
                        aria-label={label}
                        aria-valuetext={`${value}%`}
                      />
                      <output>{value}%</output>
                    </label>
                  ))}
                  {riverMurmurationSmokeShape === "ribbon" && (
                    <p className="fw-murmur-help">
                      Spacing jitter changes the strip’s segment rhythm; the connected strip stays continuous.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
          <label className="fw-world-density-row">
            <span>Trail opacity</span>
            <input
              type="range"
              min={MURMURATION_MIN_SMOKE_OPACITY}
              max={MURMURATION_MAX_SMOKE_OPACITY}
              step="1"
              value={riverMurmurationTrailOpacity}
              onChange={event => setRiverMurmurationTrailOpacity(Number(event.currentTarget.value))}
              aria-label="Trail and smoke opacity"
              aria-valuetext={`${riverMurmurationTrailOpacity}%`}
            />
            <output>{riverMurmurationTrailOpacity}%</output>
          </label>
          {riverMurmurationSmokeEnabled && (
            <label className="fw-world-color-row">
              <span>Smoke color</span>
              <input
                type="color"
                value={riverMurmurationSmokeColor}
                onChange={event => setRiverMurmurationSmokeColor(event.currentTarget.value)}
                aria-label="Smoke trail color"
              />
              <output>{riverMurmurationSmokeColor.toUpperCase()}</output>
            </label>
          )}
          <p className="fw-murmur-help">
            {riverMurmurationSmokeEnabled
              ? `Smoke grows from small near the tail to the selected size over about two ship lengths. ${riverMurmurationSmokeShape === "ribbon" ? "The connected strip widens with speed and sharper turns." : "Dots keep their seeded size and opacity."} The underlying path still drives parent forces.`
              : "Soft 3D dabs are depth-tested against the ship and landmarks. Parent forces use the same path; timed pulses remain 10 seconds maximum."}
            {" "}The trail fades over a rolling 30 seconds of active flight and freezes while paused.
          </p>
          <div className="fw-murmur-meta">
            {giraffe.tier.toUpperCase()} · {getMurmurationTierSettings(giraffe.tier).instanceCount.toLocaleString()} total instances · parent + child shapes
          </div>
        </section>

        <section className="fw-world-setting-card" aria-labelledby="fw-cgd-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">03</span>
              <h3 id="fw-cgd-title">CgD landmark</h3>
            </div>
            <Box size={16} aria-hidden="true" />
          </div>
          <p>
            The CgD is a fixed altitude landmark, not a movable body. Rapier uses a quick enclosing sphere at a distance, then switches to the solid’s convex hull within 36 m; its size slider updates both.
          </p>
          <label className="fw-world-density-row">
            <span>Landmark size</span>
            <input
              type="range"
              min="10"
              max="80"
              step="1"
              value={cgdLandmarkScale}
              onChange={event => setCgdLandmarkScale(Number(event.currentTarget.value))}
              aria-label="CgD landmark size"
            />
            <output>{cgdLandmarkScale * 100}%</output>
          </label>
        </section>

        <section className="fw-world-setting-card" aria-labelledby="fw-sun-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">04</span>
              <h3 id="fw-sun-title">Sunlight & shadows</h3>
            </div>
          </div>
          <p>
            {astronomicalEnabled
              ? "The visible Sun and directional light share the astronomical position. Light fades at the horizon; low-angle shadows have limited range."
              : "The directional sun casts shadows from the ship and solids. Set its height and direction below."}
          </p>
          <label className="fw-world-color-row">
            <span>Sun color</span>
            <input
              type="color"
              value={sunColor}
              onChange={event => setSunColor(event.currentTarget.value)}
              aria-label="Sunlight color"
            />
            <output>{sunColor.toUpperCase()}</output>
          </label>
          <label className="fw-world-density-row">
            <span>Light strength</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.1"
              value={sunIntensity}
              onChange={event => setSunIntensity(Number(event.currentTarget.value))}
              aria-label="Sunlight strength"
            />
            <output>{sunIntensity.toFixed(1)}</output>
          </label>
          {!astronomicalEnabled && <>
          <label className="fw-world-density-row">
            <span>Sun height</span>
            <input
              type="range"
              min="10"
              max="90"
              step="1"
              value={sunElevation}
              onChange={event => setSunElevation(Number(event.currentTarget.value))}
              aria-label="Sun elevation"
            />
            <output>{sunElevation}°</output>
          </label>
          <label className="fw-world-density-row">
            <span>Sun direction</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={sunAzimuth}
              onChange={event => setSunAzimuth(Number(event.currentTarget.value))}
              aria-label="Sun azimuth"
            />
            <output>{sunAzimuth}°</output>
          </label>
          </>}
          <label className={`fw-shadow-toggle${objectShadows ? " is-on" : ""}`}>
            <input
              type="checkbox"
              checked={objectShadows}
              onChange={event => setObjectShadows(event.currentTarget.checked)}
              aria-label="Sun-cast shadows"
            />
            <span className="fw-shadow-switch" aria-hidden="true"><i /></span>
            <span className="fw-shadow-toggle-label">Sun-cast shadows</span>
            <output>{objectShadows ? "ON" : "OFF"}</output>
          </label>
        </section>

        <section className="fw-world-setting-card" aria-labelledby="fw-impact-title">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">05</span>
              <h3 id="fw-impact-title">Collision feedback</h3>
            </div>
          </div>
          <p>
            Impacts can wobble the ship, ripple the Ride view, and send a wave across struck solids. Tail flutter has its own strength: left/right steering flexes the vertical fins, and climb/dive flexes the horizontal fins. Visual effects never change Rapier collision shapes.
          </p>
          <label className="fw-impact-sound-toggle">
            <input
              type="checkbox"
              checked={collisionAudioEnabled}
              onChange={event => setCollisionAudioEnabled(event.currentTarget.checked)}
            />
            <span>Collision sound · ZzFX</span>
          </label>
          <div className="fw-floor-modes" role="group" aria-label="Collision wiggle">
            <button
              className={`fw-floor-mode${collisionWiggleEnabled ? " is-selected" : ""}`}
              type="button"
              aria-pressed={collisionWiggleEnabled}
              onClick={() => setCollisionWiggleEnabled(value => !value)}
            >
              Ship and tail wiggle {collisionWiggleEnabled ? "on" : "off"}
            </button>
          </div>
          <label className="fw-world-density-row">
            <span>Impact wiggle</span>
            <input
              type="range"
              min="0"
              max="300"
              step="1"
              value={collisionWiggleStrength}
              onChange={event => setCollisionWiggleStrength(Number(event.currentTarget.value))}
              aria-label="Collision wiggle strength"
              disabled={!collisionWiggleEnabled}
            />
            <output>{collisionWiggleStrength}%{collisionWiggleStrength === 300 ? " MAX" : ""}</output>
          </label>
          <label className="fw-world-density-row">
            <span>Tail wiggle</span>
            <input
              type="range"
              min="0"
              max="300"
              step="1"
              value={tailWiggleStrength}
              onChange={event => setTailWiggleStrength(Number(event.currentTarget.value))}
              aria-label="Tail wiggle strength"
              disabled={!collisionWiggleEnabled}
            />
            <output>{tailWiggleStrength}%</output>
          </label>
          <label className="fw-world-density-row">
            <span>Settle time</span>
            <input
              type="range"
              min="0.2"
              max="2.5"
              step="0.05"
              value={collisionWiggleRecovery}
              onChange={event => setCollisionWiggleRecovery(Number(event.currentTarget.value))}
              aria-label="Collision wiggle recovery time"
              disabled={!collisionWiggleEnabled}
            />
            <output>{collisionWiggleRecovery.toFixed(2)}s</output>
          </label>
          <div className="fw-impact-sources" aria-label="Wiggle collision sources">
            <label>
              <input
                type="checkbox"
                checked={collisionWiggleGround}
                onChange={event => setCollisionWiggleGround(event.currentTarget.checked)}
                disabled={!collisionWiggleEnabled}
              />
              <span>Ground / rolling terrain</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={collisionWiggleObjects}
                onChange={event => setCollisionWiggleObjects(event.currentTarget.checked)}
                disabled={!collisionWiggleEnabled}
              />
              <span>Solids / CgD landmark</span>
            </label>
          </div>
          <div className="fw-impact-sources" aria-label="Impact ripple options">
            <label>
              <input
                type="checkbox"
                checked={rideImpactRipple}
                onChange={event => setRideImpactRipple(event.currentTarget.checked)}
              />
              <span>Ride-view screen ripple</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={objectImpactRipples}
                onChange={event => setObjectImpactRipples(event.currentTarget.checked)}
              />
              <span>Ripple all struck objects</span>
            </label>
          </div>
        </section>

        <section className="fw-world-setting-card fw-world-flight-readout" aria-label="Flight readout">
          <div className="fw-world-card-heading">
            <div>
              <span className="fw-world-step">06</span>
              <h3>Flight readout</h3>
            </div>
            <span className="fw-world-kind">{paused ? "PAUSED" : "LIVE"}</span>
          </div>
          <div className="fw-readout-grid">
            <div>
              <span>{telemetry.altitudeReference === "MSL" ? "ALTITUDE MSL" : "SIM ALTITUDE"}</span>
              <strong>{telemetry.altitude.toFixed(1)} m</strong>
            </div>
            <div><span>AIRSPEED</span><strong>{telemetry.airspeed.toFixed(1)} m/s</strong></div>
            <div><span>WIND</span><strong>{telemetry.windSpeed.toFixed(1)} m/s</strong></div>
          </div>
        </section>
        {notice && <p className="fw-world-notice" role="status">{notice}</p>}
        <XraySettings
          enabled={xrayEnabled}
          onEnabledChange={setXrayEnabled}
          value={xrayAppearance}
          onChange={setXrayAppearance}
          focusDistance={xrayFocusDistance}
          focusRange={xrayFocusRange}
          blurStrength={xrayBlurStrength}
          onFocusDistanceChange={setXrayFocusDistance}
          onFocusRangeChange={setXrayFocusRange}
          onBlurStrengthChange={setXrayBlurStrength}
        />
      </div>
    </div>
  );

  return (
    <main className="flying-world-page" aria-label="Flying World">
      <div className="flying-world-canvas-host" ref={canvasHostRef} />
      <SourceDownloads />
      {!loading && !error && !drawerOpen && (
        <FlyingWorldCompass headingDegrees={telemetry.headingDegrees} />
      )}
      {loading && !error && (
        <div className="fw-scene-loading" role="status">
          <span className="fw-loading-mark"><Wind size={19} /></span>
          <span>Starting the wind field…</span>
        </div>
      )}
      {error && (
        <div className="fw-scene-error" role="alert">
          <strong>Flying World could not start</strong>
          <p>{error}</p>
          <p className="fw-scene-error-hint">This scene needs WebGL and WebAssembly support in the browser.</p>
          <div>
            <button type="button" onClick={() => setSceneKey(value => value + 1)}>Try again</button>
            <button type="button" onClick={() => setLocation("/dini-surface-editor")}>Return to Graham Bell</button>
          </div>
        </div>
      )}

      <div className="fw-right-drawer">
        {drawerOpen && (
          <div className="fw-settings-overlay" onClick={() => setDrawerOpen(false)}>
            <aside
              className="fw-world-drawer"
              role="dialog"
              aria-modal="true"
              aria-labelledby="fw-world-settings-title"
              onClick={event => event.stopPropagation()}
            >
              {environmentDrawer}
              <footer className="fw-settings-footer">
                <button type="button" onClick={() => setDrawerOpen(false)}>
                  <X size={15} /> Close settings
                </button>
              </footer>
            </aside>
          </div>
        )}
        {!drawerOpen && (
          <button
            type="button"
            className="fw-drawer-tab"
            aria-label="Open World settings"
            aria-expanded={false}
            title="Open world settings"
            onClick={() => setDrawerOpen(true)}
          >
            <Map size={16} />
            <span>SETTINGS</span>
          </button>
        )}
      </div>

      <input
        ref={skyFileRef}
        className="fw-hidden-file-input"
        type="file"
        accept="image/*"
        aria-label={skyMode === "panorama" ? "Import a 360-degree sky panorama" : "Import a cloud photo backdrop"}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          void importImage("sky", file);
          event.currentTarget.value = "";
        }}
      />
      <input
        ref={floorFileRef}
        className="fw-hidden-file-input"
        type="file"
        accept="image/*"
        aria-label="Import a ground tile image"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          void importImage("floor", file);
          event.currentTarget.value = "";
        }}
      />

      <FlyingWorldControls
        flightMode={flightMode}
        thrust={activeThrust}
        rocketMode={rocketMode}
        nuclearMode={nuclearMode}
        tailSmokeEnabled={riverMurmurationSmokeEnabled && riverMurmurationShowTrail}
        ultraNuclearLevel={ultraNuclearLevel}
        motionGlareEnabled={motionGlareEnabled}
        magnetEnabled={magnetEnabled}
        magnetStrength={magnetStrength}
        laserEnabled={laserEnabled}
        windStrength={windStrength}
        thermalStrength={thermalStrength}
        cameraMode={cameraMode}
        isPaused={paused}
        hudEnabled={hudEnabled}
        fogEnabled={fogAmount > 0}
        screenshotBusy={captureBusy}
        giraffeBadge={(
          <GiraffeBadge
            appId="flying-world"
            className="fw-giraffe-badge"
            statusNote={giraffeStatusNote}
            onTierChange={handleGiraffeTierChange}
          />
        )}
        telemetry={telemetry}
        giraffeTier={giraffe.tier}
        riverMurmurationEnabled={riverMurmurationEnabled}
        riverMurmurationPulseMode={riverMurmurationPulseMode}
        onThrustChange={handleThrustChange}
        onRocketModeChange={setRocketMode}
        onNuclearModeChange={handleNuclearModeChange}
        onTailSmokeEnabledChange={handleTailSmokeEnabledChange}
        onMotionGlareEnabledChange={setMotionGlareEnabled}
        onMagnetEnabledChange={setMagnetEnabled}
        onMagnetStrengthChange={setMagnetStrength}
        onLaserEnabledChange={setLaserEnabled}
        onFlightModeChange={handleFlightModeChange}
        onWindChange={handleWindChange}
        onThermalChange={handleThermalChange}
        onOpenRiverMurmurSettings={openRiverMurmurSettings}
        onRiverMurmurationPulse={triggerRiverMurmurationPulse}
        onCameraModeChange={setCameraMode}
        onPause={() => setPaused(value => !value)}
        onFogToggle={handleFogToggle}
        onHudToggle={() => setHudEnabled(value => !value)}
        onScreenThrottleChange={handleScreenThrottleChange}
        onScreenThrottleStep={handleScreenThrottleStep}
        verticalBoostActive={verticalBoostActive}
        onSaveScreenshot={handleCaptureView}
        onReset={() => {
          if (murmurationBurstTimer.current !== null) {
            window.clearTimeout(murmurationBurstTimer.current);
            murmurationBurstTimer.current = null;
          }
          setRiverMurmurationPulseMode(null);
          engineRef.current?.resetScene();
          setThrust(0);
          setRocketThrust(0);
          setRocketMode(false);
          setNuclearMode(false);
          setUltraNuclearLevel(0);
          setPaused(false);
        }}
        onKeyboardKeyPress={handleKeyboardPress}
        onNumpadKeyPress={handleNumpadKeyPress}
        onNumpadKeyRelease={handleNumpadKeyRelease}
        onStickChange={handleStickChange}
        onPausedLookChange={handlePausedLookChange}
        onVerticalManeuverChange={handleVerticalManeuverChange}
        onBack={() => setLocation("/dini-surface-editor")}
        defaultOpen={false}
      />
      {captureStatus && (
        <div className="fw-capture-status" role="status" aria-live="polite">
          {captureStatus}
        </div>
      )}

      <span className="sr-only" aria-live="polite">{loading ? "Scene loading" : paused ? "Scene paused" : "Scene running"}</span>
    </main>
  );
}
