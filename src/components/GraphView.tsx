import React, { useEffect, useRef, useState } from 'react';
import { GraphNode, GraphLink } from '../types';
import { Network, RefreshCw, ZoomIn, ZoomOut, Info } from 'lucide-react';

interface GraphViewProps {
  nodes: GraphNode[];
  links: GraphLink[];
  onSelectNode: (filename: string) => void;
}

export const GraphView: React.FC<GraphViewProps> = ({ nodes, links, onSelectNode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNode | null>(null);
  const [zoom, setZoom] = useState<number>(1);

  // Force-directed simulation positions state
  const simNodesRef = useRef<Array<GraphNode & { x: number; y: number; vx: number; vy: number }>>([]);
  const animFrameRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const dragNodeRef = useRef<(GraphNode & { x: number; y: number; vx: number; vy: number }) | null>(null);

  // Initialize simulation positions
  useEffect(() => {
    const width = 800;
    const height = 600;

    simNodesRef.current = nodes.map((node, i) => {
      const angle = (i / nodes.length) * 2 * Math.PI;
      const radius = 180 + Math.random() * 60;
      return {
        ...node,
        x: width / 2 + Math.cos(angle) * radius,
        y: height / 2 + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
    });

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Run simple force-directed simulation step loop
    const runSim = () => {
      const simNodes = simNodesRef.current;

      // 1. Repulsion between nodes
      for (let i = 0; i < simNodes.length; i++) {
        for (let j = i + 1; j < simNodes.length; j++) {
          const n1 = simNodes[i];
          const n2 = simNodes[j];
          const dx = n2.x - n1.x;
          const dy = n2.y - n1.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (dist < 250) {
            const force = (250 - dist) / dist * 0.4;
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            n1.vx -= fx;
            n1.vy -= fy;
            n2.vx += fx;
            n2.vy += fy;
          }
        }
      }

      // 2. Attraction along links
      links.forEach((link) => {
        const sourceNode = simNodes.find((n) => n.id === link.source);
        const targetNode = simNodes.find((n) => n.id === link.target);
        if (sourceNode && targetNode) {
          const dx = targetNode.x - sourceNode.x;
          const dy = targetNode.y - sourceNode.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const force = (dist - 120) * 0.03;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          sourceNode.vx += fx;
          sourceNode.vy += fy;
          targetNode.vx -= fx;
          targetNode.vy -= fy;
        }
      });

      // 3. Center gravity force
      const centerX = width / 2;
      const centerY = height / 2;
      simNodes.forEach((n) => {
        if (n !== dragNodeRef.current) {
          n.vx += (centerX - n.x) * 0.005;
          n.vy += (centerY - n.y) * 0.005;
          n.vx *= 0.85; // Damping
          n.vy *= 0.85;
          n.x += n.vx;
          n.y += n.vy;
        }
      });

      // Render onto canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.scale(zoom, zoom);

      // Render links
      links.forEach((link) => {
        const sourceNode = simNodes.find((n) => n.id === link.source);
        const targetNode = simNodes.find((n) => n.id === link.target);
        if (sourceNode && targetNode) {
          const isHoveredLink =
            hoveredNode && (hoveredNode.id === sourceNode.id || hoveredNode.id === targetNode.id);

          ctx.beginPath();
          ctx.moveTo(sourceNode.x, sourceNode.y);
          ctx.lineTo(targetNode.x, targetNode.y);
          ctx.strokeStyle = isHoveredLink ? 'rgba(56, 189, 248, 0.8)' : 'rgba(255, 255, 255, 0.12)';
          ctx.lineWidth = isHoveredLink ? 2 : 1;
          ctx.stroke();
        }
      });

      // Render nodes
      simNodes.forEach((node) => {
        const isHovered = hoveredNode?.id === node.id;
        const isTask = node.type === 'task';
        const radius = isHovered ? 14 : 10;

        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);

        if (isTask) {
          ctx.fillStyle = node.status === 'done' ? '#10b981' : '#06b6d4';
        } else {
          ctx.fillStyle = node.status === 'missing' ? '#64748b' : '#8b5cf6';
        }

        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = isHovered ? 15 : 8;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Node Title Text
        ctx.font = isHovered ? 'bold 12px Inter' : '11px Inter';
        ctx.fillStyle = isHovered ? '#ffffff' : '#94a3b8';
        ctx.textAlign = 'center';
        ctx.fillText(node.title, node.x, node.y + radius + 14);
      });

      ctx.restore();
      animFrameRef.current = requestAnimationFrame(runSim);
    };

    runSim();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [nodes, links, zoom, hoveredNode]);

  // Handle Mouse Hover & Click
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) / zoom;
    const my = (e.clientY - rect.top) / zoom;

    if (isDraggingRef.current && dragNodeRef.current) {
      dragNodeRef.current.x = mx;
      dragNodeRef.current.y = my;
      return;
    }

    const found = simNodesRef.current.find((n) => {
      const dist = Math.sqrt((n.x - mx) ** 2 + (n.y - my) ** 2);
      return dist <= 16;
    });

    setHoveredNode(found || null);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (hoveredNode) {
      const node = simNodesRef.current.find((n) => n.id === hoveredNode.id);
      if (node) {
        isDraggingRef.current = true;
        dragNodeRef.current = node;
      }
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
    dragNodeRef.current = null;
  };

  const handleClick = () => {
    if (hoveredNode && hoveredNode.status !== 'missing') {
      onSelectNode(hoveredNode.filename);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/95 overflow-hidden p-6 relative">
      {/* Header Controls */}
      <div className="flex items-center justify-between mb-4 z-10">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Network className="w-5 h-5 text-emerald-400" />
            Interactive Network Graph
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Visual map of all vault notes & tasks connected by <code className="text-emerald-300">[[WikiLinks]]</code>.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl">
          <button
            onClick={() => setZoom((z) => Math.min(z + 0.2, 2))}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.max(z - 0.2, 0.5))}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800"
            title="Reset Zoom"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="flex-1 rounded-2xl border border-slate-800/80 bg-slate-900/40 glass-panel relative overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={900}
          height={600}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onClick={handleClick}
          className="cursor-pointer max-w-full max-h-full"
        />

        {/* Floating Graph Legend */}
        <div className="absolute bottom-4 left-4 p-3 bg-slate-950/90 border border-slate-800 rounded-xl backdrop-blur-md text-xs space-y-1.5 pointer-events-none">
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-purple-500 shadow-sm shadow-purple-500/50"></span>
            <span className="text-slate-300 font-medium">Notes</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-cyan-400 shadow-sm shadow-cyan-400/50"></span>
            <span className="text-slate-300 font-medium">Tasks (In Progress / Todo)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50"></span>
            <span className="text-slate-300 font-medium">Tasks (Done)</span>
          </div>
        </div>

        {/* Hover Tooltip */}
        {hoveredNode && (
          <div className="absolute top-4 right-4 p-4 bg-slate-950/90 border border-purple-500/40 rounded-xl shadow-2xl backdrop-blur-md text-xs space-y-2 pointer-events-none max-w-xs animate-fade-in">
            <div className="flex items-center gap-2 font-bold text-white">
              <Info className="w-4 h-4 text-purple-400" />
              {hoveredNode.title}
            </div>
            <p className="text-slate-400 font-mono text-[10px]">{hoveredNode.filename}</p>
            <div className="flex gap-2">
              <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-mono">
                {hoveredNode.type}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                {hoveredNode.status}
              </span>
            </div>
            <p className="text-cyan-400 text-[11px] pt-1">Click node to open file →</p>
          </div>
        )}
      </div>
    </div>
  );
};
