'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'

type Position = { x: number; y: number }
type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'
type GameState = 'idle' | 'playing' | 'gameover'

const MAP_WIDTH = 40
const MAP_HEIGHT = 22
const INITIAL_SPEED = 150
const SPEED_INCREMENT = 2
const MIN_SPEED = 60
const ENEMY_INITIAL_LENGTH = 3
const ENEMY_RESPAWN_TIME = 10000

const DIRECTION_MAP: Record<string, Direction> = {
  w: 'UP', W: 'UP', ArrowUp: 'UP',
  s: 'DOWN', S: 'DOWN', ArrowDown: 'DOWN',
  a: 'LEFT', A: 'LEFT', ArrowLeft: 'LEFT',
  d: 'RIGHT', D: 'RIGHT', ArrowRight: 'RIGHT',
}
const OPPOSITE: Record<Direction, Direction> = {
  UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT',
}
const DIR_OFFSET: Record<Direction, Position> = {
  UP: { x: 0, y: -1 }, DOWN: { x: 0, y: 1 },
  LEFT: { x: -1, y: 0 }, RIGHT: { x: 1, y: 0 },
}

// ── Map Generation ──────────────────────────────────
function generateWalls(): Set<string> {
  const walls = new Set<string>()
  const add = (x: number, y: number) => walls.add(`${x},${y}`)
  const block = (x: number, y: number, w: number, h: number) => {
    for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++) add(x + dx, y + dy)
  }
  const hLine = (x: number, y: number, len: number) => {
    for (let i = 0; i < len; i++) add(x + i, y)
  }
  const vLine = (x: number, y: number, len: number) => {
    for (let i = 0; i < len; i++) add(x, y + i)
  }

  // Border
  hLine(0, 0, MAP_WIDTH); hLine(0, MAP_HEIGHT - 1, MAP_WIDTH)
  vLine(0, 0, MAP_HEIGHT); vLine(MAP_WIDTH - 1, 0, MAP_HEIGHT)

  // Corner pillars
  block(5, 4, 2, 2); block(33, 4, 2, 2)
  block(5, 16, 2, 2); block(33, 16, 2, 2)

  // Mid-field pillars
  block(13, 7, 2, 2); block(25, 7, 2, 2)
  block(13, 13, 2, 2); block(25, 13, 2, 2)

  // Central temple
  hLine(17, 8, 6); hLine(17, 13, 6)
  vLine(17, 8, 2); vLine(22, 8, 2)
  vLine(17, 12, 2); vLine(22, 12, 2)
  // Altar inside temple
  add(19, 10); add(20, 10); add(19, 11); add(20, 11)

  // Corridor walls
  hLine(8, 5, 3); hLine(29, 5, 3)
  hLine(8, 16, 3); hLine(29, 16, 3)
  vLine(9, 9, 2); vLine(30, 9, 2)
  vLine(9, 12, 2); vLine(30, 12, 2)

  // Small obstacles
  add(19, 3); add(20, 3); add(19, 18); add(20, 18)
  add(3, 10); add(3, 11); add(36, 10); add(36, 11)

  return walls
}
const WALLS = generateWalls()

// Torch positions (on wall edges for atmosphere)
const TORCHES: Position[] = [
  { x: 1, y: 1 }, { x: 38, y: 1 },
  { x: 1, y: 20 }, { x: 38, y: 20 },
  { x: 19, y: 1 }, { x: 19, y: 20 },
  { x: 1, y: 10 }, { x: 38, y: 10 },
  { x: 10, y: 1 }, { x: 29, y: 1 },
  { x: 10, y: 20 }, { x: 29, y: 20 },
]

function isWall(x: number, y: number): boolean {
  return WALLS.has(`${x},${y}`)
}

function posEqual(a: Position, b: Position): boolean {
  return a.x === b.x && a.y === b.y
}

function posInList(p: Position, list: Position[]): boolean {
  return list.some((s) => s.x === p.x && s.y === p.y)
}

function getRandomOpenPosition(occupied: Position[]): Position {
  let pos: Position
  let attempts = 0
  do {
    pos = { x: 1 + Math.floor(Math.random() * (MAP_WIDTH - 2)), y: 1 + Math.floor(Math.random() * (MAP_HEIGHT - 2)) }
    attempts++
    if (attempts > 2000) return { x: 2, y: 2 }
  } while (isWall(pos.x, pos.y) || posInList(pos, occupied))
  return pos
}

