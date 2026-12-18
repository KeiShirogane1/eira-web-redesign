# Three.js & GLB Visual Hygiene Rules (EIRA Web)

1. **Strip Baked Studio Floors Before `Box3` Normalization:**
   - Before computing `new THREE.Box3().setFromObject(model)` on any `.glb` robot asset, traverse and remove baked floor/backdrop meshes (`/studio_floor|ground|floor|backdrop/i` or oversized flat planes) and call `model.updateMatrixWorld(true)`.
   - Never attach dynamic helper meshes (like elastic bands) before `Box3` grounding; always measure and ground the raw robot first.
   - Attach per-robot contact shadows sized to each robot's normalized X/Z footprint rather than one static center shadow plane.

2. **Match Physical Hardware Reference Photos Directly:**
   - Inspect uploaded reference photos with `read_file` before styling LED eyes, chest emblems, or armor sheen.
   - Use crisp pinpoint LEDs (`NormalBlending`) instead of oversized bloom blobs, and canvas textures (`toneMapped: false`) for emblems.

3. **Camera-vs-Prop Exit & Humanoid Framing Invariants:**
   - When a prop must exit off the left edge of the viewport, keep `camera.position.x` anchored at or to the right of the prop's starting X — never jump `camera.x` past the prop to the left (which makes the prop appear backwards on the right).
   - Frame humanoid robots (Yanshee) in full-body 3/4 orbital sweeps showing face + chest core with full head-to-feet clearance; avoid flat 90° orthographic side profiles that clip the head.

4. **Multi-Scroll Visual Gate for 3D Scroll Stories:**
   - Never declare a scroll-driven 3D page complete from `tsc`/`vite build` alone.
   - Capture and inspect real browser screenshots across every chapter beat on desktop (`1440×900`) and mobile (`390×844`) with 0 console errors, 0 text/3D overlap, and 0 horizontal overflow.
