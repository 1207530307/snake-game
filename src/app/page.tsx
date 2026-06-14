'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

type Position = { x: number; y: number }
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
type GameState = 'idle' | 'playing' | 'gameover'

const GRID_SIZE = 20
const INITIAL_SPEED = 150
const SPEED_INCREMENT = 2
const MIN_SPEED = 60

const DIRECTION_MAP: Record<string, Direction> = {
  w: 'UP', W: 'UP', ArrowUp: 'UP',
  s: 'DOWN', S: 'DOWN', ArrowDown: 'DOWN',
  a: 'LEFT', A: 'LEFT', ArrowLeft: 'LEFT',
  d: 'RIGHT', D: 'RIGHT', ArrowRight: 'RIGHT',
}

const OPPOSITE: Record<Direction, Direction> = {
  UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT',
}

// Cyberpunk color palette
const CYBER = {
  bgDeep: '#07000d',
  bgMid: '#0d001a',
  gridLine: 'rgba(0, 255, 255, 0.07)',
  gridLineBright: 'rgba(0, 255, 255, 0.15)',
  snakeHead: '#00ffcc',
  snakeHeadGlow: 'rgba(0, 255, 204, 0.5)',
  snakeBody: '#00ccaa',
  snakeBodyEnd: '#7b2ff7',
  food: '#ff00aa',
  foodGlow: 'rgba(255, 0, 170, 0.4)',
  foodInner: 'rgba(255, 255, 255, 0.35)',
  border: 'rgba(0, 255, 255, 0.25)',
  borderGlow: 'rgba(0, 255, 255, 0.08)',
  scanline: 'rgba(0, 0, 0, 0.06)',
  eyeColor: '#07000d',
}

