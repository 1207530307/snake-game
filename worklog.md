---
Task ID: 1
Agent: Main Agent
Task: Create Snake Game with WASD controls, scoring, collision detection, and clean UI

Work Log:
- Explored project structure (Next.js 16, Tailwind, shadcn/ui)
- Designed and implemented Snake game in src/app/page.tsx using HTML Canvas
- Fixed ESLint circular reference error (gameLoop self-reference → ref-based approach)
- Verified lint passes cleanly
- Verified game in browser using Agent Browser:
  - Start screen renders correctly with "Start Game" button
  - Game starts and snake moves on canvas
  - WASD/Arrow key controls work
  - Game over screen displays with score and "Play Again" button
  - Restart works correctly
  - No console errors or runtime errors

Stage Summary:
- Snake game fully implemented with all features:
  1. WASD + Arrow key controls
  2. Food eating → snake grows + score increases
  3. Wall/self collision → game over
  4. Start and restart buttons
  5. Clean dark-themed UI with Canvas rendering, glow effects, gradient snake body, eye direction indicator
  6. Speed increases as score grows
  7. High score tracking
  8. Responsive design with mobile-friendly layout
