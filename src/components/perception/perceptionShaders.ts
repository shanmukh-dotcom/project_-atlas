import * as THREE from 'three';

/**
 * Real-time geometry-driven perception shaders for simulated Navcam views.
 * Performs ZERO machine learning inference — renders directly from 3D terrain normals,
 * obstacle mesh identity, and linear camera-space depth.
 */

export function createMonoNavcamMaterial(isRock = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(68, 48, 42).normalize() },
      uBaseTint: { value: isRock ? 0.36 : 0.72 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying float vDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vDist = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uBaseTint;
      varying vec3 vNormalW;
      varying float vDist;

      void main() {
        float diff = max(dot(normalize(vNormalW), normalize(uSunDir)), 0.0);
        float lum = uBaseTint * (0.28 + diff * 0.88);
        // Subtle atmospheric haze distance fade matching Navcam range
        float fog = clamp((vDist - 24.0) / 110.0, 0.0, 1.0);
        lum = mix(lum, 0.24, fog);
        // Slight crisp aerospace contrast curve
        lum = clamp(pow(lum, 1.08), 0.05, 0.96);
        gl_FragColor = vec4(lum * 0.96, lum * 0.99, lum * 1.02, 1.0);
      }
    `,
  });
}

export function createSegmentationTerrainMaterial(soilTex?: THREE.DataTexture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(68, 48, 42).normalize() },
      uSoilTex: { value: soilTex ?? null },
      uHasSoilTex: { value: soilTex ? 1.0 : 0.0 },
      uHalfSpan: { value: 54.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform sampler2D uSoilTex;
      uniform float uHasSoilTex;
      uniform float uHalfSpan;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        vec3 n = normalize(vNormalW);
        float slopeDeg = degrees(acos(clamp(n.y, -1.0, 1.0)));
        float outOfBounds = max(abs(vWorldPos.x), abs(vWorldPos.z)) > (uHalfSpan - 0.5) ? 1.0 : 0.0;

        vec3 safeCol = vec3(0.06, 0.73, 0.50);     // Emerald = firm regolith / bedrock
        vec3 cautionCol = vec3(0.96, 0.62, 0.05);  // Amber = moderate slope (14-25 deg) or loose sand trap
        vec3 hazardCol = vec3(0.94, 0.27, 0.27);   // Red = steep hazard (>25 deg) or canyon wall

        bool isSandTrap = false;
        if (uHasSoilTex > 0.5 && outOfBounds < 0.5) {
          vec2 suv = clamp((vWorldPos.xz / (uHalfSpan * 2.0)) + 0.5, 0.0, 1.0);
          float classId = floor(texture2D(uSoilTex, suv).b * 255.0 + 0.5);
          // GEOLOGY_CODES index 2 === 'sand' (single source of truth with terrain.ts & A*!)
          isSandTrap = (abs(classId - 2.0) < 0.4);
        }

        vec3 segCol = safeCol;
        if (slopeDeg >= 25.0 || outOfBounds > 0.5) {
          segCol = hazardCol;
        } else if (slopeDeg >= 14.0 || isSandTrap) {
          segCol = cautionCol;
        }

        // Preserve subtle sunlit relief shading so contours remain readable
        float shade = 0.66 + max(dot(n, normalize(uSunDir)), 0.0) * 0.42;
        float gx = abs(fract(vWorldPos.x * 0.5 + 0.5) - 0.5);
        float gz = abs(fract(vWorldPos.z * 0.5 + 0.5) - 0.5);
        float gridLine = (gx > 0.48 || gz > 0.48) ? 0.14 : 0.0;

        gl_FragColor = vec4(segCol * shade + vec3(gridLine), 1.0);
      }
    `,
  });
}

export function createSegmentationRockMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(68, 48, 42).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      varying vec3 vNormalW;
      void main() {
        float shade = 0.68 + max(dot(normalize(vNormalW), normalize(uSunDir)), 0.0) * 0.38;
        vec3 rockSeg = vec3(0.13, 0.83, 0.93); // Bright cyan = detected rock obstacle
        gl_FragColor = vec4(rockSeg * shade, 1.0);
      }
    `,
  });
}

export function createDepthMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uNear: { value: 1.5 },
      uFar: { value: 48.0 },
    },
    vertexShader: /* glsl */ `
      varying float vViewDepth;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uNear;
      uniform float uFar;
      varying float vViewDepth;

      void main() {
        float d = clamp((vViewDepth - uNear) / (uFar - uNear), 0.0, 1.0);
        // Near = crisp bright cyan-white, Mid = deep teal/blue, Far = near-black
        float inv = 1.0 - d;
        vec3 farCol = vec3(0.03, 0.03, 0.05);
        vec3 midCol = vec3(0.05, 0.38, 0.56);
        vec3 warmCol = vec3(0.18, 0.84, 0.92);
        vec3 nearCol = vec3(0.96, 0.99, 1.0);

        vec3 col = mix(farCol, midCol, smoothstep(0.0, 0.42, inv));
        col = mix(col, warmCol, smoothstep(0.36, 0.74, inv));
        col = mix(col, nearCol, smoothstep(0.72, 1.0, inv));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
