import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  PenTool,
  Square,
  Circle,
  ArrowRight,
  Type,
  Eraser,
  Trash2,
  Download,
  Save,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import { useExtensionsStore } from '../../../store/extensionsStore';
import { useIDEStore } from '../../../store';
import { cn } from '../../../lib/utils';
import { v4 as uuidv4 } from 'uuid';

type Tool = 'pen' | 'rect' | 'circle' | 'arrow' | 'text' | 'eraser';

interface CanvasItem {
  id: string;
  type: Tool;
  x: number;
  y: number;
  width?: number;
  height?: number;
  points?: { x: number; y: number }[];
  text?: string;
  color: string;
  strokeWidth: number;
}

export function WhiteboardModal() {
  const { activeWhiteboardOpen, toggleWhiteboard } = useExtensionsStore();
  const { addFile } = useIDEStore();

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState('#A855F7');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [items, setItems] = useState<CanvasItem[]>([
    {
      id: 'demo-rect',
      type: 'rect',
      x: 100,
      y: 80,
      width: 220,
      height: 120,
      color: '#3B82F6',
      strokeWidth: 3,
    },
    {
      id: 'demo-text1',
      type: 'text',
      x: 120,
      y: 130,
      text: 'Frontend: Float Studio (React 19)',
      color: '#FFFFFF',
      strokeWidth: 1,
    },
    {
      id: 'demo-arrow',
      type: 'arrow',
      x: 320,
      y: 140,
      width: 120,
      height: 0,
      color: '#10B981',
      strokeWidth: 3,
    },
    {
      id: 'demo-rect2',
      type: 'rect',
      x: 440,
      y: 80,
      width: 220,
      height: 120,
      color: '#8B5CF6',
      strokeWidth: 3,
    },
    {
      id: 'demo-text2',
      type: 'text',
      x: 460,
      y: 130,
      text: 'AI Agent & Model Router',
      color: '#FFFFFF',
      strokeWidth: 1,
    },
  ]);

  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPoints, setCurrentPoints] = useState<{ x: number; y: number }[]>([]);
  const [startPos, setStartPos] = useState<{ x: number; y: number } | null>(null);
  const [savedNotification, setSavedNotification] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw background grid
    ctx.strokeStyle = '#1F2937';
    ctx.lineWidth = 0.5;
    const gridSize = 30;
    for (let x = 0; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Render stored items
    for (const item of items) {
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = item.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (item.type === 'pen' && item.points && item.points.length > 1) {
        ctx.beginPath();
        ctx.moveTo(item.points[0].x, item.points[0].y);
        for (let i = 1; i < item.points.length; i++) {
          ctx.lineTo(item.points[i].x, item.points[i].y);
        }
        ctx.stroke();
      } else if (item.type === 'rect') {
        ctx.strokeRect(item.x, item.y, item.width || 0, item.height || 0);
      } else if (item.type === 'circle') {
        ctx.beginPath();
        const r = Math.abs((item.width || 50) / 2);
        ctx.arc(item.x + r, item.y + r, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (item.type === 'arrow') {
        ctx.beginPath();
        ctx.moveTo(item.x, item.y);
        const toX = item.x + (item.width || 0);
        const toY = item.y + (item.height || 0);
        ctx.lineTo(toX, toY);
        ctx.stroke();
        // Arrow head
        const angle = Math.atan2(toY - item.y, toX - item.x);
        ctx.beginPath();
        ctx.moveTo(toX, toY);
        ctx.lineTo(toX - 12 * Math.cos(angle - Math.PI / 6), toY - 12 * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(toX, toY);
        ctx.lineTo(toX - 12 * Math.cos(angle + Math.PI / 6), toY - 12 * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (item.type === 'text') {
        ctx.font = '13px monospace';
        ctx.fillText(item.text || '', item.x, item.y);
      }
    }

    // Render current active drawing stroke
    if (tool === 'pen' && currentPoints.length > 1) {
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeWidth;
      ctx.beginPath();
      ctx.moveTo(currentPoints[0].x, currentPoints[0].y);
      for (let i = 1; i < currentPoints.length; i++) {
        ctx.lineTo(currentPoints[i].x, currentPoints[i].y);
      }
      ctx.stroke();
    }
  }, [items, currentPoints, tool, color, strokeWidth]);

  useEffect(() => {
    if (activeWhiteboardOpen) {
      redraw();
    }
  }, [items, currentPoints, activeWhiteboardOpen, redraw]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    setIsDrawing(true);
    setStartPos({ x, y });

    if (tool === 'pen') {
      setCurrentPoints([{ x, y }]);
    } else if (tool === 'text') {
      const text = prompt('Enter annotation or label:');
      if (text) {
        setItems([
          ...items,
          {
            id: uuidv4(),
            type: 'text',
            x,
            y,
            text,
            color,
            strokeWidth,
          },
        ]);
      }
      setIsDrawing(false);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (tool === 'pen') {
      setCurrentPoints((prev) => [...prev, { x, y }]);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !startPos) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (tool === 'pen') {
      if (currentPoints.length > 1) {
        setItems([
          ...items,
          {
            id: uuidv4(),
            type: 'pen',
            x: startPos.x,
            y: startPos.y,
            points: currentPoints,
            color,
            strokeWidth,
          },
        ]);
      }
      setCurrentPoints([]);
    } else if (tool === 'rect') {
      setItems([
        ...items,
        {
          id: uuidv4(),
          type: 'rect',
          x: Math.min(startPos.x, x),
          y: Math.min(startPos.y, y),
          width: Math.abs(x - startPos.x),
          height: Math.abs(y - startPos.y),
          color,
          strokeWidth,
        },
      ]);
    } else if (tool === 'circle') {
      setItems([
        ...items,
        {
          id: uuidv4(),
          type: 'circle',
          x: Math.min(startPos.x, x),
          y: Math.min(startPos.y, y),
          width: Math.abs(x - startPos.x),
          height: Math.abs(y - startPos.y),
          color,
          strokeWidth,
        },
      ]);
    } else if (tool === 'arrow') {
      setItems([
        ...items,
        {
          id: uuidv4(),
          type: 'arrow',
          x: startPos.x,
          y: startPos.y,
          width: x - startPos.x,
          height: y - startPos.y,
          color,
          strokeWidth,
        },
      ]);
    }

    setIsDrawing(false);
    setStartPos(null);
  };

  const handleSaveToWorkspace = () => {
    const json = JSON.stringify(items, null, 2);
    addFile(null, {
      id: uuidv4(),
      name: 'architecture-whiteboard.json',
      type: 'file',
      content: json,
    });
    setSavedNotification(true);
    setTimeout(() => setSavedNotification(false), 2000);
  };

  if (!activeWhiteboardOpen) return null;

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className="relative w-full max-w-5xl h-[85vh] bg-[#090D11] border border-[#30363D] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#C9D1D9]">
        {/* Toolbar Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] bg-[#010409]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-purple-500/20 text-purple-400 flex items-center justify-center">
              <PenTool size={13} />
            </div>
            <span className="font-semibold text-sm text-white flex items-center gap-2">
              tldraw Infinite Whiteboard
              <span className="text-[10px] text-purple-400 font-mono bg-purple-950/60 px-1.5 py-0.2 rounded border border-purple-800/40">
                Extension
              </span>
            </span>
          </div>

          {/* Canvas Tools */}
          <div className="flex items-center gap-1 bg-[#12171F] p-1 rounded-xl border border-[#30363D]">
            <ToolButton active={tool === 'pen'} onClick={() => setTool('pen')} icon={PenTool} title="Pen tool" />
            <ToolButton active={tool === 'rect'} onClick={() => setTool('rect')} icon={Square} title="Rectangle" />
            <ToolButton active={tool === 'circle'} onClick={() => setTool('circle')} icon={Circle} title="Circle" />
            <ToolButton active={tool === 'arrow'} onClick={() => setTool('arrow')} icon={ArrowRight} title="Arrow" />
            <ToolButton active={tool === 'text'} onClick={() => setTool('text')} icon={Type} title="Text Annotation" />

            <div className="h-4 w-[1px] bg-[#30363D] mx-1" />

            {/* Colors */}
            {['#A855F7', '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#FFFFFF'].map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={cn(
                  'w-4 h-4 rounded-full border transition-transform',
                  color === c ? 'scale-125 border-white' : 'border-transparent'
                )}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setItems([])}
              className="p-1.5 text-[#8B949E] hover:text-red-400 hover:bg-white/5 rounded transition-colors"
              title="Clear Canvas"
            >
              <Trash2 size={14} />
            </button>
            <button
              onClick={handleSaveToWorkspace}
              className="flex items-center gap-1.5 px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-xs font-medium transition-colors"
            >
              <Save size={13} />
              {savedNotification ? 'Saved to Workspace!' : 'Save Diagram'}
            </button>
            <button
              onClick={toggleWhiteboard}
              className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/5 rounded transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Canvas Area */}
        <div className="flex-1 relative overflow-hidden bg-[#0A0D12]">
          <canvas
            ref={canvasRef}
            width={1200}
            height={800}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            className="w-full h-full cursor-crosshair"
          />
        </div>
      </div>
    </div>
  );
}

function ToolButton({
  active,
  onClick,
  icon: Icon,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: any;
  title: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'p-1.5 rounded-lg transition-colors',
        active ? 'bg-purple-600 text-white shadow-sm' : 'text-[#8B949E] hover:text-white hover:bg-white/5'
      )}
      title={title}
    >
      <Icon size={14} />
    </button>
  );
}
