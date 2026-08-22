import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GraphNode, GraphLink, VaultItemType } from '../types';
import { Network, RefreshCw, ZoomIn, ZoomOut, Info } from 'lucide-react';

interface GraphViewProps {
  nodes: GraphNode[];
  links: GraphLink[];
  onSelectNode: (filename: string) => void;
}

interface SimNode {
  id: string;
  filename: string;
  title: string;
  type: VaultItemType;
  status: string;
  tags: string[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned: boolean;
}

export const GraphView: React.FC<GraphViewProps> = ({ nodes, links, onSelectNode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const simNodesRef = useRef<SimNode[]>([]);
  const animFrameRef = useRef<number | null>(null);
  const hoveredNodeRef = useRef<SimNode | null>(null);
  const dragNodeRef = useRef<SimNode | null>(null);
  const isDraggingRef = useRef(false);
  const mouseDownPosRef = useRef<{ x: number; y: number } | null>(null);

  const [hoveredNodeState, setHoveredNodeState] = useState<SimNode | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  // Keep refs in sync with state
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { panRef.current = pan; }, [pan]);

  // Initialize / update simulation nodes when graph data changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const cw = rect.width || 900;
    const ch = rect.height || 600;
    canvas.width = cw * window.devicePixelRatio;
    canvas.height = ch * window.devicePixelRatio;
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    // Preserve positions for existing nodes, place new nodes
    const existingMap = new Map<string, SimNode>();
    simNodesRef.current.forEach(n => existingMap.set(n.id, n));

    simNodesRef.current = nodes.map((node, i) => {
      const existing = existingMap.get(node.id);
      if (existing) {
        // Preserve position, update metadata
        return { ...existing, title: node.title, type: node.type, status: node.status, tags: node.tags };
      }
      // New node — place in a circle
      const angle = (i / Math.max(nodes.length, 1)) * 2 * Math.PI + Math.random() * 0.3;
      const radius = 120 + Math.random() * 80;
      return {
        ...node,
        x: cw / 2 + Math.cos(angle) * radius,
        y: ch / 2 + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        pinned: false,
      };
    });

    // If first load, center the pan
    if (existingMap.size === 0) {
      setPan({ x: 0, y: 0 });
      panRef.current = { x: 0, y: 0 };
    }

    // Cancel previous animation
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);

    let alpha = 1.0; // Simulation "temperature" — decays to stabilize

    const tick = () => {
      const simNodes = simNodesRef.current;
      const currentZoom = zoomRef.current;
      const currentPan = panRef.current;

      // O(1) node lookup map per frame
      const nodeMap = new Map<string, SimNode>();
      simNodes.forEach((n) => nodeMap.set(n.id, n));

      // ── Physics Step ──
      alpha = Math.max(alpha * 0.995, 0.005); // Cool down slowly

      // Repulsion (all pairs)
      for (let i = 0; i < simNodes.length; i++) {
        for (let j = i + 1; j < simNodes.length; j++) {
          const a = simNodes[i], b = simNodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (dist < 300) {
            const strength = ((300 - dist) / dist) * 0.35 * alpha;
            const fx = dx * strength;
            const fy = dy * strength;
            if (!a.pinned) { a.vx -= fx; a.vy -= fy; }
            if (!b.pinned) { b.vx += fx; b.vy += fy; }
          }
        }
      }

      // Attraction along links
      for (const link of links) {
        const src = nodeMap.get(link.source);
        const tgt = nodeMap.get(link.target);
        if (!src || !tgt) continue;
        const dx = tgt.x - src.x;
        const dy = tgt.y - src.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const strength = (dist - 140) * 0.02 * alpha;
        const fx = (dx / dist) * strength;
        const fy = (dy / dist) * strength;
        if (!src.pinned) { src.vx += fx; src.vy += fy; }
        if (!tgt.pinned) { tgt.vx -= fx; tgt.vy -= fy; }
      }

      // Center gravity + velocity integration
      for (const n of simNodes) {
        if (n.pinned) continue;
        n.vx += (cw / 2 - n.x) * 0.003 * alpha;
        n.vy += (ch / 2 - n.y) * 0.003 * alpha;
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x += n.vx;
        n.y += n.vy;
      }

      // ── Render ──
      ctx.save();
      ctx.setTransform(window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // Background gradient
      const bgGrad = ctx.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, cw * 0.6);
      bgGrad.addColorStop(0, 'rgba(139, 92, 246, 0.03)');
      bgGrad.addColorStop(0.5, 'rgba(6, 182, 212, 0.015)');
      bgGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cw, ch);