function getRandomPosition(snake: Position[]): Position {
  let pos: Position
  do {
    pos = {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    }
  } while (snake.some((s) => s.x === pos.x && s.y === pos.y))
  return pos
}

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [gameState, setGameState] = useState<GameState>('idle')
  const [score, setScore] = useState(0)
  const [highScore, setHighScore] = useState(0)
  const [speed, setSpeed] = useState(INITIAL_SPEED)
  const [canvasSize, setCanvasSize] = useState(480)

  const snakeRef = useRef<Position[]>([{ x: 10, y: 10 }])
  const directionRef = useRef<Direction>('RIGHT')
  const nextDirectionRef = useRef<Direction>('RIGHT')
  const foodRef = useRef<Position>({ x: 15, y: 10 })
  const gameStateRef = useRef<GameState>('idle')
  const scoreRef = useRef(0)
  const speedRef = useRef(INITIAL_SPEED)
  const lastTimeRef = useRef(0)
  const animFrameRef = useRef<number>(0)
  const gameLoopRef = useRef<((timestamp: number) => void) | null>(null)
  const canvasSizeRef = useRef(480)

  // Sync refs
  useEffect(() => { gameStateRef.current = gameState }, [gameState])
  useEffect(() => { speedRef.current = speed }, [speed])
  useEffect(() => { canvasSizeRef.current = canvasSize }, [canvasSize])

  // Responsive canvas sizing
  useEffect(() => {
    function updateSize() {
      const vw = window.innerWidth
      const vh = window.innerHeight
      // Reserve space for header, score panel, controls, footer (~280px)
      const availableHeight = vh - 280
      const availableWidth = vw - 48 // 24px padding each side
      const maxSize = Math.min(availableWidth, availableHeight, 800)
      const size = Math.max(280, Math.floor(maxSize / GRID_SIZE) * GRID_SIZE)
      setCanvasSize(size)
      canvasSizeRef.current = size
    }
    updateSize()
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [])

  const cellSize = canvasSize / GRID_SIZE

  const drawGame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cs = canvasSizeRef.current
    const cell = cs / GRID_SIZE
    const snake = snakeRef.current
    const food = foodRef.current

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, cs, cs)
    bgGrad.addColorStop(0, CYBER.bgDeep)
    bgGrad.addColorStop(0.5, CYBER.bgMid)
    bgGrad.addColorStop(1, CYBER.bgDeep)
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, cs, cs)

    // Cyberpunk grid lines
    for (let i = 0; i <= GRID_SIZE; i++) {
      const isMajor = i % 5 === 0
      ctx.strokeStyle = isMajor ? CYBER.gridLineBright : CYBER.gridLine
      ctx.lineWidth = isMajor ? 1 : 0.5
      ctx.beginPath()
      ctx.moveTo(i * cell, 0)
      ctx.lineTo(i * cell, cs)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i * cell)
      ctx.lineTo(cs, i * cell)
      ctx.stroke()
    }

    // Scanline effect
    for (let y = 0; y < cs; y += 3) {
      ctx.fillStyle = CYBER.scanline
      ctx.fillRect(0, y, cs, 1)
    }

    // Food with neon glow
    const fcx = food.x * cell + cell / 2
    const fcy = food.y * cell + cell / 2
    const glowR = cell * 2
    const foodGlow = ctx.createRadialGradient(fcx, fcy, 0, fcx, fcy, glowR)
    foodGlow.addColorStop(0, CYBER.foodGlow)
    foodGlow.addColorStop(1, 'rgba(255, 0, 170, 0)')
    ctx.fillStyle = foodGlow
    ctx.fillRect(fcx - glowR, fcy - glowR, glowR * 2, glowR * 2)

    // Food body (diamond shape for cyberpunk)
    ctx.fillStyle = CYBER.food
    ctx.beginPath()
    ctx.moveTo(fcx, food.y * cell + 2)
    ctx.lineTo(food.x * cell + cell - 2, fcy)
    ctx.lineTo(fcx, food.y * cell + cell - 2)
    ctx.lineTo(food.x * cell + 2, fcy)
    ctx.closePath()
    ctx.fill()

    // Food inner glow
    ctx.fillStyle = CYBER.foodInner
    ctx.beginPath()
    ctx.arc(fcx, fcy, cell * 0.2, 0, Math.PI * 2)
    ctx.fill()

    // Snake
    snake.forEach((segment, index) => {
      const isHead = index === 0
      const x = segment.x * cell
      const y = segment.y * cell

      if (isHead) {
        // Head glow
        const hcx = x + cell / 2
        const hcy = y + cell / 2
        const headGlow = ctx.createRadialGradient(hcx, hcy, 0, hcx, hcy, cell * 1.5)
        headGlow.addColorStop(0, CYBER.snakeHeadGlow)
        headGlow.addColorStop(1, 'rgba(0, 255, 204, 0)')
        ctx.fillStyle = headGlow
        ctx.fillRect(hcx - cell * 1.5, hcy - cell * 1.5, cell * 3, cell * 3)

        // Head body
        ctx.fillStyle = CYBER.snakeHead
        ctx.shadowColor = CYBER.snakeHead
        ctx.shadowBlur = 12
        ctx.beginPath()
        ctx.roundRect(x + 1, y + 1, cell - 2, cell - 2, Math.max(1, cell * 0.25))
        ctx.fill()
        ctx.shadowBlur = 0

        // Eyes
        ctx.fillStyle = CYBER.eyeColor
        const dir = directionRef.current
        const eyeSize = Math.max(2, cell * 0.12)
        const eyeOffset = cell * 0.2
        const eyeSideOffset = cell * 0.25
        let eye1X = hcx, eye1Y = hcy, eye2X = hcx, eye2Y = hcy

        switch (dir) {
          case 'RIGHT':
            eye1X = x + cell - eyeOffset; eye1Y = y + eyeSideOffset
            eye2X = x + cell - eyeOffset; eye2Y = y + cell - eyeSideOffset
            break
          case 'LEFT':
            eye1X = x + eyeOffset; eye1Y = y + eyeSideOffset
            eye2X = x + eyeOffset; eye2Y = y + cell - eyeSideOffset
            break
          case 'UP':
            eye1X = x + eyeSideOffset; eye1Y = y + eyeOffset
            eye2X = x + cell - eyeSideOffset; eye2Y = y + eyeOffset
            break
          case 'DOWN':
            eye1X = x + eyeSideOffset; eye1Y = y + cell - eyeOffset
            eye2X = x + cell - eyeSideOffset; eye2Y = y + cell - eyeOffset
            break
        }
        ctx.beginPath()
        ctx.arc(eye1X, eye1Y, eyeSize, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(eye2X, eye2Y, eyeSize, 0, Math.PI * 2)
        ctx.fill()
      } else {
        // Body gradient from cyan to purple
        const t = index / Math.max(1, snake.length - 1)
        const r = Math.round(0 + t * 123)
        const g = Math.round(204 - t * 157)
        const b = Math.round(170 + t * 77)
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
        ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.5)`
        ctx.shadowBlur = 6
        ctx.beginPath()
        ctx.roundRect(x + 2, y + 2, cell - 4, cell - 4, Math.max(1, cell * 0.15))
        ctx.fill()
        ctx.shadowBlur = 0

        // Circuit pattern on body
        if (cell > 14 && index % 2 === 0) {
          ctx.strokeStyle = `rgba(255, 255, 255, 0.12)`
          ctx.lineWidth = 0.5
          ctx.beginPath()
          ctx.moveTo(x + cell * 0.3, y + cell / 2)
          ctx.lineTo(x + cell * 0.7, y + cell / 2)
          ctx.stroke()
        }
      }
    })

    // Neon border
    ctx.strokeStyle = CYBER.border
    ctx.lineWidth = 2
    ctx.shadowColor = CYBER.border
    ctx.shadowBlur = 10
    ctx.strokeRect(0, 0, cs, cs)
    ctx.shadowBlur = 0

    // Corner accents
    const cornerLen = cell * 1.5
    ctx.strokeStyle = '#00ffff'
    ctx.lineWidth = 2
    ctx.shadowColor = '#00ffff'
    ctx.shadowBlur = 8
    // Top-left
    ctx.beginPath()
    ctx.moveTo(0, cornerLen); ctx.lineTo(0, 0); ctx.lineTo(cornerLen, 0)
    ctx.stroke()
    // Top-right
    ctx.beginPath()
    ctx.moveTo(cs - cornerLen, 0); ctx.lineTo(cs, 0); ctx.lineTo(cs, cornerLen)
    ctx.stroke()
    // Bottom-left
    ctx.beginPath()
    ctx.moveTo(0, cs - cornerLen); ctx.lineTo(0, cs); ctx.lineTo(cornerLen, cs)
    ctx.stroke()
    // Bottom-right
    ctx.beginPath()
    ctx.moveTo(cs - cornerLen, cs); ctx.lineTo(cs, cs); ctx.lineTo(cs, cs - cornerLen)
    ctx.stroke()
    ctx.shadowBlur = 0
  }, [])

  const tick = useCallback((timestamp: number) => {
    if (gameStateRef.current !== 'playing') return

    if (!lastTimeRef.current) lastTimeRef.current = timestamp
    const elapsed = timestamp - lastTimeRef.current

    if (elapsed >= speedRef.current) {
      lastTimeRef.current = timestamp
      directionRef.current = nextDirectionRef.current

      const snake = snakeRef.current
      const head = { ...snake[0] }

      switch (directionRef.current) {
        case 'UP': head.y--; break
        case 'DOWN': head.y++; break
        case 'LEFT': head.x--; break
        case 'RIGHT': head.x++; break
      }

      if (head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE) {
        setGameState('gameover')
        setHighScore((prev) => Math.max(prev, scoreRef.current))
        drawGame()
        return
      }

      if (snake.some((s) => s.x === head.x && s.y === head.y)) {
        setGameState('gameover')
        setHighScore((prev) => Math.max(prev, scoreRef.current))
        drawGame()
        return
      }

      const newSnake = [head, ...snake]

      if (head.x === foodRef.current.x && head.y === foodRef.current.y) {
        scoreRef.current += 10
        setScore(scoreRef.current)
        foodRef.current = getRandomPosition(newSnake)
        const newSpeed = Math.max(MIN_SPEED, INITIAL_SPEED - Math.floor(scoreRef.current / 10) * SPEED_INCREMENT)
        setSpeed(newSpeed)
      } else {
        newSnake.pop()
      }

      snakeRef.current = newSnake
      drawGame()
    }

    animFrameRef.current = requestAnimationFrame((ts) => {
      gameLoopRef.current?.(ts)
    })
  }, [drawGame])

  useEffect(() => { gameLoopRef.current = tick }, [tick])

  const startGame = useCallback(() => {
    const initialSnake = [{ x: 10, y: 10 }]
    snakeRef.current = initialSnake
    directionRef.current = 'RIGHT'
    nextDirectionRef.current = 'RIGHT'
    foodRef.current = getRandomPosition(initialSnake)
    scoreRef.current = 0
    setScore(0)
    setSpeed(INITIAL_SPEED)
    setGameState('playing')
    lastTimeRef.current = 0

    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    animFrameRef.current = requestAnimationFrame((ts) => {
      gameLoopRef.current?.(ts)
    })
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const newDir = DIRECTION_MAP[e.key]
      if (!newDir) return
      e.preventDefault()

      if (gameStateRef.current === 'idle') {
        startGame()
        nextDirectionRef.current = newDir
        return
      }
      if (gameStateRef.current !== 'playing') return
      if (OPPOSITE[newDir] === directionRef.current) return
      nextDirectionRef.current = newDir
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [startGame])

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    }
  }, [])

  // Redraw when canvas size changes
  useEffect(() => {
    drawGame()
  }, [drawGame, canvasSize])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-3 sm:p-4 relative overflow-hidden"
      style={{
        background: 'linear-gradient(135deg, #07000d 0%, #0d0020 30%, #1a0033 50%, #0d0020 70%, #07000d 100%)',
      }}
    >
      {/* Animated background grid overlay */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: `
            linear-gradient(0deg, transparent 49.5%, rgba(0,255,255,0.5) 49.5%, rgba(0,255,255,0.5) 50.5%, transparent 50.5%),
            linear-gradient(90deg, transparent 49.5%, rgba(0,255,255,0.5) 49.5%, rgba(0,255,255,0.5) 50.5%, transparent 50.5%)
          `,
          backgroundSize: '60px 60px',
        }}
      />

      {/* Scanline overlay */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.015]"
        style={{
          background: 'repeating-linear-gradient(0deg, transparent, transparent 2px, rgba(0,0,0,0.8) 2px, rgba(0,0,0,0.8) 4px)',
        }}
      />

      {/* Header */}
      <div className="mb-4 sm:mb-6 text-center relative z-10">
        <h1 className="text-3xl sm:text-4xl font-bold mb-1 tracking-widest"
          style={{
            color: '#00ffcc',
            textShadow: '0 0 10px rgba(0,255,204,0.5), 0 0 30px rgba(0,255,204,0.2)',
            fontFamily: 'monospace',
          }}
        >
          {'// SNAKE.EXE'}
        </h1>
        <p className="text-cyan-300/50 text-xs sm:text-sm font-mono tracking-wider">
          WASD / ARROW KEYS TO NAVIGATE
        </p>
      </div>

      {/* Score Panel */}
      <div className="flex gap-2 sm:gap-3 mb-3 sm:mb-4 relative z-10">
        <Card className="border-cyan-500/20 backdrop-blur-sm"
          style={{ background: 'rgba(0, 20, 40, 0.6)' }}>
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-cyan-400/70 text-[10px] sm:text-xs font-mono uppercase tracking-wider">Score</div>
            <Badge
              className="text-sm sm:text-lg font-bold font-mono px-2 sm:px-3 border"
              style={{
                background: 'rgba(0, 255, 204, 0.1)',
                color: '#00ffcc',
                borderColor: 'rgba(0, 255, 204, 0.3)',
                textShadow: '0 0 8px rgba(0,255,204,0.5)',
              }}
            >
              {score}
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-fuchsia-500/20 backdrop-blur-sm"
          style={{ background: 'rgba(20, 0, 40, 0.6)' }}>
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-fuchsia-400/70 text-[10px] sm:text-xs font-mono uppercase tracking-wider">Best</div>
            <Badge
              className="text-sm sm:text-lg font-bold font-mono px-2 sm:px-3 border"
              style={{
                background: 'rgba(255, 0, 170, 0.1)',
                color: '#ff00aa',
                borderColor: 'rgba(255, 0, 170, 0.3)',
                textShadow: '0 0 8px rgba(255,0,170,0.5)',
              }}
            >
              {highScore}
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-violet-500/20 backdrop-blur-sm"
          style={{ background: 'rgba(15, 0, 40, 0.6)' }}>
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-violet-400/70 text-[10px] sm:text-xs font-mono uppercase tracking-wider">Speed</div>
            <Badge
              className="text-sm sm:text-lg font-bold font-mono px-2 sm:px-3 border"
              style={{
                background: 'rgba(139, 92, 246, 0.1)',
                color: '#a78bfa',
                borderColor: 'rgba(139, 92, 246, 0.3)',
                textShadow: '0 0 8px rgba(139,92,246,0.5)',
              }}
            >
              {Math.round(((INITIAL_SPEED - speed) / (INITIAL_SPEED - MIN_SPEED)) * 100)}%
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Game Board */}
      <div ref={containerRef} className="relative z-10">
        <div
          className="p-1 sm:p-1.5 rounded-lg"
          style={{
            background: 'rgba(0, 10, 20, 0.5)',
            border: '1px solid rgba(0, 255, 255, 0.15)',
            boxShadow: '0 0 30px rgba(0, 255, 255, 0.05), inset 0 0 30px rgba(0, 0, 0, 0.3)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasSize}
            height={canvasSize}
            className="rounded block"
            style={{
              width: canvasSize,
              height: canvasSize,
              maxWidth: 'calc(100vw - 48px)',
              maxHeight: 'calc(100vh - 280px)',
              aspectRatio: '1 / 1',
            }}
          />
        </div>

        {/* Overlays */}
        {gameState === 'idle' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg"
            style={{
              background: 'rgba(7, 0, 13, 0.8)',
              backdropFilter: 'blur(4px)',
            }}
          >
            <div className="text-center">
              <div className="text-5xl sm:text-6xl mb-4"
                style={{ filter: 'drop-shadow(0 0 20px rgba(0,255,204,0.5))' }}
              >
                🐍
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-mono mb-2 tracking-wider"
                style={{
                  color: '#00ffcc',
                  textShadow: '0 0 10px rgba(0,255,204,0.5), 0 0 30px rgba(0,255,204,0.2)',
                }}
              >
                READY TO JACK IN?
              </h2>
              <p className="text-cyan-300/40 mb-6 text-xs sm:text-sm font-mono">
                PRESS DIRECTION KEY OR CLICK START
              </p>
              <Button
                onClick={startGame}
                size="lg"
                className="font-mono font-semibold px-6 sm:px-8 py-3 text-base sm:text-lg rounded-lg transition-all hover:scale-105 active:scale-95 border"
                style={{
                  background: 'linear-gradient(135deg, rgba(0,255,204,0.15), rgba(0,255,204,0.05))',
                  color: '#00ffcc',
                  borderColor: 'rgba(0,255,204,0.4)',
                  boxShadow: '0 0 20px rgba(0,255,204,0.2), inset 0 0 20px rgba(0,255,204,0.05)',
                  textShadow: '0 0 8px rgba(0,255,204,0.5)',
                }}
              >
                ▶ INITIALIZE
              </Button>
            </div>
          </div>
        )}

        {gameState === 'gameover' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg"
            style={{
              background: 'rgba(7, 0, 13, 0.85)',
              backdropFilter: 'blur(6px)',
            }}
          >
            <div className="text-center">
              <div className="text-5xl sm:text-6xl mb-4"
                style={{ filter: 'drop-shadow(0 0 20px rgba(255,0,170,0.6))' }}
              >
                ☠️
              </div>
              <h2 className="text-xl sm:text-2xl font-bold font-mono mb-2 tracking-wider"
                style={{
                  color: '#ff00aa',
                  textShadow: '0 0 10px rgba(255,0,170,0.5), 0 0 30px rgba(255,0,170,0.2)',
                }}
              >
                SYSTEM CRASH
              </h2>
              <p className="text-sm sm:text-base mb-1 font-mono"
                style={{ color: 'rgba(255,255,255,0.6)' }}
              >
                SCORE: <span style={{ color: '#00ffcc', textShadow: '0 0 8px rgba(0,255,204,0.5)', fontWeight: 'bold' }}>{score}</span>
              </p>
              {score >= highScore && score > 0 && (
                <p className="text-xs sm:text-sm mb-4 font-mono font-semibold animate-pulse"
                  style={{
                    color: '#ff00aa',
                    textShadow: '0 0 10px rgba(255,0,170,0.5)',
                  }}
                >
                  ★ NEW HIGH SCORE ★
                </p>
              )}
              {score < highScore && (
                <p className="text-slate-500 text-xs sm:text-sm mb-4 font-mono">BEST: {highScore}</p>
              )}
              <Button
                onClick={startGame}
                size="lg"
                className="font-mono font-semibold px-6 sm:px-8 py-3 text-base sm:text-lg rounded-lg transition-all hover:scale-105 active:scale-95 border"
                style={{
                  background: 'linear-gradient(135deg, rgba(255,0,170,0.15), rgba(0,255,204,0.1))',
                  color: '#00ffcc',
                  borderColor: 'rgba(0,255,204,0.4)',
                  boxShadow: '0 0 20px rgba(0,255,204,0.15), inset 0 0 20px rgba(0,255,204,0.05)',
                  textShadow: '0 0 8px rgba(0,255,204,0.5)',
                }}
              >
                ↻ REBOOT
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Controls hint */}
      <div className="mt-4 sm:mt-6 flex gap-2 items-center relative z-10">
        <div className="flex flex-col items-center gap-1">
          <kbd className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded text-cyan-300/70 text-xs sm:text-sm font-mono"
            style={{
              background: 'rgba(0, 20, 40, 0.5)',
              border: '1px solid rgba(0, 255, 255, 0.15)',
              boxShadow: '0 0 8px rgba(0,255,255,0.05)',
            }}
          >W</kbd>
          <div className="flex gap-1">
            <kbd className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded text-cyan-300/70 text-xs sm:text-sm font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
                boxShadow: '0 0 8px rgba(0,255,255,0.05)',
              }}
            >A</kbd>
            <kbd className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded text-cyan-300/70 text-xs sm:text-sm font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
                boxShadow: '0 0 8px rgba(0,255,255,0.05)',
              }}
            >S</kbd>
            <kbd className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded text-cyan-300/70 text-xs sm:text-sm font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
                boxShadow: '0 0 8px rgba(0,255,255,0.05)',
              }}
            >D</kbd>
          </div>
        </div>
        <span className="text-cyan-500/30 text-xs font-mono mx-2 sm:mx-3">OR</span>
        <div className="flex flex-col items-center gap-1">
          <kbd className="px-1.5 sm:px-2 py-1 sm:py-1.5 rounded text-cyan-300/70 text-[10px] sm:text-xs font-mono"
            style={{
              background: 'rgba(0, 20, 40, 0.5)',
              border: '1px solid rgba(0, 255, 255, 0.15)',
            }}
          >↑</kbd>
          <div className="flex gap-1">
            <kbd className="px-1.5 sm:px-2 py-1 sm:py-1.5 rounded text-cyan-300/70 text-[10px] sm:text-xs font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
              }}
            >←</kbd>
            <kbd className="px-1.5 sm:px-2 py-1 sm:py-1.5 rounded text-cyan-300/70 text-[10px] sm:text-xs font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
              }}
            >↓</kbd>
            <kbd className="px-1.5 sm:px-2 py-1 sm:py-1.5 rounded text-cyan-300/70 text-[10px] sm:text-xs font-mono"
              style={{
                background: 'rgba(0, 20, 40, 0.5)',
                border: '1px solid rgba(0, 255, 255, 0.15)',
              }}
            >→</kbd>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-auto pt-6 pb-2 font-mono text-[10px] tracking-widest relative z-10"
        style={{ color: 'rgba(0, 255, 255, 0.15)' }}
      >
        CYBERPUNK SNAKE v2.0 // NEXT.JS + CANVAS
      </footer>
    </div>
  )
}
