import { useEffect, useRef, useState, useCallback } from 'react';
import type { NormalizedTitle } from '../../types';

interface VoronoiFinderProps {
  titles: NormalizedTitle[];
  loading: boolean;
  pinnedActive: boolean;
  onHoverTitle: (title: NormalizedTitle | null) => void;
  onSelectTitle: (title: NormalizedTitle) => void;
}

interface GridCell {
  baseX: number;
  baseY: number;
  title: NormalizedTitle;
  hue: number;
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
  loading,
  pinnedActive,
  onHoverTitle,
  onSelectTitle,
}: VoronoiFinderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cellsRef = useRef<GridCell[]>([]);
  const activeIdxRef = useRef<number>(-1);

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

  // Tuning controls (depth/bulge strength & lens radius)
  const [depth, setDepth] = useState(1.0);
  const [lensRadius, setLensRadius] = useState(280);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Lazy image cache — only fetches images when tiles enter the magnified lens zone
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const getPosterImage = (url: string, shouldLoad: boolean): HTMLImageElement | null => {
    if (!url) return null;
    const cached = imageCacheRef.current.get(url);
    if (cached) return cached;
    if (!shouldLoad) return null;

    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    imageCacheRef.current.set(url, img);
    return img;
  };

  // Build dense 4,000+ cell mosaic across viewport
  const buildGrid = useCallback(() => {
    const container = containerRef.current;
    if (!container || titles.length === 0) {
      cellsRef.current = [];
      return;
    }

    const rect = container.getBoundingClientRect();
    const w = Math.max(rect.width, 600);
    const h = Math.max(rect.height, 400);

    // Ultra-dense mosaic matching nothing-to-watch.port80.ch
    const stepX = 16;
    const stepY = 22;
    const cols = Math.ceil(w / stepX) + 12;
    const rows = Math.ceil(h / stepY) + 12;
    const offsetX = (w - (cols - 1) * stepX) * 0.5;
    const offsetY = (h - (rows - 1) * stepY) * 0.5;

    const newCells: GridCell[] = [];
    let idx = 0;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // Golden-ratio stride spreads unique titles evenly so neighbors are never duplicates
        const title = titles[(idx * 17 + r * 7) % titles.length];
        idx++;

        newCells.push({
          baseX: offsetX + c * stepX,
          baseY: offsetY + r * stepY,
          title,
          hue: (Number(title.externalId) || idx * 31) % 360,
        });
      }
    }

    cellsRef.current = newCells;

    if (targetLensRef.current.x === 0 && targetLensRef.current.y === 0) {
      targetLensRef.current = { x: w * 0.5, y: h * 0.52 };
      currentLensRef.current = { x: w * 0.5, y: h * 0.52 };
    }
  }, [titles]);

  useEffect(() => {
    buildGrid();
    const onResize = () => buildGrid();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [buildGrid]);

  // 60fps Fisheye / Spherical Bulge Canvas Render Loop
  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const targetW = Math.floor(rect.width * dpr);
        const targetH = Math.floor(rect.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          currentLensRef.current.x += (targetLensRef.current.x - currentLensRef.current.x) * 0.16;
          currentLensRef.current.y += (targetLensRef.current.y - currentLensRef.current.y) * 0.16;

          const lx = currentLensRef.current.x;
          const ly = currentLensRef.current.y;
          const panX = panRef.current.x;
          const panY = panRef.current.y;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#030304';
          ctx.fillRect(0, 0, rect.width, rect.height);

          const cells = cellsRef.current;
          const sigma = lensRadius * 0.44;
          const twoSigmaSq = 2 * sigma * sigma;

          const magnified: {
            cell: GridCell;
            idx: number;
            x: number;
            y: number;
            w: number;
            h: number;
            scale: number;
            alpha: number;
          }[] = [];

          let closestIdx = -1;
          let closestDist = Infinity;

          const baseW = 11;
          const baseH = 15;

          for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            const cx = cell.baseX + panX;
            const cy = cell.baseY + panY;

            const dx = cx - lx;
            const dy = cy - ly;
            const distSq = dx * dx + dy * dy;

            // Fast outer-field tile (outside 2.6 * lensRadius): zero sqrt, zero image draw -> 60fps!
            if (distSq > lensRadius * lensRadius * 2.2) {
              if (cx >= -16 && cx <= rect.width + 16 && cy >= -20 && cy <= rect.height + 20) {
                ctx.fillStyle = `hsla(${cell.hue}, 18%, 22%, 0.22)`;
                ctx.fillRect(cx - baseW * 0.42, cy - baseH * 0.42, baseW * 0.84, baseH * 0.84);
              }
              continue;
            }

            const dist = Math.sqrt(distSq);
            if (dist < closestDist) {
              closestDist = dist;
              closestIdx = i;
            }

            const influence = Math.exp(-distSq / twoSigmaSq);
            const push = dist > 0.5 ? influence * 145 * depth * (1 - Math.exp(-dist / 45)) : 0;
            const ux = dist > 0.5 ? dx / dist : 0;
            const uy = dist > 0.5 ? dy / dist : 0;

            const drawX = cx + ux * push;
            const drawY = cy + uy * push;

            const scale = 0.78 + influence * 7.8 * depth;
            const w = baseW * scale;
            const h = baseH * scale;

            if (
              drawX + w * 0.6 < 0 ||
              drawX - w * 0.6 > rect.width ||
              drawY + h * 0.6 < 0 ||
              drawY - h * 0.6 > rect.height
            ) {
              continue;
            }

            const alpha = Math.min(1, 0.18 + influence * 0.92);

            if (scale <= 1.25) {
              // Fast tiny rounded-ish tile for outer rim of lens
              ctx.fillStyle = `hsla(${cell.hue}, 24%, 26%, ${alpha * 0.65})`;
              ctx.fillRect(drawX - w * 0.5, drawY - h * 0.5, w, h);
            } else {
              magnified.push({ cell, idx: i, x: drawX, y: drawY, w, h, scale, alpha });
            }
          }

          if (closestIdx !== activeIdxRef.current) {
            activeIdxRef.current = closestIdx;
            if (closestIdx >= 0 && cells[closestIdx]) {
              onHoverTitle(cells[closestIdx].title);
            }
          }

          // Sort magnified tiles smallest -> largest so center poster renders cleanly on top
          magnified.sort((a, b) => a.scale - b.scale);

          for (const item of magnified) {
            const { cell, idx, x, y, w, h, alpha } = item;
            const isCenter = idx === closestIdx;
            const rx = x - w * 0.5;
            const ry = y - h * 0.5;
            const corner = Math.max(3, w * 0.08);

            ctx.save();
            drawRoundedRect(ctx, rx, ry, w, h, corner);
            ctx.clip();

            const img = getPosterImage(cell.title.posterPath, true);
            if (img && img.complete && img.naturalWidth > 0) {
              ctx.globalAlpha = alpha;
              ctx.drawImage(img, rx, ry, w, h);
            } else {
              ctx.globalAlpha = alpha * 0.8;
              ctx.fillStyle = `hsl(${cell.hue}, 28%, 18%)`;
              ctx.fillRect(rx, ry, w, h);
            }

            if (!isCenter) {
              ctx.globalAlpha = 1;
              ctx.fillStyle = `rgba(4, 4, 6, ${Math.max(0, 0.45 - alpha * 0.4)})`;
              ctx.fillRect(rx, ry, w, h);
            }

            ctx.restore();

            if (item.scale > 1.7) {
              drawRoundedRect(ctx, rx, ry, w, h, corner);
              ctx.lineWidth = isCenter ? 2.2 : 0.9;
              ctx.strokeStyle = isCenter
                ? 'rgba(248, 241, 231, 0.9)'
                : 'rgba(255, 255, 255, 0.14)';
              ctx.stroke();
            }
          }
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [depth, lensRadius, onHoverTitle]);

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
        x: Math.max(-420, Math.min(420, dragRef.current.panX + dx)),
        y: Math.max(-320, Math.min(320, dragRef.current.panY + dy)),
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
    if (wasClick && activeIdxRef.current >= 0) {
      const cell = cellsRef.current[activeIdxRef.current];
      if (cell) {
        onSelectTitle(cell.title);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setLensRadius((prev) => Math.max(160, Math.min(440, prev + (e.deltaY < 0 ? 22 : -22))));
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
                min="0.4"
                max="1.4"
                step="0.05"
                value={depth}
                onChange={(e) => setDepth(parseFloat(e.target.value))}
              />
            </div>
            <div className="voronoi-setting-row">
              <span>Lens Size</span>
              <input
                type="range"
                min="160"
                max="440"
                step="10"
                value={lensRadius}
                onChange={(e) => setLensRadius(parseInt(e.target.value, 10))}
              />
            </div>
          </div>
        )}
        <button
          type="button"
          className={`voronoi-gear-btn ${settingsOpen ? 'active' : ''}`}
          onClick={() => setSettingsOpen((o) => !o)}
          title="Adjust lens depth & size"
        >
          ⚙
        </button>
      </div>

      {!pinnedActive && (
        <div className="voronoi-hint-pill">
          {titles.length.toLocaleString()} films · Move cursor to explore · Click any poster to inspect
        </div>
      )}
    </div>
  );
}