      ctx.save();
      ctx.translate(currentPan.x, currentPan.y);
      ctx.scale(currentZoom, currentZoom);

      const hovered = hoveredNodeRef.current;

      // Draw links
      for (const link of links) {
        const src = nodeMap.get(link.source);
        const tgt = nodeMap.get(link.target);
        if (!src || !tgt) continue;

        const isHighlighted = hovered && (hovered.id === src.id || hovered.id === tgt.id);

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(tgt.x, tgt.y);

        if (isHighlighted) {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
          ctx.lineWidth = 2;
        } else {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.lineWidth = 1;
        }
        ctx.stroke();

        // Arrow head
        if (isHighlighted) {
          const angle = Math.atan2(tgt.y - src.y, tgt.x - src.x);
          const arrowLen = 8;
          const midX = (src.x + tgt.x) / 2;
          const midY = (src.y + tgt.y) / 2;
          ctx.beginPath();
          ctx.moveTo(midX + Math.cos(angle) * arrowLen, midY + Math.sin(angle) * arrowLen);
          ctx.lineTo(midX + Math.cos(angle + 2.5) * arrowLen * 0.6, midY + Math.sin(angle + 2.5) * arrowLen * 0.6);
          ctx.lineTo(midX + Math.cos(angle - 2.5) * arrowLen * 0.6, midY + Math.sin(angle - 2.5) * arrowLen * 0.6);
          ctx.closePath();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.6)';
          ctx.fill();
        }
      }

      // Draw nodes
      for (const node of simNodes) {
        const isHov = hovered?.id === node.id;
        const isTask = node.type === 'task';
        const isChat = node.type === 'chat';
        const isDiagram = node.type === 'diagram';
        const isMissing = node.status === 'missing';
        const isDone = node.status === 'done';
        const radius = isHov ? 16 : 11;

        // Outer glow
        if (isHov) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, radius + 8, 0, Math.PI * 2);
          const glowColor = isChat
            ? 'rgba(99, 102, 241, 0.25)'
            : isTask
              ? 'rgba(6, 182, 212, 0.25)'
              : isDiagram
                ? 'rgba(167, 139, 250, 0.3)'
                : 'rgba(139, 92, 246, 0.25)';
          ctx.fillStyle = glowColor;
          ctx.fill();
        }

        // Node circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);

        let nodeColor: string;
        if (isMissing) {
          nodeColor = '#334155';
        } else if (isChat) {
          nodeColor = '#6366f1';
        } else if (isTask && isDone) {
          nodeColor = '#10b981';
        } else if (isTask) {
          nodeColor = '#06b6d4';
        } else if (isDiagram) {
          nodeColor = '#a78bfa';
        } else {
          nodeColor = '#8b5cf6';
        }

        // Gradient fill for the node
        const grad = ctx.createRadialGradient(node.x - radius * 0.3, node.y - radius * 0.3, 0, node.x, node.y, radius);
        grad.addColorStop(0, lighten(nodeColor, 30));
        grad.addColorStop(1, nodeColor);
        ctx.fillStyle = grad;
        ctx.fill();

        // Border ring
        ctx.strokeStyle = isHov ? 'rgba(255, 255, 255, 0.5)' : 'rgba(0, 0, 0, 0.4)';
        ctx.lineWidth = isHov ? 2.5 : 1.5;
        ctx.stroke();

        // Label
        ctx.font = isHov ? 'bold 12px Inter, sans-serif' : '10px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isHov ? '#ffffff' : 'rgba(148, 163, 184, 0.85)';

        // Text shadow for readability
        if (isHov) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
          ctx.shadowBlur = 4;
        }
        ctx.fillText(node.title.length > 24 ? node.title.substring(0, 22) + '…' : node.title, node.x, node.y + radius + 6);
        ctx.shadowBlur = 0;

        // Type badge
        if (isHov) {
          const badge = isChat ? '💬 Chat' : isTask ? '⚡ Task' : isDiagram ? '🖼 Board' : '📄 Note';
          ctx.font = '9px Inter, sans-serif';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.6)';
          ctx.fillText(badge, node.x, node.y + radius + 22);
        }
      }

      ctx.restore();
      ctx.restore();

      animFrameRef.current = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [nodes, links]); // Only re-init on data changes, NOT on hover/zoom

  // Helper: lighten a hex color
  function lighten(hex: string, percent: number): string {
    const num = parseInt(hex.replace('#', ''), 16);
    const r = Math.min(255, (num >> 16) + percent);
    const g = Math.min(255, ((num >> 8) & 0x00FF) + percent);
    const b = Math.min(255, (num & 0x0000FF) + percent);
    return `rgb(${r}, ${g}, ${b})`;
  }

  // Convert screen coords to simulation coords
  const screenToSim = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - panRef.current.x) / zoomRef.current,
      y: (clientY - rect.top - panRef.current.y) / zoomRef.current,
    };
  }, []);

  const findNodeAt = useCallback((sx: number, sy: number): SimNode | null => {
    // Search in reverse so top-drawn nodes are hit first
    for (let i = simNodesRef.current.length - 1; i >= 0; i--) {
      const n = simNodesRef.current[i];
      const dist = Math.sqrt((n.x - sx) ** 2 + (n.y - sy) ** 2);
      if (dist <= 18) return n;
    }
    return null;
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToSim(e.clientX, e.clientY);

    // If dragging a node
    if (isDraggingRef.current && dragNodeRef.current) {
      dragNodeRef.current.x = x;
      dragNodeRef.current.y = y;
      dragNodeRef.current.vx = 0;
      dragNodeRef.current.vy = 0;
      return;
    }

    // If panning
    if (isPanningRef.current) {
      const dx = e.clientX - panStartRef.current.x;
      const dy = e.clientY - panStartRef.current.y;
      const newPan = {
        x: panStartRef.current.panX + dx,
        y: panStartRef.current.panY + dy,
      };
      panRef.current = newPan;
      setPan(newPan);
      return;
    }

    // Hover detection
    const found = findNodeAt(x, y);
    if (found !== hoveredNodeRef.current) {
      hoveredNodeRef.current = found;
      setHoveredNodeState(found);
      const canvas = canvasRef.current;
      if (canvas) canvas.style.cursor = found ? 'pointer' : 'grab';
    }
  }, [screenToSim, findNodeAt]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = screenToSim(e.clientX, e.clientY);
    mouseDownPosRef.current = { x: e.clientX, y: e.clientY };

    const found = findNodeAt(x, y);
    if (found) {
      isDraggingRef.current = true;
      dragNodeRef.current = found;
      found.pinned = true;
      found.vx = 0;
      found.vy = 0;
      const canvas = canvasRef.current;
      if (canvas) canvas.style.cursor = 'grabbing';
    } else {
      // Start panning
      isPanningRef.current = true;
      panStartRef.current = { x: e.clientX, y: e.clientY, panX: panRef.current.x, panY: panRef.current.y };
      const canvas = canvasRef.current;
      if (canvas) canvas.style.cursor = 'grabbing';
    }
  }, [screenToSim, findNodeAt]);

  const handleMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    // Detect click (not drag) on a node
    if (dragNodeRef.current && mouseDownPosRef.current) {
      const dx = e.clientX - mouseDownPosRef.current.x;
      const dy = e.clientY - mouseDownPosRef.current.y;
      const moved = Math.sqrt(dx * dx + dy * dy);

      if (moved < 5 && dragNodeRef.current.status !== 'missing') {
        // This was a click, not a drag — navigate
        onSelectNode(dragNodeRef.current.filename);
      }
    }

    if (dragNodeRef.current) {
      dragNodeRef.current.pinned = false;
    }
    isDraggingRef.current = false;
    dragNodeRef.current = null;
    isPanningRef.current = false;
    mouseDownPosRef.current = null;

    const canvas = canvasRef.current;
    if (canvas) canvas.style.cursor = hoveredNodeRef.current ? 'pointer' : 'grab';
  }, [onSelectNode]);

  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.08 : 0.08;
    setZoom(z => {
      const newZ = Math.max(0.3, Math.min(2.5, z + delta));
      zoomRef.current = newZ;
      return newZ;
    });
  }, []);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/95 overflow-hidden p-6 relative">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 z-10">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Network className="w-5 h-5 text-emerald-400" />
            Network Graph
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Drag nodes to rearrange • Click to open • Scroll to zoom • Drag canvas to pan
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
          <button
            onClick={() => { const z = Math.min(zoomRef.current + 0.2, 2.5); zoomRef.current = z; setZoom(z); }}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <span className="text-xs text-slate-500 font-mono min-w-[3ch] text-center">{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => { const z = Math.max(zoomRef.current - 0.2, 0.3); zoomRef.current = z; setZoom(z); }}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-slate-800"></div>
          <button
            onClick={() => { zoomRef.current = 1; setZoom(1); panRef.current = { x: 0, y: 0 }; setPan({ x: 0, y: 0 }); }}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            title="Reset View"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="flex-1 rounded-2xl border border-slate-800/80 bg-slate-900/30 overflow-hidden relative"
      >
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            if (dragNodeRef.current) dragNodeRef.current.pinned = false;
            isDraggingRef.current = false;
            dragNodeRef.current = null;
            isPanningRef.current = false;
            hoveredNodeRef.current = null;
            setHoveredNodeState(null);
          }}
          onWheel={handleWheel}
          style={{ width: '100%', height: '100%', cursor: 'grab' }}
        />

        {/* Legend */}
        <div className="absolute bottom-4 left-4 p-3 bg-slate-950/90 border border-slate-800 rounded-xl backdrop-blur-md text-[11px] space-y-1.5 pointer-events-none">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500 shadow-sm shadow-purple-500/50"></span>
            <span className="text-slate-400">Notes</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-sm shadow-violet-500/50"></span>
            <span className="text-slate-400">Diagrams & Whiteboards</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/50"></span>
            <span className="text-slate-400">Tasks (Active)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50"></span>
            <span className="text-slate-400">Tasks (Done)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-600"></span>
            <span className="text-slate-400">Unlinked / Missing</span>
          </div>
        </div>

        {/* Hover Tooltip */}
        {hoveredNodeState && (
          <div className="absolute top-4 right-4 p-3 bg-slate-950/95 border border-purple-500/30 rounded-xl shadow-2xl backdrop-blur-md text-xs space-y-1.5 pointer-events-none animate-fade-in max-w-[220px]">
            <div className="font-semibold text-white flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-purple-400" />
              {hoveredNodeState.title}
            </div>
            <p className="text-slate-500 font-mono text-[10px]">{hoveredNodeState.filename}</p>
            <div className="flex gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 font-mono text-[10px]">
                {hoveredNodeState.type}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                {hoveredNodeState.status}
              </span>
            </div>
            <p className="text-cyan-400/70 text-[10px] pt-0.5">Click to open →</p>
          </div>
        )}
      </div>
    </div>
  );
};
