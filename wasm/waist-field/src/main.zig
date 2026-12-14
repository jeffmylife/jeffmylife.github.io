// Zig 0.15.2, wasm32-freestanding. No imports, heap, or memory growth.
// One interleaved stream: points, independent line segments, then triangles.
const max_count = 64000;
const Vertex = extern struct { p: Vec, ink: f32, size: f32, opacity: f32 };
const Vec = extern struct { x: f32, y: f32, z: f32 };
const Particle = struct {
    height: f32, // travel coordinate, +1 at the source, 0 at inspection, -1 at exit
    lane: f32,
    spread: f32,
    speed: f32,
    size: f32,
    required: u32,
    failed: u32,
};

var particles: [max_count]Particle = undefined;
var vertices: [max_count + 76000]Vertex = undefined;
var counts: [3]u32 = undefined;
var cursor: usize = 0;
var lines_end: usize = 0;
var seed: u32 = 37;
var time: f32 = 0;
var wave: f32 = -2;
var aperture: f32 = 0;
var turbulence: f32 = 0;
var magnet: Vec = undefined;
var strength: f32 = 0;

const blue = 0;
const jade = 1;
const copper = 2;
const graphite = 3;
const lanes = 18;

fn random() f32 {
    seed ^= seed << 13;
    seed ^= seed >> 17;
    seed ^= seed << 5;
    return @as(f32, @floatFromInt(seed >> 8)) / 16777216;
}

fn number(i: usize) f32 {
    return @floatFromInt(i);
}

fn smooth(x: f32) f32 {
    const u = @min(1, @max(0, x));
    return u * u * (3 - 2 * u);
}

// Angles are in turns. Linear interpolation keeps the field smooth at close range.
var sine: [2049]f32 = undefined;
fn sin(x: f32) f32 {
    const u = @min(2047.9998, (x - @floor(x)) * 2048);
    const i: usize = @intFromFloat(u);
    return sine[i] + (sine[i + 1] - sine[i]) * (u - @floor(u));
}
fn cos(x: f32) f32 {
    return sin(x + 0.25);
}
fn polar(angle: f32, r: f32, y: f32) Vec {
    return .{ .x = cos(angle) * r, .y = y, .z = sin(angle) * r };
}

fn evidence(p: *Particle) void {
    // Some requests need all three observations, others only a subset.
    p.required = 1 + @as(u32, @intFromFloat(random() * 7));
    p.failed = 0;
    inline for (0..3) |bit| {
        if (random() < 0.095) p.failed |= 1 << bit;
    }
    p.failed &= p.required;
}

export fn init() usize {
    for (&sine, 0..) |*s, i| s.* = @sin(number(i) * (6.28318530718 / 2048.0));
    for (&particles, 0..) |*p, i| {
        const grain = random();
        p.* = .{
            .height = 2 * random() - 1,
            .lane = number(i % lanes),
            .spread = random() * 2 - 1,
            .speed = 0.17 + random() * 0.09,
            .size = 0.75 + 2.25 * grain * grain * grain * grain,
            .required = 0,
            .failed = 0,
        };
        evidence(p);
    }
    return @intFromPtr(&vertices);
}
export fn stats() usize {
    return @intFromPtr(&counts);
}
export fn lineEnd() usize {
    return lines_end;
}

fn vertex(p: Vec, ink: f32, size: f32, opacity: f32) void {
    vertices[cursor] = .{ .p = p, .ink = ink, .size = size, .opacity = opacity };
    cursor += 1;
}
fn line(a: Vec, b: Vec, ink: f32, alpha: f32) void {
    vertex(a, ink, 1, alpha);
    vertex(b, ink, 1, alpha);
}
fn lens(pos: Vec) Vec {
    if (strength < 0.001) return pos;
    const dx = magnet.x - pos.x;
    const dy = magnet.y - pos.y;
    const dz = magnet.z - pos.z;
    const pull = strength / (1 + 6 * (dx * dx + dy * dy + dz * dz));
    return .{ .x = pos.x + pull * (dx - dy), .y = pos.y + pull * (dy + dx), .z = pos.z + pull * dz };
}

fn pulse(h: f32) f32 {
    const d = (h - wave) * 9;
    return 1 / (1 + d * d);
}