function spawnEnemySnake(playerHead: Position, length: number): Position[] {
  let head: Position
  let attempts = 0
  do {
    head = { x: 1 + Math.floor(Math.random() * (MAP_WIDTH - 2)), y: 1 + Math.floor(Math.random() * (MAP_HEIGHT - 2)) }
    attempts++
    if (attempts > 3000) { head = { x: 35, y: 3 }; break }
  } while (
    isWall(head.x, head.y) ||
    (Math.abs(head.x - playerHead.x) + Math.abs(head.y - playerHead.y) < 10)
  )

  // Build body: try extending LEFT from head
  const snake: Position[] = [head]
  let dir: Direction = 'LEFT'
  for (let i = 1; i < length; i++) {
    const prev = snake[i - 1]
    let next = { x: prev.x + DIR_OFFSET[dir].x, y: prev.y + DIR_OFFSET[dir].y }
    if (isWall(next.x, next.y) || posEqual(next, playerHead)) {
      // Try other directions
      for (const d of ['DOWN', 'UP', 'RIGHT'] as Direction[]) {
        next = { x: prev.x + DIR_OFFSET[d].x, y: prev.y + DIR_OFFSET[d].y }
        if (!isWall(next.x, next.y) && !posEqual(next, playerHead)) { dir = d; break }
      }
    }
    if (isWall(next.x, next.y)) break
    snake.push(next)
  }
  return snake
}

// ── Enemy AI ────────────────────────────────────────
function getEnemyDirection(
  head: Position, dir: Direction, body: Position[], playerHead: Position, playerBody: Position[]
): Direction {
  const dirs: Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT']
  const valid = dirs.filter((d) => d !== OPPOSITE[dir])
  const safe = valid.filter((d) => {
    const next = { x: head.x + DIR_OFFSET[d].x, y: head.y + DIR_OFFSET[d].y }
    return !isWall(next.x, next.y) && !posInList(next, body) && !posInList(next, playerBody)
  })

  if (safe.length === 0) {
    // Completely stuck – allow reverse as last resort
    const rev = OPPOSITE[dir]
    const revNext = { x: head.x + DIR_OFFSET[rev].x, y: head.y + DIR_OFFSET[rev].y }
    if (!isWall(revNext.x, revNext.y) && !posInList(revNext, body)) return rev
    return dir
  }

  // 30% chase player
  if (Math.random() < 0.3) {
    const dx = playerHead.x - head.x
    const dy = playerHead.y - head.y
    const preferred: Direction = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'RIGHT' : 'LEFT')
      : (dy > 0 ? 'DOWN' : 'UP')
    if (safe.includes(preferred)) return preferred
  }

  // 60% continue, 40% turn
  if (safe.includes(dir) && Math.random() < 0.6) return dir

  return safe[Math.floor(Math.random() * safe.length)]
}

