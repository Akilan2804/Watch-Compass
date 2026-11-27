import { useEffect, useRef, useState, useCallback } from 'react';
import { FiZoomIn, FiZoomOut, FiMaximize2, FiStar } from 'react-icons/fi';
import type { NormalizedTitle } from '../../types';

interface VoronoiFinderProps {
  titles: NormalizedTitle[];
  loading: boolean;
  onSelectTitle: (title: NormalizedTitle) => void;
}

interface Point {
  x: number;
  y: number;
}

interface SeedNode {
  title: NormalizedTitle;
  x: number;
  y: number;
  vx: number;
  vy: number;
  img: HTMLImageElement | null;
  imgLoaded: boolean;
  hue: number;
}

/**
 * Clips a convex polygon against the half-plane closer to seed `a` than seed `b`.
 */
function clipPolygonHalfPlane(poly: Point[], ax: number, ay: number, bx: number, by: number): Point[] {
  if (poly.length === 0) return poly;
  const mx = (ax + bx) * 0.5;
  const my = (ay + by) * 0.5;
  const nx = bx - ax;
  const ny = by - ay;

  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % poly.length];
    const dCurr = (curr.x - mx) * nx + (curr.y - my) * ny;
    const dNext = (next.x - mx) * nx + (next.y - my) * ny;

    const currIn = dCurr <= 0;
    const nextIn = dNext <= 0;

    if (currIn && nextIn) {
      out.push(next);
    } else if (currIn && !nextIn) {
      const t = dCurr / (dCurr - dNext);
      out.push({
        x: curr.x + t * (next.x - curr.x),
        y: curr.y + t * (next.y - curr.y),
      });
    } else if (!currIn && nextIn) {
      const t = dCurr / (dCurr - dNext);
      out.push({
        x: curr.x + t * (next.x - curr.x),
        y: curr.y + t * (next.y - curr.y),
      });
      out.push(next);
    }
  }
  return out;
}