fn source(p: *const Particle, h: f32) Vec {
    const s = p.spread;
    const band = p.lane / lanes;
    const u = band + h * (0.57 + s * 0.055) - time * 0.031;
    const v = h - time * 0.043 + s * 0.06;
    // Curl of a periodic stream function on the unrolled cone. Each Fourier
    // mode contributes (ky, -kx) cos(k.x + phase), hence zero divergence.
    const a = cos(2 * u - v + 0.21);
    const b = 0.42 * cos(3 * u + 2 * v);
    const c = 0.15 * cos(7 * u - 3 * v + time * 0.067);
    const curl_u = -a + 2 * b - 3 * c;
    const curl_v = -2 * a - 3 * b - 7 * c;
    const t = turbulence * h;
    const theta = u + s * (0.009 + 0.012 * h) + t * curl_u * 0.061;
    const shell = 0.9 + 0.18 * s + 0.12 * sin(band * 5 + time * 0.03);
    const radius = @sqrt(aperture * aperture + 5.6 * h * h);
    const r = radius * shell * (1 + 0.081 * t * curl_v + 0.32 * pulse(h));
    const y = 1.73 * h + t * (0.17 * curl_u + 0.21 * sin(theta * 3 + time * 0.064));
    return lens(polar(theta, r, y));
}

fn destination(lane: f32, depth: f32, s: f32) Vec {
    const outer = @mod(lane, 3);
    const end = 1.36 + outer * 0.34;
    const r = @sqrt(aperture * aperture * (1 - depth * depth) + end * end * depth * depth);
    const theta = lane / lanes - 0.31 * depth * (2 - depth) - time * 0.031;
    const grain = s * (1 - depth);
    return lens(polar(theta + grain * 0.012, r * (1 + grain * 0.12 + pulse(-depth) * 0.25), -1.81 * depth));
}

fn routed(p: *const Particle, d: f32, route: usize) Vec {
    if (route == 0) return destination(p.lane, d, p.spread);
    const s = p.spread;
    const u = p.lane / lanes - time * 0.031;
    if (route == 1) {
        // A tilted review orbit, distinct from the flat instrument rings.
        const a = u - d * 1.56;
        return lens(polar(a, aperture + smooth(d * 5) * (0.61 + 0.14 * s), (0.22 * sin(a * 2 + time * 0.07) + 0.07 * s) * smooth(d * 6)));
    }
    return lens(polar(u - d * 0.19 + s * 0.05 * d, aperture + d * (2.48 + 0.26 * s), d * (0.65 + s * 0.24 - d * 1.12)));
}

fn classify(p: *const Particle, checks: u32) usize {
    if (p.failed & checks != 0) return 2;
    if (p.required & checks != p.required) return 1;
    return 0;
}

// Reconstruct filaments upstream along the same field as the moving grains.
// No frame history is needed, even on the first frame or after a camera cut.
fn filaments(checks: u32) void {
    for (particles[0..420], 0..) |*p, i| {
        const h = p.height;
        const route = classify(p, checks);
        const ink: f32 = if (h > 0) (if (i % 13 == 0) copper else blue) else switch (route) {
            0 => jade,
            1 => blue,
            else => copper,
        };
        var prev = if (h > 0) source(p, h) else routed(p, -h, route);
        const span: f32 = if (h > 0) 0.46 else 0.32;
        const fade = smooth(@abs(h) * 10) * smooth((1 - @abs(h)) * 10);
        for (1..41) |j| {
            const u = number(j) / 40;
            const next = h + span * u;
            if (next > 1 or (h <= 0 and next > 0)) break;
            const pos = if (h > 0) source(p, next) else routed(p, -next, route);
            line(prev, pos, ink, fade * (1 - u) * (0.16 + 0.15 * p.size) * smooth((1 - next) * 9));
            prev = pos;
        }
    }
}

// Closely spaced streamlines catch the light as a folded ribbon. They
// follow the same field as the particles but extend to the lip of the funnel.
fn ribbons() void {
    for (0..lanes) |i| {
        const ink: f32 = if (i % 7 == 1) copper else blue;
        for (0..8) |k| {
            var p = particles[i];
            p.spread = 0.35 * sin(number(i) * 0.41) + number(k) * 0.046;
            var prev = source(&p, 0);
            for (1..97) |j| {
                const h = number(j) / 96;
                const pos = source(&p, h);
                const opacity: f32 = if (k == 0 or k == 7) 0.61 else 0.24;
                line(prev, pos, ink, opacity * smooth((1 - h) * 10) * smooth(h * 4));
                prev = pos;
            }
        }
    }
}

fn ring(radius: f32, y: f32, ink: f32, alpha: f32, tilt: f32, rotation: f32, ticks: bool) void {
    var prev = polar(0, radius, y - tilt * sin(rotation));
    for (1..181) |i| {
        const u = number(i) / 180;
        const pos = polar(u, radius, y + tilt * sin(u - rotation));
        line(prev, pos, ink, alpha);
        if (ticks and i % 2 == 0) {
            const angle = u + rotation;
            const len: f32 = if (i % 10 == 0) 0.087 else 0.028;
            line(polar(angle, radius + 0.02, y), polar(angle, radius + len, y), ink, if (i % 10 == 0) 0.9 else 0.42);
        }
        prev = pos;
    }
}

