import { memo, useEffect, useRef, useState, useCallback } from 'react';
import type { NormalizedTitle } from '../../types';

interface VoronoiFinderProps {
  titles: NormalizedTitle[];
  universeKey: string;
  filterLabel: string;
  loading: boolean;
  expanding?: boolean;
  pinnedActive: boolean;
  onHoverTitle: (title: NormalizedTitle | null) => void;
  onSelectTitle: (title: NormalizedTitle) => void;
}

type DensityKey = '10k' | '25k' | '50k';
type PerfMode = 'auto' | 'eco' | 'balanced' | 'ultra';
type ResolvedTier = 'eco' | 'balanced' | 'ultra';

interface DensityPreset {
  label: string;
  stepX: number;
  stepY: number;
  baseW: number;
  baseH: number;
}

interface TierConfig {
  label: string;
  defaultDensity: DensityKey;
  dprCap: number;
  heroClipMinW: number;
  cutoffMult: number;
  slicesPerFrame: number;
  maxBgPreload: number;
  maxConcurrentImg: number;
}

interface SystemProfile {
  cores: number;
  memoryGb: number | null;
  gpuLabel: string;
  gpuClass: 'software' | 'integrated' | 'dedicated';
  recommendedTier: ResolvedTier;
}

const TIER_CONFIGS: Record<ResolvedTier, TierConfig> = {
  eco: {
    label: 'Battery Saver',
    defaultDensity: '10k',
    dprCap: 1.0,
    heroClipMinW: 999, // Only center focal tile clips -> 1 clip/frame!
    cutoffMult: 0.98,
    slicesPerFrame: 5,
    maxBgPreload: 850,
    maxConcurrentImg: 5,
  },
  balanced: {
    label: 'Standard',
    defaultDensity: '25k',
    dprCap: 1.15,
    heroClipMinW: 54,
    cutoffMult: 1.1,
    slicesPerFrame: 8,
    maxBgPreload: 1500,
    maxConcurrentImg: 8,
  },
  ultra: {
    label: 'High Detail',
    defaultDensity: '25k',
    dprCap: 1.35,
    heroClipMinW: 40,
    cutoffMult: 1.18,
    slicesPerFrame: 12,
    maxBgPreload: 2200,
    maxConcurrentImg: 11,
  },
};

