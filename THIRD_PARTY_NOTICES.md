# Third-party notices

## TopoWing design reference

The new application references TopoWing's ENU-to-Three.js coordinate mapping,
trajectory presentation, separation of scene data and rendering, and run artifact
organization. The original React/FastAPI/SimPy application is not embedded or
invoked at runtime. Offshore domain models and the Python standard-library
executor are implemented independently. The original repository is unmodified.

The original repository includes this notice, retained here for any adapted
portions:

MIT License

Copyright (c) 2025 Zihao Zhou

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Three.js 0.179.1

Vendored from https://registry.npmjs.org/three/-/three-0.179.1.tgz.
Files: three.module.js, three.core.js, examples/jsm/controls/OrbitControls.js.
MIT license retained at web/vendor/THREE-LICENSE.txt.

## Test tooling

Existing Chromium is driven through CDP for local browser checks; it is not served or required at runtime.

Equipment meshes and ocean shaders are generated procedurally. Version 0.2 used
procedural seabed textures; version 0.3 uses the locally bundled PBR materials below.

## Poly Haven PBR materials (0.3)

Rock Ground: https://polyhaven.com/a/rock_ground
Rock Boulder Dry: https://polyhaven.com/a/rock_boulder_dry
License: CC0 1.0, https://polyhaven.com/license

Six 2K JPG maps (diffuse, OpenGL normal, roughness for each material) are hosted
locally under web/assets/. Download source pattern:
https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{asset}/{filename}
These are surface material assets, not underwater reconstruction datasets.

## Additional Three.js utilities (0.3)

BufferGeometryUtils.js and RoundedBoxGeometry.js are from the same Three.js
0.179.1 distribution and covered by web/vendor/THREE-LICENSE.txt.

## Three.js wide lines (0.4)

Line2, LineGeometry, LineMaterial, LineSegments2 and LineSegmentsGeometry are
from Three.js 0.179.1, under the same bundled MIT license. Relative import paths
were adjusted to the local vendor directory.