fn lattice() void {
    const turn = -time * 0.031 - 0.31;
    for (0..lanes) |i| {
        const n = number(i);
        var prev = destination(n, 0, 0);
        for (1..65) |j| {
            const pos = destination(n, number(j) / 64, 0);
            line(prev, pos, jade, 0.55);
            prev = pos;
        }
        const angle = turn + n / lanes;
        for (0..3) |k| {
            const r = 1.36 + 0.34 * number(k);
            const a = polar(angle, r, -1.81);
            const b = polar(angle + 1.0 / number(lanes), r, -1.81);
            line(a, b, jade, 0.45);
            if (k < 2) {
                line(a, polar(angle, r + 0.34, -1.81), jade, 0.32);
                line(a, polar(angle + 1.0 / number(lanes), r + 0.34, -1.81), jade, 0.19);
            }
            if (i % 3 == k) {
                for (0..4) |j| {
                    const u = number(j) / 4;
                    const tip = Vec{ .x = a.x + 0.061 * cos(u), .y = a.y, .z = a.z + 0.061 * sin(u) };
                    line(tip, polar(angle, r, -1.71), jade, 0.85);
                    line(tip, polar(angle, r, -1.91), jade, 0.85);
                }
            }
        }
    }
    ring(2.15, -1.81, jade, 0.47, 0, turn, true);
    ring(1.23, -1.81, jade, 0.32, 0, turn, false);
}

fn throatPoint(i: usize, j: usize) Vec {
    const h = (number(j) - 2) * 0.15;
    return polar((number(i) + 0.5 * number(j)) / 16 + time * 0.046, @sqrt(aperture * aperture + 1.9 * h * h) + 0.042, h);
}

fn instrument() void {
    ring(aperture + 0.86, 0, copper, 0.87, 0, time * 0.045, true);
    ring(aperture + 0.8, 0, copper, 0.45, 0, 0, false);
    ring(aperture + 0.53, 0, copper, 0.86, 0.23, time * 0.076, false);
    ring(aperture + 0.58, 0, blue, 0.76, -0.23, -time * 0.058, false);
    ring(aperture + 0.36, 0.26, copper, 0.6, 0, 0, false);
    ring(aperture + 0.36, -0.26, copper, 0.6, 0, 0, false);
    for (0..16) |i| {
        for (0..4) |j| {
            const a = throatPoint(i, j);
            const b = throatPoint(i, j + 1);
            line(a, b, graphite, 0.7);
            line(throatPoint(i + 1, j), b, copper, 0.82);
            line(a, throatPoint(i + 1, j), copper, 0.56);
        }
    }
    lines_end = cursor;
    // Disjoint triangle list follows the wire geometry.
    for (0..64) |i| {
        const u = number(i) / 64 + time * 0.061;
        const r = aperture + 0.8;
        vertex(polar(u, 0, 0), copper, 1, 0.23);
        vertex(polar(u, r, 0), copper, 1, if (i % 16 < 3) 0.22 else 0.045);
        vertex(polar(u + 1.0 / 64.0, r, 0), copper, 1, 0.045);
        const j = i / 16;
        vertex(throatPoint(i, j), copper, 1, 0.33);
        vertex(throatPoint(i + 1, j), copper, 1, 0.11);
        vertex(throatPoint(i, j + 1), graphite, 1, 0.09);
    }
}

export fn step(dt: f32, count: usize, width: f32, entropy: f32, checks: u32, burst: bool, x: f32, y: f32, z: f32, pull: f32) usize {
    time += dt;
    if (burst) wave = 1;
    wave = @max(-2, wave - dt * 1.27);
    aperture = width;
    turbulence = entropy;
    magnet = .{ .x = x, .y = y, .z = z };
    strength = pull;
    counts = .{ 0, 0, 0 };
    cursor = 0;
    for (particles[0..@min(count, max_count)], 0..) |*p, i| {
        p.height -= dt * p.speed * (1 + pulse(p.height) * 1.7);
        if (p.height < -1) {
            p.height += 2;
            evidence(p);
        }
        const h = p.height;
        const flash = pulse(h);
        const size = p.size * (1 + flash);
        const alpha = smooth((1 - @abs(h)) * 9) * (0.54 + flash * 0.4);
        if (h > 0) {
            vertex(source(p, h), if (i % 13 == 0) copper else blue, size, alpha);
        } else {
            // Also re-evaluate in-flight decisions when a check is switched.
            const route = classify(p, checks);
            counts[route] += 1;
            const ink: f32 = switch (route) {
                0 => jade,
                1 => blue,
                else => copper,
            };
            vertex(routed(p, -h, route), ink, size, alpha * (if (route == 1) @as(f32, 0.35) else 1));
        }
    }
    ribbons();
    filaments(checks);
    lattice();
    instrument();
    return cursor;
}
