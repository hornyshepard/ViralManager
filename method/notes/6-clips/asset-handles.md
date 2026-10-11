---
id: asset-handles
title: Name assets the way the platform wants, and never mix schemes
stage: 6-clips
kind: vocab
applies: video, photo
status: contested
sources: S08, S10, S11, OURS:create-shot-realism
links: inherit-and-not-inherit, route-cloudflare-today
---
**Starting point.**
- Platforms with named elements: `@name` exactly as the asset's file name (`@char_mika`, `@loc_flat`).
- Platforms with ordered uploads: `@image_1`, `@image_2` with a stated role each.
- Ours (Cloudflare): a number and a role per attached image ("Image 2: Mika, take face and clothes").

**The tension.** One skill forbids `@image1`; another uses it; the library uses `@Image1`. They differ by platform. Do not use brackets like `<<<image_1>>>`: they confuse the parser.

**Watch.** Reuse a handle verbatim everywhere. A character tag at every mention reinforces identity.
