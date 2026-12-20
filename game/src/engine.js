// engine.js — a small raw-WebGL1 renderer: one lit shader (sun + hemisphere
// ambient + distance haze), vertex-coloured triangle meshes built in code,
// and the 4x4 matrix maths the cameras need. No library, no textures, no
// network: the whole bright archipelago is geometry and colour.

export function identityMatrix() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
export function multiplyMatrix(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
      a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function perspectiveMatrix(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f;
  o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}
export function lookAtMatrix(eye, target, up) {
  const zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / zl, zy / zl, zz / zl];
  let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
  const xl = Math.hypot(...x) || 1;
  x = x.map((v) => v / xl);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const o = identityMatrix();
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  o[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  o[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  return o;
}
export function translationMatrix(x, y, z) {
  const o = identityMatrix(); o[12] = x; o[13] = y; o[14] = z; return o;
}
export function rotationXMatrix(a) {
  const o = identityMatrix(), c = Math.cos(a), s = Math.sin(a);
  o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o;
}
export function rotationYMatrix(a) {
  const o = identityMatrix(), c = Math.cos(a), s = Math.sin(a);
  o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o;
}
export function rotationZMatrix(a) {
  const o = identityMatrix(), c = Math.cos(a), s = Math.sin(a);
  o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o;
}
export function scaleMatrix(x, y, z) {
  const o = identityMatrix(); o[0] = x; o[5] = y; o[10] = z; return o;
}

/**
 * MeshBuilder accumulates coloured triangles in world or model space.
 * quad() and box() cover nearly everything in the archipelago; tri() is the
 * escape hatch. Normals come from the winding, so light is honest.
 */
export class MeshBuilder {
  constructor() { this.positions = []; this.normals = []; this.colors = []; }
  tri(a, b, c, color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) {
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(nx, ny, nz);
      this.colors.push(color[0], color[1], color[2]);
    }
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** Axis-aligned box centred at (x,y,z) with full sizes (w,h,d). */
  box(x, y, z, w, h, d, color, topColor = null) {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2;
    const z0 = z - d / 2, z1 = z + d / 2;
    const shade = (f) => [color[0] * f, color[1] * f, color[2] * f];
    this.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], topColor ?? shade(1.08));
    this.quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], shade(0.55));
    this.quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], shade(0.92));
    this.quad([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], shade(0.8));
    this.quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], shade(0.86));
    this.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], shade(0.98));
  }
  /** Flat disc (target rings on the ground, prop blur, sun). */
  disc(x, y, z, radius, color, segments = 28) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      this.tri([x, y, z],
        [x + Math.cos(a1) * radius, y, z + Math.sin(a1) * radius],
        [x + Math.cos(a0) * radius, y, z + Math.sin(a0) * radius], color);
    }
  }
  /** Vertical ring facing yaw direction — the golden checkpoint hoops. */
  ring(x, y, z, radius, tube, color, yaw = 0, segments = 36) {
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const fwd = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
      const p = (a, r, f) => [
        x + right[0] * Math.cos(a) * r + fwd[0] * f,
        y + Math.sin(a) * r,
        z + right[2] * Math.cos(a) * r + fwd[2] * f,
      ];
      const inner = radius - tube, outer = radius + tube;
      this.quad(p(a0, inner, tube), p(a1, inner, tube), p(a1, outer, tube), p(a0, outer, tube), color);
      this.quad(p(a0, outer, -tube), p(a1, outer, -tube), p(a1, inner, -tube), p(a0, inner, -tube), color);
      this.quad(p(a0, outer, tube), p(a1, outer, tube), p(a1, outer, -tube), p(a0, outer, -tube), color);
      this.quad(p(a0, inner, -tube), p(a1, inner, -tube), p(a1, inner, tube), p(a0, inner, tube), color);
    }
  }
  get vertexCount() { return this.positions.length / 3; }
}

const VERTEX_SHADER = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec3 aColor;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vColor; varying vec3 vNormal; varying float vDepth;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  gl_Position = uMVP * vec4(aPos, 1.0);
  vColor = aColor;
  vNormal = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNormal);
  vDepth = gl_Position.w;
}`;
const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vColor; varying vec3 vNormal; varying float vDepth;
uniform vec3 uSunDir; uniform vec3 uHaze; uniform float uEmissive;
void main() {
  vec3 n = normalize(vNormal);
  float sun = max(dot(n, uSunDir), 0.0);
  float sky = 0.5 + 0.5 * n.y;
  vec3 lit = vColor * (0.42 + 0.62 * sun + 0.22 * sky) + vColor * uEmissive;
  float haze = smoothstep(500.0, 2400.0, vDepth);
  gl_FragColor = vec4(mix(lit, uHaze, haze * 0.55), 1.0);
}`;

export class Renderer {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl', { antialias: true });
    if (!this.gl) throw new Error('WebGL is not available in this browser');
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
    gl.linkProgram(program);
    gl.useProgram(program);
    this.program = program;
    this.attribs = {
      pos: gl.getAttribLocation(program, 'aPos'),
      normal: gl.getAttribLocation(program, 'aNormal'),
      color: gl.getAttribLocation(program, 'aColor'),
    };
    this.uniforms = {
      mvp: gl.getUniformLocation(program, 'uMVP'),
      model: gl.getUniformLocation(program, 'uModel'),
      sun: gl.getUniformLocation(program, 'uSunDir'),
      haze: gl.getUniformLocation(program, 'uHaze'),
      emissive: gl.getUniformLocation(program, 'uEmissive'),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    // Bright midday sky; haze colour matches the horizon band of the HUD sky.
    gl.clearColor(0.32, 0.66, 0.97, 1);
    gl.uniform3f(this.uniforms.sun, 0.45, 0.82, 0.35);
    gl.uniform3f(this.uniforms.haze, 0.78, 0.88, 0.97);
  }
  uploadMesh(builder) {
    const gl = this.gl;
    const make = (data) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      return buffer;
    };
    return {
      pos: make(builder.positions), normal: make(builder.normals),
      color: make(builder.colors), count: builder.vertexCount,
    };
  }
  beginFrame(width, height) {
    const gl = this.gl;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }
  draw(mesh, viewProjection, model = identityMatrix(), emissive = 0) {
    const gl = this.gl;
    gl.uniformMatrix4fv(this.uniforms.mvp, false, multiplyMatrix(viewProjection, model));
    gl.uniformMatrix4fv(this.uniforms.model, false, model);
    gl.uniform1f(this.uniforms.emissive, emissive);
    const bind = (buffer, attrib) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(attrib);
      gl.vertexAttribPointer(attrib, 3, gl.FLOAT, false, 0, 0);
    };
    bind(mesh.pos, this.attribs.pos);
    bind(mesh.normal, this.attribs.normal);
    bind(mesh.color, this.attribs.color);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
}
