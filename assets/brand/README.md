# Voxora Brand Vector Assets

This directory contains the authentic vector brand assets extracted and refined from the Voxora Stitch Design System.

## Vector Assets Overview

1. **`logo.svg`**
   - **Source**: Stitch Design System (Splash Screen & Central Brand Emblem).
   - **Geometry**:
     - Outer Continuous Geometric Privacy Boundary with smooth 22px chamfered corners.
     - Dual concentric acoustic touch rings at radii 33 and 24.
     - Central 5-bar voiceform frequency spectrum (outer 14px, mid 28px, center signature anchor 42px).
     - Precision interaction micro-nodes at (48, 19) and (48, 77).
   - **Coloring**: Signature terracotta accent (`#D97757`) for the primary center bar, upper anchor dot, and dashed acoustic ring; theme-aware primary text and border values for structural framing.

2. **`logo-mono.svg`**
   - **Source**: Derived single-color silhouette for Android system notifications and Android 13+ monochrome adaptive icon layers.
   - **Specification**: Pure `#FFFFFF` on a fully transparent background. Designed with bold 5.5px bar widths and a 5px outer chamfer frame so all details remain razor-sharp without fading or smudging down to 24x24 px (24dp mdpi base).

3. **`wordmark.svg`**
   - **Source**: Stitch Design System (Chats Dashboard & Tab Headers).
   - **Geometry**: 3-bar acoustic glyph marker on the left, geometric "Voxora" bold typography, and signature accent dot.

## Asset Generation

All raster icons (legacy `icon.png`, Android adaptive icon layers, Android 13+ themed monochrome icon, Play Store 512x512 PNG, and multi-density notification drawables) are deterministically rendered from these vectors via:

```bash
node scripts/generate-brand-assets.mjs
```
