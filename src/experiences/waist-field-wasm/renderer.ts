import type { createCamera } from "./camera";

const vertexShader = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 style;
uniform vec3 right, up, eye;
uniform vec4 frame;
uniform vec3 palette[4];
uniform float pixelScale, density;
uniform bool points, dark;
out vec4 tint;
out float blur;
void main() {
  float depth = dot(position, eye);
  float perspective = 10.5 / (10.5 - depth);
  vec2 projected = vec2(dot(position, right), dot(position, up));
  gl_Position = vec4((projected + frame.zw) * perspective * frame.xy, -depth * 0.2, 1.);
  float focus = smoothstep(0.6, 3.1, abs(depth));
  blur = focus * 0.65;
  float fog = smoothstep(-2.6, 1.9, depth);
  float opacity = style.z * mix(0.42, 1.08, fog);
  vec3 ink = palette[int(style.x)];
  if (points) {
    float radius = style.y * perspective;
    gl_PointSize = max(3., (radius + blur * 2.) * pixelScale * 3.6);
    opacity *= density * (1.0 - blur * 0.75);
  }
  tint = vec4(ink, opacity);
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec4 tint;
in float blur;
uniform bool points, dark;
out vec4 color;
void main() {
  float opacity = tint.a * (dark ? 1.26 : 1.);
  if (points) {
    float r = length(gl_PointCoord * 2. - 1.);
    float core = 1. - smoothstep(0.13 - blur * 0.17, 0.35 + blur * 0.2, r);
    float halo = (1. - smoothstep(0.12, 1., r));
    opacity *= core + halo * (dark ? 0.22 : 0.07);
  }
  // A small additive component on dark paper keeps crossings luminous.
  color = vec4(tint.rgb * opacity, opacity * (dark ? 0.74 : 1.));
}`;

export function createRenderer(gl: WebGL2RenderingContext, capacity: number) {
  const program = gl.createProgram();
  const buffer = gl.createBuffer();
  if (!program || !buffer) {
    gl.deleteProgram(program);
    gl.deleteBuffer(buffer);
    throw new Error("WebGL allocation failed");
  }
  function dispose() {
    gl.useProgram(null);
    gl.deleteBuffer(buffer);
    gl.deleteProgram(program);
  }
  try {
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertexShader],
      [gl.FRAGMENT_SHADER, fragmentShader],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("Shader allocation failed");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed");
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program) ?? "Link failed");
  } catch (error) {
    dispose();
    throw error;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, capacity, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 2; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const right = uniform("right"),
    up = uniform("up"),
    eye = uniform("eye");
  const points = uniform("points"),
    frame = uniform("frame"),
    density = uniform("density");
  const scale = uniform("pixelScale");
  function theme() {
    const root = document.documentElement;
    const tokens = getComputedStyle(root);
    const colors = ["--paper", "--accent", "--ok", "--signal", "--ink"].map(
      (name) => {
        const rgb = parseInt(tokens.getPropertyValue(name).trim().slice(1), 16);
        return [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255];
      },
    );
    gl.clearColor(colors[0][0], colors[0][1], colors[0][2], 1);
    gl.uniform3fv(uniform("palette[0]"), colors.slice(1).flat());
    gl.uniform1i(uniform("dark"), Number(root.classList.contains("dark")));
  }
  theme();
  return {
    dispose,
    theme,
    draw(
      camera: ReturnType<typeof createCamera>,
      vertices: Float32Array,
      count: number,
      lineEnd: number,
      end: number,
      dpr: number,
    ) {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3fv(right, camera.right);
      gl.uniform3fv(up, camera.up);
      gl.uniform3fv(eye, camera.eye);
      gl.uniform4f(
        frame,
        camera.scaleX,
        camera.scaleY,
        camera.pose.x,
        camera.pose.y,
      );
      gl.uniform1f(scale, dpr * Math.sqrt(camera.pose.zoom));
      gl.uniform1f(density, Math.pow(32000 / count, 0.43));
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices, 0, end * 6);
      gl.uniform1i(points, 0);
      gl.drawArrays(gl.TRIANGLES, lineEnd, end - lineEnd);
      gl.drawArrays(gl.LINES, count, lineEnd - count);
      gl.uniform1i(points, 1);
      gl.drawArrays(gl.POINTS, 0, count);
    },
  };
}
