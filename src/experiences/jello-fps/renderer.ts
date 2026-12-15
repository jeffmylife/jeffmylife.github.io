import { floatsPerVertex, Phase, S, T } from "./abi.mjs";
import { makeDecals } from "./decals";
import type { Simulation } from "./engine";
import { gel, room, vertex } from "./shaders";
import { bloom, rain, rainVertex, screenVertex } from "./weather";

export function createRenderer(gl: WebGL2RenderingContext, sim: Simulation) {
  const free: (() => void)[] = [];
  function retain<T>(item: T | null, release: (item: T) => void): T {
    if (!item) throw new Error("WebGL allocation failed");
    free.push(() => release(item));
    return item;
  }
  function dispose() {
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const release of free) release();
  }
  function pipeline(fragment: string, vertexSource = vertex) {
    const program = retain(gl.createProgram(), (p) => gl.deleteProgram(p));
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertexSource],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error("WebGL shader allocation failed");
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? "Shader compilation failed");
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? "Shader linking failed");
    }
    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.uniform1i(loc("reflection"), 0);
    gl.uniform1i(loc("backdrop"), 1);
    gl.uniform1i(loc("atlas"), 2);
    gl.uniform1i(loc("grain"), 3);
    gl.uniform1i(loc("highlights"), 4);
    gl.uniform1i(loc("scene"), 5);
    return {
      program,
      eye: loc("eye"),
      right: loc("right"),
      up: loc("up"),
      forward: loc("forward"),
      lens: loc("lens"),
      pass: loc("passKind"),
      texel: loc("texel"),
      effects: loc("effects"),
      instrument: loc("instrument"),
      shock: loc("shock"),
      ball: loc("ball"),
      arcade: loc("arcade"),
      dark: loc("dark"),
      bodies: loc("bodies[0]"),
    };
  }

  function geometry(vertices: Float32Array, indices: Uint16Array, dynamic: boolean) {
    const vao = retain(gl.createVertexArray(), (a) => gl.deleteVertexArray(a));
    const vbo = retain(gl.createBuffer(), (b) => gl.deleteBuffer(b));
    const ibo = retain(gl.createBuffer(), (b) => gl.deleteBuffer(b));
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    if (dynamic) {
      gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices.byteLength, gl.DYNAMIC_DRAW);
    } else {
      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    const stride = floatsPerVertex * 4;
    for (const [i, size, offset] of [
      [0, 3, 0],
      [1, 3, 12],
      [2, 1, 24],
      [3, 3, 28],
    ]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, offset);
    }
    return { vao, vbo };
  }

  function texture(unit: number, repeat = false) {
    const tex = retain(gl.createTexture(), (t) => gl.deleteTexture(t));
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return tex;
  }

  function initialize() {
    const architecture = pipeline(room);
    const liquid = pipeline(gel);
    const bodies = new Float32Array(sim.wasm.targetCount() * 4);
    const drizzle = pipeline(rain, rainVertex);
    const glow = pipeline(bloom, screenVertex);
    const fixed = geometry(sim.roomVertices, sim.roomIndices, false);
    const moving = geometry(sim.vertices, sim.indices, true);
    const reflection = texture(0);
    const backdrop = texture(1);
    const atlas = texture(2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, makeDecals());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    texture(3, true);
    const grain = new Uint8Array(256 * 256);
    let seed = 376;
    for (let i = 0; i < grain.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      grain[i] = seed & 255;
    }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, grain);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

    // Render to single-sampled surfaces. The final composition performs
    // edge smoothing and bloom together, avoiding a second full-frame copy.
    function surface(unit: number, color: WebGLTexture, withDepth: boolean) {
      const target = retain(gl.createFramebuffer(), (f) => gl.deleteFramebuffer(f));
      const depth = withDepth ? retain(gl.createRenderbuffer(), (r) => gl.deleteRenderbuffer(r)) : null;
      function size(w: number, h: number) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, color);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
        if (depth) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        }
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error("Render surface unavailable");
        }
      }
      return { target, size };
    }
    const mirror = surface(0, reflection, true);
    const highlights = texture(4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const lights = surface(4, highlights, false);
    const scene = surface(5, texture(5), true);
    let width = 0,
      height = 0,
      mirrorW = 0,
      mirrorH = 0,
      glowW = 0,
      glowH = 0;
    let night = false;
    function resize() {
      width = gl.drawingBufferWidth;
      height = gl.drawingBufferHeight;
      mirrorW = Math.ceil(width * 0.4);
      mirrorH = Math.ceil(height * 0.4);
      glowW = Math.ceil(width / 4);
      glowH = Math.ceil(height / 4);
      mirror.size(mirrorW, mirrorH);
      lights.size(glowW, glowH);
      scene.size(width, height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, backdrop);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    const s = sim.state;
    let sway = 0,
      rise = 0,
      focus = 0;
    let fx = 1,
      fy = 1,
      shiftX = 0,
      shiftY = 0;
    function prepare(p: ReturnType<typeof pipeline>, reduced: boolean) {
      const cos = Math.cos(s[S.yaw]),
        sin = Math.sin(s[S.yaw]);
      const cp = Math.cos(s[S.pitch]),
        sp = Math.sin(s[S.pitch]);
      gl.useProgram(p.program);
      gl.uniform3f(p.eye, s[S.x], s[S.y], s[S.z]);
      gl.uniform3f(p.right, cos, 0, sin);
      gl.uniform3f(p.up, -sin * sp, cp, cos * sp);
      gl.uniform3f(p.forward, sin * cp, sp, -cos * cp);
      gl.uniform4f(p.lens, fx, fy, shiftX, shiftY);
      gl.uniform1i(p.dark, Number(night));
      gl.uniform4f(
        p.effects,
        s[S.time],
        focus,
        s[S.kick] * (reduced ? 0.28 : 1),
        s[S.impact] * (reduced ? 0.14 : 0.74),
      );
      gl.uniform4f(p.instrument, sway, rise, s[S.flight], s[S.boosted] ? 2 : s[S.guiding]);
      gl.uniform4f(p.shock, s[S.waveX], s[S.waveZ], s[S.ringSize], s[S.ripple]);
      gl.uniform4f(p.ball, s[S.ballX], s[S.ballY], s[S.ballZ], s[S.flight]);
      gl.uniform4f(p.arcade, s[S.board], reduced ? 0 : 1, s[S.chain], s[S.finish]);
    }
    function bindPass(p: ReturnType<typeof pipeline>, vao: WebGLVertexArrayObject, pass: number) {
      gl.useProgram(p.program);
      gl.bindVertexArray(vao);
      gl.uniform1i(p.pass, pass);
      gl.uniform2f(p.texel, 1 / (pass ? width : mirrorW), 1 / (pass ? height : mirrorH));
    }
    function drawRange(first: number, end: number) {
      if (end > first) gl.drawElements(gl.TRIANGLES, end - first, gl.UNSIGNED_SHORT, first * 2);
    }
    function diffuseLights() {
      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(glow.program);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.bindFramebuffer(gl.FRAMEBUFFER, lights.target);
      gl.viewport(0, 0, glowW, glowH);
      gl.uniform2f(glow.texel, 1 / width, 1 / height);
      gl.uniform1i(glow.pass, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, highlights);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.viewport(0, 0, width, height);
      gl.uniform1i(glow.pass, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST);
    }
    function draw(
      dt: number,
      portrait: boolean,
      reduced: boolean,
      turn: number,
      look: number,
      replay = false,
      preview = false,
    ) {
      const ease = Math.min(1, dt * 14);
      focus = replay ? 0 : focus + (Math.max(s[S.focusing], s[S.guiding] * 0.32) - focus) * ease;
      const bob = reduced ? 0 : s[S.movement] * 0.008;
      sway += (Math.sin(s[S.stride]) * bob - sway) * ease;
      rise += (Math.cos(2 * s[S.stride]) * bob * 0.61 - rise) * ease;
      if (!reduced) {
        sway = Math.max(-0.025, Math.min(0.025, sway - turn * 0.069));
        rise = Math.max(-0.021, Math.min(0.021, rise - look * 0.06));
      }
      gl.bindVertexArray(moving.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, moving.vbo);
      if (s[S.end]) {
        // The five-argument overload avoids a temporary subarray every frame.
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, sim.vertices, 0, s[S.vertices] * floatsPerVertex);
        gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, sim.indices, 0, s[S.end]);
      }
      const menu = s[S.phase] === Phase.gallery;
      const aspect = width / height;
      fy = menu
        ? portrait
          ? Math.min(1.24, aspect * 1.92)
          : Math.min(1.86, 1.13 * aspect)
        : Math.min(1.49, Math.max(0.76, aspect * 1.56)) * (1 + focus * 0.107);
      fx = fy / aspect;
      shiftX = menu && !portrait ? 0.365 : 0;
      shiftY = menu && portrait ? 0.48 : 0;
      if (preview) {
        // The board selector leaves the broad right pane (or the strip at
        // the top in portrait) to the live miniatures.
        fy = portrait ? Math.min(0.8, aspect * 1.32) : Math.min(1.56, aspect * 0.81);
        fx = fy / aspect;
        shiftX = portrait ? 0 : 0.39;
        shiftY = portrait ? 0.6 : 0;
      }
      prepare(architecture, reduced);
      prepare(liquid, reduced);
      for (let i = 0, j = 0; i < sim.targets.length; i += T.length, j += 4) {
        bodies[j] = sim.targets[i + T.x];
        bodies[j + 1] = sim.targets[i + T.y];
        bodies[j + 2] = sim.targets[i + T.z];
        bodies[j + 3] = sim.targets[i + T.radius];
      }
      gl.uniform4fv(liquid.bodies, bodies);
      const shadows = s[S.shadowsEnd],
        solids = s[S.solidsEnd];
      const clear = gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT;
      gl.clearColor(0.021, 0.043, 0.076, 1);
      // Render above-floor geometry once at reduced resolution. Never sample
      // the texture attached to the current framebuffer.
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, atlas);
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.target);
      gl.viewport(0, 0, mirrorW, mirrorH);
      gl.clear(clear);
      bindPass(architecture, fixed.vao, 0);
      drawRange(6, sim.roomEnd);
      bindPass(liquid, moving.vao, 0);
      drawRange(shadows, solids);
      // Reflect the luminous links, trails and portals on wet pavement too.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      drawRange(solids, s[S.end]);
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.target);
      gl.bindTexture(gl.TEXTURE_2D, reflection);
      gl.viewport(0, 0, width, height);
      gl.clear(clear);
      bindPass(architecture, fixed.vao, 1);
      drawRange(0, sim.roomEnd);
      bindPass(liquid, moving.vao, 1);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawRange(0, shadows);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      if (solids > shadows) {
        gl.activeTexture(gl.TEXTURE1);
        gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
        drawRange(shadows, solids);
      }
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      drawRange(solids, s[S.end]);
      prepare(drizzle, reduced);
      gl.bindVertexArray(null);
      gl.uniform2f(drizzle.texel, 1 / width, 1 / height);
      gl.drawArrays(gl.TRIANGLES, 0, 6 * (reduced ? 1900 : 7200));
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if (!replay && s[S.phase] === Phase.playing) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        bindPass(architecture, fixed.vao, 2);
        drawRange(sim.roomEnd, sim.roomIndices.length);
      }
      diffuseLights();
    }
    function poke(u: number, v: number) {
      return sim.wasm.poke((u * 2 - 1 - shiftX) / fx, (1 - v * 2 - shiftY) / fy);
    }
    return {
      dispose,
      resize,
      draw,
      poke,
      theme(dark: boolean) {
        night = dark;
      },
    };
  }
  try {
    return initialize();
  } catch (error) {
    dispose();
    throw error;
  }
}
