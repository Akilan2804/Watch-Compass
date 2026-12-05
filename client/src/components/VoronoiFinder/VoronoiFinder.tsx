import { useEffect, useRef, useState, useCallback } from 'react';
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

interface DensityPreset {
  label: string;
  stepX: number;
  stepY: number;
  baseW: number;
  baseH: number;
}

const DENSITY_PRESETS: Record<DensityKey, DensityPreset> = {
  '10k': { label: '10k', stepX: 13, stepY: 18, baseW: 10, baseH: 14.4 },
  '25k': { label: '25k', stepX: 10, stepY: 14, baseW: 7.6, baseH: 10.9 },
  '50k': { label: '50k', stepX: 7.5, stepY: 10.5, baseW: 5.8, baseH: 8.3 },
};

// Offscreen sprite atlas packing up to 10,000 unique movie micro-posters in one GPU surface
const SLOT_W = 24;
const SLOT_H = 36;
const ATLAS_COLS = 100;
const ATLAS_ROWS = 100;
const MAX_ATLAS_SLOTS = ATLAS_COLS * ATLAS_ROWS;

const PAN_MAX_X = 480;
const PAN_MAX_Y = 360;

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
  cellHues: Uint16Array;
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

export default function VoronoiFinder({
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
  titlesRef.current = titles;

  const gridRef = useRef<GridMeta | null>(null);
  const activeTitleIdxRef = useRef<number>(-1);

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

  // Tuning controls
  const [depth, setDepth] = useState(1.05);
  const [lensRadius, setLensRadius] = useState(290);
  const [density, setDensity] = useState<DensityKey>('25k');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Atlas + Background world buffer refs
  const atlasCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotByIdRef = useRef<Map<string, number>>(new Map());
  const loadedSlotsRef = useRef<Set<number>>(new Set());
  const queuedIdsRef = useRef<Set<string>>(new Set());
  const prioritySetRef = useRef<Set<string>>(new Set());
  const pendingQueueRef = useRef<NormalizedTitle[]>([]);
  const priorityQueueRef = useRef<NormalizedTitle[]>([]);
  const inFlightCountRef = useRef(0);
  const pumpLoaderRef = useRef<() => void>(() => {});

  const bgDirtyRef = useRef(true);
  const newAtlasPaintCountRef = useRef(0);
  const lastBgPaintAtRef = useRef(0);
  const universeVersionRef = useRef(0);

  // Separate crisp HD (w500) image cache only for hero center posters
  const hdCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const [loadedPosterCount, setLoadedPosterCount] = useState(0);
  const [cellCount, setCellCount] = useState(0);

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
    prioritySetRef.current.clear();
    pendingQueueRef.current = [];
    priorityQueueRef.current = [];
    hdCacheRef.current.clear();
    activeTitleIdxRef.current = -1;
    panRef.current = { x: 0, y: 0 };
    bgDirtyRef.current = true;
    newAtlasPaintCountRef.current = 999;
    setLoadedPosterCount(0);

    const atlas = atlasCanvasRef.current;
    const atlasCtx = atlas?.getContext('2d');
    if (atlas && atlasCtx) {
      atlasCtx.clearRect(0, 0, atlas.width, atlas.height);
    }
  }, [universeKey]);

  // Throttled background poster atlas downloader (max 20 concurrent w92 fetches)
  useEffect(() => {
    const MAX_CONCURRENT = 20;

    const pump = () => {
      const atlas = atlasCanvasRef.current;
      const atlasCtx = atlas?.getContext('2d');
      if (!atlasCtx) return;

      while (inFlightCountRef.current < MAX_CONCURRENT) {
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
            atlasCtx.drawImage(img, col * SLOT_W, row * SLOT_H, SLOT_W, SLOT_H);
            loadedSlotsRef.current.add(slot);
            newAtlasPaintCountRef.current++;
            bgDirtyRef.current = true;
            if (loadedSlotsRef.current.size % 40 === 0 || pendingQueueRef.current.length === 0) {
              setLoadedPosterCount(loadedSlotsRef.current.size);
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

  // Register newly arrived titles into atlas slots and kick off progressive thumbnail loading
  useEffect(() => {
    let added = 0;
    for (const t of titles) {
      const key = String(t.externalId);
      if (!slotByIdRef.current.has(key)) {
        const nextSlot = slotByIdRef.current.size;
        if (nextSlot < MAX_ATLAS_SLOTS) {
          slotByIdRef.current.set(key, nextSlot);
        }
      }
      if (!queuedIdsRef.current.has(key) && t.posterPath) {
        queuedIdsRef.current.add(key);
        pendingQueueRef.current.push(t);
        added++;
      }
    }
    if (added > 0) {
      pumpLoaderRef.current();
    }
  }, [titles, universeKey]);

  const requestPriorityPoster = (title: NormalizedTitle) => {
    const key = String(title.externalId);
    const slot = slotByIdRef.current.get(key);
    if (
      slot !== undefined &&
      !loadedSlotsRef.current.has(slot) &&
      !prioritySetRef.current.has(key) &&
      priorityQueueRef.current.length < 120 &&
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
      // Refresh LRU order
      cache.delete(url);
      cache.set(url, cached);
      return cached;
    }

    if (cache.size > 300) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }

    const img = new Image();
    img.decoding = 'async';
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
    const cellHues = new Uint16Array(total);
    const len = titles.length;

    for (let r = 0; r < rows; r++) {
      const rowOffset = r * cols;
      for (let c = 0; c < cols; c++) {
        // Spatial integer hash ensures neighboring tiles are maximally diverse with no stripes
        const h = (Math.imul((c + 11) * 73856093 ^ (r + 17) * 19349663, 0x27d4eb2d) >>> 0);
        const tIdx = h % len;
        cellIndices[rowOffset + c] = tIdx;
        cellHues[rowOffset + c] = (Number(titles[tIdx].externalId) || h) % 360;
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
      cellHues,
    };

    setCellCount(total);
    bgDirtyRef.current = true;
    newAtlasPaintCountRef.current = 999;

    if (targetLensRef.current.x === 0 && targetLensRef.current.y === 0) {
      targetLensRef.current = { x: viewW * 0.5, y: viewH * 0.52 };
      currentLensRef.current = { x: viewW * 0.5, y: viewH * 0.52 };
    }
  }, [titles, density]);

  useEffect(() => {
    buildGrid();
    const onResize = () => buildGrid();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [buildGrid]);

  // Paint all 10k-50k outer-field mini posters onto offscreen bgCanvas whenever atlas updates
  const paintBackgroundWorld = useCallback((grid: GridMeta) => {
    const atlas = atlasCanvasRef.current;
    if (!atlas) return;

    let bg = bgCanvasRef.current;
    if (!bg) {
      bg = document.createElement('canvas');
      bgCanvasRef.current = bg;
    }
    if (bg.width !== grid.worldW || bg.height !== grid.worldH) {
      bg.width = grid.worldW;
      bg.height = grid.worldH;
    }

    const bgCtx = bg.getContext('2d');
    if (!bgCtx) return;

    bgCtx.globalAlpha = 1;
    bgCtx.fillStyle = '#030305';
    bgCtx.fillRect(0, 0, grid.worldW, grid.worldH);

    const curTitles = titlesRef.current;
    const slotMap = slotByIdRef.current;
    const loadedSet = loadedSlotsRef.current;
    const { cols, rows, stepX, stepY, baseW, baseH, cellIndices, cellHues } = grid;
    const halfW = baseW * 0.5;
    const halfH = baseH * 0.5;

    for (let r = 0; r < rows; r++) {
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
          bgCtx.fillStyle = `hsl(${cellHues[idx]}, 24%, 20%)`;
          bgCtx.fillRect(wx, wy, baseW, baseH);
        }
      }
    }
    bgCtx.globalAlpha = 1;
  }, []);

  // 60fps Fisheye / Spherical Bulge Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const render = (now: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      const grid = gridRef.current;

      if (canvas && container && grid) {
        // Repaint offscreen world buffer throttled while posters stream in
        if (
          bgDirtyRef.current &&
          (now - lastBgPaintAtRef.current > 320 || newAtlasPaintCountRef.current >= 500)
        ) {
          paintBackgroundWorld(grid);
          bgDirtyRef.current = false;
          newAtlasPaintCountRef.current = 0;
          lastBgPaintAtRef.current = now;
        }

        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const viewW = Math.max(1, Math.round(rect.width));
        const viewH = Math.max(1, Math.round(rect.height));
        const targetW = Math.floor(viewW * dpr);
        const targetH = Math.floor(viewH * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          currentLensRef.current.x += (targetLensRef.current.x - currentLensRef.current.x) * 0.18;
          currentLensRef.current.y += (targetLensRef.current.y - currentLensRef.current.y) * 0.18;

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
            const sx = PAN_MAX_X - panX;
            const sy = PAN_MAX_Y - panY;
            ctx.drawImage(bg, sx, sy, viewW, viewH, 0, 0, viewW, viewH);
          }

          // 2. Soft dark dome mask behind the fisheye bulge so displaced lens tiles pop cleanly
          const cutoff = lensRadius * 1.42;
          const maskGrad = ctx.createRadialGradient(lx, ly, lensRadius * 0.15, lx, ly, cutoff);
          maskGrad.addColorStop(0, 'rgba(3, 3, 5, 0.96)');
          maskGrad.addColorStop(0.68, 'rgba(3, 3, 5, 0.88)');
          maskGrad.addColorStop(1, 'rgba(3, 3, 5, 0)');
          ctx.fillStyle = maskGrad;
          ctx.beginPath();
          ctx.arc(lx, ly, cutoff, 0, Math.PI * 2);
          ctx.fill();

          // 3. Inspect ONLY the grid slice inside the lens bounding box -> O(lens area) regardless of 50k total!
          const { cols, rows, stepX, stepY, baseW, baseH, cellIndices, cellHues } = grid;
          const curTitles = titlesRef.current;
          const atlas = atlasCanvasRef.current;
          const slotMap = slotByIdRef.current;
          const loadedSet = loadedSlotsRef.current;

          const cMin = Math.max(0, Math.floor((lx - cutoff + PAN_MAX_X - panX) / stepX));
          const cMax = Math.min(cols - 1, Math.ceil((lx + cutoff + PAN_MAX_X - panX) / stepX));
          const rMin = Math.max(0, Math.floor((ly - cutoff + PAN_MAX_Y - panY) / stepY));
          const rMax = Math.min(rows - 1, Math.ceil((ly + cutoff + PAN_MAX_Y - panY) / stepY));

          const sigma = lensRadius * 0.42;
          const twoSigmaSq = 2 * sigma * sigma;
          const targetHeroW = 128 * depth;
          const maxScale = targetHeroW / baseW;
          const cutoffSq = cutoff * cutoff;

          const magnified: {
            cellPos: number;
            tIdx: number;
            hue: number;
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
                drawX + w * 0.6 < 0 ||
                drawX - w * 0.6 > viewW ||
                drawY + h * 0.6 < 0 ||
                drawY - h * 0.6 > viewH
              ) {
                continue;
              }

              const alpha = Math.min(1, 0.32 + Math.pow(influence, 0.72) * 0.78);
              magnified.push({
                cellPos,
                tIdx,
                hue: cellHues[cellPos],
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
            onHoverTitle(curTitles[closestTIdx]);
          }

          // Sort smallest -> largest so center focal poster draws cleanly on top
          magnified.sort((a, b) => a.scale - b.scale);

          const heroScaleThreshold = maxScale * 0.42;

          for (let i = 0; i < magnified.length; i++) {
            const item = magnified[i];
            const title = curTitles[item.tIdx];
            if (!title) continue;

            const isCenter = item.cellPos === closestCellPos;
            const rx = item.x - item.w * 0.5;
            const ry = item.y - item.h * 0.5;
            const corner = item.w > 18 ? Math.max(2.5, item.w * 0.075) : 1.5;

            const slot = slotMap.get(String(title.externalId));
            const hasAtlas = slot !== undefined && loadedSet.has(slot) && atlas;

            if (!hasAtlas) {
              requestPriorityPoster(title);
            }

            // Use HD w500 image only for the big focal posters near center; fast sprite atlas for everything else
            let hdImg: HTMLImageElement | null = null;
            if (item.scale >= heroScaleThreshold && title.posterPath) {
              hdImg = getHdPosterImage(title.posterPath);
            }

            if (item.w > 16) {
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
                ctx.fillStyle = `hsl(${item.hue}, 26%, 18%)`;
                ctx.fillRect(rx, ry, item.w, item.h);
              }

              if (!isCenter && item.alpha < 0.9) {
                ctx.globalAlpha = 1;
                ctx.fillStyle = `rgba(3, 3, 5, ${Math.max(0, 0.52 - item.alpha * 0.45)})`;
                ctx.fillRect(rx, ry, item.w, item.h);
              }

              ctx.restore();

              if (isCenter || item.w > 26) {
                drawRoundedRect(ctx, rx, ry, item.w, item.h, corner);
                ctx.lineWidth = isCenter ? 2.2 : 0.85;
                ctx.strokeStyle = isCenter
                  ? 'rgba(248, 241, 231, 0.94)'
                  : 'rgba(255, 255, 255, 0.16)';
                ctx.stroke();
              }
            } else {
              // Fast tiny outer-lens rim tile with real poster texture from sprite atlas
              if (hasAtlas && atlas) {
                const sx = (slot! % ATLAS_COLS) * SLOT_W;
                const sy = Math.floor(slot! / ATLAS_COLS) * SLOT_H;
                ctx.globalAlpha = item.alpha;
                ctx.drawImage(atlas, sx, sy, SLOT_W, SLOT_H, rx, ry, item.w, item.h);
                ctx.globalAlpha = 1;
              } else {
                ctx.globalAlpha = item.alpha * 0.7;
                ctx.fillStyle = `hsl(${item.hue}, 24%, 22%)`;
                ctx.fillRect(rx, ry, item.w, item.h);
                ctx.globalAlpha = 1;
              }
            }
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [depth, lensRadius, onHoverTitle, paintBackgroundWorld]);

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
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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
        style={{ cursor: dragRef.current.active ? 'grabbing' : 'pointer' }}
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
              <span>Lens Depth</span>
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
              <span>Lens Size</span>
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
              <span>Density</span>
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
          </div>
        )}
        <button
          type="button"
          className={`voronoi-gear-btn ${settingsOpen ? 'active' : ''}`}
          onClick={() => setSettingsOpen((o) => !o)}
          title="Adjust lens depth, size & density"
        >
          ⚙
        </button>
      </div>

      {!pinnedActive && (
        <div className="voronoi-hint-pill">
          {filterLabel} · {titles.length.toLocaleString()} unique films
          {expanding ? ' (loading more…)' : ''} · {cellCount.toLocaleString()} mosaic tiles
          {loadedPosterCount > 0 && loadedPosterCount < titles.length
            ? ` · Posters ${loadedPosterCount}/${titles.length}`
            : ' · Drag to pan · Scroll to resize'}
        </div>
      )}
    </div>
  );
}