function cleanGpuRendererLabel(raw: string): string {
  if (!raw) return 'Hardware GPU';
  const angleMatch = raw.match(/ANGLE\s*\((?:[^,]+,\s*)?([^,(]+)/i);
  const extracted = angleMatch ? angleMatch[1].trim() : raw.trim();
  return extracted.replace(/Direct3D.*|OpenGL.*|vs_\d+.*|ps_\d+.*/gi, '').trim().slice(0, 34) || 'GPU';
}

function detectSystemProfile(): SystemProfile {
  if (typeof window === 'undefined') {
    return {
      cores: 4,
      memoryGb: null,
      gpuLabel: 'Default GPU',
      gpuClass: 'integrated',
      recommendedTier: 'balanced',
    };
  }

  const cores = navigator.hardwareConcurrency || 4;
  const memoryGb = typeof (navigator as any).deviceMemory === 'number'
    ? (navigator as any).deviceMemory as number
    : null;

  let rawRenderer = '';
  try {
    const testCanvas = document.createElement('canvas');
    testCanvas.width = 1;
    testCanvas.height = 1;
    const gl = testCanvas.getContext('webgl') || testCanvas.getContext('experimental-webgl');
    if (gl && 'getParameter' in gl) {
      const webgl = gl as WebGLRenderingContext;
      const dbg = webgl.getExtension('WEBGL_debug_renderer_info');
      rawRenderer = dbg
        ? String(webgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
        : String(webgl.getParameter(webgl.RENDERER) || '');
      webgl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch {
    rawRenderer = '';
  }

  let gpuClass: SystemProfile['gpuClass'] = 'integrated';
  if (/swiftshader|llvmpipe|software|basic render/i.test(rawRenderer)) {
    gpuClass = 'software';
  } else if (/nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|amd radeon.*xt|apple m\d/i.test(rawRenderer)) {
    gpuClass = 'dedicated';
  }

  let recommendedTier: ResolvedTier = 'balanced';
  if (gpuClass === 'software' || cores <= 4 || (memoryGb !== null && memoryGb <= 4)) {
    recommendedTier = 'eco';
  } else if (gpuClass === 'dedicated' && cores >= 8 && (memoryGb === null || memoryGb >= 8)) {
    recommendedTier = 'ultra';
  }

  return {
    cores,
    memoryGb,
    gpuLabel: cleanGpuRendererLabel(rawRenderer),
    gpuClass,
    recommendedTier,
  };
}

const DENSITY_PRESETS: Record<DensityKey, DensityPreset> = {
  '10k': { label: '10k', stepX: 13, stepY: 18, baseW: 10, baseH: 14.4 },
  '25k': { label: '25k', stepX: 10, stepY: 14, baseW: 7.6, baseH: 10.9 },
  '50k': { label: '50k', stepX: 7.5, stepY: 10.5, baseW: 5.8, baseH: 8.3 },
};

// Offscreen sprite atlas (1600x2400) fits cleanly in GPU texture cache while holding 10,000 slots
const SLOT_W = 16;
const SLOT_H = 24;
const ATLAS_COLS = 100;
const ATLAS_ROWS = 100;
const MAX_ATLAS_SLOTS = ATLAS_COLS * ATLAS_ROWS;

const PAN_MAX_X = 320;
const PAN_MAX_Y = 240;

// Precomputed palette avoids 30,000+ template-string allocations when painting background rows
const BG_PALETTE = Array.from({ length: 18 }, (_, i) => `hsl(${i * 20}, 24%, 19%)`);

interface GridMeta {
  cols: number;
  rows: number;
  viewW: number;
  viewH: number;
  worldW: number;
  worldH: number;
  stepX: number;
  stepY: number;
  baseW: number;
  baseH: number;
  cellIndices: Int32Array;
  cellPaletteIdx: Uint8Array;
}

function toThumbUrl(url: string): string {
  if (!url) return '';
  return url.replace('/t/p/w500/', '/t/p/w92/').replace('/t/p/w342/', '/t/p/w92/');
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function VoronoiFinderInner({
  titles,
  universeKey,
  filterLabel,
  loading,
  expanding = false,
  pinnedActive,
  onHoverTitle,
  onSelectTitle,
}: VoronoiFinderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const titlesRef = useRef<NormalizedTitle[]>(titles);

  const gridRef = useRef<GridMeta | null>(null);
  const activeTitleIdxRef = useRef<number>(-1);
  const lastHoverEmitAtRef = useRef(0);
  const pendingHoverTimerRef = useRef<number | null>(null);

  // Smoothly interpolated lens position + pan offset
  const targetLensRef = useRef({ x: 0, y: 0 });
  const currentLensRef = useRef({ x: 0, y: 0 });
  const panRef = useRef({ x: 0, y: 0 });
  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  // Hardware-aware Adaptive Performance state (CPU / GPU / Live FPS)
  const [sysProfile] = useState<SystemProfile>(() => detectSystemProfile());
  const [perfMode, setPerfMode] = useState<PerfMode>('auto');
  const [autoTier, setAutoTier] = useState<ResolvedTier>(() => sysProfile.recommendedTier);
  const resolvedTier: ResolvedTier = perfMode === 'auto' ? autoTier : perfMode;
  const tierConfig = TIER_CONFIGS[resolvedTier];
  const tierConfigRef = useRef<TierConfig>(tierConfig);
  const perfModeRef = useRef<PerfMode>(perfMode);
  const autoTierRef = useRef<ResolvedTier>(autoTier);

  useEffect(() => {
    titlesRef.current = titles;
    tierConfigRef.current = tierConfig;
    perfModeRef.current = perfMode;
    autoTierRef.current = autoTier;
  }, [titles, tierConfig, perfMode, autoTier]);

  const [telemetry, setTelemetry] = useState<{ fps: number; frameMs: number; idle: boolean }>({
    fps: 60,
    frameMs: 0,
    idle: true,
  });
  const [autoTuneNote, setAutoTuneNote] = useState<string>('');

  // Tuning controls (initial density adapts automatically to detected CPU/GPU tier)
  const [depth, setDepth] = useState(1.05);
  const [lensRadius, setLensRadius] = useState(290);
  const [density, setDensity] = useState<DensityKey>(() => TIER_CONFIGS[sysProfile.recommendedTier].defaultDensity);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);

  // Atlas + Background world buffer refs
  const atlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotByIdRef = useRef<Map<string, number>>(new Map());
  const loadedSlotsRef = useRef<Set<number>>(new Set());
  const queuedIdsRef = useRef<Set<string>>(new Set());
  const bgQueuedCountRef = useRef(0);
  const prioritySetRef = useRef<Set<string>>(new Set());
  const pendingQueueRef = useRef<NormalizedTitle[]>([]);
  const priorityQueueRef = useRef<NormalizedTitle[]>([]);
  const inFlightCountRef = useRef(0);
  const pumpLoaderRef = useRef<() => void>(() => {});

  // Incremental time-sliced background painting + on-demand render wakeups
  const bgDirtyRef = useRef(true);
  const bgPaintRowRef = useRef(0);
  const newAtlasPaintCountRef = useRef(0);
  const lastBgPassAtRef = useRef(0);
  const universeVersionRef = useRef(0);

  const needsDrawRef = useRef(true);
  const rafIdRef = useRef<number>(0);
  const scheduleRenderRef = useRef<() => void>(() => {});

  // Separate crisp HD (w500) image cache only for hero center posters
  const hdCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [loadedPosterState, setLoadedPosterState] = useState<{ key: string; count: number }>({
    key: universeKey,
    count: 0,
  });
  const loadedPosterCount = loadedPosterState.key === universeKey ? loadedPosterState.count : 0;
  const [cellCount, setCellCount] = useState(0);
  const universeKeyRef = useRef(universeKey);
  useEffect(() => {
    universeKeyRef.current = universeKey;
  }, [universeKey]);

  // Initialize offscreen sprite atlas once
  useEffect(() => {
    if (!atlasCanvasRef.current) {
      const atlas = document.createElement('canvas');
      atlas.width = ATLAS_COLS * SLOT_W;
      atlas.height = ATLAS_ROWS * SLOT_H;
      atlasCanvasRef.current = atlas;
    }
  }, []);

  // Reset atlas slots & queues cleanly when switching cinema industry or era
  useEffect(() => {
    universeVersionRef.current += 1;
    slotByIdRef.current.clear();
    loadedSlotsRef.current.clear();
    queuedIdsRef.current.clear();
    bgQueuedCountRef.current = 0;
    prioritySetRef.current.clear();
    pendingQueueRef.current = [];
    priorityQueueRef.current = [];
    hdCacheRef.current.clear();
    activeTitleIdxRef.current = -1;
    panRef.current = { x: 0, y: 0 };
    bgDirtyRef.current = true;
    bgPaintRowRef.current = 0;
    newAtlasPaintCountRef.current = 999;
    needsDrawRef.current = true;

    const atlas = atlasCanvasRef.current;
    const atlasCtx = atlas?.getContext('2d');
    if (atlas && atlasCtx) {
      atlasCtx.clearRect(0, 0, atlas.width, atlas.height);
    }
    scheduleRenderRef.current();
  }, [universeKey]);

  // Throttled background poster atlas downloader driven by active hardware/FPS tier
  useEffect(() => {
    const pump = () => {
      const atlas = atlasCanvasRef.current;
      const atlasCtx = atlas?.getContext('2d');
      if (!atlasCtx) return;

      const maxConcurrent = tierConfigRef.current.maxConcurrentImg;
      while (inFlightCountRef.current < maxConcurrent) {
        const nextTitle = priorityQueueRef.current.shift() || pendingQueueRef.current.shift();
        if (!nextTitle) break;

        const key = String(nextTitle.externalId);
        const slot = slotByIdRef.current.get(key);
        if (slot === undefined || loadedSlotsRef.current.has(slot)) continue;

        const thumbUrl = toThumbUrl(nextTitle.posterPath);
        if (!thumbUrl) continue;

        const ver = universeVersionRef.current;
        inFlightCountRef.current++;
        const img = new Image();
        img.decoding = 'async';

        const finish = (ok: boolean) => {
          inFlightCountRef.current = Math.max(0, inFlightCountRef.current - 1);
          if (ver === universeVersionRef.current && ok && img.naturalWidth > 0) {
            const col = slot % ATLAS_COLS;
            const row = Math.floor(slot / ATLAS_COLS);
            const dx = col * SLOT_W;
            const dy = row * SLOT_H;

            // Pre-round corners ONCE in the atlas so lens tiles don't need expensive per-frame ctx.clip()
            atlasCtx.save();
            drawRoundedRect(atlasCtx, dx, dy, SLOT_W, SLOT_H, 2.4);
            atlasCtx.clip();
            atlasCtx.drawImage(img, dx, dy, SLOT_W, SLOT_H);
            atlasCtx.restore();

            loadedSlotsRef.current.add(slot);
            newAtlasPaintCountRef.current++;
            bgDirtyRef.current = true;
            needsDrawRef.current = true;
            scheduleRenderRef.current();

            if (loadedSlotsRef.current.size % 60 === 0 || pendingQueueRef.current.length === 0) {
              setLoadedPosterState({ key: universeKeyRef.current, count: loadedSlotsRef.current.size });
            }
          }
          pump();
        };

        img.onload = () => finish(true);
        img.onerror = () => finish(false);
        img.src = thumbUrl;
      }
    };

    pumpLoaderRef.current = pump;
  }, []);

  // Register newly arrived titles into atlas slots and preload up to tier's maxBgPreload
  useEffect(() => {
    let added = 0;
    const preloadCap = tierConfigRef.current.maxBgPreload;
    for (const t of titles) {
      const key = String(t.externalId);
      if (!slotByIdRef.current.has(key)) {
        const nextSlot = slotByIdRef.current.size;
        if (nextSlot < MAX_ATLAS_SLOTS) {
          slotByIdRef.current.set(key, nextSlot);
        }
      }
      if (
        bgQueuedCountRef.current < preloadCap &&
        !queuedIdsRef.current.has(key) &&
        t.posterPath
      ) {
        queuedIdsRef.current.add(key);
        pendingQueueRef.current.push(t);
        bgQueuedCountRef.current++;
        added++;
      }
    }
    if (added > 0) {
      pumpLoaderRef.current();
    }
  }, [titles, universeKey, resolvedTier]);

  const requestPriorityPoster = (title: NormalizedTitle) => {
    const key = String(title.externalId);
    const slot = slotByIdRef.current.get(key);
    if (
      slot !== undefined &&
      !loadedSlotsRef.current.has(slot) &&
      !prioritySetRef.current.has(key) &&
      priorityQueueRef.current.length < 80 &&
      title.posterPath
    ) {
      prioritySetRef.current.add(key);
      priorityQueueRef.current.unshift(title);
      pumpLoaderRef.current();
    }
  };

  const getHdPosterImage = (url: string): HTMLImageElement | null => {
    if (!url) return null;
    const cache = hdCacheRef.current;
    const cached = cache.get(url);
    if (cached) {
      cache.delete(url);
      cache.set(url, cached);
      return cached;
    }

    if (cache.size > 240) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      needsDrawRef.current = true;
      scheduleRenderRef.current();
    };
    img.src = url;
    cache.set(url, img);
    return img;
  };

  // Build world-wide dense grid (10k / 25k / 50k cells) with zero-stripe spatial hashing
  const buildGrid = useCallback(() => {
    const container = containerRef.current;
    if (!container || titles.length === 0) {
      gridRef.current = null;
      setCellCount(0);
      return;
    }

    const rect = container.getBoundingClientRect();
    const viewW = Math.max(Math.round(rect.width), 600);
    const viewH = Math.max(Math.round(rect.height), 400);
    const preset = DENSITY_PRESETS[density];

    const worldW = viewW + PAN_MAX_X * 2;
    const worldH = viewH + PAN_MAX_Y * 2;

    const cols = Math.ceil(worldW / preset.stepX) + 1;
    const rows = Math.ceil(worldH / preset.stepY) + 1;
    const total = cols * rows;

    const cellIndices = new Int32Array(total);
    const cellPaletteIdx = new Uint8Array(total);
    const len = titles.length;

    for (let r = 0; r < rows; r++) {
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        const h = (Math.imul((c + 11) * 73856093 ^ (r + 17) * 19349663, 0x27d4eb2d) >>> 0);
        const tIdx = h % len;
        cellIndices[rowOffset + c] = tIdx;
        cellPaletteIdx[rowOffset + c] = h % BG_PALETTE.length;
      }
    }

    gridRef.current = {
      cols,
      rows,
      viewW,
      viewH,
      worldW,
      worldH,
      stepX: preset.stepX,
      stepY: preset.stepY,
      baseW: preset.baseW,
      baseH: preset.baseH,
      cellIndices,
      cellPaletteIdx,
    };

    setCellCount(total);
    bgDirtyRef.current = true;
    bgPaintRowRef.current = 0;
    newAtlasPaintCountRef.current = 999;
    needsDrawRef.current = true;

    if (targetLensRef.current.x === 0 && targetLensRef.current.y === 0) {
      targetLensRef.current = { x: viewW * 0.5, y: viewH * 0.52 };
      currentLensRef.current = { x: viewW * 0.5, y: viewH * 0.52 };
    }
    scheduleRenderRef.current();
  }, [titles, density]);

  useEffect(() => {
    buildGrid();
    const onResize = () => buildGrid();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [buildGrid]);

  // Time-sliced background world painter: paints 12 rows per frame (~1.5ms) -> zero main-thread stutter!
  const paintBackgroundSlice = useCallback((grid: GridMeta): boolean => {
    const atlas = atlasCanvasRef.current;
    if (!atlas) return false;

    let bg = bgCanvasRef.current;
    if (!bg) {
      bg = document.createElement('canvas');
      bgCanvasRef.current = bg;
    }
    if (bg.width !== grid.worldW || bg.height !== grid.worldH) {
      bg.width = grid.worldW;
      bg.height = grid.worldH;
      bgPaintRowRef.current = 0;
    }

    const bgCtx = bg.getContext('2d', { alpha: false });
    if (!bgCtx) return false;

    const startRow = bgPaintRowRef.current;
    if (startRow === 0) {
      bgCtx.globalAlpha = 1;
      bgCtx.fillStyle = '#030305';
      bgCtx.fillRect(0, 0, grid.worldW, grid.worldH);
    }

    const endRow = Math.min(grid.rows, startRow + tierConfigRef.current.slicesPerFrame);
    const curTitles = titlesRef.current;
    const slotMap = slotByIdRef.current;
    const loadedSet = loadedSlotsRef.current;
    const { cols, stepX, stepY, baseW, baseH, cellIndices, cellPaletteIdx } = grid;
    const halfW = baseW * 0.5;
    const halfH = baseH * 0.5;

    for (let r = startRow; r < endRow; r++) {
      const wy = r * stepY - halfH;
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        const wx = c * stepX - halfW;
        const idx = rowOffset + c;
        const title = curTitles[cellIndices[idx]];
        const slot = title ? slotMap.get(String(title.externalId)) : undefined;

        if (slot !== undefined && loadedSet.has(slot)) {
          const sx = (slot % ATLAS_COLS) * SLOT_W;
          const sy = Math.floor(slot / ATLAS_COLS) * SLOT_H;
          bgCtx.globalAlpha = 0.34;
          bgCtx.drawImage(atlas, sx, sy, SLOT_W, SLOT_H, wx, wy, baseW, baseH);
        } else {
          bgCtx.globalAlpha = 0.24;
          bgCtx.fillStyle = BG_PALETTE[cellPaletteIdx[idx]];
          bgCtx.fillRect(wx, wy, baseW, baseH);
        }
      }
    }
    bgCtx.globalAlpha = 1;
    bgPaintRowRef.current = endRow;
    return endRow < grid.rows; // true while more slices remain
  }, []);

  // Cleanup pending hover timer on unmount
  useEffect(() => {
    return () => {
      if (pendingHoverTimerRef.current !== null) {
        window.clearTimeout(pendingHoverTimerRef.current);
      }
    };
  }, []);

  // On-demand Fisheye Render Loop (0% idle CPU/GPU when settled!)
  useEffect(() => {
    const emitHoverThrottled = (title: NormalizedTitle) => {
      const now = performance.now();
      const elapsed = now - lastHoverEmitAtRef.current;
      if (elapsed >= 65) {
        lastHoverEmitAtRef.current = now;
        onHoverTitle(title);
      } else {
        if (pendingHoverTimerRef.current !== null) {
          window.clearTimeout(pendingHoverTimerRef.current);
        }
        pendingHoverTimerRef.current = window.setTimeout(() => {
          lastHoverEmitAtRef.current = performance.now();
          onHoverTitle(title);
          pendingHoverTimerRef.current = null;
        }, 65 - elapsed);
      }
    };

    let prevActiveAt = 0;
    let fpsSum = 0;
    let frameMsSum = 0;
    let sampleCount = 0;
    let lastTelemetryAt = performance.now();
    let lowFpsStreak = 0;
    let idleTimer: number | null = null;

    const render = (now: number) => {
      rafIdRef.current = 0;
      const frameStart = performance.now();
      const canvas = canvasRef.current;
      const grid = gridRef.current;

      if (!canvas || !grid) return;

      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }

      const activeTierCfg = tierConfigRef.current;

      const dxLens = targetLensRef.current.x - currentLensRef.current.x;
      const dyLens = targetLensRef.current.y - currentLensRef.current.y;
      const lensMoving = Math.abs(dxLens) > 0.25 || Math.abs(dyLens) > 0.25;

      if (lensMoving) {
        currentLensRef.current.x += dxLens * 0.24;
        currentLensRef.current.y += dyLens * 0.24;
        needsDrawRef.current = true;
      } else {
        currentLensRef.current.x = targetLensRef.current.x;
        currentLensRef.current.y = targetLensRef.current.y;
      }

      // Pause background slice work while user is actively moving/dragging so 100% of frame budget goes to smooth motion
      const queueDone =
        pendingQueueRef.current.length === 0 &&
        priorityQueueRef.current.length === 0 &&
        inFlightCountRef.current === 0;
      if (
        !lensMoving &&
        !dragRef.current.active &&
        bgPaintRowRef.current >= grid.rows &&
        bgDirtyRef.current &&
        (now - lastBgPassAtRef.current > 1500 || newAtlasPaintCountRef.current >= 320 || queueDone)
      ) {
        bgPaintRowRef.current = 0;
        bgDirtyRef.current = false;
        newAtlasPaintCountRef.current = 0;
        lastBgPassAtRef.current = now;
      }

      let moreBgSlices = false;
      if (bgPaintRowRef.current < grid.rows) {
        if (!lensMoving && !dragRef.current.active) {
          moreBgSlices = paintBackgroundSlice(grid);
          needsDrawRef.current = true;
        } else {
          moreBgSlices = true; // Resume cleanly once cursor settles
        }
      }

      const isActiveFrame = lensMoving || dragRef.current.active || needsDrawRef.current;

      if (needsDrawRef.current) {
        needsDrawRef.current = false;

        // Tier-aware DPR cap balances sharpness vs GPU fillrate
        const dpr = Math.min(window.devicePixelRatio || 1, activeTierCfg.dprCap);
        const { viewW, viewH, cols, rows, stepX, stepY, baseW, baseH, cellIndices, cellPaletteIdx } = grid;
        const targetW = Math.floor(viewW * dpr);
        const targetH = Math.floor(viewH * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          const lx = currentLensRef.current.x;
          const ly = currentLensRef.current.y;
          const panX = panRef.current.x;
          const panY = panRef.current.y;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#030305';
          ctx.fillRect(0, 0, viewW, viewH);

          // 1. Single fast GPU blit renders all 10k-50k miniature background posters
          const bg = bgCanvasRef.current;
          if (bg) {
            ctx.drawImage(bg, PAN_MAX_X - panX, PAN_MAX_Y - panY, viewW, viewH, 0, 0, viewW, viewH);
          }

          // 2. Soft dark dome mask behind the fisheye bulge
          const cutoff = lensRadius * activeTierCfg.cutoffMult;
          const maskGrad = ctx.createRadialGradient(lx, ly, lensRadius * 0.14, lx, ly, cutoff);
          maskGrad.addColorStop(0, 'rgba(3, 3, 5, 0.96)');
          maskGrad.addColorStop(0.7, 'rgba(3, 3, 5, 0.88)');
          maskGrad.addColorStop(1, 'rgba(3, 3, 5, 0)');
          ctx.fillStyle = maskGrad;
          ctx.beginPath();
          ctx.arc(lx, ly, cutoff, 0, Math.PI * 2);
          ctx.fill();

          // 3. Inspect ONLY cells inside the lens bounding box -> O(lens area)
          const curTitles = titlesRef.current;
          const atlas = atlasCanvasRef.current;
          const slotMap = slotByIdRef.current;
          const loadedSet = loadedSlotsRef.current;

          const cMin = Math.max(0, Math.floor((lx - cutoff + PAN_MAX_X - panX) / stepX));
          const cMax = Math.min(cols - 1, Math.ceil((lx + cutoff + PAN_MAX_X - panX) / stepX));
          const rMin = Math.max(0, Math.floor((ly - cutoff + PAN_MAX_Y - panY) / stepY));
          const rMax = Math.min(rows - 1, Math.ceil((ly + cutoff + PAN_MAX_Y - panY) / stepY));

          const sigma = lensRadius * 0.41;
          const twoSigmaSq = 2 * sigma * sigma;
          const targetHeroW = 128 * depth;
          const maxScale = targetHeroW / baseW;
          const cutoffSq = cutoff * cutoff;

          const magnified: {
            cellPos: number;
            tIdx: number;
            palIdx: number;
            x: number;
            y: number;
            w: number;
            h: number;
            scale: number;
            alpha: number;
          }[] = [];

          let closestTIdx = -1;
          let closestCellPos = -1;
          let closestDistSq = Infinity;

          for (let r = rMin; r <= rMax; r++) {
            const cy = r * stepY - PAN_MAX_Y + panY;
            const dy = cy - ly;
            const dySq = dy * dy;
            const rowOffset = r * cols;

            for (let c = cMin; c <= cMax; c++) {
              const cx = c * stepX - PAN_MAX_X + panX;
              const dx = cx - lx;
              const distSq = dx * dx + dySq;
              if (distSq > cutoffSq) continue;

              const cellPos = rowOffset + c;
              const tIdx = cellIndices[cellPos];

              if (distSq < closestDistSq) {
                closestDistSq = distSq;
                closestTIdx = tIdx;
                closestCellPos = cellPos;
              }

              const dist = Math.sqrt(distSq);
              const influence = Math.exp(-distSq / twoSigmaSq);
              const push =
                dist > 0.5
                  ? influence * lensRadius * 0.54 * depth * (1 - Math.exp(-dist / 36))
                  : 0;
              const ux = dist > 0.5 ? dx / dist : 0;
              const uy = dist > 0.5 ? dy / dist : 0;

              const drawX = cx + ux * push;
              const drawY = cy + uy * push;

              const scale = 0.9 + influence * (maxScale - 0.9);
              const w = baseW * scale;
              const h = baseH * scale;

              if (
                drawX + w * 0.55 < 0 ||
                drawX - w * 0.55 > viewW ||
                drawY + h * 0.55 < 0 ||
                drawY - h * 0.55 > viewH
              ) {
                continue;
              }

              const alpha = Math.min(1, 0.32 + Math.pow(influence, 0.72) * 0.78);
              magnified.push({
                cellPos,
                tIdx,
                palIdx: cellPaletteIdx[cellPos],
                x: drawX,
                y: drawY,
                w,
                h,
                scale,
                alpha,
              });
            }
          }

          if (closestTIdx !== activeTitleIdxRef.current && closestTIdx >= 0 && curTitles[closestTIdx]) {
            activeTitleIdxRef.current = closestTIdx;
            emitHoverThrottled(curTitles[closestTIdx]);
          }

          magnified.sort((a, b) => a.scale - b.scale);

          const heroScaleThreshold = maxScale * 0.44;
          const heroClipMinW = activeTierCfg.heroClipMinW;

          for (let i = 0; i < magnified.length; i++) {
            const item = magnified[i];
            const title = curTitles[item.tIdx];
            if (!title) continue;

            const isCenter = item.cellPos === closestCellPos;
            const rx = item.x - item.w * 0.5;
            const ry = item.y - item.h * 0.5;

            const slot = slotMap.get(String(title.externalId));
            const hasAtlas = slot !== undefined && loadedSet.has(slot) && atlas;

            if (!hasAtlas) {
              requestPriorityPoster(title);
            }

            // Tier-controlled hero path clipping (center poster always crisp HD)
            if (isCenter || item.w >= heroClipMinW) {
              let hdImg: HTMLImageElement | null = null;
              if (item.scale >= heroScaleThreshold && title.posterPath) {
                hdImg = getHdPosterImage(title.posterPath);
              }
              const corner = Math.max(3, item.w * 0.075);

              ctx.save();
              drawRoundedRect(ctx, rx, ry, item.w, item.h, corner);
              ctx.clip();

              if (hdImg && hdImg.complete && hdImg.naturalWidth > 0) {
                ctx.globalAlpha = item.alpha;
                ctx.drawImage(hdImg, rx, ry, item.w, item.h);
              } else if (hasAtlas && atlas) {
                const sx = (slot! % ATLAS_COLS) * SLOT_W;
                const sy = Math.floor(slot! / ATLAS_COLS) * SLOT_H;
                ctx.globalAlpha = item.alpha;
                ctx.drawImage(atlas, sx, sy, SLOT_W, SLOT_H, rx, ry, item.w, item.h);
              } else {
                ctx.globalAlpha = item.alpha * 0.85;
                ctx.fillStyle = BG_PALETTE[item.palIdx];
                ctx.fillRect(rx, ry, item.w, item.h);
              }

              ctx.restore();

              drawRoundedRect(ctx, rx, ry, item.w, item.h, corner);
              ctx.lineWidth = isCenter ? 2.2 : 0.85;
              ctx.strokeStyle = isCenter
                ? 'rgba(248, 241, 231, 0.94)'
                : 'rgba(255, 255, 255, 0.16)';
              ctx.stroke();
            } else {
              // Fast path: pre-rounded sprite from atlas (zero save/clip/restore)
              if (hasAtlas && atlas) {
                const sx = (slot! % ATLAS_COLS) * SLOT_W;
                const sy = Math.floor(slot! / ATLAS_COLS) * SLOT_H;
                ctx.globalAlpha = item.alpha;
                ctx.drawImage(atlas, sx, sy, SLOT_W, SLOT_H, rx, ry, item.w, item.h);
              } else {
                ctx.globalAlpha = item.alpha * 0.72;
                ctx.fillStyle = BG_PALETTE[item.palIdx];
                ctx.fillRect(rx, ry, item.w, item.h);
              }
              ctx.globalAlpha = 1;
            }
          }
        }
      }

      // Track live active FPS + JS frame cost and auto-adapt quality if FPS dips in Auto mode
      const renderMs = performance.now() - frameStart;
      if (isActiveFrame) {
        if (prevActiveAt > 0) {
          const dt = now - prevActiveAt;
          if (dt > 4 && dt < 220) {
            fpsSum += Math.min(144, 1000 / dt);
            frameMsSum += renderMs;
            sampleCount += 1;
          }
        }
        prevActiveAt = now;

        if (now - lastTelemetryAt >= 380 && sampleCount > 0) {
          const avgFps = Math.max(1, Math.round(fpsSum / sampleCount));
          const avgMs = Math.round((frameMsSum / sampleCount) * 10) / 10;
          setTelemetry({ fps: avgFps, frameMs: avgMs, idle: false });

          if (perfModeRef.current === 'auto') {
            if (avgFps < 36 || avgMs > 18) {
              lowFpsStreak += 1;
              if (lowFpsStreak >= 2) {
                lowFpsStreak = 0;
                const cur = autoTierRef.current;
                if (cur === 'ultra') {
                  setAutoTier('balanced');
                  setDensity(TIER_CONFIGS.balanced.defaultDensity);
                  setAutoTuneNote('Lowered detail automatically so scrolling stays smooth.');
                } else if (cur === 'balanced') {
                  setAutoTier('eco');
                  setDensity(TIER_CONFIGS.eco.defaultDensity);
                  setAutoTuneNote('Switched to Battery Saver automatically to prevent lag.');
                }
              }
            } else {
              lowFpsStreak = 0;
            }
          }

          fpsSum = 0;
          frameMsSum = 0;
          sampleCount = 0;
          lastTelemetryAt = now;
        }
      } else {
        prevActiveAt = 0;
      }

      // Only keep RAF running while lens is moving, background slices remain, or new paint requested
      if (lensMoving || moreBgSlices || needsDrawRef.current || dragRef.current.active) {
        rafIdRef.current = requestAnimationFrame(render);
      } else {
        idleTimer = window.setTimeout(() => {
          setTelemetry((prev) => (prev.idle ? prev : { ...prev, idle: true }));
        }, 400);
      }
    };

    const scheduleRender = () => {
      if (rafIdRef.current === 0) {
        rafIdRef.current = requestAnimationFrame(render);
      }
    };
    scheduleRenderRef.current = scheduleRender;
    needsDrawRef.current = true;
    scheduleRender();

    return () => {
      if (rafIdRef.current !== 0) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
      }
    };
  }, [depth, lensRadius, resolvedTier, onHoverTitle, paintBackgroundSlice]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    targetLensRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        dragRef.current.moved = true;
      }
      panRef.current = {
        x: Math.max(-PAN_MAX_X, Math.min(PAN_MAX_X, dragRef.current.panX + dx)),
        y: Math.max(-PAN_MAX_Y, Math.min(PAN_MAX_Y, dragRef.current.panY + dy)),
      };
    }
    needsDrawRef.current = true;
    scheduleRenderRef.current();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      moved: false,
    };
  };

  const handlePointerUp = () => {
    if (canvasRef.current) canvasRef.current.style.cursor = 'pointer';
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick && activeTitleIdxRef.current >= 0) {
      const title = titlesRef.current[activeTitleIdxRef.current];
      if (title) {
        onSelectTitle(title);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    setLensRadius((prev) => Math.max(170, Math.min(460, prev + (e.deltaY < 0 ? 22 : -22))));
    needsDrawRef.current = true;
    scheduleRenderRef.current();
  };

  return (
    <div className="voronoi-viewport" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="voronoi-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        style={{ cursor: 'pointer' }}
      />

      {loading && (
        <div className="voronoi-loading-overlay">
          <div className="voronoi-spinner" />
          <span>Loading film universe…</span>
        </div>
      )}

      {/* Subtle Bottom-Right Lens Settings Toggle */}
      <div className="voronoi-lens-controls">
        {settingsOpen && (
          <div className="voronoi-settings-popover">
            <div className="voronoi-setting-row">
              <span>Zoom Strength</span>
              <input
                type="range"
                min="0.5"
                max="1.5"
                step="0.05"
                value={depth}
                onChange={(e) => setDepth(parseFloat(e.target.value))}
              />
            </div>
            <div className="voronoi-setting-row">
              <span>Zoom Area</span>
              <input
                type="range"
                min="170"
                max="460"
                step="10"
                value={lensRadius}
                onChange={(e) => setLensRadius(parseInt(e.target.value, 10))}
              />
            </div>
            <div className="voronoi-setting-row">
              <span>Wall Size</span>
              <div className="voronoi-density-pills">
                {(['10k', '25k', '50k'] as DensityKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={`voronoi-density-btn ${density === key ? 'active' : ''}`}
                    onClick={() => setDensity(key)}
                  >
                    {DENSITY_PRESETS[key].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="voronoi-setting-sep" />

            <div className="voronoi-setting-col">
              <span className="voronoi-setting-label">Smoothness</span>
              <div className="voronoi-density-pills wrap">
                {(['auto', 'eco', 'balanced', 'ultra'] as PerfMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`voronoi-density-btn ${perfMode === mode ? 'active' : ''}`}
                    onClick={() => {
                      setPerfMode(mode);
                      setAutoTuneNote('');
                      const targetTier = mode === 'auto' ? sysProfile.recommendedTier : mode;
                      if (mode === 'auto') setAutoTier(sysProfile.recommendedTier);
                      setDensity(TIER_CONFIGS[targetTier].defaultDensity);
                    }}
                  >
                    {mode === 'auto' ? 'Auto' : TIER_CONFIGS[mode].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="voronoi-telemetry-box">
              <div className="voronoi-tele-line">
                <span>Experience</span>
                <strong
                  className={
                    telemetry.idle || telemetry.fps >= 45
                      ? 'tele-good'
                      : telemetry.fps >= 30
                      ? 'tele-warn'
                      : 'tele-low'
                  }
                >
                  {telemetry.idle || telemetry.fps >= 45
                    ? `Smooth (${tierConfig.label})`
                    : telemetry.fps >= 30
                    ? `Slightly Heavy (${tierConfig.label})`
                    : 'Slowdown — try Battery Saver'}
                </strong>
              </div>
              <div className="voronoi-tele-line">
                <span>Your Device</span>
                <strong>
                  {sysProfile.recommendedTier === 'ultra'
                    ? 'High-power device'
                    : sysProfile.recommendedTier === 'eco'
                    ? 'Power-saving device'
                    : 'Standard device'}
                </strong>
              </div>
              {autoTuneNote && <div className="voronoi-autotune-note">✨ {autoTuneNote}</div>}

              <button
                type="button"
                className="voronoi-tech-toggle"
                onClick={() => setShowTechDetails((v) => !v)}
              >
                {showTechDetails ? 'Hide technical info ▴' : 'Show technical info ▾'}
              </button>

              {showTechDetails && (
                <div className="voronoi-tech-details">
                  <div className="voronoi-tele-line">
                    <span>CPU / RAM</span>
                    <strong>
                      {sysProfile.cores} cores
                      {sysProfile.memoryGb ? ` · ${sysProfile.memoryGb} GB` : ''}
                    </strong>
                  </div>
                  <div className="voronoi-tele-line">
                    <span>GPU</span>
                    <strong title={sysProfile.gpuLabel}>{sysProfile.gpuLabel}</strong>
                  </div>
                  <div className="voronoi-tele-line">
                    <span>Render</span>
                    <strong>
                      {telemetry.idle ? 'Idle (0%)' : `${telemetry.fps} FPS (${telemetry.frameMs} ms)`}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        <div className="voronoi-gear-row">
          {!settingsOpen && (autoTuneNote || (!telemetry.idle && telemetry.fps < 30)) && (
            <span
              className={`voronoi-fps-chip ${telemetry.fps < 30 ? 'warn' : 'idle'}`}
            >
              {telemetry.fps < 30 ? '⚡ Optimizing smoothness…' : `✨ ${tierConfig.label}`}
            </span>
          )}
          <button
            type="button"
            className={`voronoi-gear-btn ${settingsOpen ? 'active' : ''}`}
            onClick={() => setSettingsOpen((o) => !o)}
            title="Display & smoothness settings"
          >
            ⚙
          </button>
        </div>
      </div>

      {!pinnedActive && (
        <div className="voronoi-hint-pill">
          {filterLabel} · {titles.length.toLocaleString()} unique films
          {expanding ? ' (loading more…)' : ''} · {cellCount.toLocaleString()} mosaic tiles
          {loadedPosterCount > 0 && loadedPosterCount < Math.min(titles.length, tierConfig.maxBgPreload)
            ? ` · Posters ${loadedPosterCount}/${Math.min(titles.length, tierConfig.maxBgPreload)}`
            : ' · Drag to pan · Scroll to resize'}
        </div>
      )}
    </div>
  );
}

const VoronoiFinder = memo(VoronoiFinderInner);
export default VoronoiFinder;
