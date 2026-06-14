'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

type Position = { x: number; y: number }
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
type GameState = 'idle' | 'playing' | 'gameover'

const GRID_SIZE = 20
const CELL_SIZE = 24
const CANVAS_SIZE = GRID_SIZE * CELL_SIZE
const INITIAL_SPEED = 150
const SPEED_INCREMENT = 2
const MIN_SPEED = 60

const DIRECTION_MAP: Record<string, Direction> = {
  w: 'UP',
  W: 'UP',
  ArrowUp: 'UP',
  s: 'DOWN',
  S: 'DOWN',
  ArrowDown: 'DOWN',
  a: 'LEFT',
  A: 'LEFT',
  ArrowLeft: 'LEFT',
  d: 'RIGHT',
  D: 'RIGHT',
  ArrowRight: 'RIGHT',
}

const OPPOSITE: Record<Direction, Direction> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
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
  const [gameState, setGameState] = useState<GameState>('idle')
  const [score, setScore] = useState(0)
  const [highScore, setHighScore] = useState(0)
  const [speed, setSpeed] = useState(INITIAL_SPEED)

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

  // Sync refs with state
  useEffect(() => {
    gameStateRef.current = gameState
  }, [gameState])
  useEffect(() => {
    speedRef.current = speed
  }, [speed])

  const drawGame = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const snake = snakeRef.current
    const food = foodRef.current

    // Background
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

    // Grid lines (subtle)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)'
    ctx.lineWidth = 1
    for (let i = 0; i <= GRID_SIZE; i++) {
      ctx.beginPath()
      ctx.moveTo(i * CELL_SIZE, 0)
      ctx.lineTo(i * CELL_SIZE, CANVAS_SIZE)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i * CELL_SIZE)
      ctx.lineTo(CANVAS_SIZE, i * CELL_SIZE)
      ctx.stroke()
    }

    // Food with glow
    const foodCenterX = food.x * CELL_SIZE + CELL_SIZE / 2
    const foodCenterY = food.y * CELL_SIZE + CELL_SIZE / 2
    const glowRadius = CELL_SIZE * 1.5
    const glow = ctx.createRadialGradient(
      foodCenterX, foodCenterY, 0,
      foodCenterX, foodCenterY, glowRadius
    )
    glow.addColorStop(0, 'rgba(239, 68, 68, 0.3)')
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)')
    ctx.fillStyle = glow
    ctx.fillRect(
      foodCenterX - glowRadius,
      foodCenterY - glowRadius,
      glowRadius * 2,
      glowRadius * 2
    )

    // Food body
    ctx.fillStyle = '#ef4444'
    ctx.beginPath()
    ctx.roundRect(
      food.x * CELL_SIZE + 2,
      food.y * CELL_SIZE + 2,
      CELL_SIZE - 4,
      CELL_SIZE - 4,
      4
    )
    ctx.fill()

    // Food inner highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)'
    ctx.beginPath()
    ctx.roundRect(
      food.x * CELL_SIZE + 4,
      food.y * CELL_SIZE + 4,
      CELL_SIZE / 2 - 2,
      CELL_SIZE / 2 - 2,
      2
    )
    ctx.fill()

    // Snake body
    snake.forEach((segment, index) => {
      const isHead = index === 0
      const x = segment.x * CELL_SIZE
      const y = segment.y * CELL_SIZE

      if (isHead) {
        // Head glow
        const headCenterX = x + CELL_SIZE / 2
        const headCenterY = y + CELL_SIZE / 2
        const headGlow = ctx.createRadialGradient(
          headCenterX, headCenterY, 0,
          headCenterX, headCenterY, CELL_SIZE * 1.2
        )
        headGlow.addColorStop(0, 'rgba(34, 197, 94, 0.4)')
        headGlow.addColorStop(1, 'rgba(34, 197, 94, 0)')
        ctx.fillStyle = headGlow
        ctx.fillRect(
          headCenterX - CELL_SIZE * 1.2,
          headCenterY - CELL_SIZE * 1.2,
          CELL_SIZE * 2.4,
          CELL_SIZE * 2.4
        )

        // Head
        ctx.fillStyle = '#22c55e'
        ctx.beginPath()
        ctx.roundRect(x + 1, y + 1, CELL_SIZE - 2, CELL_SIZE - 2, 6)
        ctx.fill()

        // Eyes
        ctx.fillStyle = '#0f172a'
        const dir = directionRef.current
        const eyeSize = 3
        const eyeOffset = 5
        let eye1X = x + CELL_SIZE / 2
        let eye1Y = y + CELL_SIZE / 2
        let eye2X = eye1X
        let eye2Y = eye1Y

        switch (dir) {
          case 'RIGHT':
            eye1X = x + CELL_SIZE - eyeOffset; eye1Y = y + 6
            eye2X = x + CELL_SIZE - eyeOffset; eye2Y = y + CELL_SIZE - 6
            break
          case 'LEFT':
            eye1X = x + eyeOffset; eye1Y = y + 6
            eye2X = x + eyeOffset; eye2Y = y + CELL_SIZE - 6
            break
          case 'UP':
            eye1X = x + 6; eye1Y = y + eyeOffset
            eye2X = x + CELL_SIZE - 6; eye2Y = y + eyeOffset
            break
          case 'DOWN':
            eye1X = x + 6; eye1Y = y + CELL_SIZE - eyeOffset
            eye2X = x + CELL_SIZE - 6; eye2Y = y + CELL_SIZE - eyeOffset
            break
        }
        ctx.beginPath()
        ctx.arc(eye1X, eye1Y, eyeSize, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.arc(eye2X, eye2Y, eyeSize, 0, Math.PI * 2)
        ctx.fill()
      } else {
        // Body segments with gradient
        const t = index / snake.length
        const r = Math.round(34 + t * 10)
        const g = Math.round(197 - t * 80)
        const b = Math.round(94 + t * 20)
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`
        ctx.beginPath()
        ctx.roundRect(x + 2, y + 2, CELL_SIZE - 4, CELL_SIZE - 4, 4)
        ctx.fill()

        // Subtle inner highlight
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)'
        ctx.beginPath()
        ctx.roundRect(x + 4, y + 4, CELL_SIZE / 2 - 2, CELL_SIZE / 2 - 2, 2)
        ctx.fill()
      }
    })

    // Border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.15)'
    ctx.lineWidth = 2
    ctx.strokeRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
  }, [])

  // Define gameLoop and store in ref to avoid circular reference
  const tick = useCallback((timestamp: number) => {
    if (gameStateRef.current !== 'playing') return

    if (!lastTimeRef.current) lastTimeRef.current = timestamp
    const elapsed = timestamp - lastTimeRef.current

    if (elapsed >= speedRef.current) {
      lastTimeRef.current = timestamp

      // Apply queued direction
      directionRef.current = nextDirectionRef.current

      const snake = snakeRef.current
      const head = { ...snake[0] }

      switch (directionRef.current) {
        case 'UP': head.y--; break
        case 'DOWN': head.y++; break
        case 'LEFT': head.x--; break
        case 'RIGHT': head.x++; break
      }

      // Wall collision
      if (head.x < 0 || head.x >= GRID_SIZE || head.y < 0 || head.y >= GRID_SIZE) {
        setGameState('gameover')
        setHighScore((prev) => Math.max(prev, scoreRef.current))
        drawGame()
        return
      }

      // Self collision
      if (snake.some((s) => s.x === head.x && s.y === head.y)) {
        setGameState('gameover')
        setHighScore((prev) => Math.max(prev, scoreRef.current))
        drawGame()
        return
      }

      const newSnake = [head, ...snake]

      // Food collision
      if (head.x === foodRef.current.x && head.y === foodRef.current.y) {
        scoreRef.current += 10
        setScore(scoreRef.current)
        foodRef.current = getRandomPosition(newSnake)
        // Speed up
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

  // Store the tick function in ref
  useEffect(() => {
    gameLoopRef.current = tick
  }, [tick])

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

    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
    }
    animFrameRef.current = requestAnimationFrame((ts) => {
      gameLoopRef.current?.(ts)
    })
  }, [])

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const newDir = DIRECTION_MAP[e.key]
      if (!newDir) return

      e.preventDefault()

      if (gameStateRef.current === 'idle') {
        startGame()
        // Set initial direction based on key pressed
        nextDirectionRef.current = newDir
        return
      }

      if (gameStateRef.current !== 'playing') return

      // Prevent reversing
      if (OPPOSITE[newDir] === directionRef.current) return
      nextDirectionRef.current = newDir
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [startGame])

  // Cleanup
  useEffect(() => {
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
      }
    }
  }, [])

  // Initial draw
  useEffect(() => {
    drawGame()
  }, [drawGame])

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-4">
      {/* Header */}
      <div className="mb-6 text-center">
        <h1 className="text-4xl font-bold text-white mb-1 tracking-tight">
          🐍 Snake Game
        </h1>
        <p className="text-slate-400 text-sm">Use W A S D or Arrow Keys to control</p>
      </div>

      {/* Score Panel */}
      <div className="flex gap-3 sm:gap-4 mb-4">
        <Card className="bg-slate-800/60 border-slate-700/50 backdrop-blur-sm">
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-slate-400 text-xs sm:text-sm font-medium">Score</div>
            <Badge variant="secondary" className="text-base sm:text-lg font-bold bg-emerald-500/20 text-emerald-400 border-emerald-500/30 px-2 sm:px-3">
              {score}
            </Badge>
          </CardContent>
        </Card>
        <Card className="bg-slate-800/60 border-slate-700/50 backdrop-blur-sm">
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-slate-400 text-xs sm:text-sm font-medium">Best</div>
            <Badge variant="secondary" className="text-base sm:text-lg font-bold bg-amber-500/20 text-amber-400 border-amber-500/30 px-2 sm:px-3">
              {highScore}
            </Badge>
          </CardContent>
        </Card>
        <Card className="bg-slate-800/60 border-slate-700/50 backdrop-blur-sm">
          <CardContent className="p-2 sm:p-3 flex items-center gap-2 sm:gap-3">
            <div className="text-slate-400 text-xs sm:text-sm font-medium">Speed</div>
            <Badge variant="secondary" className="text-base sm:text-lg font-bold bg-sky-500/20 text-sky-400 border-sky-500/30 px-2 sm:px-3">
              {Math.round(((INITIAL_SPEED - speed) / (INITIAL_SPEED - MIN_SPEED)) * 100)}%
            </Badge>
          </CardContent>
        </Card>
      </div>

      {/* Game Board */}
      <div className="relative">
        <Card className="bg-slate-800/40 border-slate-700/50 backdrop-blur-sm p-1 sm:p-1.5 shadow-2xl shadow-emerald-500/5">
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            className="rounded-lg block max-w-full h-auto"
            style={{ imageRendering: 'pixelated' }}
          />
        </Card>

        {/* Overlays */}
        {gameState === 'idle' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/70 backdrop-blur-sm">
            <div className="text-center">
              <div className="text-6xl mb-4">🐍</div>
              <h2 className="text-2xl font-bold text-white mb-2">Ready to Play?</h2>
              <p className="text-slate-400 mb-6 text-sm">Press any direction key or click start</p>
              <Button
                onClick={startGame}
                size="lg"
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-8 py-3 text-lg rounded-xl shadow-lg shadow-emerald-600/30 transition-all hover:scale-105 active:scale-95"
              >
                Start Game
              </Button>
            </div>
          </div>
        )}

        {gameState === 'gameover' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/80 backdrop-blur-sm">
            <div className="text-center">
              <div className="text-6xl mb-4">💀</div>
              <h2 className="text-2xl font-bold text-red-400 mb-2">Game Over!</h2>
              <p className="text-slate-300 text-lg mb-1">Score: <span className="font-bold text-emerald-400">{score}</span></p>
              {score >= highScore && score > 0 && (
                <p className="text-amber-400 text-sm mb-4 font-semibold animate-pulse">🏆 New High Score!</p>
              )}
              {score < highScore && (
                <p className="text-slate-500 text-sm mb-4">Best: {highScore}</p>
              )}
              <Button
                onClick={startGame}
                size="lg"
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-8 py-3 text-lg rounded-xl shadow-lg shadow-emerald-600/30 transition-all hover:scale-105 active:scale-95"
              >
                Play Again
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Controls hint */}
      <div className="mt-6 flex gap-2 items-center">
        <div className="flex flex-col items-center gap-1">
          <kbd className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-sm font-mono shadow-sm">W</kbd>
          <div className="flex gap-1">
            <kbd className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-sm font-mono shadow-sm">A</kbd>
            <kbd className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-sm font-mono shadow-sm">S</kbd>
            <kbd className="px-2.5 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-sm font-mono shadow-sm">D</kbd>
          </div>
        </div>
        <span className="text-slate-500 text-sm mx-3">or</span>
        <div className="flex flex-col items-center gap-1">
          <kbd className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs font-mono shadow-sm">↑</kbd>
          <div className="flex gap-1">
            <kbd className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs font-mono shadow-sm">←</kbd>
            <kbd className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs font-mono shadow-sm">↓</kbd>
            <kbd className="px-2 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 text-xs font-mono shadow-sm">→</kbd>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="mt-auto pt-8 pb-2 text-slate-600 text-xs">
        Built with Next.js & Canvas
      </footer>
    </div>
  )
}