function pointInPolygon(px: number, py: number, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonBounds(poly: Point[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export default function VoronoiFinder({ titles, loading, onSelectTitle }: VoronoiFinderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<SeedNode[]>([]);
  const polygonsRef = useRef<Point[][]>([]);
  const hoveredIdxRef = useRef<number>(-1);

  // Camera pan & zoom
  const camRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; camX: number; camY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    camX: 0,
    camY: 0,
    moved: false,
  });

  const [hoveredTitle, setHoveredTitle] = useState<NormalizedTitle | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [, setTick] = useState(0);

  // World bounds for the Voronoi diagram
  const WORLD_W = 1800;
  const WORLD_H = 1100;

  // Initialize seed nodes when titles change
  useEffect(() => {
    const count = titles.length;
    if (count === 0) {
      nodesRef.current = [];
      polygonsRef.current = [];
      return;
    }

    // Arrange initial seeds in a jittered phyllotaxis / golden spiral for even distribution
    const cx = WORLD_W / 2;
    const cy = WORLD_H / 2;
    const nodes: SeedNode[] = titles.map((title, i) => {
      const angle = i * 2.3999632; // golden angle
      const radius = Math.sqrt((i + 0.5) / count) * Math.min(WORLD_W, WORLD_H) * 0.44;
      const x = Math.max(80, Math.min(WORLD_W - 80, cx + Math.cos(angle) * radius * 1.35));
      const y = Math.max(80, Math.min(WORLD_H - 80, cy + Math.sin(angle) * radius * 0.9));

      const node: SeedNode = {
        title,
        x,
        y,
        vx: 0,
        vy: 0,
        img: null,
        imgLoaded: false,
        hue: (i * 37) % 360,
      };

      if (title.posterPath) {
        const img = new Image();
        img.onload = () => {
          node.imgLoaded = true;
          setTick((t) => t + 1);
        };
        img.src = title.posterPath;
        node.img = img;
      }
      return node;
    });

    // Run 18 fast Lloyd-like force-relaxation steps so cells are balanced & organic
    for (let step = 0; step < 18; step++) {
      for (let i = 0; i < nodes.length; i++) {
        let fx = 0;
        let fy = 0;
        for (let j = 0; j < nodes.length; j++) {
          if (i === j) continue;
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const distSq = dx * dx + dy * dy + 1;
          if (distSq < 65000) {
            const force = 2600 / distSq;
            fx += dx * force;
            fy += dy * force;
          }
        }
        // Gentle pull toward center
        fx += (cx - nodes[i].x) * 0.015;
        fy += (cy - nodes[i].y) * 0.015;

        nodes[i].x = Math.max(70, Math.min(WORLD_W - 70, nodes[i].x + fx * 0.4));
        nodes[i].y = Math.max(70, Math.min(WORLD_H - 70, nodes[i].y + fy * 0.4));
      }
    }

    nodesRef.current = nodes;

    // Precompute Voronoi polygons in world coordinates
    const boundingBox: Point[] = [
      { x: 0, y: 0 },
      { x: WORLD_W, y: 0 },
      { x: WORLD_W, y: WORLD_H },
      { x: 0, y: WORLD_H },
    ];

    polygonsRef.current = nodes.map((node, i) => {
      let poly = boundingBox;
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        poly = clipPolygonHalfPlane(poly, node.x, node.y, nodes[j].x, nodes[j].y);
        if (poly.length === 0) break;
      }
      return poly;
    });

    // Center camera to fit viewport
    const container = containerRef.current;
    if (container) {
      const rect = container.getBoundingClientRect();
      const fitZoom = Math.max(rect.width / WORLD_W, rect.height / WORLD_H) * 1.04;
      camRef.current = {
        x: (rect.width - WORLD_W * fitZoom) / 2,
        y: (rect.height - WORLD_H * fitZoom) / 2,
        zoom: fitZoom,
      };
    }
  }, [titles]);

  // Render canvas
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = container.getBoundingClientRect();
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070709';
    ctx.fillRect(0, 0, rect.width, rect.height);

    const { x: camX, y: camY, zoom } = camRef.current;
    ctx.save();
    ctx.translate(camX, camY);
    ctx.scale(zoom, zoom);

    const nodes = nodesRef.current;
    const polys = polygonsRef.current;
    const hoveredIdx = hoveredIdxRef.current;

    // Draw non-hovered cells first, then hovered cell on top for crisp border
    const order: number[] = [];
    for (let i = 0; i < nodes.length; i++) {
      if (i !== hoveredIdx) order.push(i);
    }
    if (hoveredIdx >= 0 && hoveredIdx < nodes.length) {
      order.push(hoveredIdx);
    }

    for (const i of order) {
      const poly = polys[i];
      const node = nodes[i];
      if (!poly || poly.length < 3) continue;

      const isHovered = i === hoveredIdx;
      const bounds = polygonBounds(poly);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) {
        ctx.lineTo(poly[k].x, poly[k].y);
      }
      ctx.closePath();
      ctx.clip();

      if (node.img && node.imgLoaded && node.img.naturalWidth > 0) {
        // Cover-fit poster image inside Voronoi cell bounding box
        const imgAspect = node.img.naturalWidth / node.img.naturalHeight;
        const boxAspect = bounds.width / Math.max(1, bounds.height);
        let drawW = bounds.width;
        let drawH = bounds.height;
        if (imgAspect > boxAspect) {
          drawH = bounds.height;
          drawW = drawH * imgAspect;
        } else {
          drawW = bounds.width;
          drawH = drawW / imgAspect;
        }
        const drawX = bounds.minX + (bounds.width - drawW) * 0.5;
        const drawY = bounds.minY + (bounds.height - drawH) * 0.5;

        ctx.drawImage(node.img, drawX, drawY, drawW, drawH);

        // Dark cinematic tint on non-hovered cells so hovered cell pops
        ctx.fillStyle = isHovered ? 'rgba(11, 11, 11, 0.12)' : 'rgba(11, 11, 11, 0.42)';
        ctx.fillRect(bounds.minX, bounds.minY, bounds.width, bounds.height);
      } else {
        // Fallback gradient tile
        const grad = ctx.createLinearGradient(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
        grad.addColorStop(0, `hsl(${node.hue}, 32%, 14%)`);
        grad.addColorStop(1, '#0d0d10');
        ctx.fillStyle = grad;
        ctx.fillRect(bounds.minX, bounds.minY, bounds.width, bounds.height);
      }

      // Subtle title label inside larger cells or on hover
      if (isHovered || bounds.width > 120) {
        ctx.fillStyle = 'rgba(248, 241, 231, 0.9)';
        ctx.font = `${isHovered ? '700' : '600'} ${Math.max(11, Math.min(16, bounds.width * 0.085))}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 8;
        const label = node.title.title.length > 22 ? node.title.title.slice(0, 20) + '…' : node.title.title;
        ctx.fillText(label, node.x, Math.min(bounds.maxY - 14, node.y + 6));
        ctx.shadowBlur = 0;
      }

      ctx.restore();

      // Cell border
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let k = 1; k < poly.length; k++) {
        ctx.lineTo(poly[k].x, poly[k].y);
      }
      ctx.closePath();
      ctx.lineWidth = isHovered ? 3.5 / zoom : 2 / zoom;
      ctx.strokeStyle = isHovered ? '#C49A6C' : '#0B0B0B';
      ctx.stroke();
    }

    ctx.restore();
  }, []);

  useEffect(() => {
    let rafId = 0;
    const renderLoop = () => {
      draw();
      rafId = requestAnimationFrame(renderLoop);
    };
    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [draw]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { wx: 0, wy: 0, sx: 0, sy: 0 };
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { x, y, zoom } = camRef.current;
    return {
      wx: (sx - x) / zoom,
      wy: (sy - y) / zoom,
      sx,
      sy,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      camX: camRef.current.x,
      camY: camRef.current.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      camRef.current.x = dragRef.current.camX + dx;
      camRef.current.y = dragRef.current.camY + dy;
    }

    const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);
    setCursorPos({ x: sx, y: sy });

    const polys = polygonsRef.current;
    let found = -1;
    for (let i = 0; i < polys.length; i++) {
      if (pointInPolygon(wx, wy, polys[i])) {
        found = i;
        break;
      }
    }

    if (found !== hoveredIdxRef.current) {
      hoveredIdxRef.current = found;
      setHoveredTitle(found >= 0 ? nodesRef.current[found]?.title ?? null : null);
    }
  };

  const handlePointerUp = () => {
    const wasClick = dragRef.current.active && !dragRef.current.moved;
    dragRef.current.active = false;
    if (wasClick && hoveredIdxRef.current >= 0) {
      const node = nodesRef.current[hoveredIdxRef.current];
      if (node) {
        onSelectTitle(node.title);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const { sx, sy } = screenToWorld(e.clientX, e.clientY);
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const oldZoom = camRef.current.zoom;
    const newZoom = Math.max(0.45, Math.min(3.0, oldZoom * factor));
    camRef.current.x = sx - ((sx - camRef.current.x) / oldZoom) * newZoom;
    camRef.current.y = sy - ((sy - camRef.current.y) / oldZoom) * newZoom;
    camRef.current.zoom = newZoom;
  };

  const adjustZoom = (factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const oldZoom = camRef.current.zoom;
    const newZoom = Math.max(0.45, Math.min(3.0, oldZoom * factor));
    camRef.current.x = cx - ((cx - camRef.current.x) / oldZoom) * newZoom;
    camRef.current.y = cy - ((cy - camRef.current.y) / oldZoom) * newZoom;
    camRef.current.zoom = newZoom;
  };

  const resetCamera = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const fitZoom = Math.max(rect.width / WORLD_W, rect.height / WORLD_H) * 1.04;
    camRef.current = {
      x: (rect.width - WORLD_W * fitZoom) / 2,
      y: (rect.height - WORLD_H * fitZoom) / 2,
      zoom: fitZoom,
    };
  };

  return (
    <div className="voronoi-viewport" ref={containerRef}>
      <canvas
        ref={canvasRef}
        className="voronoi-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          dragRef.current.active = false;
          hoveredIdxRef.current = -1;
          setHoveredTitle(null);
        }}
        onWheel={handleWheel}
        style={{ cursor: dragRef.current.active ? 'grabbing' : hoveredTitle ? 'pointer' : 'grab' }}
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="voronoi-loading-overlay">
          <div className="voronoi-spinner" />
          <span>Mapping film universe…</span>
        </div>
      )}

      {/* Floating Hover Tooltip */}
      {hoveredTitle && !loading && (
        <div
          className="voronoi-hover-tooltip"
          style={{
            left: Math.min(cursorPos.x + 18, (containerRef.current?.clientWidth || 800) - 270),
            top: Math.max(16, Math.min(cursorPos.y - 20, (containerRef.current?.clientHeight || 600) - 110)),
          }}
        >
          <div className="voronoi-tooltip-top">
            <span className="voronoi-tooltip-type">{hoveredTitle.type.toUpperCase()}</span>
            {hoveredTitle.rating > 0 && (
              <span className="voronoi-tooltip-rating">
                <FiStar size={11} /> {hoveredTitle.rating.toFixed(1)}
              </span>
            )}
          </div>
          <div className="voronoi-tooltip-title">{hoveredTitle.title}</div>
          <div className="voronoi-tooltip-sub">
            {hoveredTitle.year || 'Featured'} • Click cell for trailer & details
          </div>
        </div>
      )}

      {/* Bottom-Right Zoom & Reset Controls */}
      <div className="voronoi-zoom-controls">
        <button type="button" onClick={() => adjustZoom(1.2)} title="Zoom in">
          <FiZoomIn />
        </button>
        <button type="button" onClick={() => adjustZoom(0.82)} title="Zoom out">
          <FiZoomOut />
        </button>
        <button type="button" onClick={resetCamera} title="Reset view">
          <FiMaximize2 />
        </button>
      </div>

      {/* Bottom-Left Hint */}
      <div className="voronoi-hint-pill">
        Drag to pan · Scroll to zoom · Click any cell to explore
      </div>
    </div>
  );
}