// ── Component ───────────────────────────────────────
export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [gameState, setGameState] = useState<GameState>('idle')
  const [score, setScore] = useState(0)
  const [highScore, setHighScore] = useState(0)
  const [speed, setSpeed] = useState(INITIAL_SPEED)
  const [canvasDim, setCanvasDim] = useState({ w: 800, h: 440 })
  const [enemyStatus, setEnemyStatus] = useState<'alive' | 'dead'>('alive')
  const [respawnCountdown, setRespawnCountdown] = useState(0)

  // Player refs
  const snakeRef = useRef<Position[]>([{ x: 3, y: 10 }])
  const dirRef = useRef<Direction>('RIGHT')
  const nextDirRef = useRef<Direction>('RIGHT')

  // Enemy refs
  const enemyRef = useRef<Position[]>([])
  const enemyDirRef = useRef<Direction>('LEFT')
  const enemyAliveRef = useRef(true)
  const enemyDeathTimeRef = useRef(0)

  // Game refs
  const foodRef = useRef<Position>({ x: 20, y: 5 })
  const stateRef = useRef<GameState>('idle')
  const scoreRef = useRef(0)
  const speedRef = useRef(INITIAL_SPEED)
  const lastTickRef = useRef(0)
  const animRef = useRef(0)
  const loopFnRef = useRef<((t: number) => void) | null>(null)
  const dimRef = useRef({ w: 800, h: 440 })
  const frameRef = useRef(0)
  const applesRef = useRef(0)
  const flashRef = useRef(0)

  useEffect(() => { stateRef.current = gameState }, [gameState])
  useEffect(() => { speedRef.current = speed }, [speed])
  useEffect(() => { dimRef.current = canvasDim }, [canvasDim])

  // Responsive sizing
  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      const availH = vh - 180
      const availW = vw - 24
      const ratio = MAP_WIDTH / MAP_HEIGHT
      let cell: number
      if (availW / ratio <= availH) cell = Math.floor(availW / MAP_WIDTH)
      else cell = Math.floor(availH / MAP_HEIGHT)
      cell = Math.max(10, Math.min(cell, 32))
      setCanvasDim({ w: cell * MAP_WIDTH, h: cell * MAP_HEIGHT })
    }
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const cellSz = canvasDim.w / MAP_WIDTH

  // ── Draw ────────────────────────────────────────
  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const cs = dimRef.current.w / MAP_WIDTH
    const W = dimRef.current.w
    const H = dimRef.current.h
    const frame = frameRef.current
    const flash = flashRef.current

    // Background
    ctx.fillStyle = '#0f0a04'
    ctx.fillRect(0, 0, W, H)

    // Floor tiles (checkerboard stone)
    for (let y = 0; y < MAP_HEIGHT; y++) {
      for (let x = 0; x < MAP_WIDTH; x++) {
        if (isWall(x, y)) continue
        ctx.fillStyle = (x + y) % 2 === 0 ? '#2a1f0e' : '#312a18'
        ctx.fillRect(x * cs, y * cs, cs, cs)
        // Subtle cracks
        if ((x * 7 + y * 13) % 17 === 0) {
          ctx.strokeStyle = 'rgba(0,0,0,0.15)'
          ctx.lineWidth = 0.5
          ctx.beginPath()
          ctx.moveTo(x * cs + cs * 0.3, y * cs + cs * 0.5)
          ctx.lineTo(x * cs + cs * 0.7, y * cs + cs * 0.6)
          ctx.stroke()
        }
      }
    }

    // Walls (beveled stone blocks)
    for (const key of WALLS) {
      const [wx, wy] = key.split(',').map(Number)
      const x = wx * cs
      const y = wy * cs
      ctx.fillStyle = '#1a1005'
      ctx.fillRect(x, y, cs, cs)
      // Highlight
      ctx.fillStyle = '#3a2a12'
      ctx.fillRect(x, y, cs, Math.max(1, cs * 0.12))
      ctx.fillRect(x, y, Math.max(1, cs * 0.12), cs)
      // Shadow
      ctx.fillStyle = '#0a0500'
      ctx.fillRect(x, y + cs - Math.max(1, cs * 0.1), cs, Math.max(1, cs * 0.1))
      ctx.fillRect(x + cs - Math.max(1, cs * 0.1), y, Math.max(1, cs * 0.1), cs)
      // Moss
      if ((wx * 3 + wy * 7) % 11 === 0) {
        ctx.fillStyle = 'rgba(40,80,30,0.25)'
        ctx.fillRect(x + cs * 0.2, y + cs * 0.6, cs * 0.3, cs * 0.15)
      }
    }

    // Torches
    for (const t of TORCHES) {
      const tx = t.x * cs + cs / 2
      const ty = t.y * cs + cs / 2
      const flicker = Math.sin(frame * 0.12 + t.x * 1.7) * 0.25 + Math.sin(frame * 0.19 + t.y * 2.3) * 0.15
      const glowR = cs * (2.5 + flicker)
      const glow = ctx.createRadialGradient(tx, ty - cs * 0.3, 0, tx, ty - cs * 0.3, glowR)
      glow.addColorStop(0, 'rgba(255,140,0,0.18)')
      glow.addColorStop(0.5, 'rgba(255,100,0,0.06)')
      glow.addColorStop(1, 'rgba(255,80,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(tx - glowR, ty - cs * 0.3 - glowR, glowR * 2, glowR * 2)
      // Flame
      const fh = cs * 0.35
      const fw = cs * 0.15
      ctx.fillStyle = '#ff8c00'
      ctx.beginPath()
      ctx.moveTo(tx - fw, ty - cs * 0.05)
      ctx.quadraticCurveTo(tx, ty - fh * (1 + flicker * 0.4), tx + fw, ty - cs * 0.05)
      ctx.fill()
      ctx.fillStyle = '#ffcc00'
      ctx.beginPath()
      ctx.moveTo(tx - fw * 0.5, ty - cs * 0.05)
      ctx.quadraticCurveTo(tx, ty - fh * 0.6 * (1 + flicker * 0.3), tx + fw * 0.5, ty - cs * 0.05)
      ctx.fill()
    }

    // Food (sacred emerald gem)
    const food = foodRef.current
    const fcx = food.x * cs + cs / 2
    const fcy = food.y * cs + cs / 2
    // Glow
    const foodGlow = ctx.createRadialGradient(fcx, fcy, 0, fcx, fcy, cs * 2)
    foodGlow.addColorStop(0, 'rgba(0,204,68,0.25)')
    foodGlow.addColorStop(1, 'rgba(0,204,68,0)')
    ctx.fillStyle = foodGlow
    ctx.fillRect(fcx - cs * 2, fcy - cs * 2, cs * 4, cs * 4)
    // Gem diamond
    const pulse = Math.sin(frame * 0.08) * cs * 0.05
    ctx.fillStyle = '#00cc44'
    ctx.shadowColor = '#00cc44'
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.moveTo(fcx, food.y * cs + 2 + pulse)
    ctx.lineTo(food.x * cs + cs - 2, fcy)
    ctx.lineTo(fcx, food.y * cs + cs - 2 - pulse)
    ctx.lineTo(food.x * cs + 2, fcy)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
    // Inner shine
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(fcx, fcy - cs * 0.08, cs * 0.12, 0, Math.PI * 2)
    ctx.fill()

    // Enemy snake (demonic serpent)
    const enemy = enemyRef.current
    if (enemyAliveRef.current && enemy.length > 0) {
      enemy.forEach((seg, i) => {
        const x = seg.x * cs
        const y = seg.y * cs
        const isHead = i === 0
        const isTail = i === enemy.length - 1
        const t = i / Math.max(1, enemy.length - 1)

        if (isHead) {
          // Head glow
          const hcx = x + cs / 2
          const hcy = y + cs / 2
          const headGlow = ctx.createRadialGradient(hcx, hcy, 0, hcx, hcy, cs * 1.3)
          headGlow.addColorStop(0, 'rgba(220,20,60,0.35)')
          headGlow.addColorStop(1, 'rgba(220,20,60,0)')
          ctx.fillStyle = headGlow
          ctx.fillRect(hcx - cs * 1.3, hcy - cs * 1.3, cs * 2.6, cs * 2.6)
          // Head
          ctx.fillStyle = '#dc143c'
          ctx.shadowColor = '#dc143c'
          ctx.shadowBlur = 10
          ctx.beginPath()
          ctx.roundRect(x + 1, y + 1, cs - 2, cs - 2, Math.max(1, cs * 0.2))
          ctx.fill()
          ctx.shadowBlur = 0
          // Evil eyes
          ctx.fillStyle = '#ff4444'
          const ed = enemyDirRef.current
          const eSz = Math.max(1.5, cs * 0.12)
          const eOff = cs * 0.22
          const eSide = cs * 0.25
          let e1x = hcx, e1y = hcy, e2x = hcx, e2y = hcy
          switch (ed) {
            case 'RIGHT': e1x = x + cs - eOff; e1y = y + eSide; e2x = x + cs - eOff; e2y = y + cs - eSide; break
            case 'LEFT': e1x = x + eOff; e1y = y + eSide; e2x = x + eOff; e2y = y + cs - eSide; break
            case 'UP': e1x = x + eSide; e1y = y + eOff; e2x = x + cs - eSide; e2y = y + eOff; break
            case 'DOWN': e1x = x + eSide; e1y = y + cs - eOff; e2x = x + cs - eSide; e2y = y + cs - eOff; break
          }
          ctx.beginPath(); ctx.arc(e1x, e1y, eSz, 0, Math.PI * 2); ctx.fill()
          ctx.beginPath(); ctx.arc(e2x, e2y, eSz, 0, Math.PI * 2); ctx.fill()
          // Horns
          ctx.fillStyle = '#8b0000'
          if (ed === 'RIGHT' || ed === 'LEFT') {
            const hx = ed === 'RIGHT' ? x + cs * 0.7 : x + cs * 0.3
            ctx.beginPath()
            ctx.moveTo(hx, y + 1); ctx.lineTo(hx + (ed === 'RIGHT' ? cs * 0.15 : -cs * 0.15), y - cs * 0.15); ctx.lineTo(hx - cs * 0.05, y + 1)
            ctx.fill()
            ctx.beginPath()
            ctx.moveTo(hx, y + cs - 1); ctx.lineTo(hx + (ed === 'RIGHT' ? cs * 0.15 : -cs * 0.15), y + cs + cs * 0.15); ctx.lineTo(hx - cs * 0.05, y + cs - 1)
            ctx.fill()
          }
        } else if (isTail) {
          // Tail (vulnerable – pulsing glow)
          const pulseR = Math.sin(frame * 0.15) * 0.3 + 0.7
          const tcx = x + cs / 2
          const tcy = y + cs / 2
          const tailGlow = ctx.createRadialGradient(tcx, tcy, 0, tcx, tcy, cs * 1.2)
          tailGlow.addColorStop(0, `rgba(255,69,0,${0.3 * pulseR})`)
          tailGlow.addColorStop(1, 'rgba(255,69,0,0)')
          ctx.fillStyle = tailGlow
          ctx.fillRect(tcx - cs * 1.2, tcy - cs * 1.2, cs * 2.4, cs * 2.4)
          ctx.fillStyle = `rgba(255,69,0,${0.6 + pulseR * 0.4})`
          ctx.beginPath()
          ctx.roundRect(x + 2, y + 2, cs - 4, cs - 4, Math.max(1, cs * 0.3))
          ctx.fill()
        } else {
          // Body
          const r = Math.round(139 + t * 60)
          const g = Math.round(0 + t * 10)
          const b = Math.round(0 + t * 20)
          ctx.fillStyle = `rgb(${r},${g},${b})`
          ctx.shadowColor = `rgba(${r},${g},${b},0.4)`
          ctx.shadowBlur = 4
          ctx.beginPath()
          ctx.roundRect(x + 2, y + 2, cs - 4, cs - 4, Math.max(1, cs * 0.15))
          ctx.fill()
          ctx.shadowBlur = 0
        }
      })
    }

    // Player snake (golden divine serpent)
    const snake = snakeRef.current
    snake.forEach((seg, i) => {
      const x = seg.x * cs
      const y = seg.y * cs
      const isHead = i === 0
      const t = i / Math.max(1, snake.length - 1)

      if (isHead) {
        const hcx = x + cs / 2
        const hcy = y + cs / 2
        // Head glow
        const hGlow = ctx.createRadialGradient(hcx, hcy, 0, hcx, hcy, cs * 1.4)
        hGlow.addColorStop(0, 'rgba(212,160,23,0.4)')
        hGlow.addColorStop(1, 'rgba(212,160,23,0)')
        ctx.fillStyle = hGlow
        ctx.fillRect(hcx - cs * 1.4, hcy - cs * 1.4, cs * 2.8, cs * 2.8)
        // Head
        ctx.fillStyle = '#d4a017'
        ctx.shadowColor = '#d4a017'
        ctx.shadowBlur = 12
        ctx.beginPath()
        ctx.roundRect(x + 1, y + 1, cs - 2, cs - 2, Math.max(1, cs * 0.3))
        ctx.fill()
        ctx.shadowBlur = 0
        // Crown
        ctx.fillStyle = '#ffc107'
        const crownY = y + 1
        const cw = cs * 0.15
        ctx.beginPath()
        ctx.moveTo(x + cs * 0.3, crownY)
        ctx.lineTo(x + cs * 0.35, crownY - cs * 0.2)
        ctx.lineTo(x + cs * 0.45, crownY - cs * 0.1)
        ctx.lineTo(x + cs * 0.5, crownY - cs * 0.25)
        ctx.lineTo(x + cs * 0.55, crownY - cs * 0.1)
        ctx.lineTo(x + cs * 0.65, crownY - cs * 0.2)
        ctx.lineTo(x + cs * 0.7, crownY)
        ctx.fill()
        // Eyes
        ctx.fillStyle = '#0f0a04'
        const d = dirRef.current
        const eyeSz = Math.max(1.5, cs * 0.1)
        const eyeOff = cs * 0.22
        const eyeSide = cs * 0.22
        let e1x = hcx, e1y = hcy, e2x = hcx, e2y = hcy
        switch (d) {
          case 'RIGHT': e1x = x + cs - eyeOff; e1y = y + eyeSide + cs * 0.1; e2x = x + cs - eyeOff; e2y = y + cs - eyeSide - cs * 0.1; break
          case 'LEFT': e1x = x + eyeOff; e1y = y + eyeSide + cs * 0.1; e2x = x + eyeOff; e2y = y + cs - eyeSide - cs * 0.1; break
          case 'UP': e1x = x + eyeSide + cs * 0.1; e1y = y + eyeOff; e2x = x + cs - eyeSide - cs * 0.1; e2y = y + eyeOff; break
          case 'DOWN': e1x = x + eyeSide + cs * 0.1; e1y = y + cs - eyeOff; e2x = x + cs - eyeSide - cs * 0.1; e2y = y + cs - eyeOff; break
        }
        ctx.beginPath(); ctx.arc(e1x, e1y, eyeSz, 0, Math.PI * 2); ctx.fill()
        ctx.beginPath(); ctx.arc(e2x, e2y, eyeSz, 0, Math.PI * 2); ctx.fill()
      } else {
        // Body gradient gold → bronze
        const r = Math.round(212 - t * 60)
        const g = Math.round(160 - t * 80)
        const b = Math.round(23 + t * 20)
        ctx.fillStyle = `rgb(${r},${g},${b})`
        ctx.shadowColor = `rgba(${r},${g},${b},0.35)`
        ctx.shadowBlur = 5
        ctx.beginPath()
        ctx.roundRect(x + 2, y + 2, cs - 4, cs - 4, Math.max(1, cs * 0.15))
        ctx.fill()
        ctx.shadowBlur = 0
        // Scale pattern
        if (cs > 14 && i % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.08)'
          ctx.beginPath()
          ctx.arc(x + cs / 2, y + cs / 2, cs * 0.15, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    })

    // Vignette
    const vig = ctx.createRadialGradient(W / 2, H / 2, W * 0.25, W / 2, H / 2, W * 0.7)
    vig.addColorStop(0, 'rgba(0,0,0,0)')
    vig.addColorStop(1, 'rgba(0,0,0,0.45)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, W, H)

    // Kill flash
    if (flash > 0) {
      ctx.fillStyle = `rgba(255,100,0,${flash * 0.3})`
      ctx.fillRect(0, 0, W, H)
    }
  }, [])

  // ── Game Loop ───────────────────────────────────
  const tick = useCallback((timestamp: number) => {
    if (stateRef.current !== 'playing') return
    if (!lastTickRef.current) lastTickRef.current = timestamp
    const elapsed = timestamp - lastTickRef.current
    frameRef.current++

    // Decay flash
    if (flashRef.current > 0) flashRef.current = Math.max(0, flashRef.current - 0.05)
    if (elapsed < speedRef.current) {
      // Still draw for torches & effects
      draw()
      animRef.current = requestAnimationFrame((ts) => loopFnRef.current?.(ts))
      return
    }
    lastTickRef.current = timestamp

    // ── Move Player ──
    dirRef.current = nextDirRef.current
    const snake = snakeRef.current
    const head = { x: snake[0].x + DIR_OFFSET[dirRef.current].x, y: snake[0].y + DIR_OFFSET[dirRef.current].y }

    // Helper: end the game
    const doGameOver = () => {
      stateRef.current = 'gameover'
      setGameState('gameover')
      setHighScore((prev) => Math.max(prev, scoreRef.current))
      draw()
    }

    // Wall collision
    if (isWall(head.x, head.y)) { doGameOver(); return }
    // Self collision
    if (posInList(head, snake)) { doGameOver(); return }
    // Enemy head/body collision
    if (enemyAliveRef.current) {
      const enemy = enemyRef.current
      const enemyTail = enemy[enemy.length - 1]
      if (posEqual(head, enemyTail)) {
        // Kill enemy!
        enemyAliveRef.current = false
        enemyDeathTimeRef.current = timestamp
        enemyRef.current = []
        setEnemyStatus('dead')
        flashRef.current = 1
      } else if (posInList(head, enemy)) {
        doGameOver(); return
      }
    }

    const newSnake = [head, ...snake]
    // Food?
    if (posEqual(head, foodRef.current)) {
      scoreRef.current += 10
      setScore(scoreRef.current)
      applesRef.current++
      foodRef.current = getRandomOpenPosition([...newSnake, ...enemyRef.current])
      const newSpd = Math.max(MIN_SPEED, INITIAL_SPEED - Math.floor(scoreRef.current / 10) * SPEED_INCREMENT)
      setSpeed(newSpd)
      // Grow enemy?
      if (applesRef.current % 2 === 0 && enemyAliveRef.current) {
        const eSnake = enemyRef.current
        if (eSnake.length > 0) {
          const tail = eSnake[eSnake.length - 1]
          eSnake.push({ ...tail })
        }
      }
    } else {
      newSnake.pop()
    }
    snakeRef.current = newSnake

    // ── Move Enemy ──
    if (enemyAliveRef.current && enemyRef.current.length > 0) {
      const eSnake = enemyRef.current
      const eHead = eSnake[0]
      const eDir = getEnemyDirection(eHead, enemyDirRef.current, eSnake, snakeRef.current[0], snakeRef.current)
      enemyDirRef.current = eDir
      const eNext = { x: eHead.x + DIR_OFFSET[eDir].x, y: eHead.y + DIR_OFFSET[eDir].y }

      if (!isWall(eNext.x, eNext.y) && !posInList(eNext, eSnake)) {
        // Check if enemy head hits player body → game over
        if (posInList(eNext, snakeRef.current)) {
          stateRef.current = 'gameover'
          setGameState('gameover')
          setHighScore((prev) => Math.max(prev, scoreRef.current))
          draw()
          return
        }
        const newEnemy = [eNext, ...eSnake]
        newEnemy.pop()
        enemyRef.current = newEnemy
      }
    }

    // ── Enemy respawn ──
    if (!enemyAliveRef.current && enemyDeathTimeRef.current > 0) {
      const waitTime = timestamp - enemyDeathTimeRef.current
      const remaining = Math.max(0, Math.ceil((ENEMY_RESPAWN_TIME - waitTime) / 1000))
      setRespawnCountdown(remaining)
      if (waitTime >= ENEMY_RESPAWN_TIME) {
        const eLen = ENEMY_INITIAL_LENGTH + Math.floor(applesRef.current / 2)
        enemyRef.current = spawnEnemySnake(snakeRef.current[0], eLen)
        enemyDirRef.current = 'LEFT'
        enemyAliveRef.current = true
        enemyDeathTimeRef.current = 0
        setEnemyStatus('alive')
        setRespawnCountdown(0)
        flashRef.current = 0.5
      }
    }

    draw()
    animRef.current = requestAnimationFrame((ts) => loopFnRef.current?.(ts))
  }, [draw])

  useEffect(() => { loopFnRef.current = tick }, [tick])

  const startGame = useCallback(() => {
    const initSnake = [{ x: 3, y: 10 }]
    snakeRef.current = initSnake
    dirRef.current = 'RIGHT'
    nextDirRef.current = 'RIGHT'
    foodRef.current = getRandomOpenPosition(initSnake)
    scoreRef.current = 0
    applesRef.current = 0
    setScore(0)
    setSpeed(INITIAL_SPEED)
    setGameState('playing')
    lastTickRef.current = 0
    flashRef.current = 0
    frameRef.current = 0

    // Spawn initial enemy
    const eLen = ENEMY_INITIAL_LENGTH
    enemyRef.current = spawnEnemySnake(initSnake[0], eLen)
    enemyDirRef.current = 'LEFT'
    enemyAliveRef.current = true
    enemyDeathTimeRef.current = 0
    setEnemyStatus('alive')
    setRespawnCountdown(0)

    if (animRef.current) cancelAnimationFrame(animRef.current)
    animRef.current = requestAnimationFrame((ts) => loopFnRef.current?.(ts))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const nd = DIRECTION_MAP[e.key]
      if (!nd) return
      e.preventDefault()
      if (stateRef.current === 'idle') { startGame(); nextDirRef.current = nd; return }
      if (stateRef.current !== 'playing') return
      if (OPPOSITE[nd] === dirRef.current) return
      nextDirRef.current = nd
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [startGame])

  useEffect(() => {
    return () => { if (animRef.current) cancelAnimationFrame(animRef.current) }
  }, [])

  useEffect(() => { draw() }, [draw, canvasDim])

  // ── JSX ─────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-2 sm:p-3 relative overflow-hidden"
      style={{ background: 'linear-gradient(180deg, #0a0604 0%, #1a0e06 30%, #0f0a04 70%, #0a0604 100%)' }}
    >
      {/* Fog overlay */}
      <div className="fixed inset-0 pointer-events-none opacity-[0.02]"
        style={{ background: 'repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(100,80,40,0.5) 3px, rgba(100,80,40,0.5) 4px)' }}
      />

      {/* Header */}
      <div className="mb-2 sm:mb-3 text-center relative z-10">
        <h1 className="text-2xl sm:text-3xl font-bold mb-0.5 tracking-wide"
          style={{ color: '#c4a35a', textShadow: '0 0 10px rgba(196,163,90,0.4), 0 2px 4px rgba(0,0,0,0.5)', fontFamily: 'serif' }}
        >
          ⚔ Temple of the Serpent ⚔
        </h1>
        <p className="text-amber-800/60 text-[10px] sm:text-xs tracking-wider font-serif">
          Navigate the dungeon · Collect the sacred gems · Survive the dark serpent
        </p>
      </div>

      {/* Score Panel */}
      <div className="flex gap-2 sm:gap-3 mb-2 sm:mb-3 relative z-10 flex-wrap justify-center">
        <Card className="border-amber-900/30 backdrop-blur-sm" style={{ background: 'rgba(20,12,5,0.7)' }}>
          <CardContent className="p-1.5 sm:p-2 flex items-center gap-2">
            <div className="text-amber-600/70 text-[10px] sm:text-xs font-serif">Score</div>
            <Badge className="text-sm sm:text-base font-bold font-mono px-2 border"
              style={{ background: 'rgba(212,160,23,0.1)', color: '#d4a017', borderColor: 'rgba(212,160,23,0.3)', textShadow: '0 0 6px rgba(212,160,23,0.4)' }}>
              {score}
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-amber-900/30 backdrop-blur-sm" style={{ background: 'rgba(20,12,5,0.7)' }}>
          <CardContent className="p-1.5 sm:p-2 flex items-center gap-2">
            <div className="text-amber-600/70 text-[10px] sm:text-xs font-serif">Best</div>
            <Badge className="text-sm sm:text-base font-bold font-mono px-2 border"
              style={{ background: 'rgba(196,163,90,0.1)', color: '#c4a35a', borderColor: 'rgba(196,163,90,0.3)' }}>
              {highScore}
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-amber-900/30 backdrop-blur-sm" style={{ background: 'rgba(20,12,5,0.7)' }}>
          <CardContent className="p-1.5 sm:p-2 flex items-center gap-2">
            <div className="text-amber-600/70 text-[10px] sm:text-xs font-serif">Speed</div>
            <Badge className="text-sm sm:text-base font-bold font-mono px-2 border"
              style={{ background: 'rgba(139,92,246,0.1)', color: '#a78bfa', borderColor: 'rgba(139,92,246,0.3)' }}>
              {Math.round(((INITIAL_SPEED - speed) / (INITIAL_SPEED - MIN_SPEED)) * 100)}%
            </Badge>
          </CardContent>
        </Card>
        <Card className="border-amber-900/30 backdrop-blur-sm" style={{ background: 'rgba(20,12,5,0.7)' }}>
          <CardContent className="p-1.5 sm:p-2 flex items-center gap-2">
            <div className="text-amber-600/70 text-[10px] sm:text-xs font-serif">Enemy</div>
            {enemyStatus === 'alive' ? (
              <Badge className="text-sm sm:text-base font-bold font-mono px-2 border animate-pulse"
                style={{ background: 'rgba(220,20,60,0.15)', color: '#dc143c', borderColor: 'rgba(220,20,60,0.4)', textShadow: '0 0 6px rgba(220,20,60,0.4)' }}>
                ⚡ ACTIVE
              </Badge>
            ) : (
              <Badge className="text-sm sm:text-base font-bold font-mono px-2 border"
                style={{ background: 'rgba(100,100,100,0.1)', color: '#888', borderColor: 'rgba(100,100,100,0.3)' }}>
                🔄 {respawnCountdown}s
              </Badge>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Game Board */}
      <div className="relative z-10">
        <div className="p-1 sm:p-1.5 rounded-lg"
          style={{
            background: 'rgba(10,6,3,0.6)',
            border: '2px solid rgba(196,163,90,0.2)',
            boxShadow: '0 0 30px rgba(196,163,90,0.06), inset 0 0 30px rgba(0,0,0,0.4)',
          }}
        >
          <canvas
            ref={canvasRef}
            width={canvasDim.w}
            height={canvasDim.h}
            className="rounded block"
            style={{
              width: canvasDim.w,
              height: canvasDim.h,
              maxWidth: 'calc(100vw - 24px)',
              maxHeight: 'calc(100vh - 200px)',
              aspectRatio: `${MAP_WIDTH} / ${MAP_HEIGHT}`,
            }}
          />
        </div>

        {/* Idle overlay */}
        {gameState === 'idle' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg"
            style={{ background: 'rgba(10,6,3,0.85)', backdropFilter: 'blur(4px)' }}>
            <div className="text-center px-4">
              <div className="text-5xl sm:text-6xl mb-3" style={{ filter: 'drop-shadow(0 0 15px rgba(212,160,23,0.5))' }}>🐍</div>
              <h2 className="text-xl sm:text-2xl font-bold mb-2 font-serif"
                style={{ color: '#c4a35a', textShadow: '0 0 10px rgba(196,163,90,0.4)' }}>
                Enter the Temple
              </h2>
              <p className="text-amber-800/50 mb-1 text-xs sm:text-sm font-serif">Collect sacred gems · Avoid the dark serpent</p>
              <p className="text-amber-800/40 mb-4 text-[10px] sm:text-xs font-serif italic">
                Strike its tail to banish it · It returns after 10s
              </p>
              <Button onClick={startGame} size="lg"
                className="font-serif font-semibold px-6 sm:px-8 py-2.5 sm:py-3 text-base sm:text-lg rounded-lg transition-all hover:scale-105 active:scale-95 border"
                style={{
                  background: 'linear-gradient(135deg, rgba(212,160,23,0.2), rgba(196,163,90,0.08))',
                  color: '#d4a017', borderColor: 'rgba(212,160,23,0.4)',
                  boxShadow: '0 0 20px rgba(212,160,23,0.15), inset 0 0 20px rgba(212,160,23,0.05)',
                  textShadow: '0 0 6px rgba(212,160,23,0.4)',
                }}>
                ⚔ Begin Quest
              </Button>
            </div>
          </div>
        )}

        {/* Game over overlay */}
        {gameState === 'gameover' && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg"
            style={{ background: 'rgba(10,6,3,0.88)', backdropFilter: 'blur(6px)' }}>
            <div className="text-center px-4">
              <div className="text-5xl sm:text-6xl mb-3" style={{ filter: 'drop-shadow(0 0 15px rgba(220,20,60,0.5))' }}>💀</div>
              <h2 className="text-xl sm:text-2xl font-bold mb-2 font-serif"
                style={{ color: '#dc143c', textShadow: '0 0 10px rgba(220,20,60,0.4)' }}>
                Fallen in the Dungeon
              </h2>
              <p className="text-sm sm:text-base mb-1 font-serif" style={{ color: 'rgba(196,163,90,0.7)' }}>
                Score: <span style={{ color: '#d4a017', fontWeight: 'bold', textShadow: '0 0 6px rgba(212,160,23,0.4)' }}>{score}</span>
              </p>
              {score >= highScore && score > 0 && (
                <p className="text-xs sm:text-sm mb-3 font-serif font-semibold animate-pulse"
                  style={{ color: '#d4a017', textShadow: '0 0 8px rgba(212,160,23,0.5)' }}>
                  ★ New High Score ★
                </p>
              )}
              {score < highScore && (
                <p className="text-amber-900/50 text-xs sm:text-sm mb-3 font-serif">Best: {highScore}</p>
              )}
              <Button onClick={startGame} size="lg"
                className="font-serif font-semibold px-6 sm:px-8 py-2.5 sm:py-3 text-base sm:text-lg rounded-lg transition-all hover:scale-105 active:scale-95 border"
                style={{
                  background: 'linear-gradient(135deg, rgba(212,160,23,0.2), rgba(196,163,90,0.08))',
                  color: '#d4a017', borderColor: 'rgba(212,160,23,0.4)',
                  boxShadow: '0 0 20px rgba(212,160,23,0.15)',
                  textShadow: '0 0 6px rgba(212,160,23,0.4)',
                }}>
                ⚔ Try Again
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="mt-3 sm:mt-4 flex gap-2 items-center relative z-10">
        <div className="flex flex-col items-center gap-0.5">
          <kbd className="px-2 py-1 rounded text-amber-700/60 text-xs font-mono"
            style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>W</kbd>
          <div className="flex gap-0.5">
            <kbd className="px-2 py-1 rounded text-amber-700/60 text-xs font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>A</kbd>
            <kbd className="px-2 py-1 rounded text-amber-700/60 text-xs font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>S</kbd>
            <kbd className="px-2 py-1 rounded text-amber-700/60 text-xs font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>D</kbd>
          </div>
        </div>
        <span className="text-amber-900/30 text-[10px] font-mono mx-1.5">OR</span>
        <div className="flex flex-col items-center gap-0.5">
          <kbd className="px-1.5 py-1 rounded text-amber-700/60 text-[10px] font-mono"
            style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>↑</kbd>
          <div className="flex gap-0.5">
            <kbd className="px-1.5 py-1 rounded text-amber-700/60 text-[10px] font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>←</kbd>
            <kbd className="px-1.5 py-1 rounded text-amber-700/60 text-[10px] font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>↓</kbd>
            <kbd className="px-1.5 py-1 rounded text-amber-700/60 text-[10px] font-mono"
              style={{ background: 'rgba(20,12,5,0.5)', border: '1px solid rgba(196,163,90,0.15)' }}>→</kbd>
          </div>
        </div>
        <span className="text-amber-900/25 text-[10px] font-serif ml-3 italic">Eat enemy tail to banish it</span>
      </div>

      {/* Footer */}
      <footer className="mt-auto pt-4 pb-1 font-serif text-[9px] tracking-widest relative z-10"
        style={{ color: 'rgba(196,163,90,0.12)' }}>
        TEMPLE OF THE SERPENT // DUNGEON CRAWLER v3.0
      </footer>
    </div>
  )
}
