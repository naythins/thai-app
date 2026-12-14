three.js r187 (https://github.com/mrdoob/three.js, tag r187), MIT licence: see LICENSE.
three.module.js imports ./three.core.js; keep both files together.
addons/: GLTFLoader.js, BufferGeometryUtils.js and SkeletonUtils.js from examples/jsm of the same tag (MIT),
with their imports changed from 'three' to '../three.module.js' and to sibling files (no import map, no build step).
